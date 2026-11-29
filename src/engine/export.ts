// Exports a clip to MP4 (H.264 + AAC), streaming to OPFS when possible.
import {
  Output, Conversion, StreamTarget, BufferTarget, Mp4OutputFormat, canEncodeAudio, QUALITY_HIGH, type StreamTargetChunk,
} from 'mediabunny';
import { openInput } from './input';
import type { ProbeInfo } from './probe';
import { opfsWritable } from './storage';

export interface ExportResult {
  file: File;
  ms: number;
  outSeconds: number;
  aacMode: 'native' | 'polyfill';
  storage: 'opfs-stream' | 'memory';
}

let aacPolyfillRegistered = false;

export async function prepareAac(): Promise<'native' | 'polyfill'> {
  const native = await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000, bitrate: 128000 });
  if (native) return 'native';
  if (!aacPolyfillRegistered) {
    const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
    registerAacEncoder();
    aacPolyfillRegistered = true;
  }
  return 'polyfill';
}

const OUT_NAME = 'stage0-export.mp4';

export async function runExport(
  file: Blob,
  info: ProbeInfo,
  onProgress: (p: number) => void,
  register: (c: Conversion) => void,
): Promise<ExportResult> {
  const aacMode = await prepareAac();
  const input = openInput(file);
  const opfs = await opfsWritable(OUT_NAME);
  const bufferTarget = opfs ? null : new BufferTarget();
  const target = opfs
    ? new StreamTarget(opfs.writable as unknown as WritableStream<StreamTargetChunk>, { chunked: true })
    : bufferTarget!;
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: opfs ? false : 'in-memory' }), target });

  const end = Math.min(info.duration, 60);
  const conversion = await Conversion.init({
    input,
    output,
    tracks: 'primary',
    trim: { start: 0, end },
    video: {
      width: 1080,
      height: 1920,
      fit: 'cover', // center crop to 9:16
      frameRate: 30,
      codec: 'avc',
      quality: QUALITY_HIGH,
      forceTranscode: true,
    },
    audio: {
      codec: 'aac',
      numberOfChannels: 2,
      sampleRate: 48000,
      quality: QUALITY_HIGH,
      forceTranscode: true,
    },
    showWarnings: false,
  });
  const reasons = conversion.discardedTracks.map((d) => `${d.track.type}: ${d.reason}`);
  const videoDropped = conversion.discardedTracks.some((d) => d.track.type === 'video');
  if (!conversion.isValid || videoDropped) {
    input.dispose();
    await conversion.cancel().catch(() => {});
    if (opfs) await opfs.writable.abort().catch(() => {});
    throw new Error(`הייצוא לא אפשרי: ${reasons.join(', ') || 'סיבה לא ידועה'}`);
  }
  // An audio track that can't be converted is reported, but the video is still exported.
  const missing = reasons;

  register(conversion);
  conversion.onProgress = (p) => onProgress(p);
  const t0 = performance.now();
  try {
    await conversion.execute();
  } finally {
    input.dispose();
  }
  const ms = performance.now() - t0;

  let outFile: File;
  if (opfs) {
    // StreamTarget closes the writable on finalize.
    const f = await opfs.handle.getFile();
    outFile = new File([f], 'test-export.mp4', { type: 'video/mp4' });
  } else {
    outFile = new File([bufferTarget!.buffer!], 'test-export.mp4', { type: 'video/mp4' });
  }
  if (missing.length) throw Object.assign(new Error(`ערוץ הושמט: ${missing.join(', ')}`), { partial: outFile, ms });
  return { file: outFile, ms, outSeconds: end, aacMode, storage: opfs ? 'opfs-stream' : 'memory' };
}

export async function clearExport(): Promise<void> {
  try {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry(OUT_NAME);
  } catch { /* nothing to clear */ }
}
