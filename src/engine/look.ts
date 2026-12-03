// Visual rules shared by the live preview and the exporter, so both look the same.
import { OUTPUT, type Adjust, type Clip, type EffectId, type FilterId, type MotionId, type Overlay, type TextItem, type TransitionId } from '../project/types';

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

export function cssFilter(id: FilterId, amount: number, extraBlurPx = 0, adjust?: Adjust): string {
  const parts: string[] = [];
  if (id !== 'none') {
    for (const [name, v, idv, unit] of FILTERS[id]) parts.push(`${name}(${(idv + (v - idv) * amount).toFixed(3)}${unit})`);
  }
  if (adjust) {
    const { brightness: b, contrast: c, saturation: s, warmth: w } = adjust;
    if (b) parts.push(`brightness(${(1 + b * 0.5).toFixed(3)})`);
    if (c) parts.push(`contrast(${(1 + c * 0.5).toFixed(3)})`);
    if (s) parts.push(`saturate(${(1 + s).toFixed(3)})`);
    // warm = a touch of sepia and a nudge towards orange; cool = a nudge towards blue
    if (w > 0) parts.push(`sepia(${(w * 0.35).toFixed(3)})`, `hue-rotate(${(-8 * w).toFixed(1)}deg)`);
    if (w < 0) parts.push(`hue-rotate(${(18 * -w).toFixed(1)}deg)`, `saturate(${(1 - 0.15 * -w).toFixed(3)})`);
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

// ---------- effects ----------
export const EFFECT_LIST: { id: EffectId; label: string }[] = [
  { id: 'none', label: 'ללא' }, { id: 'shake', label: 'רעידה' }, { id: 'punch', label: 'זום-פאנץ׳' },
  { id: 'vhs', label: 'VHS' }, { id: 'vignette', label: 'וינייט' }, { id: 'blur-bg', label: 'רקע מטושטש' },
];

/** Deterministic noise in -1..1 (same in preview and export). */
const noise = (x: number) => { const s = Math.sin(x * 127.1 + 311.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };

/** Movement an effect adds at clip-local time (output pixels at 1080 width, zoom factor). */
export function effectMotion(effect: EffectId | undefined, local: number): { dx: number; dy: number; zoom: number } {
  if (effect === 'shake') {
    const f = Math.floor(local * 30);
    return { dx: noise(f) * 14, dy: noise(f + 99) * 14, zoom: 1.04 };
  }
  if (effect === 'punch') {
    const k = Math.max(0, 1 - local / 0.35);
    return { dx: 0, dy: 0, zoom: 1 + 0.18 * k * k };
  }
  return { dx: 0, dy: 0, zoom: 1 };
}

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Overlay effects drawn on top of the picture (canvas of size W×H). */
export function drawEffectOverlay(g: Ctx2D, effect: EffectId | undefined, t: number, W: number, H: number) {
  if (effect === 'vignette') {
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

/** For "blurred background": where the whole (uncropped) picture goes inside the 9:16 frame. */
export function containRect(srcW: number, srcH: number, W: number, H: number) {
  const s = Math.min(W / srcW, H / srcH);
  return { x: (W - srcW * s) / 2, y: (H - srcH * s) / 2, w: srcW * s, h: srcH * s };
}

// ---------- picture-in-picture ----------
/** Where a layer goes on a W×H canvas. */
export function overlayRect(o: Overlay, srcW: number, srcH: number, W: number, H: number) {
  const w = o.scale * W;
  const h = (w * srcH) / Math.max(1, srcW);
  return { x: o.x * W - w / 2, y: o.y * H - h / 2, w, h, r: o.round ? Math.min(w, h) * 0.12 : 0 };
}

/** Draws a layer (photo, video frame or anything drawable) with optional rounded corners and border. */
export function drawOverlay(g: Ctx2D, draw: (x: number, y: number, w: number, h: number) => void, rect: ReturnType<typeof overlayRect>, border: boolean, k: number) {
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.45)';
  g.shadowBlur = 24 * k;
  g.fillStyle = '#000';
  path(g, rect);
  g.fill();
  g.shadowColor = 'transparent';
  g.clip();
  draw(rect.x, rect.y, rect.w, rect.h);
  g.restore();
  if (border) {
    g.save();
    g.lineWidth = 6 * k;
    g.strokeStyle = '#ffffff';
    path(g, rect);
    g.stroke();
    g.restore();
  }
}

function path(g: Ctx2D, r: { x: number; y: number; w: number; h: number; r: number }) {
  g.beginPath();
  if (r.r > 0) {
    g.moveTo(r.x + r.r, r.y);
    g.arcTo(r.x + r.w, r.y, r.x + r.w, r.y + r.h, r.r);
    g.arcTo(r.x + r.w, r.y + r.h, r.x, r.y + r.h, r.r);
    g.arcTo(r.x, r.y + r.h, r.x, r.y, r.r);
    g.arcTo(r.x, r.y, r.x + r.w, r.y, r.r);
    g.closePath();
  } else g.rect(r.x, r.y, r.w, r.h);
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
      const kw = item.highlightColor && item.keyword ? item.keyword : null;
      const words = kw ? ln.split(' ') : null;
      if (!words || !words.some((w) => clean(w) === clean(kw!))) {
        if (item.stroke) {
          ctx.lineWidth = size * 0.12;
          ctx.lineJoin = 'round';
          ctx.strokeStyle = item.stroke;
          ctx.strokeText(ln, cx, y);
        }
        ctx.fillStyle = item.color;
        ctx.fillText(ln, cx, y);
        return;
      }
      // word by word, so the key word can have its own colour (right to left for Hebrew)
      const rtl = ctx.direction === 'rtl';
      const space = ctx.measureText(' ').width;
      const widths = words.map((w) => ctx.measureText(w).width);
      const total = widths.reduce((a, b) => a + b, 0) + space * (words.length - 1);
      let x = rtl ? cx + total / 2 : cx - total / 2;
      ctx.textAlign = rtl ? 'right' : 'left';
      words.forEach((w, k) => {
        if (item.stroke) { ctx.lineWidth = size * 0.12; ctx.lineJoin = 'round'; ctx.strokeStyle = item.stroke; ctx.strokeText(w, x, y); }
        ctx.fillStyle = clean(w) === clean(kw!) ? item.highlightColor! : item.color;
        ctx.fillText(w, x, y);
        x += (rtl ? -1 : 1) * (widths[k] + space);
      });
      ctx.textAlign = 'center';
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

/** A word without punctuation, for matching the key word. */
const clean = (w: string) => w.replace(/[.,!?;:"'״׳()\-–]/g, '').toLowerCase();
