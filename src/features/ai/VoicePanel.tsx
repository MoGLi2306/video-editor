// AI narration: type text, pick a voice and a tone, listen, then add it to the timeline at the playhead.
import { useEffect, useRef, useState } from 'preact/hooks';
import { project } from '../../project/store';
import { panel, say } from '../../apps/editor/state';
import { Sheet, Chips } from '../../apps/editor/ui/Sheet';
import { time, player } from '../../apps/editor/preview/player';
import { addVoiceover } from '../../apps/editor/actions';
import { fmtTime } from '../../apps/editor/ui/format';
import { speak, GeminiError } from './gemini';
import { askSend } from './consent';

// Gemini prebuilt voices (names from Google's docs); the labels describe the sound, not a person.
const VOICES = [
  { id: 'Kore', label: 'יציב' }, { id: 'Puck', label: 'שמח' }, { id: 'Charon', label: 'מסביר' },
  { id: 'Aoede', label: 'קליל' }, { id: 'Fenrir', label: 'נלהב' }, { id: 'Leda', label: 'צעיר' },
];
const TONES = [
  { id: '', label: 'רגיל' },
  { id: 'Say this in an excited, energetic travel-vlog tone', label: 'נלהב' },
  { id: 'Say this calmly and warmly, like a relaxed end-of-day summary', label: 'רגוע' },
  { id: 'Say this like a storyteller, with natural pauses', label: 'מספר סיפור' },
];

export function VoicePanel() {
  const captionText = project.value.texts.filter((t) => t.caption).sort((a, b) => a.start - b.start).map((t) => t.text).join(' ');
  const [text, setText] = useState('');
  const [voice, setVoice] = useState('Kore');
  const [tone, setTone] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [clip, setClip] = useState<{ key: string; blob: Blob; url: string } | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const abort = useRef<AbortController | null>(null);
  const key = `${voice}|${tone}|${text.trim()}`;

  useEffect(() => () => { abort.current?.abort(); audio.current?.pause(); if (clip) URL.revokeObjectURL(clip.url); }, []);

  async function make(): Promise<Blob | null> {
    if (clip?.key === key) return clip.blob;
    const t = text.trim();
    if (!t) { say('כתוב קודם מה להקריא'); return null; }
    const ok = await askSend('קול AI', [`הטקסט להקראה (${t.length} תווים)`], new Blob([t]).size);
    if (!ok) return null;
    abort.current = new AbortController();
    setBusy('Gemini מקריא…');
    try {
      const blob = await speak(t, voice, tone || undefined, abort.current.signal, (s) => setBusy(`הגענו למכסה החינמית. ממשיך בעוד ${s} שניות…`));
      if (clip) URL.revokeObjectURL(clip.url);
      const next = { key, blob, url: URL.createObjectURL(blob) };
      setClip(next);
      return blob;
    } catch (e) {
      if ((e as Error).name !== 'AbortError') say(e instanceof GeminiError ? e.message : String(e), 6000);
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function listen() {
    player.pause();
    const blob = await make();
    if (!blob) return;
    audio.current?.pause();
    audio.current = new Audio(URL.createObjectURL(blob));
    void audio.current.play().catch(() => {});
  }

  async function add() {
    const blob = await make();
    if (!blob) return;
    audio.current?.pause();
    setBusy('מוסיף לציר הזמן…');
    try {
      await addVoiceover(blob, time.value);
      say('הקריינות נוספה לציר הזמן');
      panel.value = null;
    } catch (e) {
      say(`לא הצלחתי להוסיף: ${(e as Error).message}`, 5000);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Sheet title="קול AI" help="הופך טקסט לקריינות בקול טבעי, גם בעברית. הטקסט נשלח ל-Gemini, והקריינות נכנסת לציר הזמן מהמקום של הסמן.">
      <textarea class="text-input" rows={3} dir="auto" placeholder="מה להקריא? לדוגמה: יום שלישי בפרו, והיום עולים להרים." value={text}
        onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} />
      {captionText && !text && <button class="toggle" onClick={() => setText(captionText)}>להשתמש בטקסט של הכתוביות</button>}
      <p class="field-label">קול</p>
      <Chips items={VOICES} value={voice} onPick={setVoice} />
      <p class="field-label">טון</p>
      <Chips items={TONES} value={tone} onPick={setTone} />
      {busy ? (
        <div class="busy-inline" role="status"><span class="spinner" /><span>{busy}</span>
          <button class="toggle" onClick={() => abort.current?.abort()}>ביטול</button></div>
      ) : (
        <div class="toggles">
          <button class="toggle" onClick={() => void listen()} disabled={!text.trim()}>השמעה</button>
          <button class="btn-primary grow" onClick={() => void add()} disabled={!text.trim()}>הוספה ב-{fmtTime(time.value)}</button>
        </div>
      )}
    </Sheet>
  );
}
