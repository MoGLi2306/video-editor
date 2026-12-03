// Media library: imported files, their copies in app storage (OPFS) and timeline thumbnails.
import { CanvasSink, AudioBufferSink } from 'mediabunny';
import { signal } from '@preact/signals';
import { openInput } from './input';
import { probe } from './probe';
import type { MediaRef } from '../project/types';
import { detectBeats, type Beats } from './beats';

const files = new Map<string, Blob>();
const urls = new Map<string, string>();
const thumbs = new Map<string, Promise<string[]>>();

const THUMB_H = 96;
const MAX_THUMBS = 12;
/** Seconds of source per thumbnail: about 12 per clip, at least 1 second apart. */
export const thumbStep = (m: MediaRef) => Math.max(1, m.duration / MAX_THUMBS);

// one clip at a time: phones have few hardware video decoders, and 20 at once can crash the app
let queue: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => {});
  return next;
}

async function mediaDir(): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle('media', { create: true });
}

/** Why a copy could not be kept: really out of space, or the browser refused for another reason. */
export type StoreResult = 'ok' | 'full' | 'failed';

const isFull = (e: unknown) => {
  const n = (e as { name?: string })?.name ?? '';
  return n === 'QuotaExceededError' || /quota|space/i.test(String((e as Error)?.message ?? ''));
};

/** The worker path: works where createWritable() is missing on the main thread. */
function storeInWorker(id: string, file: Blob): Promise<StoreResult> {
  return new Promise((resolve) => {
    let w: Worker;
    try { w = new Worker(new URL('./opfs-writer.worker.ts', import.meta.url), { type: 'module' }); } catch { resolve('failed'); return; }
    w.onmessage = (e: MessageEvent<{ ok: boolean; error?: string; message?: string }>) => {
      w.terminate();
      if (e.data.ok) resolve('ok');
      else { console.warn('store (worker) failed', e.data); resolve(isFull({ name: e.data.error, message: e.data.message }) ? 'full' : 'failed'); }
    };
    w.onerror = (e) => { console.warn('store worker error', e.message); w.terminate(); resolve('failed'); };
    w.postMessage({ name: id, file });
  });
}

/** Copies a file into app storage in the background. */
async function store(id: string, file: Blob): Promise<StoreResult> {
  let dir: FileSystemDirectoryHandle;
  try { dir = await mediaDir(); } catch (e) { console.warn('no app storage', e); return 'failed'; }
  let result: StoreResult = 'failed';
  try {
    const fh = await dir.getFileHandle(id, { create: true });
    if (typeof (fh as { createWritable?: unknown }).createWritable === 'function') {
      const w = await fh.createWritable();
      await file.stream().pipeTo(w);
      result = 'ok';
    } else {
      result = await storeInWorker(id, file);
    }
  } catch (e) {
    console.warn('store failed', e);
    result = isFull(e) ? 'full' : await storeInWorker(id, file);
  }
  if (result !== 'ok') { try { await dir.removeEntry(id); } catch { /* nothing half-written */ } return result; }
  try { files.set(id, await (await dir.getFileHandle(id)).getFile()); } catch { return 'failed'; }
  return 'ok';
}

export async function importVideo(file: File, id: string, onStored: (r: StoreResult) => void): Promise<MediaRef> {
  const info = await probe(file);
  if (!info.canDecode) throw new Error(`הטלפון לא יודע לקרוא את הקובץ ${file.name} (${info.codecString ?? info.videoCodec})`);
  files.set(id, file);
  void store(id, file).then(onStored);
  return {
    id, name: file.name, kind: 'video', duration: info.duration,
    width: info.displayWidth, height: info.displayHeight, fps: info.fps,
    hasAudio: !!info.audioCodec, stored: false,
  };
}

export async function importAudio(file: Blob, name: string, id: string, onStored: (r: StoreResult) => void): Promise<MediaRef> {
  const input = openInput(file);
  try {
    const a = await input.getPrimaryAudioTrack();
    if (!a) throw new Error(`אין שמע בקובץ ${name}`);
    const duration = await input.computeDuration();
    files.set(id, file);
    void store(id, file).then(onStored);
    return { id, name, kind: 'audio', duration, width: 0, height: 0, fps: null, hasAudio: true, stored: false };
  } finally {
    input.dispose();
  }
}

const bitmaps = new Map<string, Promise<ImageBitmap>>();

