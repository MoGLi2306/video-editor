// Renders the whole edit plan to an MP4 (H.264 + AAC, 1080x1920, 30fps), frame by frame.
// Video is decoded clip by clip in streaming order; audio is mixed offline and encoded once.
import {
  Output, Mp4OutputFormat, StreamTarget, BufferTarget, CanvasSource, AudioBufferSource, VideoSampleSink, AudioBufferSink,
  QUALITY_HIGH, QUALITY_VERY_HIGH, type StreamTargetChunk, type VideoSample,
} from 'mediabunny';
import { OUTPUT, isFit, setOutputFormat, clipLength, layout, sourceAt, type Overlay, type Project } from '../project/types';
import { openInput } from './input';
import { getFile } from './library';
import { containRect, cssFilter, cutsOf, drawEffectOverlay, drawOverlay, drawTexts, effectMotion, frameAt, overlayRect, sourceRect, transitionAt } from './look';

let blurCanvas: OffscreenCanvas | null = null;
import { opfsWritable } from './storage';
import { drawLayer, enableCutout, isFancy } from './layer';
import { layerAt } from '../project/keys';
import { prepareAac } from './export';
import { connectFx, type VoiceFx } from './voicefx';

export interface RenderOptions { withMusic: boolean; onProgress: (p: number, label: string) => void; signal: AbortSignal; fps?: 30 | 60; best?: boolean; /** 2 = 4K (everything is drawn at 1080 coordinates, scaled up) */ scale?: 1 | 2 }
/** Frame rate of the export being made (30 or 60). */
let FPS: number = OUTPUT.fps;
const SR = 48000;
const FADE = 0.03; // 30ms fade at every cut

export interface MixOptions { withMusic: boolean; signal: AbortSignal; sampleRate?: number; channels?: number }

/** Mixes clip sound, voiceover and (optionally) music into one AudioBuffer covering the whole timeline. */
export async function mixAudio(p: Project, { withMusic, signal, sampleRate = SR, channels = 2 }: MixOptions): Promise<AudioBuffer> {
  const { starts, duration } = layout(p);
  const frames = Math.max(1, Math.ceil(duration * sampleRate));
  const place = async (ctx: OfflineAudioContext, dest: AudioNode, mediaId: string, from: number, to: number, at: number, rate: number, gain: number) => {
    const f = getFile(mediaId);
    if (!f || gain <= 0) return;
    const input = openInput(f);
    try {
      const track = await input.getPrimaryAudioTrack();
      if (!track) return;
      const sink = new AudioBufferSink(track);
      for await (const { buffer, timestamp } of sink.buffers(from, to)) {
        if (signal.aborted) throw new DOMException('canceled', 'AbortError');
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.playbackRate.value = rate;
        const g = ctx.createGain();
        const offset = Math.max(0, from - timestamp);
        const when = at + (timestamp + offset - from) / rate;
        const len = Math.min(buffer.duration - offset, to - (timestamp + offset));
        if (len <= 0) continue;
        g.gain.value = gain;
        src.connect(g).connect(dest);
        src.start(when, offset, len);
      }
    } finally {
      input.dispose();
    }
  };

  // pass 1: the clips' own sound, with 30ms fades at every cut
  const c1 = new OfflineAudioContext(channels, frames, sampleRate);
  for (let i = 0; i < p.clips.length; i++) {
    const c = p.clips[i];
    if (c.muted || c.freeze || !p.media[c.mediaId]?.hasAudio || (c.ramp && c.ramp !== 'none')) continue; // ramped clips are silent (sound can't follow the curve)
    await place(c1, fxBus(c1, c1.destination, c.voice), c.mediaId, c.in, c.out, starts[i], c.speed, c.volume);
  }
  const clipMix = await c1.startRendering();
  applyCutFades(clipMix, starts.slice(1));

  const voices = p.audio.filter((a) => a.kind === 'voiceover');
  const hasSfx = p.audio.some((a) => a.kind === 'sfx');
  const music = withMusic ? p.audio.filter((a) => a.kind === 'music') : [];
  if (!voices.length && !music.length && !hasSfx) return clipMix;

  // pass 2 (only with music to duck): where is someone speaking? clip sound + narration, quick and mono
  let speech: Float32Array | null = null;
  if (music.some((m) => m.duck !== false)) {
    const RATE = 8000;
    const c2 = new OfflineAudioContext(1, Math.max(1, Math.ceil(duration * RATE)), RATE);
    const s = c2.createBufferSource(); s.buffer = clipMix; s.connect(c2.destination); s.start(0);
    for (const v of voices) await place(c2, c2.destination, v.mediaId, v.in, v.out, v.start, 1, v.volume);
    speech = speechLevel(await c2.startRendering());
  }

  // pass 3: everything together, music quieter while someone talks
  const c3 = new OfflineAudioContext(channels, frames, sampleRate);
  const base = c3.createBufferSource(); base.buffer = clipMix; base.connect(c3.destination); base.start(0);
  for (const v of voices) await place(c3, fxBus(c3, c3.destination, v.voice), v.mediaId, v.in, v.out, v.start, 1, v.volume);
  for (const s of p.audio.filter((a) => a.kind === 'sfx')) await place(c3, c3.destination, s.mediaId, s.in, s.out, s.start, 1, s.volume);
  for (const m of music) {
    const bus = c3.createGain();
    bus.connect(c3.destination);
    automateMusic(bus.gain, m, speech);
    await place(c3, bus, m.mediaId, m.in, m.out, m.start, 1, 1);
  }
  return c3.startRendering();
}

