// Beat detection from the loudness curve: onset strength → best tempo and phase (comb search) → beat grid.
// Works on the 50ms peaks the timeline already computes (no extra decoding). Tempos are searched in
// half-BPM steps with fractional positions, so a tempo that doesn't fit the 50ms grid doesn't drift.
export interface Beats { bpm: number; beats: number[] }

export function detectBeats(peaks: Float32Array, step: number): Beats {
  const n = peaks.length;
  if (n < 40) return { bpm: 0, beats: [] };
  const onset = new Float32Array(n);
  for (let i = 1; i < n; i++) onset[i] = Math.max(0, peaks[i] - peaks[i - 1]);
  // value near a fractional position, tolerant to half a step of jitter
  const at = (x: number) => {
    const i = Math.round(x);
    if (i < 0 || i >= n) return 0;
    return Math.max(onset[i], 0.5 * (onset[i - 1] ?? 0), 0.5 * (onset[i + 1] ?? 0));
  };
  /** Best phase and its average onset per beat, for a period in samples. */
  const comb = (period: number) => {
    let out = { score: -1, period, phase: 0 };
    for (let phase = 0; phase < period; phase += 0.25) {
      let s = 0, k = 0;
      for (let x = phase; x < n; x += period) { s += at(x); k++; }
      const score = s / Math.max(1, k); // average, so fewer or more beats don't win by count
      if (score > out.score) out = { score, period, phase };
    }
    return out;
  };
  let best = { score: -1, period: 0, phase: 0 };
  for (let bpm = 60; bpm <= 180; bpm += 0.5) {
    const c = comb(60 / bpm / step);
    const weighted = c.score * (bpm >= 90 && bpm <= 140 ? 1.08 : 1); // most music sits here
    if (weighted > best.score) best = { ...c, score: weighted };
  }
  if (best.score <= 0) return { bpm: 0, beats: [] };
  // half-tempo trap: if twice the tempo explains the hits almost as well, the real beat is the faster one
  const doubleBpm = 120 / (best.period * step);
  if (doubleBpm <= 190) {
    const d = comb(best.period / 2);
    if (d.score >= best.score * 0.75) best = d;
  }
  const beats: number[] = [];
  for (let x = best.phase; x < n; x += best.period) beats.push(x * step);
  return { bpm: Math.round((60 / (best.period * step)) * 10) / 10, beats };
}
