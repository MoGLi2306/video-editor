// Real noise reduction on the phone (spectral gating), no library:
// 1. learn the noise: for every frequency, how loud it is in the quietest moments (wind, hum, hiss, AC)
// 2. for every short slice, keep each frequency only as much as it rises above that noise
// 3. smooth the result over time and frequency so voices stay natural (no "underwater" sound)
const N = 1024; // window (21ms at 48kHz)
const HOP = N / 4;

/** Returns a cleaned copy of a mono signal. strength 0..1 (how much of the noise to remove). */
export function denoise(x: Float32Array, strength = 0.8): Float32Array {
  const frames = Math.max(1, Math.ceil((x.length + N) / HOP));
  const win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const bins = N / 2 + 1;
  const pad = new Float32Array(x.length + 2 * N);
  pad.set(x, N);

  // pass 1: magnitude of every slice, and its loudness
  const mags: Float32Array[] = [];
  const loud = new Float32Array(frames);
  const re = new Float32Array(N), im = new Float32Array(N);
  for (let f = 0; f < frames; f++) {
    const at = f * HOP;
    for (let i = 0; i < N; i++) { re[i] = (pad[at + i] ?? 0) * win[i]; im[i] = 0; }
    fft(re, im, false);
    const m = new Float32Array(bins);
    let e = 0;
    for (let k = 0; k < bins; k++) { m[k] = Math.hypot(re[k], im[k]); e += m[k] * m[k]; }
    mags.push(m);
    loud[f] = e;
  }

  // the noise: average spectrum of the quietest 15% of slices (with some sound in them)
  const order = [...loud.keys()].filter((f) => loud[f] > 1e-12).sort((a, b) => loud[a] - loud[b]);
  const quiet = order.slice(0, Math.max(1, Math.round(order.length * 0.15)));
  const noise = new Float32Array(bins);
  for (const f of quiet) for (let k = 0; k < bins; k++) noise[k] += mags[f][k] / quiet.length;

  // pass 2: gains, smoothed, then rebuild with overlap-add
  const over = 1 + 1.5 * strength; // how far above the noise a frequency must be to stay
  const floor = 0.12 * (1 - strength) + 0.03; // never fully silent (sounds more natural)
  const out = new Float32Array(pad.length);
  const norm = new Float32Array(pad.length);
  let prev = new Float32Array(bins).fill(1);
  for (let f = 0; f < frames; f++) {
    const at = f * HOP;
    const m = mags[f];
    const g = new Float32Array(bins);
    for (let k = 0; k < bins; k++) {
      const snr = m[k] / (noise[k] * over + 1e-9);
      g[k] = Math.max(floor, Math.min(1, (snr * snr - 1) / (snr * snr))); // Wiener-like
    }
    // smooth across neighbouring frequencies, and over time (fast up, slower down)
    const s = new Float32Array(bins);
    for (let k = 0; k < bins; k++) s[k] = (g[Math.max(0, k - 1)] + 2 * g[k] + g[Math.min(bins - 1, k + 1)]) / 4;
    for (let k = 0; k < bins; k++) s[k] = s[k] > prev[k] ? s[k] : prev[k] * 0.6 + s[k] * 0.4;
    prev = s;

    for (let i = 0; i < N; i++) { re[i] = (pad[at + i] ?? 0) * win[i]; im[i] = 0; }
    fft(re, im, false);
    for (let k = 0; k < bins; k++) {
      re[k] *= s[k]; im[k] *= s[k];
      if (k > 0 && k < N / 2) { re[N - k] *= s[k]; im[N - k] *= s[k]; }
    }
    fft(re, im, true);
    for (let i = 0; i < N && at + i < out.length; i++) { out[at + i] += re[i] * win[i]; norm[at + i] += win[i] * win[i]; }
  }
  const y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) { const n = norm[i + N]; y[i] = n > 1e-6 ? out[i + N] / n : 0; }
  return y;
}

/** In-place radix-2 FFT (inverse divides by n). */
export function fft(re: Float32Array, im: Float32Array, inverse: boolean) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = ((inverse ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const ur = re[i + j], ui = im[i + j];
        const vr = re[i + j + len / 2] * cr - im[i + j + len / 2] * ci;
        const vi = re[i + j + len / 2] * ci + im[i + j + len / 2] * cr;
        re[i + j] = ur + vr; im[i + j] = ui + vi;
        re[i + j + len / 2] = ur - vr; im[i + j + len / 2] = ui - vi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

/** Decodes the sound of a file between two times (mono, 48kHz), removes the noise and returns a WAV. */
export async function cleanSound(file: Blob, from: number, to: number, strength: number): Promise<Blob> {
  const { openInput } = await import('./input');
  const { AudioBufferSink } = await import('mediabunny');
  const { toWav } = await import('./wav');
  const SR = 48000;
  const ctx = new OfflineAudioContext(1, Math.max(1, Math.ceil((to - from) * SR)), SR);
  const input = openInput(file);
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw new Error('אין קול בקובץ');
    for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(from, to)) {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);
      const offset = Math.max(0, from - timestamp);
      src.start(Math.max(0, timestamp - from), offset);
    }
  } finally {
    input.dispose();
  }
  const mixed = await ctx.startRendering();
  const clean = denoise(mixed.getChannelData(0), strength);
  mixed.getChannelData(0).set(clean);
  return toWav(mixed);
}