const STEP = 0.1; // seconds per level step

/** 1 where someone speaks, 0 where quiet, one value every 100ms, with a little hold so it doesn't flutter. */
function speechLevel(buf: AudioBuffer): Float32Array {
  const d = buf.getChannelData(0);
  const n = Math.ceil(buf.duration / STEP), step = Math.round(buf.sampleRate * STEP);
  const rms = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    const end = Math.min(d.length, (i + 1) * step);
    for (let k = i * step; k < end; k++) s += d[k] * d[k];
    rms[i] = Math.sqrt(s / Math.max(1, end - i * step));
  }
  const peak = rms.reduce((a, b) => Math.max(a, b), 0);
  const thr = Math.max(0.01, peak * 0.15);
  const on = new Float32Array(n);
  for (let i = 0; i < n; i++) if (rms[i] > thr) for (let k = Math.max(0, i - 2); k < Math.min(n, i + 5); k++) on[k] = 1; // 0.2s before, 0.5s after
  return on;
}

/** Music volume over time: fade in, fade out, and duck to 30% while speech is on. */
function automateMusic(g: AudioParam, m: Project['audio'][number], speech: Float32Array | null) {
  const len = m.out - m.in;
  const fin = Math.min(m.fadeIn ?? 1, len / 2), fout = Math.min(m.fadeOut ?? 1.5, len / 2);
  const duck = m.duck !== false && speech ? speech : null;
  g.setValueAtTime(0, 0);
  // a point every 100ms: with gaps, the ramp would slide slowly towards the next change
  for (let t = 0; t <= len + 1e-6; t += STEP) {
    const fade = Math.min(1, fin > 0 ? t / fin : 1, fout > 0 ? (len - t) / fout : 1);
    const k = duck ? duck[Math.floor((m.start + t) / STEP)] ?? 0 : 0;
    g.linearRampToValueAtTime(Math.max(0, m.volume * fade * (1 - 0.7 * k)), m.start + t);
  }
}

/** 30ms fade-out/fade-in around each cut, applied to the mixed buffer. */
function applyCutFades(buf: AudioBuffer, cuts: number[]) {
  const n = Math.round(FADE * buf.sampleRate);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const d = buf.getChannelData(ch);
    for (const t of cuts) {
      const c = Math.round(t * buf.sampleRate);
      for (let i = 0; i < n; i++) {
        const k = i / n;
        if (c - n + i >= 0 && c - n + i < d.length) d[c - n + i] *= 1 - k;
        if (c + i < d.length) d[c + i] *= k;
      }
    }
  }
}

