// On-device analysis of one clip: small frames for Gemini plus simple quality measures
// (darkness, blur, shake, silence, loudness). Nothing leaves the phone here.
import { CanvasSink, AudioBufferSink } from 'mediabunny';
import { openInput } from '../../engine/input';
import { getFile } from '../../engine/library';
import { toWav, energy } from '../../engine/wav';
import type { MediaRef } from '../../project/types';

export interface FrameSample { t: number; jpeg: Blob; dark: number; sharp: number; motion: number }
export interface LocalAnalysis {
  mediaId: string;
  duration: number;
  frames: FrameSample[];
  audio: Blob | null; // 16kHz mono WAV
  silence: { start: number; end: number }[];
  loudness: number; // 0..1 average speech-band level
  /** Short text summary of the measures, sent to Gemini to help choosing. */
  summary: string;
}

const W = 320;

export function frameStep(duration: number): number {
  return duration <= 60 ? 1 : duration <= 180 ? 2 : 3;
}

/** Laplacian variance (higher = sharper) and mean luma (0..1) of a small grey image. */
function measure(px: Uint8ClampedArray, w: number, h: number): { dark: number; sharp: number; grey: Float32Array } {
  const grey = new Float32Array(w * h);
  let sum = 0;
  for (let i = 0; i < w * h; i++) { const g = (px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114) / 255; grey[i] = g; sum += g; }
  let lap = 0, n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const v = 4 * grey[i] - grey[i - 1] - grey[i + 1] - grey[i - w] - grey[i + w];
    lap += v * v; n++;
  }
  return { dark: 1 - sum / (w * h), sharp: lap / Math.max(1, n), grey };
}

async function toJpeg(c: HTMLCanvasElement | OffscreenCanvas): Promise<Blob> {
  return c instanceof OffscreenCanvas
    ? c.convertToBlob({ type: 'image/jpeg', quality: 0.6 })
    : new Promise((r) => (c as HTMLCanvasElement).toBlob((b) => r(b!), 'image/jpeg', 0.6));
}

export async function analyzeLocal(m: MediaRef, signal: AbortSignal, onProgress: (p: number) => void): Promise<LocalAnalysis> {
  const f = getFile(m.id);
  if (!f) throw new Error(`הקובץ ${m.name} לא זמין. הוסף אותו שוב.`);
  const input = openInput(f);
  try {
    const v = await input.getPrimaryVideoTrack();
    if (!v) throw new Error('אין וידאו בקובץ');
    const h = Math.round((W * m.height) / Math.max(1, m.width));
    const sink = new CanvasSink(v, { width: W, height: h, fit: 'fill' });
    const first = await v.getFirstTimestamp();
    const step = frameStep(m.duration);
    const times: number[] = [];
    for (let t = 0; t < m.duration - 0.05; t += step) times.push(t);
    const frames: FrameSample[] = [];
    let prev: Float32Array | null = null;
    let i = 0;
    for await (const wc of sink.canvasesAtTimestamps(times.map((t) => first + t))) {
      if (signal.aborted) throw new DOMException('canceled', 'AbortError');
      const t = times[i++];
      if (!wc) continue;
      const ctx = (wc.canvas as OffscreenCanvas).getContext('2d') as OffscreenCanvasRenderingContext2D;
      const px = ctx.getImageData(0, 0, W, h).data;
      const { dark, sharp, grey } = measure(px, W, h);
      let motion = 0;
      if (prev) { let d = 0; for (let k = 0; k < grey.length; k++) d += Math.abs(grey[k] - prev[k]); motion = d / grey.length; }
      prev = grey;
      frames.push({ t, jpeg: await toJpeg(wc.canvas), dark, sharp, motion });
      onProgress((0.8 * i) / times.length);
    }

    // sound: 16kHz mono for speech, plus silence ranges
    let audio: Blob | null = null;
    let silence: { start: number; end: number }[] = [];
    let loudness = 0;
    const a = await input.getPrimaryAudioTrack();
    if (a) {
      const ctx = new OfflineAudioContext(1, Math.max(1, Math.ceil(m.duration * 16000)), 16000);
      for await (const { buffer, timestamp } of new AudioBufferSink(a).buffers()) {
        if (signal.aborted) throw new DOMException('canceled', 'AbortError');
        const s = ctx.createBufferSource();
        s.buffer = buffer;
        s.connect(ctx.destination);
        s.start(Math.max(0, timestamp - first));
      }
      const buf = await ctx.startRendering();
      audio = toWav(buf);
      const e = energy(buf, 0.1);
      const peak = e.reduce((x, y) => Math.max(x, y), 0);
      const thr = Math.max(0.006, peak * 0.1);
      loudness = e.reduce((x, y) => x + y, 0) / Math.max(1, e.length);
      let start = -1;
      e.forEach((v, k) => {
        if (v < thr && start < 0) start = k;
        if ((v >= thr || k === e.length - 1) && start >= 0) {
          if ((k - start) * 0.1 >= 1) silence.push({ start: start * 0.1, end: k * 0.1 });
          start = -1;
        }
      });
    }
    onProgress(1);
    return { mediaId: m.id, duration: m.duration, frames, audio, silence, loudness, summary: summarize(frames, silence, m.duration) };
  } finally {
    input.dispose();
  }
}

/** Ranges that look bad (very dark, blurry or shaky), in words Gemini can use. */
function summarize(frames: FrameSample[], silence: { start: number; end: number }[], duration: number): string {
  const sharpSorted = frames.map((f) => f.sharp).sort((a, b) => a - b);
  const medSharp = sharpSorted[Math.floor(sharpSorted.length / 2)] ?? 0;
  const bad: string[] = [];
  for (const f of frames) {
    const why = [f.dark > 0.85 && 'dark', medSharp > 0 && f.sharp < medSharp * 0.35 && 'blurry', f.motion > 0.18 && 'shaky/fast motion'].filter(Boolean);
    if (why.length) bad.push(`${f.t.toFixed(0)}s: ${why.join(', ')}`);
  }
  const silent = silence.map((s) => `${s.start.toFixed(1)}-${s.end.toFixed(1)}s`).join(', ');
  return [
    `Duration ${duration.toFixed(1)}s.`,
    bad.length ? `Weak frames (measured on device): ${bad.slice(0, 40).join('; ')}.` : 'No very dark, blurry or shaky frames were measured.',
    silent ? `Silent parts: ${silent}.` : 'Sound almost everywhere.',
  ].join(' ');
}
