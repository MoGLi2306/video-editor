// Automatic captions with Gemini: mix the speech (no music), send it as a small WAV,
// get segments back, then snap each start to where the voice really begins.
import type { Project } from '../../project/types';
import { mixAudio } from '../../engine/render';
import { toWav, energy } from '../../engine/wav';
import { generateJson, blobToBase64 } from '../ai/gemini';
import { askSend } from '../ai/consent';

export interface Segment { start: number; end: number; text: string; keyword?: string }
export type Lang = 'auto' | 'he' | 'en' | 'es';

const RATE = 16000;
const CHUNK_SEC = 300; // 5 minutes per request keeps each request well under 20MB
const FRAME = 0.02;

const LANG_HINT: Record<Lang, string> = {
  auto: 'The speech may be in Hebrew, English, Spanish or a mix. Keep each part in the language that was spoken.',
  he: 'The speech is mostly Hebrew. Write Hebrew in Hebrew letters, and keep English words that were said in English.',
  en: 'The speech is mostly English.',
  es: 'The speech is mostly Spanish.',
};

const SCHEMA = {
  type: 'object',
  properties: {
    segments: {
      type: 'array',
      items: {
        type: 'object',
        properties: { start: { type: 'number' }, end: { type: 'number' }, text: { type: 'string' }, keyword: { type: 'string' } },
        required: ['start', 'end', 'text'],
      },
    },
  },
  required: ['segments'],
};

function prompt(lang: Lang, length: number) {
  return [
    'You are a professional subtitler for short social videos.',
    'Transcribe ALL speech in this audio word for word. Do not translate, summarize or fix grammar.',
    LANG_HINT[lang],
    'Return caption segments of at most 6 words and at most 3 seconds each.',
    `start and end are seconds from the beginning of this audio (0 to ${length.toFixed(1)}), with two decimals, e.g. 12.35.`,
    'Follow the speech timing closely. Segments must not overlap. Skip music, noise and non-speech sounds.',
    'keyword: the single most important word of each segment, copied exactly as it appears in text (for highlighting).',
    'If there is no speech at all, return an empty list.',
  ].join('\n');
}

/** Moves a start time to the nearest point where the voice is actually loud enough. */
function snapStart(e: Float32Array, t: number, thr: number): number {
  const f = Math.round(t / FRAME);
  const back = Math.round(0.5 / FRAME), ahead = Math.round(1.5 / FRAME);
  if ((e[f] ?? 0) >= thr) {
    let i = f;
    while (i > f - back && i > 0 && e[i - 1] >= thr) i--;
    return i * FRAME;
  }
  // quiet at the given time: the voice usually starts a little later
  for (let i = f; i < Math.min(e.length, f + ahead); i++) if (e[i] >= thr) return i * FRAME;
  return t;
}

/** Splits a long segment into pieces of at most ~32 characters, sharing its time by length. */
export function splitLong(s: Segment): Segment[] {
  if (s.text.length <= 32) return [s];
  // balanced pieces (by word count), so a lone last word never ends up as a tiny caption
  const words = s.text.split(/\s+/);
  const n = Math.min(words.length, Math.ceil(s.text.length / 32));
  const parts: string[] = [];
  for (let i = 0; i < n; i++) parts.push(words.slice(Math.round((i * words.length) / n), Math.round(((i + 1) * words.length) / n)).join(' '));
  const total = parts.reduce((n, x) => n + x.length, 0);
  let t = s.start;
  return parts.map((text) => {
    const d = ((s.end - s.start) * text.length) / total;
    const seg: Segment = { start: t, end: t + d, text, keyword: s.keyword && text.includes(s.keyword) ? s.keyword : longestWord(text) };
    t += d;
    return seg;
  });
}

export async function transcribe(
  p: Project,
  lang: Lang,
  signal: AbortSignal,
  onStatus: (text: string) => void,
): Promise<Segment[] | null> {
  onStatus('מכין את הדיבור מהסרטון…');
  const buf = await mixAudio(p, { withMusic: false, signal, sampleRate: RATE, channels: 1 });
  const e = energy(buf, FRAME);
  const peak = e.reduce((m, v) => Math.max(m, v), 0);
  if (peak < 0.005) throw new Error('לא נמצא דיבור בסרטון. אם הקליפים מושתקים, בטל את ההשתקה.');
  const thr = Math.max(0.01, peak * 0.08);

  const chunks: { from: number; to: number; wav: Blob }[] = [];
  for (let from = 0; from < buf.duration; from += CHUNK_SEC) {
    const to = Math.min(buf.duration, from + CHUNK_SEC);
    chunks.push({ from, to, wav: toWav(buf, from, to) });
  }
  const bytes = chunks.reduce((n, c) => n + c.wav.size, 0);
  const mins = Math.floor(buf.duration / 60), secs = Math.round(buf.duration % 60);
  const ok = await askSend('יצירת כתוביות', [`השמע של הסרטון בלבד (${mins}:${String(secs).padStart(2, '0')} דקות, איכות דיבור, בלי מוזיקה)`], bytes);
  if (!ok) return null;

  const out: Segment[] = [];
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    onStatus(chunks.length > 1 ? `Gemini מתמלל… חלק ${i + 1} מתוך ${chunks.length}` : 'Gemini מתמלל את הדיבור…');
    const res = await generateJson<{ segments: Segment[] }>({
      parts: [{ text: prompt(lang, c.to - c.from) }, { inline_data: { mime_type: 'audio/wav', data: await blobToBase64(c.wav) } }],
      schema: SCHEMA,
      signal,
      onWait: (s) => onStatus(`הגענו למכסה החינמית. ממשיך בעוד ${s} שניות…`),
    });
    for (const s of res.segments ?? []) {
      const len = c.to - c.from;
      out.push({ start: clamp(Number(s.start) || 0, len) + c.from, end: clamp(Number(s.end) || 0, len) + c.from, text: String(s.text ?? ''), keyword: s.keyword ? String(s.keyword) : undefined });
    }
  }
  return postProcess(out, e, thr, buf.duration);
}

const clamp = (v: number, max: number) => Math.max(0, Math.min(max, v));

/** Shared clean-up for every speech-to-text source: snap starts to the voice, split long lines, remove overlaps. */
export function postProcess(raw: Segment[], e: Float32Array, thr: number, duration: number): Segment[] {
  const out: Segment[] = [];
  for (const s of raw) {
    const text = s.text.trim();
    if (!text) continue;
    let start = clamp(s.start, duration);
    let end = clamp(s.end, duration);
    if (end <= start) end = start + Math.min(3, 0.35 * text.split(/\s+/).length + 0.4);
    start = snapStart(e, start, thr);
    out.push(...splitLong({ start, end: Math.max(end, start + 0.4), text, keyword: s.keyword ?? longestWord(text) }));
  }
  out.sort((a, b) => a.start - b.start);
  // no overlaps, and a small minimum duration so a caption can be read
  for (let i = 0; i < out.length; i++) {
    const next = out[i + 1];
    if (next && out[i].end > next.start) out[i].end = Math.max(out[i].start + 0.3, next.start);
  }
  return out;
}

/** Fallback key word when none was given: the longest word (4+ letters), without punctuation. */
export function longestWord(text: string): string | undefined {
  const words = text.split(/\s+/).map((w) => w.replace(/[.,!?;:"'״׳()]/g, '')).filter((w) => w.length >= 4);
  return words.sort((a, b) => b.length - a.length)[0];
}