export async function renderProject(p: Project, opts: RenderOptions): Promise<File> {
  const { starts, duration } = layout(p);
  if (!p.clips.length || duration <= 0) throw new Error('אין קליפים לייצוא');
  const { signal, onProgress } = opts;
  FPS = opts.fps ?? OUTPUT.fps;
  setOutputFormat(p.format);
  blurCanvas = null; // its size follows the format
  const quality = opts.best ? QUALITY_VERY_HIGH : QUALITY_HIGH;

  await prepareAac();
  const fh = await opfsWritable('export.mp4');
  const buffer = fh ? null : new BufferTarget();
  const target = fh ? new StreamTarget(fh.writable as unknown as WritableStream<StreamTargetChunk>, { chunked: true }) : buffer!;
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: fh ? false : 'in-memory' }), target });

  const K = opts.scale ?? 1;
  const canvas = new OffscreenCanvas(OUTPUT.width * K, OUTPUT.height * K);
  const g = canvas.getContext('2d')!;
  const video = new CanvasSource(canvas, { codec: 'avc', quality, keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: FPS });
  const audio = new AudioBufferSource({ codec: 'aac', quality });
  output.addAudioTrack(audio);
  await output.start();

  try {
    onProgress(0, 'מכין את השמע…');
    const mixed = await mixAudio(p, { withMusic: opts.withMusic, signal });
    await audio.add(mixed);
    audio.close();

    const cuts = cutsOf(p.clips, starts);
    const total = Math.round(duration * FPS);
    let frame = 0;
    if (p.overlays?.some((o) => o.cutout)) { onProgress(0, 'טוען את הסרת הרקע…'); await enableCutout(); }
    layers = await openLayers(p, total);
    for (let i = 0; i < p.clips.length; i++) {
      const c = p.clips[i];
      const m = p.media[c.mediaId];
      const f = getFile(c.mediaId);
      if (!f || !m) throw new Error('קובץ של קליפ חסר. פתח את הפרויקט ובחר אותו שוב.');
      const input = openInput(f);
      try {
        const track = await input.getPrimaryVideoTrack();
        if (!track) throw new Error('אין וידאו בקליפ');
        const sink = new VideoSampleSink(track);
        const first = await track.getFirstTimestamp();
        const end = Math.round((starts[i] + clipLength(c)) * FPS);
        const times: number[] = [];
        for (let fr = frame; fr < end; fr++) times.push(first + sourceAt(c, fr / FPS - starts[i]));
        const len = Math.max(0.001, clipLength(c));
        // In slow motion the same source frame can come back twice, so close a frame only when a new one arrives.
        let prev: VideoSample | null = null;
        for await (const sample of sink.samplesAtTimestamps(times)) {
          if (prev && sample !== prev) { prev.close(); prev = null; }
          if (signal.aborted) throw new DOMException('canceled', 'AbortError');
          const t = frame / FPS;
          const tr = transitionAt(t, cuts);
          const r = sourceRect(m.width, m.height, frameAt(c, (t - starts[i]) / len));
          g.setTransform(K, 0, 0, K, 0, 0);
          g.save();
          g.fillStyle = '#000';
          g.fillRect(0, 0, OUTPUT.width, OUTPUT.height);
          if (sample) {
            const fx = effectMotion(c.effect, t - starts[i]);
            const zoom = tr.zoom * fx.zoom;
            g.translate(fx.dx + tr.dx * OUTPUT.width, fx.dy + tr.dy * OUTPUT.height);
            if (tr.rotate) {
              g.translate(OUTPUT.width / 2, OUTPUT.height / 2);
              g.rotate((tr.rotate * Math.PI) / 180);
              g.translate(-OUTPUT.width / 2, -OUTPUT.height / 2);
            }
            if (c.flip) { g.translate(OUTPUT.width, 0); g.scale(-1, 1); }
            if (zoom !== 1) {
              g.translate(OUTPUT.width / 2, OUTPUT.height / 2);
              g.scale(zoom, zoom);
              g.translate(-OUTPUT.width / 2, -OUTPUT.height / 2);
            }
            if (isFit(c)) {
              // blurred copy behind (shrink then enlarge = blur on every browser), whole picture in front
              const tiny = blurCanvas ??= new OffscreenCanvas(Math.round(OUTPUT.width / 20), Math.round(OUTPUT.height / 20));
              const tg = tiny.getContext('2d')!;
              sample.draw(tg, r.sx, r.sy, r.sw, r.sh, 0, 0, tiny.width, tiny.height);
              g.filter = cssFilter(c.filter, c.filterAmount, 0, c.adjust);
              g.imageSmoothingQuality = 'high';
              g.drawImage(tiny, 0, 0, OUTPUT.width, OUTPUT.height);
              const box = containRect(m.width, m.height, OUTPUT.width, OUTPUT.height);
              g.filter = cssFilter(c.filter, c.filterAmount, tr.blurPx, c.adjust);
              sample.draw(g, box.x, box.y, box.w, box.h);
            } else {
              g.filter = cssFilter(c.filter, c.filterAmount, tr.blurPx, c.adjust);
              sample.draw(g, r.sx, r.sy, r.sw, r.sh, 0, 0, OUTPUT.width, OUTPUT.height);
            }
            prev = sample;
          }
          g.restore();
          drawEffectOverlay(g, c.effect, t, OUTPUT.width, OUTPUT.height);
          await drawLayers(g, layers, frame);
          if (tr.overlay) { g.globalAlpha = tr.alpha; g.fillStyle = tr.overlay; g.fillRect(0, 0, OUTPUT.width, OUTPUT.height); g.globalAlpha = 1; }
          drawTexts(g, p.texts, t, 1);
          await video.add(t, 1 / FPS);
          frame++;
          if (frame % 5 === 0) onProgress(frame / total, `מייצא… ${Math.round((frame / total) * 100)}%`);
        }
        (prev as VideoSample | null)?.close();
      } finally {
        input.dispose();
      }
    }
    video.close();
    onProgress(1, 'מסיים…');
    await output.finalize();
  } catch (e) {
    await output.cancel().catch(() => {});
    if (fh) await fh.writable.abort().catch(() => {});
    throw e;
  } finally {
    closeLayers(layers);
    layers = [];
  }

  const blob = fh ? await fh.handle.getFile() : new Blob([buffer!.buffer!], { type: 'video/mp4' });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  return new File([blob], `video-${stamp}.mp4`, { type: 'video/mp4' });
}

