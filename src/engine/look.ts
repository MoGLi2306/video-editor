// Visual rules shared by the live preview and the exporter, so both look the same.
import { OUTPUT, type Clip, type FilterId, type MotionId, type TextItem, type TransitionId } from '../project/types';

// ---------- filters ----------
type Fn = [name: string, value: number, identity: number, unit: string];
const FILTERS: Record<Exclude<FilterId, 'none'>, Fn[]> = {
  vivid: [['saturate', 1.5, 1, ''], ['contrast', 1.1, 1, '']],
  warm: [['sepia', 0.3, 0, ''], ['saturate', 1.3, 1, ''], ['hue-rotate', -10, 0, 'deg']],
  cool: [['saturate', 1.1, 1, ''], ['hue-rotate', 15, 0, 'deg'], ['brightness', 1.03, 1, '']],
  mono: [['grayscale', 1, 0, ''], ['contrast', 1.1, 1, '']],
  film: [['contrast', 1.15, 1, ''], ['saturate', 0.85, 1, ''], ['sepia', 0.15, 0, '']],
  fade: [['contrast', 0.85, 1, ''], ['brightness', 1.08, 1, ''], ['saturate', 0.8, 1, '']],
};

export const FILTER_LIST: { id: FilterId; label: string }[] = [
  { id: 'none', label: 'ללא' }, { id: 'vivid', label: 'חי' }, { id: 'warm', label: 'חם' },
  { id: 'cool', label: 'קריר' }, { id: 'mono', label: 'שחור-לבן' }, { id: 'film', label: 'פילם' },
  { id: 'fade', label: 'דהוי' },
];

export function cssFilter(id: FilterId, amount: number, extraBlurPx = 0): string {
  const parts: string[] = [];
  if (id !== 'none') {
    for (const [name, v, idv, unit] of FILTERS[id]) parts.push(`${name}(${(idv + (v - idv) * amount).toFixed(3)}${unit})`);
  }
  if (extraBlurPx > 0.1) parts.push(`blur(${extraBlurPx.toFixed(1)}px)`);
  return parts.join(' ') || 'none';
}

// ---------- framing (crop to 9:16) ----------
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
  const m = c.motion ?? 'none';
  if (m === 'none') return c.frame;
  const s = c.motionStrength ?? 0.5;
  const e = u * u * (3 - 2 * u); // ease in-out
  const z = 1 + 0.35 * s;
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  switch (m) {
    case 'zoom-in': return { ...c.frame, zoom: c.frame.zoom * (1 + (z - 1) * e) };
    case 'zoom-out': return { ...c.frame, zoom: c.frame.zoom * (z - (z - 1) * e) };
    case 'pan-left': return { ...c.frame, zoom: c.frame.zoom * Math.max(1.12, z), x: clamp01(c.frame.x + 0.4 * s - 0.8 * s * e) };
    case 'pan-right': return { ...c.frame, zoom: c.frame.zoom * Math.max(1.12, z), x: clamp01(c.frame.x - 0.4 * s + 0.8 * s * e) };
    case 'ken-burns': return { zoom: c.frame.zoom * (1 + (z - 1) * e), x: clamp01(c.frame.x - 0.25 * s + 0.5 * s * e), y: clamp01(c.frame.y + 0.15 * s - 0.3 * s * e) };
  }
  return c.frame;
}

// ---------- transitions ----------
export const TRANSITION_LIST: { id: TransitionId; label: string }[] = [
  { id: 'none', label: 'ללא' }, { id: 'fade-black', label: 'דהייה לשחור' },
  { id: 'flash', label: 'הבזק' }, { id: 'zoom', label: 'זום' }, { id: 'blur', label: 'טשטוש' },
];
export const TRANSITION_SEC = 0.5;

export interface TransitionState { overlay: string | null; alpha: number; zoom: number; blurPx: number }
const NONE: TransitionState = { overlay: null, alpha: 0, zoom: 1, blurPx: 0 };

