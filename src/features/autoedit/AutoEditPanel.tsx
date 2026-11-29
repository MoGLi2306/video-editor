// Auto-edit wizard: pick clips + describe → analyse (phone, then Gemini) → up to 3 questions → plan to approve → draft.
import { useRef, useState } from 'preact/hooks';
import { project, undo } from '../../project/store';
import type { MediaRef } from '../../project/types';
import { getFile } from '../../engine/library';
import { panel, say } from '../../apps/editor/state';
import { Icon } from '../../apps/editor/ui/icons';
import { Chips } from '../../apps/editor/ui/Sheet';
import { player } from '../../apps/editor/preview/player';
import { GeminiError } from '../ai/gemini';
import { askSend } from '../ai/consent';
import { analyzeLocal } from './analyze-local';
import { analyzeWithAi, cached, payloadBytes, fingerprint, type ClipAnalysis } from './analyze-ai';
import { makePlan, makeEdit, STYLES, type Plan, type StyleId, type ClipInfo } from './plan';
import { applyEdit } from './apply';
import { startJob, endJob } from '../../lib/jobs';

type Phase = 'setup' | 'working' | 'questions' | 'plan' | 'done' | 'error';
const LENGTHS = [15, 30, 60, 90].map((s) => ({ id: s, label: `${s} שנ׳` }));
const fmtMB = (n: number) => `${(n / 1e6).toFixed(1)}MB`;

