// Reverse a part of a video on the phone: decode a short piece from the end, write its frames backwards,
// then the piece before it, and so on. Only one short piece is kept in memory at a time.
// The sound is reversed too. The result is a new MP4 (H.264 + AAC).
import { Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource, VideoSampleSink, AudioBufferSink, QUALITY_HIGH } from 'mediabunny';
import { openInput } from './input';
import { prepareAac } from './export';

const PIECE = 10; // frames kept in memory at once
const MAX_SIDE = 1920; // a 4K clip is reversed at 1080p (memory on the phone)

export async function reverseVideo(file: Blob, from: number, to: number, onProgress: (p: number) => void, signal: AbortSignal): Promise<File> {
  const input = openInput(file);
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('אין וידאו בקליפ');
    const first = await track.getFirstTimestamp();
    const stats = await track.computePacketStats(120).catch(() => null);
    const fps = Math.min(60, Math.max(15, Math.round(stats?.averagePacketRate ?? 30)));
    const k = Math.min(1, MAX_SIDE / Math.max(track.displayWidth, track.displayHeight));
    const W = Math.round((track.displayWidth * k) / 2) * 2, H = Math.round((track.displayHeight * k) / 2) * 2;

    await prepareAac();
    const target = new BufferTarget();
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
    const canvas = new OffscreenCanvas(W, H);
    const g = canvas.getContext('2d')!;
    const video = new CanvasSource(canvas, { codec: 'avc', quality: QUALITY_HIGH, keyFrameInterval: 1 });
    output.addVideoTrack(video, { frameRate: fps });
    const aTrack = await input.getPrimaryAudioTrack();
    const audio = aTrack ? new AudioBufferSource({ codec: 'aac', quality: QUALITY_HIGH }) : null;
    if (audio) output.addAudioTrack(audio);
    await output.start();

    try {
      if (audio && aTrack) {
        await audio.add(await reversedSound(aTrack, from, to, signal));
        audio.close();
      }
      const total = Math.max(1, Math.round((to - from) * fps));
      const sink = new VideoSampleSink(track);
      let written = 0;
      for (let end = total; end > 0; end -= PIECE) {
        const start = Math.max(0, end - PIECE);
        const times: number[] = [];
        for (let f = start; f < end; f++) times.push(first + from + f / fps);
        const frames: ImageBitmap[] = [];
        for await (const s of sink.samplesAtTimestamps(times)) {
          if (signal.aborted) throw new DOMException('canceled', 'AbortError');
          if (s) { s.draw(g, 0, 0, W, H); s.close(); }
          frames.push(await createImageBitmap(canvas));
        }
        for (let i = frames.length - 1; i >= 0; i--) {
          g.drawImage(frames[i], 0, 0);
          frames[i].close();
          await video.add(written / fps, 1 / fps);
          written++;
        }
        onProgress(written / total);
      }
      video.close();
      await output.finalize();
    } catch (e) {
      await output.cancel().catch(() => {});
      throw e;
    }
    return new File([target.buffer!], 'reversed.mp4', { type: 'video/mp4' });
  } finally {
    input.dispose();
  }
}

async function reversedSound(track: NonNullable<Awaited<ReturnType<ReturnType<typeof openInput>['getPrimaryAudioTrack']>>>, from: number, to: number, signal: AbortSignal): Promise<AudioBuffer> {
  const sr = track.sampleRate, ch = Math.min(2, track.numberOfChannels);
  const len = Math.max(1, Math.round((to - from) * sr));
  const out = new AudioBuffer({ length: len, numberOfChannels: ch, sampleRate: sr });
  const first = await track.getFirstTimestamp();
  for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(first + from, first + to)) {
    if (signal.aborted) throw new DOMException('canceled', 'AbortError');
    const at = Math.round((timestamp - first - from) * sr);
    for (let c = 0; c < ch; c++) {
      const src = buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1));
      const dst = out.getChannelData(c);
      for (let i = 0; i < src.length; i++) {
        const j = at + i;
        if (j >= 0 && j < len) dst[len - 1 - j] = src[i];
      }
    }
  }
  return out;
}
