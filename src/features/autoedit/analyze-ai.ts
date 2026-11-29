// Gemini looks at one clip (small frames + speech-quality sound) and describes it.
// Results are stored on the device, so the same clip is never sent twice.
import { get, set } from 'idb-keyval';
import type { MediaRef } from '../../project/types';
import { generateJson, blobToBase64, type Part } from '../ai/gemini';
import { ai } from '../ai/settings';
import type { LocalAnalysis } from './analyze-local';

export interface ClipAnalysis {
  description: string;
  quality: number; // 1..10
  tags: string[];
  highlights: { start: number; end: number; score: number; reason: string }[];
  speech: { start: number; end: number; text: string }[];
  avoid: { start: number; end: number; reason: string }[];
}

const SCHEMA = {
  type: 'object',
  properties: {
    description: { type: 'string' },
    quality: { type: 'integer', minimum: 1, maximum: 10 },
    tags: { type: 'array', items: { type: 'string' } },
    highlights: { type: 'array', items: { type: 'object', properties: {
      start: { type: 'number' }, end: { type: 'number' }, score: { type: 'integer', minimum: 1, maximum: 10 }, reason: { type: 'string' } },
      required: ['start', 'end', 'score', 'reason'] } },
    speech: { type: 'array', items: { type: 'object', properties: {
      start: { type: 'number' }, end: { type: 'number' }, text: { type: 'string' } }, required: ['start', 'end', 'text'] } },
    avoid: { type: 'array', items: { type: 'object', properties: {
      start: { type: 'number' }, end: { type: 'number' }, reason: { type: 'string' } }, required: ['start', 'end', 'reason'] } },
  },
  required: ['description', 'quality', 'tags', 'highlights', 'speech', 'avoid'],
};

/** Same file → same key (name, size and length), independent of the project. */
export const fingerprint = (m: MediaRef, size: number) => `analysis:v1:${m.name}|${size}|${m.duration.toFixed(2)}`;

export async function cached(m: MediaRef, size: number): Promise<ClipAnalysis | undefined> {
  try { return await get<ClipAnalysis>(fingerprint(m, size)); } catch { return undefined; }
}

/** Bytes that will be sent for this clip (frames + sound), for the consent dialog. */
export const payloadBytes = (l: LocalAnalysis) => l.frames.reduce((n, f) => n + f.jpeg.size, 0) + (l.audio?.size ?? 0);

export async function analyzeWithAi(m: MediaRef, size: number, l: LocalAnalysis, signal: AbortSignal, onWait: (s: number) => void): Promise<ClipAnalysis> {
  const parts: Part[] = [{
    text: [
      'You are helping to edit a travel video for TikTok (vertical 9:16). Analyse this ONE clip.',
      `The clip is ${l.duration.toFixed(1)} seconds long. You get still frames (each labelled with its time) and the sound.`,
      `Device measurements: ${l.summary}`,
      'Return:',
      '- description: one or two sentences in Hebrew about what happens in the clip.',
      '- quality: 1-10 overall (sharpness, light, steadiness, interest).',
      '- tags: a few short English words (e.g. landscape, food, people, talking, action, city, bus, night).',
      '- highlights: the best moments to use, each 1.5-6 seconds, with score 1-10 and a short Hebrew reason (max 8 words).',
      '- speech: every spoken sentence with start/end seconds and the exact words in the language spoken (Hebrew stays Hebrew). Empty if nobody talks.',
      '- avoid: parts that should not be used (shaky, dark, blurry, boring, camera handling), with a short Hebrew reason.',
      'All times are seconds from the start of the clip, with one decimal.',
    ].join('\n'),
  }];
  for (const f of l.frames) {
    parts.push({ text: `Frame at ${f.t.toFixed(1)}s:` });
    parts.push({ inline_data: { mime_type: 'image/jpeg', data: await blobToBase64(f.jpeg) } });
  }
  if (l.audio) {
    parts.push({ text: 'Sound of the whole clip:' });
    parts.push({ inline_data: { mime_type: 'audio/wav', data: await blobToBase64(l.audio) } });
  }
  const res = await generateJson<ClipAnalysis>({ parts, schema: SCHEMA, signal, onWait });
  const clampT = (t: number) => Math.max(0, Math.min(l.duration, Number(t) || 0));
  const fix = <T extends { start: number; end: number }>(xs: T[] | undefined) =>
    (xs ?? []).map((x) => ({ ...x, start: clampT(x.start), end: clampT(x.end) })).filter((x) => x.end - x.start >= 0.3);
  const out: ClipAnalysis = {
    description: String(res.description ?? ''),
    quality: Math.max(1, Math.min(10, Math.round(Number(res.quality) || 5))),
    tags: (res.tags ?? []).map(String).slice(0, 12),
    highlights: fix(res.highlights),
    speech: fix(res.speech),
    avoid: fix(res.avoid),
  };
  try { await set(fingerprint(m, size), { ...out, model: ai.value.model, at: Date.now() }); } catch { /* storage full: still usable now */ }
  return out;
}