// ---------- picture-in-picture layers ----------
interface Layer {
  o: Overlay; w: number; h: number; f0: number; f1: number;
  img?: ImageBitmap;
  input?: ReturnType<typeof openInput>;
  gen?: AsyncGenerator<VideoSample | null>;
  cur?: VideoSample | null;
}
let layers: Layer[] = [];

/** Opens every layer once; video layers are read frame by frame next to the main video. */
async function openLayers(p: Project, total: number): Promise<Layer[]> {
  const out: Layer[] = [];
  for (const o of p.overlays ?? []) {
    const m = p.media[o.mediaId], f = getFile(o.mediaId);
    if (!m || !f) continue;
    const f0 = Math.max(0, Math.round(o.start * FPS));
    const f1 = Math.min(total, Math.round((o.start + (o.out - o.in)) * FPS));
    if (f1 <= f0) continue;
    if (m.kind === 'image') { out.push({ o, w: m.width, h: m.height, f0, f1, img: await createImageBitmap(f) }); continue; }
    const input = openInput(f);
    const track = await input.getPrimaryVideoTrack();
    if (!track) { input.dispose(); continue; }
    const first = await track.getFirstTimestamp();
    const times: number[] = [];
    for (let fr = f0; fr < f1; fr++) times.push(first + o.in + (fr / FPS - o.start));
    out.push({ o, w: m.width, h: m.height, f0, f1, input, gen: new VideoSampleSink(track).samplesAtTimestamps(times), cur: null });
  }
  return out;
}

async function drawLayers(g: OffscreenCanvasRenderingContext2D, ls: Layer[], frame: number) {
  for (const l of ls) {
    if (frame < l.f0 || frame >= l.f1) continue;
    const o = layerAt(l.o, frame / FPS - l.o.start);
    const rect = overlayRect(o, l.w, l.h, OUTPUT.width, OUTPUT.height);
    if (l.img) { if (isFancy(o)) drawLayer(g, l.img, rect, o, 1); else drawOverlay(g, (x, y, w, h) => g.drawImage(l.img!, x, y, w, h), rect, o.border, 1); continue; }
    const next = (await l.gen!.next()).value ?? null;
    if (next !== l.cur) { l.cur?.close(); l.cur = next; }
    const s = l.cur;
    if (s) { if (isFancy(o)) drawLayer(g, s, rect, o, 1); else drawOverlay(g, (x, y, w, h) => s.draw(g, x, y, w, h), rect, o.border, 1); }
  }
}

function closeLayers(ls: Layer[]) {
  for (const l of ls) { l.cur?.close(); l.img?.close(); void l.gen?.return(undefined); l.input?.dispose(); }
}

/** A node to send a source into so its voice effect is applied (or the destination itself when there is none). */
function fxBus(ctx: OfflineAudioContext, dest: AudioNode, fx: VoiceFx | undefined): AudioNode {
  if (!fx || fx === 'none') return dest;
  const bus = ctx.createGain();
  connectFx(ctx, bus, dest, fx);
  return bus;
}

/** True when this phone can encode a 4K (2x) H.264 video of the current shape. */
export async function canExport4K(fps: number): Promise<boolean> {
  if (typeof VideoEncoder === 'undefined') return false;
  try {
    const r = await VideoEncoder.isConfigSupported({ codec: 'avc1.640033', width: OUTPUT.width * 2, height: OUTPUT.height * 2, bitrate: 40_000_000, framerate: fps });
    return !!r.supported;
  } catch { return false; }
}
