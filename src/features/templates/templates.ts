// Ready-made looks (original): one tap gives the whole video a style: colour, cuts and pace,
// transitions, camera moves, an opening title and the caption style. One undo step takes it all back.
import { clipLength, uid, type EffectId, type FilterId, type Karaoke, type MotionId, type Project, type TextAnim, type TransitionId } from '../../project/types';

export interface Template {
  id: string;
  name: string;
  about: string;
  /** colours for the card */
  swatch: [string, string];
  filter: FilterId;
  filterAmount: number;
  /** transitions used in turn at the cuts */
  transitions: TransitionId[];
  effect: EffectId;
  /** camera moves used in turn on the clips */
  motions: MotionId[];
  /** longest a clip may be (seconds), for a faster pace; none = keep */
  maxClip?: number;
  speed?: number;
  title: { font: string; size: number; color: string; stroke: string | null; background: string | null; anim: TextAnim; y: number; seconds: number };
  captions: { font: string; color: string; karaoke: Karaoke; highlight: string };
}

export const TEMPLATES: Template[] = [
  {
    id: 'vlog', name: 'ולוג יומי', about: 'צבעים חמים, תנועה עדינה ומעברים רכים', swatch: ['#f6a35b', '#f7d488'],
    filter: 'warm', filterAmount: 0.7, transitions: ['fade-black', 'zoom'], effect: 'none', motions: ['zoom-in', 'ken-burns'],
    title: { font: 'Playpen Sans Hebrew Variable', size: 110, color: '#ffffff', stroke: '#000000', background: null, anim: 'bounce', y: 0.3, seconds: 2.5 },
    captions: { font: 'Rubik Variable', color: '#ffffff', karaoke: 'highlight', highlight: '#ffd400' },
  },
  {
    id: 'fast', name: 'קצב מהיר', about: 'חיתוכים של שנייה וחצי, זום-פאנץ׳ וכתוביות קופצות', swatch: ['#ff3d6e', '#ffd400'],
    filter: 'vivid', filterAmount: 0.8, transitions: ['whip', 'zoom-blur', 'flash', 'shake'], effect: 'punch', motions: ['none'], maxClip: 1.5,
    title: { font: 'Anton', size: 150, color: '#ffd400', stroke: '#000000', background: null, anim: 'zoom', y: 0.4, seconds: 1.5 },
    captions: { font: 'Rubik Variable', color: '#ffffff', karaoke: 'pop', highlight: '#ffd400' },
  },
  {
    id: 'cinema', name: 'קולנועי', about: 'פסים שחורים, צבע דרמטי ותנועת מצלמה איטית', swatch: ['#1b2a3a', '#d9a441'],
    filter: 'drama', filterAmount: 0.75, transitions: ['fade-black'], effect: 'cinema', motions: ['ken-burns', 'pan-left', 'pan-right'],
    title: { font: 'Frank Ruhl Libre Variable', size: 100, color: '#f4e7c5', stroke: null, background: null, anim: 'fade', y: 0.5, seconds: 3 },
    captions: { font: 'Assistant Variable', color: '#f4e7c5', karaoke: 'none', highlight: '#d9a441' },
  },
  {
    id: 'retro', name: 'רטרו', about: 'מראה של קלטת ישנה, גרעיניות והבהוב', swatch: ['#8c5a3c', '#e8c07a'],
    filter: 'vintage', filterAmount: 0.85, transitions: ['glitch', 'fade-white'], effect: 'vhs', motions: ['none'],
    title: { font: 'Rubik Glitch', size: 120, color: '#ffffff', stroke: null, background: null, anim: 'typewriter', y: 0.35, seconds: 2.5 },
    captions: { font: 'Varela Round', color: '#ffffff', karaoke: 'reveal', highlight: '#e8c07a' },
  },
  {
    id: 'travel', name: 'טיול', about: 'צבעי שקיעה, תנועה רחבה ומעבר הבזק', swatch: ['#ff7e5f', '#feb47b'],
    filter: 'sunset', filterAmount: 0.7, transitions: ['flash', 'slide-up', 'zoom'], effect: 'leak', motions: ['pan-right', 'zoom-out', 'pan-left'], maxClip: 3,
    title: { font: 'Pacifico', size: 120, color: '#ffffff', stroke: null, background: null, anim: 'rise', y: 0.25, seconds: 3 },
    captions: { font: 'Heebo Variable', color: '#ffffff', karaoke: 'highlight', highlight: '#ff7e5f' },
  },
  {
    id: 'product', name: 'מוצר / מכירה', about: 'נקי ובהיר, טקסט על רקע וכתוביות בקופסה', swatch: ['#ffffff', '#3a7bff'],
    filter: 'ice', filterAmount: 0.4, transitions: ['slide-up', 'zoom'], effect: 'none', motions: ['zoom-in'], maxClip: 2.5,
    title: { font: 'Montserrat Variable', size: 100, color: '#111111', stroke: null, background: '#ffffff', anim: 'pop', y: 0.2, seconds: 2.5 },
    captions: { font: 'Heebo Variable', color: '#ffffff', karaoke: 'box', highlight: '#3a7bff' },
  },
  {
    id: 'night', name: 'לילה / מסיבה', about: 'ניאון, גליץ׳ ופעימה בקצב', swatch: ['#2b0a5e', '#00e5ff'],
    filter: 'cyber', filterAmount: 0.8, transitions: ['glitch', 'spin', 'flash'], effect: 'pulse', motions: ['none'], maxClip: 2,
    title: { font: 'Bangers', size: 150, color: '#00e5ff', stroke: '#2b0a5e', background: null, anim: 'bounce', y: 0.4, seconds: 2 },
    captions: { font: 'Rubik Variable', color: '#ffffff', karaoke: 'pop', highlight: '#ff2bd6' },
  },
  {
    id: 'memories', name: 'זיכרונות', about: 'רך ודהוי, איטי, עם דהייה ללבן', swatch: ['#f3d9e4', '#c9d7f2'],
    filter: 'pastel', filterAmount: 0.8, transitions: ['fade-white'], effect: 'grain', motions: ['zoom-in', 'zoom-out'], speed: 0.85,
    title: { font: 'Amatic SC', size: 140, color: '#ffffff', stroke: null, background: null, anim: 'float', y: 0.45, seconds: 3.5 },
    captions: { font: 'Assistant Variable', color: '#ffffff', karaoke: 'reveal', highlight: '#f3d9e4' },
  },
];

