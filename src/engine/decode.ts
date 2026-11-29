import { VideoSampleSink } from 'mediabunny';
import { openInput } from './input';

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

