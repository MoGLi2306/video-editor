// Text on the video: fonts, safe area, animations, word-by-word captions and key-word highlight.
import { OUTPUT, type TextItem } from '../../project/types';
import { textAt } from '../../project/keys';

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

/** A word without punctuation, for matching the key word. */
const clean = (w: string) => w.replace(/[.,!?;:"'״׳()\-–]/g, '').toLowerCase();