/** Effect strength at timeline time t, given cut times and the transition at each cut. */
export function transitionAt(t: number, cuts: { time: number; type: TransitionId }[]): TransitionState {
  for (const c of cuts) {
    if (c.type === 'none') continue;
    const d = Math.abs(t - c.time);
    if (d > TRANSITION_SEC / 2) continue;
    const a = 1 - d / (TRANSITION_SEC / 2);
    if (c.type === 'fade-black') return { ...NONE, overlay: '#000', alpha: a };
    if (c.type === 'flash') return { ...NONE, overlay: '#fff', alpha: a * 0.9 };
    if (c.type === 'zoom') return { ...NONE, zoom: 1 + 0.25 * a };
    if (c.type === 'blur') return { ...NONE, blurPx: 14 * a };
  }
  return NONE;
}

// ---------- text ----------
export const FONTS: { family: string; label: string }[] = [
  { family: 'Rubik Variable', label: 'רוביק' },
  { family: 'Heebo Variable', label: 'היבו' },
  { family: 'Assistant Variable', label: 'אסיסטנט' },
  { family: 'Secular One', label: 'סקולר' },
  { family: 'Suez One', label: 'סואץ' },
  { family: 'Karantina', label: 'קרנטינה' },
];

/** TikTok's buttons cover the right edge and the bottom; keep text inside this box (0..1). */
export const SAFE = { left: 0.06, right: 0.82, top: 0.1, bottom: 0.78 };

function textAnim(item: TextItem, local: number): { alpha: number; scale: number; dy: number } {
  const inT = 0.3;
  const fromEnd = item.duration - local;
  const edge = Math.min(1, local / inT, fromEnd / inT);
  switch (item.anim) {
    case 'fade': return { alpha: Math.max(0, edge), scale: 1, dy: 0 };
    case 'pop': return { alpha: 1, scale: 0.6 + 0.4 * Math.min(1, local / 0.25), dy: 0 };
    case 'slide': return { alpha: Math.max(0, edge), scale: 1, dy: (1 - Math.min(1, local / inT)) * 60 };
    default: return { alpha: 1, scale: 1, dy: 0 };
  }
}

/** Draws all visible texts at time t on a canvas whose size is k × output size. */
export function drawTexts(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, texts: TextItem[], t: number, k: number) {
  for (const item of texts) {
    const local = t - item.start;
    if (local < 0 || local > item.duration) continue;
    const { alpha, scale, dy } = textAnim(item, local);
    const size = item.size * k * scale;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `${item.bold ? 700 : 400} ${size}px "${item.font}", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const maxW = (SAFE.right - SAFE.left) * OUTPUT.width * k;
    const lines = item.text.split('\n').flatMap((para) => wrap(ctx, para, maxW));
    const lh = size * 1.25;
    const cx = item.x * OUTPUT.width * k;
    const cy = item.y * OUTPUT.height * k + dy * k - ((lines.length - 1) * lh) / 2;
    lines.forEach((ln, i) => {
      const y = cy + i * lh;
      ctx.direction = /[֐-׿]/.test(ln) ? 'rtl' : 'ltr';
      if (item.background) {
        const w = ctx.measureText(ln).width + size * 0.6;
        ctx.fillStyle = item.background;
        roundRect(ctx, cx - w / 2, y - lh / 2, w, lh, size * 0.25);
      }
      if (item.stroke) {
        ctx.lineWidth = size * 0.12;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = item.stroke;
        ctx.strokeText(ln, cx, y);
      }
      ctx.fillStyle = item.color;
      ctx.fillText(ln, cx, y);
    });
    ctx.restore();
  }
}

/** Breaks a paragraph into lines that fit maxW with the current font. */
function wrap(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, para: string, maxW: number): string[] {
  const words = para.split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const out: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && ctx.measureText(next).width > maxW) { out.push(cur); cur = w; } else cur = next;
  }
  out.push(cur);
  return out;
}

function roundRect(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fill();
}

/** Cut times on the timeline with the transition that plays there. */
export function cutsOf(clips: Clip[], starts: number[]) {
  return clips.slice(1).map((c, i) => ({ time: starts[i + 1], type: c.transition }));
}
