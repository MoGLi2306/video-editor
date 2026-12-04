// Clip effects: camera shake and punch (movement), and overlays drawn on top (VHS, grain, light leak...).
import type { EffectId } from '../../project/types';

export const EFFECT_LIST: { id: EffectId; label: string }[] = [
  { id: 'none', label: 'ללא' }, { id: 'shake', label: 'רעידה' }, { id: 'punch', label: 'זום-פאנץ׳' },
  { id: 'vhs', label: 'VHS' }, { id: 'vignette', label: 'וינייט' }, { id: 'blur-bg', label: 'רקע מטושטש' },
  { id: 'glitch', label: 'גליץ׳' }, { id: 'grain', label: 'גרעיניות' }, { id: 'leak', label: 'דליפת אור' },
  { id: 'pulse', label: 'פעימה' }, { id: 'flicker', label: 'הבהוב' }, { id: 'cinema', label: 'קולנוע' },
];

/** Deterministic noise in -1..1 (same in preview and export). */
export const noise = (x: number) => { const s = Math.sin(x * 127.1 + 311.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };

/** Movement an effect adds at clip-local time (output pixels at 1080 width, zoom factor). */
export function effectMotion(effect: EffectId | undefined, local: number): { dx: number; dy: number; zoom: number } {
  if (effect === 'shake') {
    const f = Math.floor(local * 30);
    return { dx: noise(f) * 14, dy: noise(f + 99) * 14, zoom: 1.04 };
  }
  if (effect === 'pulse') return { dx: 0, dy: 0, zoom: 1.03 + 0.03 * Math.sin(local * Math.PI * 4) };
  if (effect === 'glitch') {
    const f = Math.floor(local * 30);
    const on = noise(Math.floor(local * 6)) > 0.55; // short bursts
    return { dx: on ? noise(f) * 40 : 0, dy: 0, zoom: 1.02 };
  }
  if (effect === 'punch') {
    const k = Math.max(0, 1 - local / 0.35);
    return { dx: 0, dy: 0, zoom: 1 + 0.18 * k * k };
  }
  return { dx: 0, dy: 0, zoom: 1 };
}

export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Overlay effects drawn on top of the picture (canvas of size W×H). */
export function drawEffectOverlay(g: Ctx2D, effect: EffectId | undefined, t: number, W: number, H: number) {
  const f = Math.floor(t * 30);
  if (effect === 'cinema') {
    // wide-screen black bars
    const bar = H * 0.11;
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, bar);
    g.fillRect(0, H - bar, W, bar);
  } else if (effect === 'flicker') {
    g.save();
    g.globalAlpha = 0.18 * Math.max(0, noise(f));
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, H);
    g.restore();
  } else if (effect === 'grain') {
    g.save();
    const n = 700, s = Math.max(1, W / 540);
    for (let i = 0; i < n; i++) {
      g.globalAlpha = 0.1 + 0.1 * Math.abs(noise(f * 31 + i * 3));
      g.fillStyle = noise(f + i) > 0 ? '#ffffff' : '#000000';
      g.fillRect(((noise(f * 7 + i) + 1) / 2) * W, ((noise(f * 13 + i * 5) + 1) / 2) * H, s, s);
    }
    g.restore();
  } else if (effect === 'leak') {
    // a warm glow drifting slowly across the picture
    g.save();
    g.globalCompositeOperation = 'screen';
    const x = W * (0.2 + 0.6 * (0.5 + 0.5 * Math.sin(t * 0.7)));
    const r = g.createRadialGradient(x, H * 0.25, 0, x, H * 0.25, Math.max(W, H) * 0.6);
    r.addColorStop(0, 'rgba(255,140,60,0.55)');
    r.addColorStop(0.5, 'rgba(255,60,120,0.18)');
    r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, W, H);
    g.restore();
  } else if (effect === 'glitch') {
    if (noise(Math.floor(t * 6)) <= 0.55) return; // only in short bursts, like the movement
    g.save();
    for (let i = 0; i < 6; i++) {
      g.globalAlpha = 0.35;
      g.fillStyle = i % 2 ? '#22e3ff' : '#ff2d7a';
      g.fillRect(0, ((noise(f * 3 + i) + 1) / 2) * H, W, H * (0.01 + 0.03 * Math.abs(noise(f + i * 9))));
    }
    g.restore();
  } else if (effect === 'vignette') {
    const r = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.72);
    r.addColorStop(0, 'rgba(0,0,0,0)');
    r.addColorStop(1, 'rgba(0,0,0,0.6)');
    g.fillStyle = r;
    g.fillRect(0, 0, W, H);
  } else if (effect === 'vhs') {
    g.save();
    g.globalAlpha = 0.14;
    g.fillStyle = '#000';
    const step = Math.max(2, Math.round(H / 480));
    for (let y = 0; y < H; y += step * 2) g.fillRect(0, y, W, step);
    const f = Math.floor(t * 30);
    g.globalAlpha = 0.08;
    g.fillStyle = '#ff2d7a';
    g.fillRect(0, ((noise(f) + 1) / 2) * H, W, H * 0.04);
    g.globalAlpha = 0.12;
    g.fillStyle = '#ffffff';
    for (let i = 0; i < 40; i++) g.fillRect(((noise(f * 7 + i) + 1) / 2) * W, ((noise(f * 13 + i) + 1) / 2) * H, W / 400 + 1, H / 900 + 1);
    g.restore();
  }
}
