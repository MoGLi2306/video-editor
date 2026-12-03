// Captions: create them automatically, pick a style for all of them, and fix text or timing one by one.
import { useRef, useState } from 'preact/hooks';
import { project, change, live } from '../../project/store';
import { uid, type Karaoke, type TextItem } from '../../project/types';
import { FONTS } from '../../engine/look';
import { panel, say } from '../../apps/editor/state';
import { Sheet, Slider, Chips } from '../../apps/editor/ui/Sheet';
import { player, time } from '../../apps/editor/preview/player';
import { fmtTime } from '../../apps/editor/ui/format';
import { GeminiError } from '../ai/gemini';
import { hasKey } from '../ai/settings';
import { transcribe, type Lang } from './transcribe';
import { transcribeLocal, downloadModel, modelReady, download, MODEL_MB } from './local';

type Engine = 'gemini' | 'local';
const ENGINES: { id: Engine; label: string }[] = [
  { id: 'gemini', label: 'Gemini (מדויק, צריך אינטרנט)' },
  { id: 'local', label: 'על הטלפון (בלי אינטרנט)' },
];

type Style = Pick<TextItem, 'font' | 'size' | 'color' | 'stroke' | 'background' | 'bold' | 'anim'>;
const STYLES: { id: string; label: string; style: Style }[] = [
  { id: 'classic', label: 'קלאסי', style: { font: FONTS[0].family, size: 72, color: '#ffffff', stroke: '#000000', background: null, bold: true, anim: 'none' } },
  { id: 'yellow', label: 'צהוב', style: { font: FONTS[3].family, size: 80, color: '#ffd84d', stroke: '#000000', background: null, bold: false, anim: 'pop' } },
  { id: 'box', label: 'בתוך מלבן', style: { font: FONTS[1].family, size: 64, color: '#ffffff', stroke: null, background: 'rgba(0,0,0,0.6)', bold: true, anim: 'none' } },
  { id: 'clean', label: 'נקי', style: { font: FONTS[2].family, size: 66, color: '#ffffff', stroke: null, background: null, bold: true, anim: 'fade' } },
];
const KARAOKE: { id: Karaoke; label: string }[] = [
  { id: 'none', label: 'בלי' }, { id: 'highlight', label: 'המילה נצבעת' }, { id: 'pop', label: 'המילה קופצת' },
  { id: 'box', label: 'מלבן על המילה' }, { id: 'reveal', label: 'מילה אחרי מילה' },
];
const LANGS: { id: Lang; label: string }[] = [
  { id: 'auto', label: 'זיהוי אוטומטי' }, { id: 'he', label: 'עברית' }, { id: 'en', label: 'אנגלית' }, { id: 'es', label: 'ספרדית' },
];

const captions = () => project.value.texts.filter((t) => t.caption).sort((a, b) => a.start - b.start);

