// Run: node tests/unit/ramp.test.ts  (Node 24 strips the types)
import { clipLength, sourceAt, localAt, rateAt, type Clip } from '../../src/project/types.ts';
const base: Clip = { id: 'a', mediaId: 'm', in: 2, out: 12, speed: 1, volume: 1, muted: false, frame: { x: 0.5, y: 0.5, zoom: 1 }, filter: 'none', filterAmount: 1, transition: 'none' };
let fail = 0;
for (const ramp of ['none', 'montage', 'hero', 'bullet', 'flash-in'] as const) {
  const c = { ...base, ramp };
  const len = clipLength(c);
  let worst = 0;
  for (let i = 0; i <= 100; i++) {
    const local = (len * i) / 100;
    const back = localAt(c, sourceAt(c, local));
    worst = Math.max(worst, Math.abs(back - local));
  }
  const endsOk = Math.abs(sourceAt(c, 0) - c.in) < 1e-6 && Math.abs(sourceAt(c, len) - c.out) < 1e-3;
  const ok = worst < 0.02 && endsOk && rateAt(c, len / 2) > 0;
  if (!ok) fail++;
  console.log(`${ramp.padEnd(9)} length ${len.toFixed(2)}s  round-trip error ${worst.toFixed(4)}s  ${ok ? 'OK' : 'FAIL'}`);
}
process.exit(fail ? 1 : 0);