/** A photo for a picture-in-picture layer. */
export async function importImage(file: File, id: string, onStored: (r: StoreResult) => void): Promise<MediaRef> {
  const bmp = await createImageBitmap(file);
  files.set(id, file);
  bitmaps.set(id, Promise.resolve(bmp));
  void store(id, file).then(onStored);
  return { id, name: file.name, kind: 'image', duration: 3600, width: bmp.width, height: bmp.height, fps: null, hasAudio: false, stored: false };
}

/** Decoded photo (cached). */
export function bitmap(id: string): Promise<ImageBitmap> | null {
  let b = bitmaps.get(id);
  if (!b) {
    const f = files.get(id);
    if (!f) return null;
    b = createImageBitmap(f);
    bitmaps.set(id, b);
  }
  return b;
}

/** Re-opens stored files after the app was closed. Returns ids that are missing. */
export async function restore(media: Record<string, MediaRef>): Promise<string[]> {
  const missing: string[] = [];
  let dir: FileSystemDirectoryHandle | null = null;
  try { dir = await mediaDir(); } catch { /* no OPFS */ }
  for (const id of Object.keys(media)) {
    if (files.has(id)) continue;
    try {
      const fh = await dir!.getFileHandle(id);
      files.set(id, await fh.getFile());
    } catch {
      missing.push(id);
    }
  }
  libraryVersion.value++;
  return missing;
}

export function getFile(id: string): Blob | undefined {
  return files.get(id);
}

export function objectUrl(id: string): string | undefined {
  const f = files.get(id);
  if (!f) return undefined;
  let u = urls.get(id);
  if (!u) { u = URL.createObjectURL(f); urls.set(id, u); }
  return u;
}

/** About 12 thumbnails per clip (every thumbStep seconds of the source), as object URLs. Cached per media. */
export function thumbnails(m: MediaRef): Promise<string[]> {
  let p = thumbs.get(m.id);
  if (!p) {
    if (!files.has(m.id)) return Promise.resolve([]); // not restored yet: don't cache the empty result
    p = oneAtATime(() => makeThumbs(m));
    thumbs.set(m.id, p);
  }
  return p;
}

const posters = new Map<string, Promise<string | null>>();
/** A sharper still from about a third into the clip (for the "what gets cut" preview). */
export function poster(m: MediaRef): Promise<string | null> {
  let p = posters.get(m.id);
  if (!p) {
    if (!files.has(m.id)) return Promise.resolve(null);
    p = (async () => { // not queued behind the thumbnails: the format sheet is waiting for it
      const input = openInput(files.get(m.id)!);
      try {
        const v = await input.getPrimaryVideoTrack();
        if (!v) return null;
        const H = 360, W = Math.round((H * m.width) / Math.max(1, m.height));
        const sink = new CanvasSink(v, { width: Math.max(16, W), height: H, fit: 'cover' });
        const wc = await sink.getCanvas((await v.getFirstTimestamp()) + m.duration * 0.3);
        if (!wc) return null;
        const c = wc.canvas;
        const blob = c instanceof OffscreenCanvas ? await c.convertToBlob({ type: 'image/jpeg', quality: 0.8 })
          : await new Promise<Blob | null>((r) => (c as HTMLCanvasElement).toBlob(r, 'image/jpeg', 0.8));
        return blob ? URL.createObjectURL(blob) : null;
      } catch (e) {
        console.warn('poster failed', e);
        return null;
      } finally {
        input.dispose?.();
      }
    })();
    posters.set(m.id, p);
  }
  return p;
}

/** Bumped whenever files become available (import or restore), so views can reload thumbnails. */
export const libraryVersion = signal(0);

async function makeThumbs(m: MediaRef): Promise<string[]> {
  const f = files.get(m.id);
  if (!f) return [];
  const input = openInput(f);
  try {
    const v = await input.getPrimaryVideoTrack();
    if (!v) return [];
    const w = Math.round((THUMB_H * m.width) / Math.max(1, m.height));
    const sink = new CanvasSink(v, { width: Math.max(16, w), height: THUMB_H, fit: 'cover' });
    const start = await v.getFirstTimestamp();
    const times: number[] = [];
    const step = thumbStep(m);
    for (let t = 0; t < m.duration; t += step) times.push(start + t);
    const out: string[] = [];
    for await (const wc of sink.canvasesAtTimestamps(times)) {
      if (!wc) { out.push(out[out.length - 1] ?? ''); continue; }
      const c = wc.canvas;
      const blob = c instanceof OffscreenCanvas
        ? await c.convertToBlob({ type: 'image/jpeg', quality: 0.6 })
        : await new Promise<Blob>((r) => (c as HTMLCanvasElement).toBlob((b) => r(b!), 'image/jpeg', 0.6));
      out.push(URL.createObjectURL(blob));
    }
    return out;
  } catch (e) {
    console.warn('thumbnails failed', e);
    return [];
  } finally {
    input.dispose();
  }
}

