// Layer looks that need per-pixel work: mask shape, soft edge, opacity, blend mode and chroma key (green screen).
// The preview and the export both draw a layer through drawLayer(), so they look the same.
import type { MaskId, BlendId, Overlay } from '../project/types';
export type { MaskId, BlendId };

export const MASKS: { id: MaskId; label: string }[] = [
  { id: 'none', label: 'ללא' }, { id: 'circle', label: 'עיגול' }, { id: 'heart', label: 'לב' }, { id: 'star', label: 'כוכב' },
  { id: 'rect', label: 'מלבן רך' }, { id: 'fade-top', label: 'דהייה למעלה' }, { id: 'fade-bottom', label: 'דהייה למטה' },
];
export const BLENDS: { id: BlendId; label: string }[] = [
  { id: 'normal', label: 'רגיל' }, { id: 'screen', label: 'הבהרה' }, { id: 'multiply', label: 'הכהיה' }, { id: 'overlay', label: 'שכבת על' },
  { id: 'lighten', label: 'בהיר' }, { id: 'darken', label: 'כהה' }, { id: 'difference', label: 'הפרש' }, { id: 'color-dodge', label: 'זוהר' },
];
export const KEY_COLORS = [{ c: '#00d000', label: 'ירוק' }, { c: '#0050ff', label: 'כחול' }, { c: '#000000', label: 'שחור' }, { c: '#ffffff', label: 'לבן' }];

/** True when the layer needs the per-pixel path (anything beyond size, place, corners and border). */
export const isFancy = (o: Overlay) => !!o.cutout || (o.mask && o.mask !== 'none') || (o.blend && o.blend !== 'normal') || !!o.key || (o.opacity ?? 1) < 1;

// person cut-out: the vision model is big, so it is loaded only when a layer asks for it
let personCut: ((t: OffscreenCanvasRenderingContext2D, c: OffscreenCanvas, w: number, h: number) => void) | null = null;
let cutLoading: Promise<void> | null = null;
/** Loads the cut-out model (once). Resolves when layers can be cut out. */
export function enableCutout(): Promise<void> {
  return (cutLoading ??= import('./vision').then(async (v) => { await v.loadCutout(); personCut = v.cutOutPerson; }).catch((e) => { cutLoading = null; throw e; }));
}
export const cutoutOn = () => !!personCut;

const MAX_W = 1080;
let scratch: OffscreenCanvas | null = null;

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Src = CanvasImageSource | { draw: (g: Ctx, x: number, y: number, w: number, h: number) => void };

/** Draws one layer at rect on g with its mask, key, opacity and blend. */
export function drawLayer(g: Ctx, src: Src, rect: { x: number; y: number; w: number; h: number; r: number }, o: Overlay, k: number) {
  const sx = g.getTransform?.().a ?? 1;
  const w = Math.max(2, Math.round(Math.min(rect.w * sx, MAX_W)));
  const h = Math.max(2, Math.round((w * rect.h) / Math.max(1, rect.w)));
  const c = scratch && scratch.width === w && scratch.height === h ? scratch : (scratch = new OffscreenCanvas(w, h));
  const t = c.getContext('2d', { willReadFrequently: !!o.key })!;
  t.globalCompositeOperation = 'source-over';
  t.clearRect(0, 0, w, h);
  if ('draw' in src) src.draw(t, 0, 0, w, h); else t.drawImage(src, 0, 0, w, h);
  if (o.cutout && personCut) personCut(t, c, w, h);
  if (o.key) chromaKey(t, w, h, o.key.color, o.key.amount);
  maskOut(t, w, h, o.mask ?? 'none', o.round ? Math.min(w, h) * 0.12 : 0);
  g.save();
  g.globalAlpha = o.opacity ?? 1;
  g.globalCompositeOperation = (o.blend && o.blend !== 'normal' ? o.blend : 'source-over') as GlobalCompositeOperation;
  g.drawImage(c, rect.x, rect.y, rect.w, rect.h);
  g.restore();
  if (o.border && (!o.mask || o.mask === 'none')) {
    g.save();
    g.lineWidth = 6 * k;
    g.strokeStyle = '#fff';
    g.beginPath();
    g.roundRect(rect.x, rect.y, rect.w, rect.h, rect.r);
    g.stroke();
    g.restore();
  }
}

