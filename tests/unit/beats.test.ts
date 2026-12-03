// Run: node tests/unit/beats.test.ts
import { detectBeats } from '../../src/engine/beats.ts';
let fail = 0;
for (const bpm of [80, 100, 120, 128, 150, 97]) {
  const step = 0.05, dur = 30, n = Math.round(dur / step);
  const peaks = new Float32Array(n);
  const period = 60 / bpm, offset = 0.37;
  for (let i = 0; i < n; i++) {
    const t = i * step;
    const ph = ((t - offset) % period + period) % period;
    peaks[i] = 0.2 + 0.8 * Math.exp(-ph / 0.08) + 0.05 * Math.sin(i * 1.7); // a hit, then decay, plus noise
  }
  const r = detectBeats(peaks, step);
  const bpmOk = Math.abs(r.bpm - bpm) <= Math.max(3, bpm * 0.04);
  const errs = r.beats.map((b) => { const e = ((b - offset) % period + period) % period; return Math.min(e, period - e); });
  const phaseErr = Math.max(...errs); // worst beat over the whole 30s, so drift shows up
  const ok = bpmOk && phaseErr <= 0.06;
  if (!ok) fail++;
  console.log(`${bpm} BPM → detected ${r.bpm}, ${r.beats.length} beats, phase error ${phaseErr.toFixed(3)}s ${ok ? 'OK' : 'FAIL'}`);
}
process.exit(fail ? 1 : 0);
