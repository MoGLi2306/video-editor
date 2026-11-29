// Reads clip facts: codec, bit depth, resolution, frame rate, colour and audio.
import { openInput } from './input';

export interface ProbeInfo {
  container: string;
  duration: number;
  videoCodec: string | null;
  codecString: string | null;
  bitDepth: '8-bit' | '10-bit' | 'unknown';
  codedWidth: number;
  codedHeight: number;
  displayWidth: number;
  displayHeight: number;
  rotation: number;
  fps: number | null;
  fpsConstant: boolean | null;
  hdr: boolean;
  colorSpace: string;
  canDecode: boolean;
  audioCodec: string | null;
  audioChannels: number | null;
  audioSampleRate: number | null;
}


function bitDepthFromCodec(codec: string | null): ProbeInfo['bitDepth'] {
  if (!codec) return 'unknown';
  // HEVC: hvc1.<profile>... profile 2 = Main 10. AVC: avc1.6e/7a = High 10 / High 4:2:2.
  const hevc = codec.match(/^(?:hvc1|hev1)\.[A-C]?(\d+)/i);
  if (hevc) return hevc[1] === '2' ? '10-bit' : hevc[1] === '1' ? '8-bit' : 'unknown';
  const avc = codec.match(/^avc[13]\.([0-9a-f]{2})/i);
  if (avc) return ['6e', '7a', 'f4'].includes(avc[1].toLowerCase()) ? '10-bit' : '8-bit';
  return 'unknown';
}

export async function probe(file: Blob): Promise<ProbeInfo> {
  const input = openInput(file);
  try {
    const format = await input.getFormat();
    const duration = await input.computeDuration();
    const v = await input.getPrimaryVideoTrack();
    const a = await input.getPrimaryAudioTrack();
    if (!v) throw new Error('לא נמצא ערוץ וידאו בקובץ');
    const codecString = await v.getCodecParameterString();
    const cs = await v.getColorSpace();
    let fps: number | null = null;
    let fpsConstant: boolean | null = null;
    try {
      const m = await v.computeFrameRateMetrics();
      fps = m.underlyingFrameRate ?? m.bestGuessFrameRate;
      fpsConstant = m.frameRateIsConstant;
    } catch { /* optional */ }
    return {
      container: format.name,
      duration,
      videoCodec: await v.getCodec(),
      codecString,
      bitDepth: bitDepthFromCodec(codecString),
      codedWidth: await v.getCodedWidth(),
      codedHeight: await v.getCodedHeight(),
      displayWidth: await v.getDisplayWidth(),
      displayHeight: await v.getDisplayHeight(),
      rotation: await v.getRotation(),
      fps,
      fpsConstant,
      hdr: await v.hasHighDynamicRange(),
      colorSpace: [cs.primaries, cs.transfer, cs.matrix, cs.fullRange ? 'full' : 'limited'].map((x) => x ?? '?').join('/'),
      canDecode: await v.canDecode(),
      audioCodec: a ? await a.getCodec() : null,
      audioChannels: a ? await a.getNumberOfChannels() : null,
      audioSampleRate: a ? await a.getSampleRate() : null,
    };
  } finally {
    input.dispose();
  }
}

