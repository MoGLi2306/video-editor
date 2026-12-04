// Framing: which part of the source fills the frame, slow camera moves, and fitting the whole picture.
import { OUTPUT, clipLength, type Clip, type MotionId } from '../../project/types';
import { clipFrame } from '../../project/keys';

export interface Rect { sx: number; sy: number; sw: number; sh: number }

/** Source rectangle that fills the 9:16 output for a clip's frame settings. */
export function sourceRect(srcW: number, srcH: number, frame: Clip['frame']): Rect {
  const scale = Math.max(OUTPUT.width / srcW, OUTPUT.height / srcH) * Math.max(1, frame.zoom);
  const sw = OUTPUT.width / scale;
  const sh = OUTPUT.height / scale;
  return { sx: (srcW - sw) * frame.x, sy: (srcH - sh) * frame.y, sw, sh };
}

// ---------- motion (slow camera moves) ----------
export const MOTION_LIST: { id: MotionId; label: string }[] = [
  { id: 'none', label: 'ללא' }, { id: 'zoom-in', label: 'זום פנימה' }, { id: 'zoom-out', label: 'זום החוצה' },
  { id: 'pan-left', label: 'תנועה שמאלה' }, { id: 'pan-right', label: 'תנועה ימינה' }, { id: 'ken-burns', label: 'זום ותנועה' },
];

/** The clip's framing at progress u (0..1 of the clip), with its motion applied. */
export function frameAt(c: Clip, u: number): Clip['frame'] {
  const f = clipFrame(c, u * clipLength(c));
  const m = c.motion ?? 'none';
  if (m === 'none') return f;
  const s = c.motionStrength ?? 0.5;
  const e = u * u * (3 - 2 * u); // ease in-out
  const z = 1 + 0.35 * s;
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  switch (m) {
    case 'zoom-in': return { ...f, zoom: f.zoom * (1 + (z - 1) * e) };
    case 'zoom-out': return { ...f, zoom: f.zoom * (z - (z - 1) * e) };
    case 'pan-left': return { ...f, zoom: f.zoom * Math.max(1.12, z), x: clamp01(f.x + 0.4 * s - 0.8 * s * e) };
    case 'pan-right': return { ...f, zoom: f.zoom * Math.max(1.12, z), x: clamp01(f.x - 0.4 * s + 0.8 * s * e) };
    case 'ken-burns': return { zoom: f.zoom * (1 + (z - 1) * e), x: clamp01(f.x - 0.25 * s + 0.5 * s * e), y: clamp01(f.y + 0.15 * s - 0.3 * s * e) };
  }
  return f;
}

/** For "blurred background": where the whole (uncropped) picture goes inside the 9:16 frame. */
export function containRect(srcW: number, srcH: number, W: number, H: number) {
  const s = Math.min(W / srcW, H / srcH);
  return { x: (W - srcW * s) / 2, y: (H - srcH * s) / 2, w: srcW * s, h: srcH * s };
}
