// Audio waveform strip for a clip or audio item on the timeline (shows where people talk).
import { useEffect, useRef, useState } from 'preact/hooks';
import type { MediaRef } from '../../../project/types';
import { waveform, beats, WAVE_STEP, libraryVersion } from '../../../engine/library';

export function Wave({ media, from, to, rate, pps, height, color }: {
  media: MediaRef | undefined; from: number; to: number; rate: number; pps: number; height: number; color: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [peaks, setPeaks] = useState<Float32Array | null>(null);
  useEffect(() => { if (media?.hasAudio) void waveform(media).then(setPeaks); }, [media?.id, libraryVersion.value]);
  const width = Math.max(1, Math.round(((to - from) / rate) * pps));
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !peaks || !peaks.length) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.min(8000, width * dpr); cv.height = height * dpr;
    const g = cv.getContext('2d')!;
    g.clearRect(0, 0, cv.width, cv.height);
    g.fillStyle = color;
    const bars = cv.width / (2 * dpr);
    for (let i = 0; i < bars; i++) {
      const t = from + ((i / bars) * (to - from));
      const v = peaks[Math.min(peaks.length - 1, Math.floor(t / WAVE_STEP))] ?? 0;
      const h = Math.max(1, v * cv.height);
      g.fillRect(i * 2 * dpr, cv.height - h, dpr * 1.2, h);
    }
  }, [peaks, from, to, width, height, color]);
  if (!media?.hasAudio || !peaks?.length) return null;
  return <canvas ref={ref} class="wave" style={{ width: `${width}px`, height: `${height}px` }} aria-hidden="true" />;
}

/** Small beat marks on a music item (only once its beats are known). */
export function BeatTicks({ media, from, len, pps }: { media: MediaRef | undefined; from: number; len: number; pps: number }) {
  const [marks, setMarks] = useState<number[]>([]);
  useEffect(() => { if (media?.kind === 'audio') void beats(media).then((b) => setMarks(b.beats)); }, [media?.id, libraryVersion.value]);
  const shown = marks.filter((t) => t >= from && t <= from + len);
  if (!shown.length || pps < 20) return null;
  return <>{shown.map((t) => <i key={t} class="beat-tick" style={{ left: `${(t - from) * pps}px` }} />)}</>;
}
