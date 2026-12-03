// Visual rules shared by the live preview and the exporter, so both look the same.
import { OUTPUT, clipLength, type Adjust, type Clip, type EffectId, type FilterId, type MotionId, type Overlay, type TextItem, type TransitionId } from '../project/types';
import { clipFrame, textAt } from '../project/keys';

// ---------- filters ----------
type Fn = [name: string, value: number, identity: number, unit: string];
const FILTERS: Record<Exclude<FilterId, 'none'>, Fn[]> = {
  vivid: [['saturate', 1.5, 1, ''], ['contrast', 1.1, 1, '']],
  warm: [['sepia', 0.3, 0, ''], ['saturate', 1.3, 1, ''], ['hue-rotate', -10, 0, 'deg']],
  cool: [['saturate', 1.1, 1, ''], ['hue-rotate', 15, 0, 'deg'], ['brightness', 1.03, 1, '']],
  mono: [['grayscale', 1, 0, ''], ['contrast', 1.1, 1, '']],
  film: [['contrast', 1.15, 1, ''], ['saturate', 0.85, 1, ''], ['sepia', 0.15, 0, '']],
  fade: [['contrast', 0.85, 1, ''], ['brightness', 1.08, 1, ''], ['saturate', 0.8, 1, '']],
  noir: [['grayscale', 1, 0, ''], ['contrast', 1.45, 1, ''], ['brightness', 0.92, 1, '']],
  vintage: [['sepia', 0.45, 0, ''], ['contrast', 0.9, 1, ''], ['saturate', 0.85, 1, ''], ['brightness', 1.05, 1, '']],
  sunset: [['sepia', 0.25, 0, ''], ['saturate', 1.45, 1, ''], ['hue-rotate', -18, 0, 'deg'], ['contrast', 1.05, 1, '']],
  ice: [['hue-rotate', 22, 0, 'deg'], ['saturate', 0.85, 1, ''], ['brightness', 1.07, 1, ''], ['contrast', 1.05, 1, '']],
  drama: [['contrast', 1.35, 1, ''], ['saturate', 1.2, 1, ''], ['brightness', 0.94, 1, '']],
  pastel: [['saturate', 0.65, 1, ''], ['brightness', 1.12, 1, ''], ['contrast', 0.88, 1, '']],
  cyber: [['hue-rotate', 45, 0, 'deg'], ['saturate', 1.7, 1, ''], ['contrast', 1.15, 1, '']],
  golden: [['sepia', 0.4, 0, ''], ['saturate', 1.55, 1, ''], ['brightness', 1.06, 1, '']],
};

