// Voice effects as small Web Audio chains, shared by the live preview and the export.
// "clean" is the useful one for travel vlogs: cuts wind rumble, evens the level and brings the voice forward.
import type { VoiceFx } from '../project/types';
export type { VoiceFx };

export const VOICE_FX: { id: VoiceFx; label: string }[] = [
  { id: 'none', label: 'רגיל' }, { id: 'clean', label: 'קול נקי' }, { id: 'radio', label: 'רדיו' },
  { id: 'echo', label: 'הד' }, { id: 'hall', label: 'אולם' },
];

/** A short room sound made from decaying noise (no recorded files needed). */
function impulse(ctx: BaseAudioContext, seconds: number, decay: number): AudioBuffer {
  const len = Math.round(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let seed = 12345 + ch * 777;
    for (let i = 0; i < len; i++) {
      seed = (seed * 16807) % 2147483647;
      d[i] = ((seed / 2147483647) * 2 - 1) * Math.pow(1 - i / len, decay);
    }
  }
  return buf;
}

/** Connects source → effect → destination. Returns nothing to manage: the nodes live as long as the graph. */
export function connectFx(ctx: BaseAudioContext, source: AudioNode, dest: AudioNode, fx: VoiceFx | undefined) {
  if (!fx || fx === 'none') { source.connect(dest); return; }
  if (fx === 'clean') {
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 110; hp.Q.value = 0.7;
    const presence = ctx.createBiquadFilter(); presence.type = 'peaking'; presence.frequency.value = 3000; presence.gain.value = 4; presence.Q.value = 0.8;
    const air = ctx.createBiquadFilter(); air.type = 'highshelf'; air.frequency.value = 9000; air.gain.value = -3; // less hiss
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -26; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2; comp.knee.value = 8;
    const makeup = ctx.createGain(); makeup.gain.value = 1.6;
    source.connect(hp).connect(presence).connect(air).connect(comp).connect(makeup).connect(dest);
    return;
  }
  if (fx === 'radio') {
    const lo = ctx.createBiquadFilter(); lo.type = 'highpass'; lo.frequency.value = 400;
    const hi = ctx.createBiquadFilter(); hi.type = 'lowpass'; hi.frequency.value = 3200;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) { const x = (i / 511.5) - 1; curve[i] = Math.tanh(2.2 * x); }
    shaper.curve = curve;
    source.connect(lo).connect(hi).connect(shaper).connect(dest);
    return;
  }
  // echo and hall: the dry voice plus a delayed or reverberant copy
  source.connect(dest);
  if (fx === 'echo') {
    const delay = ctx.createDelay(1); delay.delayTime.value = 0.26;
    const fb = ctx.createGain(); fb.gain.value = 0.35;
    const wet = ctx.createGain(); wet.gain.value = 0.45;
    source.connect(delay); delay.connect(fb).connect(delay); delay.connect(wet).connect(dest);
  } else {
    const conv = ctx.createConvolver(); conv.buffer = impulse(ctx, 2.2, 3);
    const wet = ctx.createGain(); wet.gain.value = 0.4;
    source.connect(conv).connect(wet).connect(dest);
  }
}