export function CaptionsPanel() {
  const list = captions();
  const [lang, setLang] = useState<Lang>('auto');
  const [engine, setEngine] = useState<Engine>(navigator.onLine && hasKey() ? 'gemini' : 'local');
  const [status, setStatus] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const first = list[0];

  async function create() {
    player.pause();
    abort.current = new AbortController();
    setStatus('מתחיל…');
    try {
      const t0 = performance.now();
      const segs = engine === 'local'
        ? await transcribeLocal(project.value, lang, abort.current.signal, setStatus)
        : await transcribe(project.value, lang, abort.current.signal, setStatus);
      console.info(`captions (${engine}) took ${((performance.now() - t0) / 1000).toFixed(1)}s`);
      if (!segs) { setStatus(null); return; }
      if (!segs.length) { setStatus(null); say('לא נמצא דיבור לתמלול.'); return; }
      const style = first ? pickStyle(first) : STYLES[0].style;
      const y = first?.y ?? 0.7;
      change((p) => {
        p.texts = p.texts.filter((t) => !t.caption);
        for (const s of segs) p.texts.push({ id: uid(), text: s.text, start: s.start, duration: s.end - s.start, x: 0.44, y, caption: true, ...style, keyword: s.keyword, highlightColor: first?.highlightColor ?? null, karaoke: first?.karaoke });
      });
      setStatus(null);
      say(`נוספו ${segs.length} כתוביות. אפשר לתקן כל אחת ברשימה.`);
    } catch (e) {
      if ((e as Error).name === 'AbortError') { setStatus(null); return; }
      setStatus(null);
      say(e instanceof GeminiError ? e.message : e instanceof Error ? e.message : String(e), 6000);
    }
  }

  async function getModel() {
    if (!confirm(`להוריד עכשיו כ-${MODEL_MB}MB? כדאי להיות מחובר ל-Wi-Fi.`)) return;
    abort.current = new AbortController();
    try {
      await downloadModel(abort.current.signal);
      say('המודל הורד. מעכשיו אפשר ליצור כתוביות גם בלי אינטרנט.');
    } catch (e) {
      if ((e as Error).name !== 'AbortError') say(`ההורדה נכשלה: ${(e as Error).message}`, 6000);
    }
  }

  const applyStyle =(s: Style) => change((p) => { for (const t of p.texts) if (t.caption) Object.assign(t, s); });
  const editAll = (f: (t: TextItem) => void) => live((p) => { for (const t of p.texts) if (t.caption) f(t); });
  const editOne = (id: string, f: (t: TextItem) => void) => live((p) => { const t = p.texts.find((x) => x.id === id); if (t) f(t); });

  return (
    <Sheet title="כתוביות" help="יוצר כתוביות מהדיבור בסרטון. הדיבור נשלח ל-Gemini (רק השמע, בלי מוזיקה), והכתוביות מופיעות על ציר הזמן. אפשר לתקן מילים ותזמון.">
      {status ? (
        <div class="busy-inline" role="status">
          <span class="spinner" />
          <span>{status}</span>
          <button class="toggle" onClick={() => abort.current?.abort()}>ביטול</button>
        </div>
      ) : (
        <>
          <Chips items={ENGINES} value={engine} onPick={setEngine} />
          <Chips items={LANGS} value={lang} onPick={setLang} />
          {engine === 'gemini' && !hasKey() ? (
            <>
              <p class="note">כדי ליצור כתוביות עם Gemini צריך להכניס פעם אחת מפתח חינמי בטלפון הזה (הוא נשמר רק במכשיר). אפשר גם לבחור "על הטלפון", שעובד בלי מפתח.</p>
              <button class="btn-primary" onClick={() => (panel.value = 'ai-settings')}>להכנסת מפתח</button>
              <button class="toggle" onClick={() => setEngine('local')}>בלי מפתח: על הטלפון</button>
            </>
          ) : engine === 'local' && !modelReady.value ? (
            download.value ? (
              <div class="dl">
                <div class="bar"><span style={{ width: `${Math.min(100, (download.value.loaded / download.value.total) * 100)}%` }} /></div>
                <p class="note">מוריד את המודל… {Math.round(download.value.loaded / 1e6)} מתוך כ-{Math.round(download.value.total / 1e6)}MB</p>
                <button class="toggle" onClick={() => abort.current?.abort()}>ביטול</button>
              </div>
            ) : (
              <>
                <p class="note">כדי לתמלל בלי אינטרנט, הטלפון צריך להוריד פעם אחת מודל של כ-{MODEL_MB}MB (רצוי ב-Wi-Fi). אחר כך זה עובד גם בלי רשת. התמלול על הטלפון פחות מדויק בעברית מ-Gemini, ואיטי יותר.</p>
                <button class="btn-primary" onClick={() => void getModel()}>הורדת המודל ({MODEL_MB}MB)</button>
              </>
            )
          ) : (
            <button class="btn-primary" onClick={() => void create()} disabled={!project.value.clips.length}>
              {list.length ? 'צור מחדש מהדיבור' : 'צור כתוביות מהדיבור'}
            </button>
          )}
        </>
      )}

      {first && !status && <>
        <p class="field-label">סגנון לכל הכתוביות</p>
        <div class="chips">
          {STYLES.map((s) => (
            <button key={s.id} class={`chip ${pickStyle(first).font === s.style.font && first.color === s.style.color ? 'on' : ''}`}
              style={{ fontFamily: `"${s.style.font}"`, color: s.style.color }} onClick={() => applyStyle(s.style)}>{s.label}</button>
          ))}
        </div>
        <Slider label="גודל" value={first.size} min={40} max={140} step={2} format={(v) => String(v)} onInput={(v) => editAll((t) => (t.size = v))} />
        <Slider label="גובה" value={first.y} min={0.15} max={0.78} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onInput={(v) => editAll((t) => (t.y = v))} />
        <button class={`toggle ${first.highlightColor ? 'on' : ''}`} aria-pressed={!!first.highlightColor}
          onClick={() => change((p) => {
            const on = !first.highlightColor;
            for (const t of p.texts) if (t.caption) t.highlightColor = on ? (t.color === '#ffd84d' ? '#ffffff' : '#ffd84d') : null;
          })}>
          {first.highlightColor ? 'מילת המפתח מודגשת בצבע' : 'הדגשת מילת מפתח בכל כתובית'}
        </button>
        <p class="field-label">אנימציה של מילה אחרי מילה, בקצב הדיבור</p>
        <Chips items={KARAOKE} value={first.karaoke ?? 'none'} onPick={(v) => change((p) => { for (const t of p.texts) if (t.caption) t.karaoke = v; })} />

        <p class="field-label">{list.length} כתוביות. לחץ על זמן כדי לקפוץ אליו.</p>
        <ul class="cap-list">
          {list.map((c) => (
            <li key={c.id} class={time.value >= c.start && time.value < c.start + c.duration ? 'now' : ''}>
              <button class="cap-time" dir="ltr" onClick={() => player.seek(c.start + 0.01)}>{fmtTime(c.start)}</button>
              <input class="cap-text" dir="auto" value={c.text} onInput={(e) => editOne(c.id, (t) => (t.text = (e.target as HTMLInputElement).value))} />
              <span class="cap-nudge">
                <button aria-label="מוקדם יותר" onClick={() => change((p) => { const t = p.texts.find((x) => x.id === c.id)!; t.start = Math.max(0, t.start - 0.1); })}>−</button>
                <button aria-label="מאוחר יותר" onClick={() => change((p) => { const t = p.texts.find((x) => x.id === c.id)!; t.start += 0.1; })}>+</button>
                <button aria-label="מחק כתובית" onClick={() => change((p) => { p.texts = p.texts.filter((x) => x.id !== c.id); })}>✕</button>
              </span>
            </li>
          ))}
        </ul>
        <button class="toggle danger" onClick={() => { if (confirm('למחוק את כל הכתוביות?')) { change((p) => { p.texts = p.texts.filter((t) => !t.caption); }); panel.value = null; } }}>
          מחק את כל הכתוביות
        </button>
      </>}
    </Sheet>
  );
}

function pickStyle(t: TextItem): Style {
  const { font, size, color, stroke, background, bold, anim } = t;
  return { font, size, color, stroke, background, bold, anim };
}