/** Applies a template to the project (in place). Returns how many clips were shortened for the pace. */
export function applyTemplate(p: Project, t: Template, title: string): number {
  let shortened = 0;
  p.clips.forEach((c, i) => {
    if (c.freeze) return;
    c.filter = t.filter;
    c.filterAmount = t.filterAmount;
    c.transition = i === 0 ? 'none' : t.transitions[(i - 1) % t.transitions.length];
    if (c.effect !== 'blur-bg') c.effect = t.effect;
    c.motion = t.motions[i % t.motions.length];
    c.motionStrength = 0.5;
    if (t.speed && !c.ramp) c.speed = t.speed;
    else if (!t.speed && c.speed === 0.85) c.speed = 1; // undo the slow pace of another template
    if (t.maxClip && clipLength(c) > t.maxClip + 0.05) {
      // keep the middle of the clip (usually the best part)
      const keep = t.maxClip * c.speed;
      const mid = (c.in + c.out) / 2;
      c.in = Math.max(c.in, mid - keep / 2);
      c.out = c.in + keep;
      shortened++;
    }
  });
  // one opening title (replaces the title of an earlier template)
  p.texts = p.texts.filter((x) => !x.id.startsWith('tpl-title'));
  if (title.trim()) {
    p.texts.push({
      id: `tpl-title-${uid()}`, text: title.trim(), start: 0, duration: t.title.seconds, font: t.title.font, size: t.title.size,
      color: t.title.color, stroke: t.title.stroke, background: t.title.background, bold: true, x: 0.5, y: t.title.y, anim: t.title.anim,
    });
  }
  // captions already in the video take the template's caption style
  for (const x of p.texts) {
    if (!x.caption) continue;
    x.font = t.captions.font;
    x.color = t.captions.color;
    x.karaoke = t.captions.karaoke;
    x.highlightColor = t.captions.highlight;
  }
  return shortened;
}
