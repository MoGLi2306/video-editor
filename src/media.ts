// File probing, decode benchmark, 60s export and storage-copy test, all streaming from the File (never fully in memory).
import {
  Input, Output, Conversion, BlobSource, StreamTarget, BufferTarget, Mp4OutputFormat, ALL_FORMATS,
  VideoSampleSink, canEncodeAudio, QUALITY_HIGH, type StreamTargetChunk,
} from 'mediabunny';

export interface ProbeInfo {
  container: string;
  duration: number;
  videoCodec: string | null;
  codecString: string | null;
  bitDepth: '8-bit' | '10-bit' | 'unknown';
  codedWidth: number;
  codedHeight: number;
  displayWidth: number;
  displayHeight: number;
  rotation: number;
  fps: number | null;
  fpsConstant: boolean | null;
  hdr: boolean;
  colorSpace: string;
  canDecode: boolean;
  audioCodec: string | null;
  audioChannels: number | null;
  audioSampleRate: number | null;
}

export function openInput(file: Blob): Input {
  return new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
}

function bitDepthFromCodec(codec: string | null): ProbeInfo['bitDepth'] {
  if (!codec) return 'unknown';
  // HEVC: hvc1.<profile>... profile 2 = Main 10. AVC: avc1.6e/7a = High 10 / High 4:2:2.
  const hevc = codec.match(/^(?:hvc1|hev1)\.[A-C]?(\d+)/i);
  if (hevc) return hevc[1] === '2' ? '10-bit' : hevc[1] === '1' ? '8-bit' : 'unknown';
  const avc = codec.match(/^avc[13]\.([0-9a-f]{2})/i);
  if (avc) return ['6e', '7a', 'f4'].includes(avc[1].toLowerCase()) ? '10-bit' : '8-bit';
  return 'unknown';
}

export async function probe(file: Blob): Promise<ProbeInfo> {
  const input = openInput(file);
  try {
    const format = await input.getFormat();
    const duration = await input.computeDuration();
    const v = await input.getPrimaryVideoTrack();
    const a = await input.getPrimaryAudioTrack();
    if (!v) throw new Error('לא נמצא ערוץ וידאו בקובץ');
    const codecString = await v.getCodecParameterString();
    const cs = await v.getColorSpace();
    let fps: number | null = null;
    let fpsConstant: boolean | null = null;
    try {
      const m = await v.computeFrameRateMetrics();
      fps = m.underlyingFrameRate ?? m.bestGuessFrameRate;
      fpsConstant = m.frameRateIsConstant;
    } catch { /* optional */ }
    return {
      container: format.name,
      duration,
      videoCodec: await v.getCodec(),
      codecString,
      bitDepth: bitDepthFromCodec(codecString),
      codedWidth: await v.getCodedWidth(),
      codedHeight: await v.getCodedHeight(),
      displayWidth: await v.getDisplayWidth(),
      displayHeight: await v.getDisplayHeight(),
      rotation: await v.getRotation(),
      fps,
      fpsConstant,
      hdr: await v.hasHighDynamicRange(),
      colorSpace: [cs.primaries, cs.transfer, cs.matrix, cs.fullRange ? 'full' : 'limited'].map((x) => x ?? '?').join('/'),
      canDecode: await v.canDecode(),
      audioCodec: a ? await a.getCodec() : null,
      audioChannels: a ? await a.getNumberOfChannels() : null,
      audioSampleRate: a ? await a.getSampleRate() : null,
    };
  } finally {
    input.dispose();
  }
}

/** Decodes the first `seconds` of video and returns decoded frames per second. */
export async function decodeBenchmark(file: Blob, seconds = 5): Promise<{ frames: number; ms: number; fps: number }> {
  const input = openInput(file);
  try {
    const v = await input.getPrimaryVideoTrack();
    if (!v) throw new Error('no video track');
    const sink = new VideoSampleSink(v);
    const start = await v.getFirstTimestamp();
    const t0 = performance.now();
    let frames = 0;
    for await (const sample of sink.samples(start, start + seconds)) {
      frames++;
      sample.close();
    }
    const ms = performance.now() - t0;
    return { frames, ms, fps: frames / (ms / 1000) };
  } finally {
    input.dispose();
  }
}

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

async function opfsWritable(name: string): Promise<{ handle: FileSystemFileHandle; writable: FileSystemWritableFileStream } | null> {
  try {
    const root = await navigator.storage.getDirectory();
    const handle = await root.getFileHandle(name, { create: true });
    if (typeof (handle as { createWritable?: unknown }).createWritable !== 'function') return null;
    const writable = await handle.createWritable();
    return { handle, writable };
  } catch {
    return null;
  }
}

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

/** Streams the whole file into OPFS to measure copy speed, then deletes the copy. */
export async function copyTest(file: File, onProgress: (p: number) => void, signal: AbortSignal): Promise<{ mbps: number; ms: number }> {
  const opfs = await opfsWritable('copy-test.tmp');
  if (!opfs) throw new Error('אין כתיבה בזרימה ל-OPFS');
  const root = await navigator.storage.getDirectory();
  const reader = file.stream().getReader();
  const t0 = performance.now();
  let done = 0;
  try {
    for (;;) {
      if (signal.aborted) throw new DOMException('canceled', 'AbortError');
      const { value, done: end } = await reader.read();
      if (end) break;
      await opfs.writable.write(value);
      done += value.byteLength;
      onProgress(done / file.size);
    }
    await opfs.writable.close();
  } catch (e) {
    try { await opfs.writable.abort(); } catch { /* ignore */ }
    throw e;
  } finally {
    try { await root.removeEntry('copy-test.tmp'); } catch { /* ignore */ }
  }
  const ms = performance.now() - t0;
  return { mbps: done / 1e6 / (ms / 1000), ms };
}

export async function clearExport(): Promise<void> {
  try {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry(OUT_NAME);
  } catch { /* nothing to clear */ }
}
