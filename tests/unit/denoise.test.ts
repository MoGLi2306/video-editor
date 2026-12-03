// Run: node tests/unit/denoise.test.ts  (Node 24 strips the types)
// A "voice" (tone bursts) over steady hiss: the hiss between the words must drop a lot, the words must stay.
import { denoise } from '../../src/engine/denoise.ts';
const SR = 48000;
const x = new Float32Array(SR * 3);
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const speaking = (i: number) => (i / SR) % 1 < 0.5; // half a second of "voice", then half a second of pause
for (let i = 0; i < x.length; i++) {
  const voice = speaking(i) ? 0.4 * Math.sin((2 * Math.PI * 300 * i) / SR) + 0.2 * Math.sin((2 * Math.PI * 900 * i) / SR) : 0;
  x[i] = voice + 0.05 * rnd();
}
const y = denoise(x, 0.8);
const rms = (a: Float32Array, on: boolean) => {
  let s = 0, n = 0;
  for (let i = SR * 0.1; i < a.length - SR * 0.1; i++) {
    const inside = (i / SR) % 1;
    if (inside < 0.05 || (inside > 0.45 && inside < 0.55) || inside > 0.95) continue; // skip the edges of each word
    if (speaking(i) === on) { s += a[i] * a[i]; n++; }
  }
  return Math.sqrt(s / n);
};
const hissBefore = rms(x, false), hissAfter = rms(y, false);
const voiceBefore = rms(x, true), voiceAfter = rms(y, true);
const dropDb = 20 * Math.log10(hissBefore / hissAfter);
const keep = voiceAfter / voiceBefore;
console.log(`hiss between words: -${dropDb.toFixed(1)} dB, voice kept: ${(keep * 100).toFixed(0)}%`);
if (dropDb < 12 || keep < 0.85 || keep > 1.1 || y.length !== x.length) { console.error('denoise: FAIL'); process.exit(1); }
console.log('denoise: ok');