export function AutoEditPanel() {
  const videos = Object.values(project.value.media).filter((m) => m.kind === 'video');
  const [picked, setPicked] = useState<Set<string>>(new Set(videos.map((m) => m.id)));
  const [request, setRequest] = useState('');
  const [style, setStyle] = useState<StyleId>('vlog');
  const [length, setLength] = useState(60);
  const [captions, setCaptions] = useState(true);
  const [phase, setPhase] = useState<Phase>('setup');
  const [status, setStatus] = useState('');
  const [progress, setProgress] = useState(0);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [answers, setAnswers] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [result, setResult] = useState('');
  const infos = useRef<ClipInfo[]>([]);
  const abort = useRef<AbortController | null>(null);
  const onWait = (s: number) => setStatus(`הגענו למכסה החינמית של Gemini. ממשיך לבד בעוד ${s} שניות…`);

  function fail(e: unknown) {
    if ((e as Error)?.name === 'AbortError') { setPhase('setup'); return; }
    setError(e instanceof GeminiError ? e.message : e instanceof Error ? e.message : String(e));
    setPhase('error');
  }

  async function analyse() {
    player.pause();
    const chosen = videos.filter((m) => picked.has(m.id) && getFile(m.id));
    if (!chosen.length) { say('בחר לפחות קליפ אחד'); return; }
    abort.current = new AbortController();
    const signal = abort.current.signal;
    setPhase('working');
    startJob('auto-edit');
    try {
      // 1) what is already analysed (never send the same clip twice)
      const done = new Map<string, ClipAnalysis>();
      for (const m of chosen) { const c = await cached(m, getFile(m.id)!.size); if (c) done.set(m.id, c); }
      // the same file added twice is analysed once
      const fp = (m: MediaRef) => fingerprint(m, getFile(m.id)!.size);
      const twins = new Map<string, string[]>();
      for (const m of chosen) if (!done.has(m.id)) twins.set(fp(m), [...(twins.get(fp(m)) ?? []), m.id]);
      const todo = [...twins.values()].map((ids) => project.value.media[ids[0]]);
      // 2) on-device analysis of the rest
      const locals = [];
      for (let i = 0; i < todo.length; i++) {
        setStatus(`מנתח על הטלפון: קליפ ${i + 1} מתוך ${todo.length}…`);
        locals.push(await analyzeLocal(todo[i], signal, (p) => setProgress((i + p) / Math.max(1, todo.length) * 0.4)));
      }
      // 3) one approval for everything that will be sent
      const items = locals.map((l) => `${project.value.media[l.mediaId].name}: ${l.frames.length} תמונות קטנות${l.audio ? ' + שמע באיכות דיבור' : ''} (${fmtMB(payloadBytes(l))})`);
      items.push('התיאור שכתבת וסיכומי הקליפים (טקסט בלבד)');
      if (done.size) items.push(`${done.size} קליפים כבר נותחו בעבר ולא יישלחו שוב`);
      const ok = await askSend('עריכה אוטומטית', items, locals.reduce((n, l) => n + payloadBytes(l), 0) + 4000);
      if (!ok) { setPhase('setup'); return; }
      // 4) Gemini, one clip at a time (small requests, quota friendly)
      for (let i = 0; i < locals.length; i++) {
        const m = project.value.media[locals[i].mediaId];
        setStatus(`Gemini מנתח: ${m.name} (${i + 1} מתוך ${locals.length})…`);
        setProgress(0.4 + (i / Math.max(1, locals.length)) * 0.45);
        const res = await analyzeWithAi(m, getFile(m.id)!.size, locals[i], signal, onWait);
        for (const id of twins.get(fp(m)) ?? [m.id]) done.set(id, res);
      }
      infos.current = chosen.map((m: MediaRef) => ({ mediaId: m.id, name: m.name, duration: m.duration, analysis: done.get(m.id)! }));
      setProgress(0.9);
      setStatus('מכין תוכנית…');
      const p = await makePlan(infos.current, request, style, length, '', signal, onWait);
      setPlan(p);
      if (p.questions.length) { setAnswers(p.questions.map(() => '')); setPhase('questions'); } else setPhase('plan');
    } catch (e) { fail(e); } finally { endJob(); }
  }

  async function answer() {
    if (!plan) return;
    abort.current = new AbortController();
    setPhase('working');
    setStatus('מעדכן את התוכנית לפי התשובות…');
    try {
      const qa = plan.questions.map((q, i) => `${q} → ${answers[i] || '(no answer)'}`).join(' | ');
      setPlan(await makePlan(infos.current, request, style, length, qa, abort.current.signal, onWait));
      setPhase('plan');
    } catch (e) { fail(e); } finally { endJob(); }
  }

  async function build() {
    if (!plan) return;
    abort.current = new AbortController();
    setPhase('working');
    setStatus('Gemini בונה את הטיוטה…');
    setProgress(0.95);
    try {
      const edit = await makeEdit(infos.current, request, style, plan, abort.current.signal, onWait);
      const r = applyEdit(edit, infos.current, style, captions);
      player.seek(0);
      setResult(`${r.count} קטעים, ${Math.round(r.seconds)} שניות${r.dropped ? ` (${r.dropped} קטעים לא תקינים הושמטו)` : ''}`);
      setPhase('done');
    } catch (e) { fail(e); } finally { endJob(); }
  }

  return (
    <div class="sheet tall" role="dialog" aria-label="עריכה אוטומטית">
      <header class="sheet-head">
        <h2>עריכה אוטומטית</h2>
        <span class="grow" />
        {phase !== 'working' && <button class="icon-btn" aria-label="סגור" onClick={() => (panel.value = null)}><Icon name="close" size={20} /></button>}
      </header>
      <div class="sheet-body">
        {phase === 'setup' && <>
          {!videos.length && <p class="note">קודם הוסף קליפים לפרויקט (כפתור "קליפים").</p>}
          {videos.length > 0 && <>
            <p class="field-label">אילו קליפים להכניס?</p>
            <ul class="pick-list">
              {videos.map((m) => (
                <li key={m.id}><label class="check">
                  <input type="checkbox" checked={picked.has(m.id)} onChange={() => { const s = new Set(picked); if (s.has(m.id)) s.delete(m.id); else s.add(m.id); setPicked(s); }} />
                  <span dir="auto">{m.name}</span><span class="muted">{Math.round(m.duration)} שנ׳</span>
                </label></li>
              ))}
            </ul>
            <label class="field"><span class="field-label">מה אתה רוצה?</span>
              <textarea class="text-input" rows={2} dir="auto" placeholder="לדוגמה: וולוג יומי מקוסקו, להתחיל מהנוף" value={request}
                onInput={(e) => setRequest((e.target as HTMLTextAreaElement).value)} /></label>
            <p class="field-label">סגנון</p>
            <Chips items={STYLES.map((s) => ({ id: s.id, label: s.label }))} value={style} onPick={setStyle} />
            <p class="field-label">אורך</p>
            <Chips items={LENGTHS} value={length} onPick={setLength} />
            <button class={`toggle ${captions ? 'on' : ''}`} aria-pressed={captions} onClick={() => setCaptions(!captions)}>
              {captions ? 'עם כתוביות מהדיבור' : 'בלי כתוביות'}</button>
            <button class="btn-primary" disabled={!picked.size} onClick={() => void analyse()}>נתח והצע תוכנית</button>
            <p class="note">הטיוטה תחליף את הקליפים בציר הזמן. אפשר תמיד לבטל עם ↶.</p>
          </>}
        </>}

        {phase === 'working' && <>
          <div class="bar"><span style={{ width: `${progress * 100}%` }} /></div>
          <p class="note" aria-live="polite">{status}</p>
          <p class="note">השאר את האפליקציה פתוחה עד הסוף.</p>
          <button class="toggle" onClick={() => abort.current?.abort()}>ביטול</button>
        </>}

        {phase === 'questions' && plan && <>
          <p class="note">כמה שאלות קצרות כדי שהעריכה תצא טובה:</p>
          {plan.questions.map((q, i) => (
            <label key={q} class="field"><span>{q}</span>
              <input class="text-field" dir="auto" value={answers[i]} onInput={(e) => { const a = answers.slice(); a[i] = (e.target as HTMLInputElement).value; setAnswers(a); }} /></label>
          ))}
          <button class="btn-primary" onClick={() => void answer()}>המשך</button>
        </>}

        {phase === 'plan' && plan && <>
          <h3 class="plan-title">{plan.title}</h3>
          <p><strong>פתיח:</strong> {plan.opening}</p>
          <ul class="plan-list">{plan.structure.map((s) => <li key={s}>{s}</li>)}</ul>
          <p class="note">אורך: כ-{Math.round(plan.lengthSec)} שניות · סגנון: {STYLES.find((s) => s.id === style)!.label}</p>
          <button class="btn-primary" onClick={() => void build()}>מאשר, תבנה טיוטה</button>
          <button class="toggle" onClick={() => setPhase('setup')}>לשנות את הבקשה</button>
        </>}

        {phase === 'done' && <>
          <p class="note ok">הטיוטה מוכנה: {result}.</p>
          <p class="field-label">למה נבחר כל קטע:</p>
          <ol class="plan-list">{project.value.clips.map((c) => <li key={c.id}>{c.note || '—'}</li>)}</ol>
          <button class="btn-primary" onClick={() => { panel.value = null; void player.play(); }}>לצפות בטיוטה</button>
          <button class="toggle" onClick={() => { undo(); panel.value = null; say('הטיוטה בוטלה'); }}>לבטל את הטיוטה</button>
        </>}

        {phase === 'error' && <>
          <p class="note error">{error}</p>
          <button class="btn-primary" onClick={() => setPhase('setup')}>חזרה</button>
        </>}
      </div>
    </div>
  );
}
