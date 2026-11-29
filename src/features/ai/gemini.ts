// Minimal Gemini client called straight from the browser with the user's own key.
// Uses generateContent (checked from a browser on 2026-11-29: CORS works; the Api-Revision header is blocked, so it is not sent).
import { ai, redact } from './settings';

const BASE = 'https://generativelanguage.googleapis.com/v1beta';

export type Part =
  | { text: string }
  | { inline_data: { mime_type: string; data: string } }
  | { file_data: { mime_type: string; file_uri: string } };

export interface GenerateOptions {
  model?: string;
  parts: Part[];
  system?: string;
  /** JSON schema for structured output. */
  schema?: object;
  signal?: AbortSignal;
  /** Called while waiting after a quota error (429), with the seconds left. */
  onWait?: (seconds: number) => void;
}

export class GeminiError extends Error {
  /** Google's own error text, with any key removed. */
  detail = '';
  constructor(message: string, public kind: 'key' | 'quota' | 'network' | 'blocked' | 'bad-request' | 'server', public status = 0) {
    super(message);
  }
}

function hebrewMessage(status: number, msg: string): GeminiError {
  if (status === 400 && /API key/i.test(msg)) return new GeminiError('המפתח לא תקין. בדוק אותו בהגדרות ה-AI.', 'key', status);
  if (status === 403) return new GeminiError('למפתח אין הרשאה למודל הזה. נסה מודל אחר בהגדרות.', 'key', status);
  if (status === 404) return new GeminiError('המודל לא נמצא. ייתכן שהשם השתנה: בדוק בהגדרות.', 'bad-request', status);
  if (status === 429 && /limit:\s*0\b/.test(msg)) return new GeminiError('המודל הזה לא כלול בשכבה החינמית של החשבון שלך. נסה מודל אחר בהגדרות (מתקדם).', 'quota', status);
  if (status === 429) return new GeminiError('הגעת למכסה החינמית. צריך לחכות קצת.', 'quota', status);
  if (status >= 500) return new GeminiError('השרת של Google לא זמין כרגע. נסה שוב בעוד רגע.', 'server', status);
  return new GeminiError(`הבקשה נדחתה: ${redact(msg).slice(0, 200)}`, 'bad-request', status);
}

async function sleep(s: number, signal?: AbortSignal, onWait?: (s: number) => void) {
  for (let left = Math.ceil(s); left > 0; left--) {
    if (signal?.aborted) throw new DOMException('canceled', 'AbortError');
    onWait?.(left);
    await new Promise((r) => setTimeout(r, 1000));
  }
}

/** Seconds to wait from a 429 body ("retryDelay": "17s"), or a fallback. */
function retryDelay(body: string, attempt: number): number {
  const m = body.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
  return m ? Math.min(120, Number(m[1]) + 1) : Math.min(60, 8 * 2 ** attempt);
}

async function post(path: string, body: object, signal?: AbortSignal, onWait?: (s: number) => void, attempts = 4): Promise<any> {
  const key = ai.value.apiKey.trim();
  if (!key) throw new GeminiError('עוד לא הוזן מפתח Gemini. פתח תפריט ← הגדרות AI.', 'key');
  let lastStatus = 0, lastBody = '';
  for (let attempt = 0; attempt < attempts; attempt++) {
    let r: Response;
    // never hang forever on a bad connection
    const timeout = AbortSignal.timeout?.(120_000);
    const sig = signal && timeout && AbortSignal.any ? AbortSignal.any([signal, timeout]) : signal ?? timeout;
    try {
      r = await fetch(`${BASE}/${path}`, {
        method: 'POST', signal: sig,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(body),
      });
    } catch (e) {
      if ((e as Error).name === 'AbortError' && signal?.aborted) throw e;
      if ((e as Error).name === 'TimeoutError' || (e as Error).name === 'AbortError') throw new GeminiError('Google לא ענתה תוך 2 דקות. נסה שוב.', 'network');
      throw new GeminiError('אין חיבור לאינטרנט, או שהחיבור נקטע.', 'network');
    }
    const text = await r.text();
    if (r.ok) return JSON.parse(text);
    lastStatus = r.status;
    lastBody = text;
    if (r.status === 429 && attempt < attempts - 1) { await sleep(retryDelay(text, attempt), signal, onWait); continue; }
    if (r.status >= 500 && attempt < Math.min(2, attempts - 1)) { await sleep(4 * (attempt + 1), signal, onWait); continue; }
    break;
  }
  let msg = lastBody;
  try { msg = JSON.parse(lastBody)?.error?.message ?? lastBody; } catch { /* not json */ }
  const err = hebrewMessage(lastStatus, msg);
  // keep Google's own words (without the key) for the diagnostics report
  err.detail = redact(String(msg)).slice(0, 300);
  throw err;
}