export const FILTER_LIST: { id: FilterId; label: string }[] = [
  { id: 'none', label: 'ללא' }, { id: 'vivid', label: 'חי' }, { id: 'warm', label: 'חם' },
  { id: 'cool', label: 'קריר' }, { id: 'mono', label: 'שחור-לבן' }, { id: 'film', label: 'פילם' },
  { id: 'fade', label: 'דהוי' }, { id: 'noir', label: 'נואר' }, { id: 'vintage', label: 'וינטג׳' },
  { id: 'sunset', label: 'שקיעה' }, { id: 'ice', label: 'קרח' }, { id: 'drama', label: 'דרמה' }, { id: 'pastel', label: 'פסטל' },
  { id: 'cyber', label: 'סייבר' }, { id: 'golden', label: 'שעת זהב' },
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

// ---------- effects ----------
export const EFFECT_LIST: { id: EffectId; label: string }[] = [
  { id: 'none', label: 'ללא' }, { id: 'shake', label: 'רעידה' }, { id: 'punch', label: 'זום-פאנץ׳' },
  { id: 'vhs', label: 'VHS' }, { id: 'vignette', label: 'וינייט' }, { id: 'blur-bg', label: 'רקע מטושטש' },
  { id: 'glitch', label: 'גליץ׳' }, { id: 'grain', label: 'גרעיניות' }, { id: 'leak', label: 'דליפת אור' },
  { id: 'pulse', label: 'פעימה' }, { id: 'flicker', label: 'הבהוב' }, { id: 'cinema', label: 'קולנוע' },
];

/** Deterministic noise in -1..1 (same in preview and export). */
const noise = (x: number) => { const s = Math.sin(x * 127.1 + 311.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };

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

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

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
  { id: 'none', label: 'ללא' }, { id: 'fade-black', label: 'דהייה לשחור' }, { id: 'fade-white', label: 'דהייה ללבן' },
  { id: 'flash', label: 'הבזק' }, { id: 'zoom', label: 'זום' }, { id: 'zoom-blur', label: 'זום מטושטש' },
  { id: 'blur', label: 'טשטוש' }, { id: 'whip', label: 'הצלפה' }, { id: 'slide-up', label: 'גלישה למעלה' },
  { id: 'spin', label: 'סיבוב' }, { id: 'glitch', label: 'גליץ׳' }, { id: 'shake', label: 'רעידה' },
];
export const TRANSITION_SEC = 0.5;

/** dx, dy: share of the frame size to move the picture; rotate: degrees. */
export interface TransitionState { overlay: string | null; alpha: number; zoom: number; blurPx: number; dx: number; dy: number; rotate: number }
const NONE: TransitionState = { overlay: null, alpha: 0, zoom: 1, blurPx: 0, dx: 0, dy: 0, rotate: 0 };

/** Effect strength at timeline time t, given cut times and the transition at each cut.
 *  a goes 0 → 1 → 0 around the cut; side is -1 before the cut (old clip) and +1 after (new clip). */
export function transitionAt(t: number, cuts: { time: number; type: TransitionId }[]): TransitionState {
  for (const c of cuts) {
    if (c.type === 'none') continue;
    const d = Math.abs(t - c.time);
    if (d > TRANSITION_SEC / 2) continue;
    const a = 1 - d / (TRANSITION_SEC / 2);
    const side = t < c.time ? -1 : 1;
    const e = a * a; // ease: strongest right at the cut
    switch (c.type) {
      case 'fade-black': return { ...NONE, overlay: '#000', alpha: a };
      case 'fade-white': return { ...NONE, overlay: '#fff', alpha: a };
      case 'flash': return { ...NONE, overlay: '#fff', alpha: a * 0.9 };
      case 'zoom': return { ...NONE, zoom: 1 + 0.25 * a };
      case 'zoom-blur': return { ...NONE, zoom: 1 + 0.6 * e, blurPx: 18 * e };
      case 'blur': return { ...NONE, blurPx: 14 * a };
      // a fast camera swing: the old picture rushes out to the left, the new one comes in from the right
      case 'whip': return { ...NONE, dx: side * 0.35 * e, blurPx: 22 * e, zoom: 1 + 0.08 * e };
      case 'slide-up': return { ...NONE, dy: side * -0.3 * e, blurPx: 10 * e };
      case 'spin': return { ...NONE, rotate: side * 35 * e, zoom: 1 + 0.45 * e, blurPx: 8 * e };
      case 'glitch': {
        const f = Math.floor(t * 30);
        return { ...NONE, dx: noise(f) * 0.06 * a, dy: noise(f + 5) * 0.02 * a, overlay: noise(f + 9) > 0 ? '#ff2d7a' : '#22e3ff', alpha: 0.25 * a * Math.abs(noise(f + 3)) };
      }
      case 'shake': {
        const f = Math.floor(t * 30);
        return { ...NONE, dx: noise(f) * 0.05 * a, dy: noise(f + 77) * 0.05 * a, zoom: 1 + 0.1 * a };
      }
    }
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
  { family: 'Rubik Bubbles', label: 'בועות' },
  { family: 'Rubik Glitch', label: 'גליץ׳' },
  { family: 'Rubik Wet Paint', label: 'צבע נוזל' },
  { family: 'Rubik Spray Paint', label: 'ספריי' },
  { family: 'Amatic SC', label: 'כתב יד' },
  { family: 'Varela Round', label: 'עגול' },
  { family: 'Frank Ruhl Libre Variable', label: 'פרנק רוהל' },
  { family: 'Bellefair', label: 'בלפייר' },
  { family: 'Playpen Sans Hebrew Variable', label: 'פליפן' },
  { family: 'Bebas Neue', label: 'Bebas' },
  { family: 'Anton', label: 'Anton' },
  { family: 'Montserrat Variable', label: 'Montserrat' },
  { family: 'Pacifico', label: 'Pacifico' },
  { family: 'Permanent Marker', label: 'Marker' },
  { family: 'Bangers', label: 'Bangers' },
];

/** TikTok's buttons cover the right edge and the bottom; keep text inside this box (0..1). */
export const SAFE = { left: 0.06, right: 0.82, top: 0.1, bottom: 0.78 };

function textAnim(item: TextItem, local: number): { alpha: number; scale: number; dy: number; reveal: number } {
  const inT = 0.3;
  const fromEnd = item.duration - local;
  const edge = Math.min(1, local / inT, fromEnd / inT);
  const p = Math.min(1, local / inT); // 0 → 1 during the entrance
  const base = { alpha: 1, scale: 1, dy: 0, reveal: 1 };
  switch (item.anim) {
    case 'fade': return { ...base, alpha: Math.max(0, edge) };
    case 'pop': return { ...base, scale: 0.6 + 0.4 * Math.min(1, local / 0.25) };
    case 'slide': return { ...base, alpha: Math.max(0, edge), dy: (1 - p) * 60 };
    // letters appear one by one (about 18 per second, at most 70% of the time on screen)
    case 'typewriter': return { ...base, reveal: Math.min(1, local / Math.min(item.duration * 0.7, Math.max(0.3, item.text.length / 18))) };
    // overshoots, then settles
    case 'bounce': { const b = Math.min(1, local / 0.6); return { ...base, scale: Math.max(0.05, 1 - Math.exp(-5 * b) * Math.cos(b * 12)) }; }
    case 'zoom': return { ...base, alpha: Math.max(0, edge), scale: 1.6 - 0.6 * (1 - (1 - p) * (1 - p)) };
    case 'rise': return { ...base, alpha: Math.max(0, Math.min(1, local / 0.4, fromEnd / inT)), dy: (1 - Math.min(1, local / 0.4)) ** 2 * 140 };
    case 'float': return { ...base, dy: Math.sin(local * Math.PI) * 10 };
    default: return base;
  }
}

/** Draws all visible texts at time t on a canvas whose size is k × output size. */
export function drawTexts(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, texts: TextItem[], t: number, k: number) {
  for (const it of texts) {
    const local = t - it.start;
    if (local < 0 || local > it.duration) continue;
    const item = textAt(it, local);
    const { alpha, scale, dy, reveal } = textAnim(item, local);
    const shown = reveal < 1 ? [...item.text].slice(0, Math.ceil([...item.text].length * reveal)).join("") : item.text;
    const size = item.size * k * scale;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `${item.bold ? 700 : 400} ${size}px "${item.font}", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const maxW = (SAFE.right - SAFE.left) * OUTPUT.width * k;
    const lines = shown.split('\n').flatMap((para) => wrap(ctx, para, maxW));
    const lh = size * 1.25;
    const kar = item.karaoke && item.karaoke !== 'none' ? item.karaoke : null;
    const allWords = lines.join(' ').split(' ');
    const weights = allWords.map((w) => [...w].length + 1);
    const sum = weights.reduce((a, b) => a + b, 0) || 1;
    const wordStart = (i: number) => (weights.slice(0, i).reduce((a, b) => a + b, 0) / sum) * item.duration * 0.92;
    let spoken = 0;
    while (spoken < allWords.length - 1 && wordStart(spoken + 1) <= local) spoken++;
    let wordOffset = 0;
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
      const words = ln.split(' ');
      const offset = wordOffset;
      wordOffset += words.length;
      if (!kar && !(kw && words.some((w) => clean(w) === clean(kw)))) {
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
      // word by word (right to left for Hebrew): a key word in its own colour, or the spoken word animated
      const rtl = ctx.direction === 'rtl';
      const space = ctx.measureText(' ').width;
      const widths = words.map((w) => ctx.measureText(w).width);
      const total = widths.reduce((a, b) => a + b, 0) + space * (words.length - 1);
      let x = rtl ? cx + total / 2 : cx - total / 2;
      const hl = item.highlightColor ?? '#ffd84d';
      words.forEach((w, j) => {
        const gi = offset + j;
        const now = kar && gi === spoken, later = kar && gi > spoken;
        const wx = rtl ? x - widths[j] / 2 : x + widths[j] / 2; // word centre
        x += (rtl ? -1 : 1) * (widths[j] + space);
        if (kar === 'reveal' && later) return;
        ctx.save();
        ctx.textAlign = 'center';
        if (kar === 'pop' && now) {
          const s = 1 + 0.22 * Math.min(1, (local - wordStart(gi)) / 0.12);
          ctx.translate(wx, y); ctx.scale(s, s); ctx.translate(-wx, -y);
        }
        if (kar === 'box' && now) {
          ctx.fillStyle = hl;
          roundRect(ctx, wx - widths[j] / 2 - size * 0.14, y - size * 0.62, widths[j] + size * 0.28, size * 1.24, size * 0.2);
        }
        if (item.stroke && !(kar === 'box' && now)) { ctx.lineWidth = size * 0.12; ctx.lineJoin = 'round'; ctx.strokeStyle = item.stroke; ctx.strokeText(w, wx, y); }
        ctx.fillStyle = kar === 'box' && now ? '#111111'
          : (kar === 'highlight' || kar === 'pop') && now ? hl
          : !kar && kw && clean(w) === clean(kw) ? hl
          : item.color;
        ctx.fillText(w, wx, y);
        ctx.restore();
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