/** Removes pixels close to the key colour (soft edge), and takes the colour spill off what stays. */
export function chromaKey(t: Ctx, w: number, h: number, hex: string, amount: number) {
  const img = t.getImageData(0, 0, w, h);
  const d = img.data;
  const kr = parseInt(hex.slice(1, 3), 16), kg = parseInt(hex.slice(3, 5), 16), kb = parseInt(hex.slice(5, 7), 16);
  const [ku, kv] = uv(kr, kg, kb);
  const ky = 0.299 * kr + 0.587 * kg + 0.114 * kb;
  const grey = Math.abs(ku) + Math.abs(kv) < 20; // black or white key: compare brightness instead of colour
  const lo = 10 + amount * 90, hi = lo + 30;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], gg = d[i + 1], b = d[i + 2];
    let dist: number;
    if (grey) dist = Math.abs(0.299 * r + 0.587 * gg + 0.114 * b - ky) * 1.2;
    else { const [u, v] = uv(r, gg, b); dist = Math.hypot(u - ku, v - kv); }
    if (dist < lo) { d[i + 3] = 0; continue; }
    if (dist < hi) d[i + 3] = Math.round((d[i + 3] * (dist - lo)) / (hi - lo));
    if (!grey) {
      // spill: pull the key channel down to the others
      if (kg > kr && kg > kb && gg > Math.max(r, b)) d[i + 1] = Math.max(r, b);
      else if (kb > kr && kb > kg && b > Math.max(r, gg)) d[i + 2] = Math.max(r, gg);
    }
  }
  t.putImageData(img, 0, 0);
}

const uv = (r: number, g: number, b: number): [number, number] => [-0.169 * r - 0.331 * g + 0.5 * b, 0.5 * r - 0.419 * g - 0.081 * b];

function maskOut(t: Ctx, w: number, h: number, mask: MaskId, round: number) {
  if (mask === 'none' && round <= 0) return;
  t.globalCompositeOperation = 'destination-in';
  if (mask === 'fade-top' || mask === 'fade-bottom') {
    const gr = t.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(mask === 'fade-top' ? 0 : 1, 'rgba(0,0,0,0)');
    gr.addColorStop(mask === 'fade-top' ? 0.45 : 0.55, '#000');
    gr.addColorStop(mask === 'fade-top' ? 1 : 0, '#000');
    t.fillStyle = gr;
    t.fillRect(0, 0, w, h);
  } else if (mask === 'rect') {
    // soft edges all round: a fade across, then a fade down (no ctx.filter, which Safari may not have)
    const e = Math.min(w, h) * 0.14;
    for (const across of [true, false]) {
      const len = across ? w : h;
      const gr = across ? t.createLinearGradient(0, 0, w, 0) : t.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, 'rgba(0,0,0,0)');
      gr.addColorStop(e / len, '#000');
      gr.addColorStop(1 - e / len, '#000');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      t.fillStyle = gr;
      t.fillRect(0, 0, w, h);
    }
  } else {
    t.fillStyle = '#000';
    t.beginPath();
    const cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2;
    if (mask === 'circle') t.ellipse(cx, cy, R, R, 0, 0, Math.PI * 2);
    else if (mask === 'heart') heart(t, cx, cy, R);
    else if (mask === 'star') star(t, cx, cy, R);
    else t.roundRect(0, 0, w, h, round);
    t.fill();
  }
  t.globalCompositeOperation = 'source-over';
}

function heart(t: Ctx, cx: number, cy: number, R: number) {
  const top = cy - R * 0.55;
  t.moveTo(cx, cy + R * 0.95);
  t.bezierCurveTo(cx - R * 1.3, cy + R * 0.1, cx - R * 0.9, top - R * 0.6, cx, top);
  t.bezierCurveTo(cx + R * 0.9, top - R * 0.6, cx + R * 1.3, cy + R * 0.1, cx, cy + R * 0.95);
  t.closePath();
}

function star(t: Ctx, cx: number, cy: number, R: number) {
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? R * 0.45 : R;
    if (i) t.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a)); else t.moveTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  t.closePath();
}