/** Files kept in app storage, with sizes. */
export async function listStored(): Promise<{ id: string; size: number }[]> {
  const out: { id: string; size: number }[] = [];
  try {
    const dir = await mediaDir();
    for await (const [name, h] of (dir as unknown as AsyncIterable<[string, FileSystemHandle]>)) {
      if (h.kind === 'file') out.push({ id: name, size: (await (h as FileSystemFileHandle).getFile()).size });
    }
  } catch { /* no OPFS */ }
  return out;
}

/** Temporary export and test files (safe to delete). Returns bytes freed. */
export async function clearTemp(): Promise<number> {
  let freed = 0;
  try {
    const root = await navigator.storage.getDirectory();
    for (const name of ['export.mp4', 'stage0-export.mp4', 'copy-test.tmp']) {
      try { freed += (await (await root.getFileHandle(name)).getFile()).size; await root.removeEntry(name); } catch { /* not there */ }
    }
  } catch { /* no OPFS */ }
  return freed;
}

/** Re-attaches a file the user picked again (after a restore from backup). Checks it is the same clip. */
export async function relink(m: MediaRef, file: File): Promise<boolean> {
  const info = await probe(file).catch(() => null);
  const dur = info?.duration ?? (await (async () => { const i = openInput(file); try { return await i.computeDuration(); } finally { i.dispose(); } })().catch(() => -1));
  if (Math.abs(dur - m.duration) > 0.3) return false;
  files.set(m.id, file);
  thumbs.delete(m.id);
  libraryVersion.value++;
  void store(m.id, file);
  return true;
}

// ---------- audio waveform (loudness peaks for the timeline) ----------
export const WAVE_STEP = 0.05; // seconds per peak
const waves = new Map<string, Promise<Float32Array>>();

/** Peak loudness (0..1) every 50ms of the file's sound. Cached; one file at a time. */
export function waveform(m: MediaRef): Promise<Float32Array> {
  let w = waves.get(m.id);
  if (!w) {
    if (!files.has(m.id) || !m.hasAudio) return Promise.resolve(new Float32Array(0));
    w = oneAtATime(() => makeWave(m));
    waves.set(m.id, w);
  }
  return w;
}

async function makeWave(m: MediaRef): Promise<Float32Array> {
  const out = new Float32Array(Math.ceil(m.duration / WAVE_STEP) + 1);
  const input = openInput(files.get(m.id)!);
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) return new Float32Array(0);
    const first = await track.getFirstTimestamp();
    for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers()) {
      const d = buffer.getChannelData(0);
      const rate = buffer.sampleRate;
      for (let i = 0; i < d.length; i += 4) {
        const k = Math.floor((timestamp - first + i / rate) / WAVE_STEP);
        const v = Math.abs(d[i]);
        if (k >= 0 && k < out.length && v > out[k]) out[k] = v;
      }
    }
    // normalise so quiet clips still show a shape
    let peak = 0;
    for (const v of out) peak = Math.max(peak, v);
    if (peak > 0) for (let i = 0; i < out.length; i++) out[i] = Math.sqrt(out[i] / peak);
    return out;
  } catch (e) {
    console.warn('waveform failed', e);
    return new Float32Array(0);
  } finally {
    input.dispose();
  }
}

const beatCache = new Map<string, Promise<Beats>>();
/** Tempo and beat times (seconds in the file) of a music file. Cached. */
export function beats(m: MediaRef): Promise<Beats> {
  let b = beatCache.get(m.id);
  if (!b) { b = waveform(m).then((w) => detectBeats(w, WAVE_STEP)); beatCache.set(m.id, b); }
  return b;
}

export async function removeStored(id: string): Promise<void> {
  files.delete(id);
  try { (await mediaDir()).removeEntry(id); } catch { /* ignore */ }
}
