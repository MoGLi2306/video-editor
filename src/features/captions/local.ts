// On-device captions: one-time model download, then speech-to-text without internet.
import { signal } from '@preact/signals';
import type { Project } from '../../project/types';
import { mixAudio } from '../../engine/render';
import { energy } from '../../engine/wav';
import type { WorkerIn, WorkerOut } from './whisper.worker';
import { postProcess, type Lang, type Segment } from './transcribe';

const FLAG = 'whisper-ready';
export const MODEL_MB = 250;
export const modelReady = signal(localStorage.getItem(FLAG) === '1');
export const download = signal<{ loaded: number; total: number } | null>(null);

let worker: Worker | null = null;
function getWorker(): Worker {
  if (!worker) worker = new Worker(new URL('./whisper.worker.ts', import.meta.url), { type: 'module' });
  return worker;
}

function call(msg: WorkerIn, onProgress?: (m: Extract<WorkerOut, { type: 'progress' }>) => void, signal?: AbortSignal): Promise<WorkerOut> {
  const w = getWorker();
  return new Promise((resolve, reject) => {
    const onAbort = () => { w.terminate(); worker = null; reject(new DOMException('canceled', 'AbortError')); };
    signal?.addEventListener('abort', onAbort, { once: true });
    w.onmessage = (e: MessageEvent<WorkerOut>) => {
      if (e.data.type === 'progress') { onProgress?.(e.data); return; }
      signal?.removeEventListener('abort', onAbort);
      if (e.data.type === 'error') reject(new Error(e.data.message));
      else resolve(e.data);
    };
    w.onerror = (e) => { signal?.removeEventListener('abort', onAbort); reject(new Error(e.message || 'worker failed')); };
    if (msg.type === 'run') w.postMessage(msg, [msg.audio.buffer]);
    else w.postMessage(msg);
  });
}

/** Downloads the model once (about 250MB), with progress. */
export async function downloadModel(signal: AbortSignal): Promise<void> {
  const files = new Map<string, { loaded: number; total: number }>();
  download.value = { loaded: 0, total: MODEL_MB * 1e6 };
  try {
    await call({ type: 'load', offlineOnly: false }, (p) => {
      files.set(p.file, { loaded: p.loaded, total: p.total });
      let loaded = 0, total = 0;
      for (const f of files.values()) { loaded += f.loaded; total += f.total; }
      download.value = { loaded, total: Math.max(total, MODEL_MB * 1e6) };
    }, signal);
    localStorage.setItem(FLAG, '1');
    modelReady.value = true;
  } finally {
    download.value = null;
  }
}

const WHISPER_LANG: Record<Lang, string | null> = { auto: null, he: 'hebrew', en: 'english', es: 'spanish' };

export async function transcribeLocal(p: Project, lang: Lang, signal: AbortSignal, onStatus: (s: string) => void): Promise<Segment[]> {
  onStatus('מכין את הדיבור מהסרטון…');
  const buf = await mixAudio(p, { withMusic: false, signal, sampleRate: 16000, channels: 1 });
  const e = energy(buf);
  const peak = e.reduce((m, v) => Math.max(m, v), 0);
  if (peak < 0.005) throw new Error('לא נמצא דיבור בסרטון. אם הקליפים מושתקים, בטל את ההשתקה.');
  onStatus('מתמלל על הטלפון… זה יכול לקחת כמה דקות. השאר את האפליקציה פתוחה.');
  const audio = new Float32Array(buf.getChannelData(0));
  let res: WorkerOut;
  try {
    res = await call({ type: 'run', audio, language: WHISPER_LANG[lang] }, undefined, signal);
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    // model missing from the cache (e.g. storage was cleared): ask for a new download
    localStorage.removeItem(FLAG);
    modelReady.value = false;
    throw new Error(`התמלול על הטלפון נכשל: ${(err as Error).message}`);
  }
  if (res.type !== 'result') throw new Error('אין תוצאה מהתמלול');
  const thr = Math.max(0.01, peak * 0.08);
  const items = dropHallucinations(res.chunks.map((c) => ({ start: c.timestamp[0] ?? 0, end: c.timestamp[1], text: c.text.trim() })).filter((s) => s.text));
  const segs = res.words ? groupWords(items) : fillEnds(items, e, thr, buf.duration);
  return postProcess(segs, e, thr, buf.duration);
}

type Item = { start: number; end: number | null; text: string };

/** Whisper often adds a "thank you" that nobody said at the end of a clip. Remove it only at the very end. */
const FAKE_ENDINGS = [/\s*תודה רבה\.?\s*$/, /\s*תודה שצפיתם\.?\s*$/, /\s*thanks? (you )?for watching[.!]?\s*$/i, /\s*thank you\.?\s*$/i];
function dropHallucinations(items: Item[]): Item[] {
  const out = items.slice();
  for (let n = 0; n < 3 && out.length; n++) {
    const last = out[out.length - 1];
    const cleaned = FAKE_ENDINGS.reduce((t, re) => t.replace(re, ''), last.text);
    if (cleaned === last.text) break;
    if (cleaned.trim()) { out[out.length - 1] = { ...last, text: cleaned.trim() }; break; }
    out.pop();
  }
  return out;
}

/** Word timestamps → captions of up to 5 words, breaking at pauses and punctuation. */
function groupWords(words: Item[]): Segment[] {
  const out: Segment[] = [];
  let cur: Segment | null = null;
  let count = 0;
  for (const w of words) {
    const end = w.end ?? w.start + 0.3;
    const pause = cur ? w.start - cur.end > 0.45 : false;
    if (!cur || count >= 5 || pause || end - cur.start > 3) {
      if (cur) out.push(cur);
      cur = { start: w.start, end, text: w.text };
      count = 1;
    } else {
      cur.text = `${cur.text} ${w.text}`;
      cur.end = end;
      count++;
    }
    if (/[.,!?،]$/.test(w.text) && count >= 2) { out.push(cur); cur = null; }
  }
  if (cur) out.push(cur);
  return out;
}

/** Segments without an end time: end where the voice goes quiet before the next segment. */
function fillEnds(items: Item[], e: Float32Array, thr: number, duration: number): Segment[] {
  const FRAME = 0.02;
  return items.map((s, i) => {
    if (s.end != null && s.end > s.start) return { start: s.start, end: s.end, text: s.text };
    const limit = Math.min(duration, items[i + 1]?.start ?? duration);
    let last = s.start;
    for (let f = Math.round(s.start / FRAME); f < Math.round(limit / FRAME); f++) if (e[f] >= thr) last = f * FRAME;
    return { start: s.start, end: Math.max(last + 0.2, s.start + 0.5), text: s.text };
  });
}
