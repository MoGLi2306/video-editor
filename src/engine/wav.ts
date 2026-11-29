// Encodes an AudioBuffer as a 16-bit PCM WAV (mono mixdown), small enough to send for speech recognition.
export function toWav(buf: AudioBuffer, from = 0, to = buf.duration): Blob {
  const rate = buf.sampleRate;
  const a = Math.max(0, Math.floor(from * rate));
  const b = Math.min(buf.length, Math.ceil(to * rate));
  const n = Math.max(0, b - a);
  const out = new DataView(new ArrayBuffer(44 + n * 2));
  const w = (o: number, s: string) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); out.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, rate, true); out.setUint32(28, rate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true);
  w(36, 'data'); out.setUint32(40, n * 2, true);
  const chans = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (const c of chans) s += c[a + i];
    s = Math.max(-1, Math.min(1, s / chans.length));
    out.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([out.buffer], { type: 'audio/wav' });
}

/** Loudness per 20ms frame (RMS, 0..1), used to snap caption times to where speech actually starts. */
export function energy(buf: AudioBuffer, frameSec = 0.02): Float32Array {
  const step = Math.max(1, Math.round(buf.sampleRate * frameSec));
  const d = buf.getChannelData(0);
  const out = new Float32Array(Math.ceil(d.length / step));
  for (let f = 0; f < out.length; f++) {
    let s = 0;
    const end = Math.min(d.length, (f + 1) * step);
    for (let i = f * step; i < end; i++) s += d[i] * d[i];
    out[f] = Math.sqrt(s / Math.max(1, end - f * step));
  }
  return out;
}
