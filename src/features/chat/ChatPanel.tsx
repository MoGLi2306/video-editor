// Editing chat: free-text requests → structured operations → "what changed" → approve or cancel.
import { useEffect, useRef, useState } from 'preact/hooks';
import { project, change } from '../../project/store';
import type { Project } from '../../project/types';
import { getFile } from '../../engine/library';
import { panel } from '../../apps/editor/state';
import { Icon } from '../../apps/editor/ui/icons';
import { player } from '../../apps/editor/preview/player';
import { generateJson, GeminiError } from '../ai/gemini';
import { askSend } from '../ai/consent';
import { cached, type ClipAnalysis } from '../autoedit/analyze-ai';
import { applyOps, describe, diff, RULES, SCHEMA, type Answer } from './ops';

interface Msg { who: 'me' | 'ai'; text: string; changes?: string[]; draft?: Project; state?: 'pending' | 'applied' | 'cancelled' }
const EXAMPLES = ['תקצר את ההתחלה', 'תוריד את הקטע עם האוטובוס', 'יותר קצבי', 'תוסיף כותרת "יום בקוסקו"'];

export function ChatPanel() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [msgs, busy]);

  async function send(text: string) {
    const t = text.trim();
    if (!t || busy) return;
    player.pause();
    setInput('');
    const history = msgs.slice(-6).map((m) => `${m.who === 'me' ? 'User' : 'Assistant'}: ${m.text}`).join('\n');
    setMsgs((m) => [...m, { who: 'me', text: t }]);
    const p = project.value;
    const analyses = new Map<string, ClipAnalysis>();
    for (const c of p.clips) {
      const m = p.media[c.mediaId], f = getFile(c.mediaId);
      if (m && f && !analyses.has(m.id)) { const a = await cached(m, f.size); if (a) analyses.set(m.id, a); }
    }
    const context = describe(p, analyses);
    const ok = await askSend('צ\'אט עריכה', ['הבקשה שלך', 'תיאור הפרויקט: סדר הקליפים, זמנים, טקסטים (טקסט בלבד, בלי וידאו)'], context.length + t.length, 'chat');
    if (!ok) { setMsgs((m) => [...m, { who: 'ai', text: 'לא נשלח.' }]); return; }
    abort.current = new AbortController();
    setBusy('חושב…');
    try {
      const ans = await generateJson<Answer>({
        schema: SCHEMA, signal: abort.current.signal,
        onWait: (s) => setBusy(`הגענו למכסה החינמית. ממשיך בעוד ${s} שניות…`),
        parts: [{ text: [
          'You edit a vertical TikTok travel video by returning structured operations only.',
          RULES,
          'Current project:', context,
          history ? `Recent chat:\n${history}` : '',
          `User request (Hebrew): ${t}`,
        ].filter(Boolean).join('\n\n') }],
      });
      const ops = ans.understood ? ans.operations ?? [] : [];
      if (!ops.length) {
        setMsgs((m) => [...m, { who: 'ai', text: ans.reply || 'לא הבנתי מה לשנות. אפשר לנסח אחרת?' }]);
        return;
      }
      const { draft, rejected } = applyOps(project.value, ops);
      const changes = diff(project.value, draft);
      if (!changes.length) {
        setMsgs((m) => [...m, { who: 'ai', text: `${ans.reply}\n\nבפועל שום דבר לא השתנה${rejected.length ? `: ${rejected.join(', ')}` : '.'}` }]);
        return;
      }
      setMsgs((m) => [...m, { who: 'ai', text: ans.reply + (rejected.length ? `\nחלק מהשינויים לא אפשריים: ${rejected.join(', ')}` : ''), changes, draft, state: 'pending' }]);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setMsgs((m) => [...m, { who: 'ai', text: e instanceof GeminiError ? e.message : String(e) }]);
    } finally {
      setBusy(null);
    }
  }

  function decide(i: number, approve: boolean) {
    const m = msgs[i];
    if (!m.draft || m.state !== 'pending') return;
    if (approve) {
      const d = m.draft;
      change((p) => { p.clips = d.clips; p.texts = d.texts; });
      player.seek(0);
    }
    setMsgs((all) => all.map((x, k) => (k === i ? { ...x, state: approve ? 'applied' : 'cancelled' } : x.state === 'pending' ? { ...x, state: 'cancelled' } : x)));
  }

  return (
    <div class="sheet tall chat" role="dialog" aria-label="צ'אט עריכה">
      <header class="sheet-head">
        <h2>צ'אט עריכה</h2>
        <span class="grow" />
        <button class="icon-btn" aria-label="סגור" onClick={() => (panel.value = null)}><Icon name="close" size={20} /></button>
      </header>
      <div class="chat-list" ref={list}>
        {!msgs.length && <>
          <p class="note">כתוב מה לשנות, ואראה לך מה ישתנה לפני שזה קורה.</p>
          <div class="chips">{EXAMPLES.map((e) => <button key={e} class="chip" onClick={() => void send(e)}>{e}</button>)}</div>
        </>}
        {msgs.map((m, i) => (
          <div key={i} class={`bubble ${m.who}`}>
            <p dir="auto">{m.text}</p>
            {m.changes && <>
              <p class="field-label">מה ישתנה:</p>
              <ul class="plan-list">{m.changes.map((c) => <li key={c}>{c}</li>)}</ul>
              {m.state === 'pending' && <div class="toggles">
                <button class="btn-primary grow" onClick={() => decide(i, true)}>אישור</button>
                <button class="toggle" onClick={() => decide(i, false)}>ביטול</button>
              </div>}
              {m.state === 'applied' && <p class="note ok">בוצע. אפשר לבטל עם ↶.</p>}
              {m.state === 'cancelled' && <p class="note">בוטל, שום דבר לא השתנה.</p>}
            </>}
          </div>
        ))}
        {busy && <div class="busy-inline" role="status"><span class="spinner" /><span>{busy}</span>
          <button class="toggle" onClick={() => abort.current?.abort()}>ביטול</button></div>}
      </div>
      <form class="chat-input" onSubmit={(e) => { e.preventDefault(); void send(input); }}>
        <input class="text-field" dir="auto" placeholder="לדוגמה: תקצר את ההתחלה" value={input} onInput={(e) => setInput((e.target as HTMLInputElement).value)} />
        <button class="btn-primary" type="submit" disabled={!input.trim() || !!busy}>שלח</button>
      </form>
    </div>
  );
}
