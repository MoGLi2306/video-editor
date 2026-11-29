// Renders the whole edit plan to an MP4 (H.264 + AAC, 1080x1920, 30fps), frame by frame.
// Video is decoded clip by clip in streaming order; audio is mixed offline and encoded once.
import {
  Output, Mp4OutputFormat, StreamTarget, BufferTarget, CanvasSource, AudioBufferSource, VideoSampleSink, AudioBufferSink,
  QUALITY_HIGH, type StreamTargetChunk, type VideoSample,
} from 'mediabunny';
import { OUTPUT, clipLength, layout, type Project } from '../project/types';
import { openInput } from './input';
import { getFile } from './library';
import { cssFilter, cutsOf, drawTexts, sourceRect, transitionAt } from './look';
import { opfsWritable } from './storage';
import { prepareAac } from './export';

export interface RenderOptions { withMusic: boolean; onProgress: (p: number, label: string) => void; signal: AbortSignal }
const SR = 48000;
const FADE = 0.03; // 30ms fade at every cut

export interface MixOptions { withMusic: boolean; signal: AbortSignal; sampleRate?: number; channels?: number }

/** Mixes clip sound, voiceover and (optionally) music into one AudioBuffer covering the whole timeline. */
export async function mixAudio(p: Project, { withMusic, signal, sampleRate = SR, channels = 2 }: MixOptions): Promise<AudioBuffer> {
  const { starts, duration } = layout(p);
  const ctx = new OfflineAudioContext(channels, Math.max(1, Math.ceil(duration * sampleRate)), sampleRate);
  const place = async (mediaId: string, from: number, to: number, at: number, rate: number, gain: number) => {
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
        src.connect(g).connect(ctx.destination);
        src.start(when, offset, len);
      }
    } finally {
      input.dispose();
    }
  };
  for (let i = 0; i < p.clips.length; i++) {
    const c = p.clips[i];
    if (c.muted || !p.media[c.mediaId]?.hasAudio) continue;
    await place(c.mediaId, c.in, c.out, starts[i], c.speed, c.volume);
  }
  for (const a of p.audio) {
    if (a.kind === 'music' && !withMusic) continue;
    await place(a.mediaId, a.in, a.out, a.start, 1, a.volume);
  }
  const out = await ctx.startRendering();
  applyCutFades(out, starts.slice(1));
  return out;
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

  await prepareAac();
  const fh = await opfsWritable('export.mp4');
  const buffer = fh ? null : new BufferTarget();
  const target = fh ? new StreamTarget(fh.writable as unknown as WritableStream<StreamTargetChunk>, { chunked: true }) : buffer!;
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: fh ? false : 'in-memory' }), target });

  const canvas = new OffscreenCanvas(OUTPUT.width, OUTPUT.height);
  const g = canvas.getContext('2d')!;
  const video = new CanvasSource(canvas, { codec: 'avc', quality: QUALITY_HIGH, keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: OUTPUT.fps });
  const audio = new AudioBufferSource({ codec: 'aac', quality: QUALITY_HIGH });
  output.addAudioTrack(audio);
  await output.start();

  try {
    onProgress(0, 'מכין את השמע…');
    const mixed = await mixAudio(p, { withMusic: opts.withMusic, signal });
    await audio.add(mixed);
    audio.close();

    const cuts = cutsOf(p.clips, starts);
    const total = Math.round(duration * OUTPUT.fps);
    let frame = 0;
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
        const end = Math.round((starts[i] + clipLength(c)) * OUTPUT.fps);
        const times: number[] = [];
        for (let fr = frame; fr < end; fr++) times.push(first + c.in + (fr / OUTPUT.fps - starts[i]) * c.speed);
        const r = sourceRect(m.width, m.height, c.frame);
        // In slow motion the same source frame can come back twice, so close a frame only when a new one arrives.
        let prev: VideoSample | null = null;
        for await (const sample of sink.samplesAtTimestamps(times)) {
          if (prev && sample !== prev) { prev.close(); prev = null; }
          if (signal.aborted) throw new DOMException('canceled', 'AbortError');
          const t = frame / OUTPUT.fps;
          const tr = transitionAt(t, cuts);
          g.save();
          g.fillStyle = '#000';
          g.fillRect(0, 0, OUTPUT.width, OUTPUT.height);
          if (sample) {
            g.filter = cssFilter(c.filter, c.filterAmount, tr.blurPx);
            if (tr.zoom !== 1) {
              g.translate(OUTPUT.width / 2, OUTPUT.height / 2);
              g.scale(tr.zoom, tr.zoom);
              g.translate(-OUTPUT.width / 2, -OUTPUT.height / 2);
            }
            sample.draw(g, r.sx, r.sy, r.sw, r.sh, 0, 0, OUTPUT.width, OUTPUT.height);
            prev = sample;
          }
          g.restore();
          if (tr.overlay) { g.globalAlpha = tr.alpha; g.fillStyle = tr.overlay; g.fillRect(0, 0, OUTPUT.width, OUTPUT.height); g.globalAlpha = 1; }
          drawTexts(g, p.texts, t, 1);
          await video.add(t, 1 / OUTPUT.fps);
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
  }

  const blob = fh ? await fh.handle.getFile() : new Blob([buffer!.buffer!], { type: 'video/mp4' });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  return new File([blob], `video-${stamp}.mp4`, { type: 'video/mp4' });
}
