// Sound effects made on the device from simple waves and noise: no recordings, no copyright questions.
import { toWav } from './wav';

export type SfxId = 'whoosh' | 'pop' | 'ding' | 'boom' | 'click' | 'rise';
export const SFX_LIST: { id: SfxId; label: string; seconds: number }[] = [
  { id: 'whoosh', label: 'ווש', seconds: 0.7 }, { id: 'pop', label: 'פופ', seconds: 0.25 },
  { id: 'ding', label: 'דינג', seconds: 1.4 }, { id: 'boom', label: 'בום', seconds: 1.2 },
  { id: 'click', label: 'קליק', seconds: 0.08 }, { id: 'rise', label: 'עלייה', seconds: 1.6 },
];

function noiseBuffer(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.round(ctx.sampleRate * seconds), ctx.sampleRate);
  const d = buf.getChannelData(0);
  let s = 987654;
  for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = (s / 2147483647) * 2 - 1; }
  return buf;
}

export async function makeSfx(id: SfxId): Promise<Blob> {
  const spec = SFX_LIST.find((x) => x.id === id)!;
  const ctx = new OfflineAudioContext(1, Math.round(48000 * spec.seconds), 48000);
  const out = ctx.createGain();
  out.connect(ctx.destination);
  const T = spec.seconds;
  if (id === 'whoosh' || id === 'rise') {
    const n = ctx.createBufferSource(); n.buffer = noiseBuffer(ctx, T);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(id === 'rise' ? 200 : 2500, 0);
    bp.frequency.exponentialRampToValueAtTime(id === 'rise' ? 6000 : 300, T);
    out.gain.setValueAtTime(0.0001, 0);
    out.gain.exponentialRampToValueAtTime(id === 'rise' ? 0.9 : 1, id === 'rise' ? T * 0.9 : T * 0.35);
    out.gain.exponentialRampToValueAtTime(0.0001, T);
    n.connect(bp).connect(out); n.start(0);
  } else if (id === 'pop' || id === 'click') {
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(id === 'pop' ? 900 : 2200, 0);
    o.frequency.exponentialRampToValueAtTime(id === 'pop' ? 180 : 900, T);
    out.gain.setValueAtTime(0.9, 0);
    out.gain.exponentialRampToValueAtTime(0.0001, T);
    o.connect(out); o.start(0); o.stop(T);
  } else if (id === 'ding') {
    for (const [f, a] of [[1320, 0.5], [2640, 0.25], [3960, 0.12]] as const) {
      const o = ctx.createOscillator(); o.frequency.value = f;
      const g = ctx.createGain(); g.gain.setValueAtTime(a, 0); g.gain.exponentialRampToValueAtTime(0.0001, T);
      o.connect(g).connect(out); o.start(0); o.stop(T);
    }
  } else if (id === 'boom') {
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(120, 0); o.frequency.exponentialRampToValueAtTime(35, T);
    const g = ctx.createGain(); g.gain.setValueAtTime(1, 0); g.gain.exponentialRampToValueAtTime(0.0001, T);
    o.connect(g).connect(out); o.start(0); o.stop(T);
    const n = ctx.createBufferSource(); n.buffer = noiseBuffer(ctx, 0.3);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.6, 0); ng.gain.exponentialRampToValueAtTime(0.0001, 0.3);
    n.connect(lp).connect(ng).connect(out); n.start(0);
  }
  return toWav(await ctx.startRendering());
}