function textOf(res: any): string {
  const cand = res?.candidates?.[0];
  if (!cand) {
    const why = res?.promptFeedback?.blockReason;
    throw new GeminiError(why ? `Gemini סירב לבקשה (${why}).` : 'Gemini לא החזיר תשובה.', 'blocked');
  }
  return (cand.content?.parts ?? []).map((p: any) => p.text ?? '').join('');
}

export async function generateText(o: GenerateOptions): Promise<string> {
  const res = await post(`models/${o.model ?? ai.value.model}:generateContent`, {
    contents: [{ role: 'user', parts: o.parts }],
    ...(o.system ? { systemInstruction: { parts: [{ text: o.system }] } } : {}),
  }, o.signal, o.onWait);
  return textOf(res);
}

export async function generateJson<T>(o: GenerateOptions): Promise<T> {
  const res = await post(`models/${o.model ?? ai.value.model}:generateContent`, {
    contents: [{ role: 'user', parts: o.parts }],
    ...(o.system ? { systemInstruction: { parts: [{ text: o.system }] } } : {}),
    generationConfig: { responseMimeType: 'application/json', ...(o.schema ? { responseSchema: o.schema } : {}) },
  }, o.signal, o.onWait);
  const t = textOf(res).trim().replace(/^```json\s*|\s*```$/g, '');
  try { return JSON.parse(t) as T; } catch { throw new GeminiError('Gemini החזיר תשובה לא תקינה. נסה שוב.', 'bad-request'); }
}

/** Speech from text. Returns 24kHz mono 16-bit PCM wrapped as a WAV blob. */
export async function speak(text: string, voice: string, style: string | undefined, signal?: AbortSignal, onWait?: (s: number) => void): Promise<Blob> {
  const res = await post(`models/${ai.value.ttsModel}:generateContent`, {
    contents: [{ role: 'user', parts: [{ text: style ? `${style}:\n${text}` : text }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
    },
  }, signal, onWait);
  const part = res?.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData || p.inline_data);
  const data = part?.inlineData ?? part?.inline_data;
  if (!data?.data) throw new GeminiError('לא התקבל קול מ-Gemini.', 'blocked');
  const bytes = Uint8Array.from(atob(data.data), (c) => c.charCodeAt(0));
  const mime: string = data.mimeType ?? data.mime_type ?? '';
  if (mime.includes('wav')) return new Blob([bytes], { type: 'audio/wav' });
  const rate = Number(mime.match(/rate=(\d+)/)?.[1] ?? 24000);
  return pcmToWav(bytes, rate);
}

function pcmToWav(pcm: Uint8Array<ArrayBuffer>, rate: number): Blob {
  const h = new DataView(new ArrayBuffer(44));
  const w = (o: number, s: string) => [...s].forEach((c, i) => h.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); h.setUint32(4, 36 + pcm.length, true); w(8, 'WAVE'); w(12, 'fmt ');
  h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true);
  h.setUint32(24, rate, true); h.setUint32(28, rate * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true);
  w(36, 'data'); h.setUint32(40, pcm.length, true);
  return new Blob([h.buffer, pcm], { type: 'audio/wav' });
}

/** A one-word request to check the key and model. */
export async function testConnection(): Promise<string> {
  // a single attempt, so the user sees Google's answer right away instead of a silent wait
  const res = await post(`models/${ai.value.model}:generateContent`, { contents: [{ role: 'user', parts: [{ text: 'Reply with the single word: OK' }] }] }, undefined, undefined, 1);
  return textOf(res);
}

export async function blobToBase64(b: Blob): Promise<string> {
  const buf = new Uint8Array(await b.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}
