import type { ClipKey, LayerKey, TextKey } from './keys';
// The edit plan: the single source of truth. Manual edits, AI and chat all change this JSON.
// Times are in seconds. Source files are never modified.

/** Shape of the finished video. One per project. */
export type Format = '9:16' | '4:5' | '1:1' | '16:9';
export const FORMATS: { id: Format; label: string; width: number; height: number }[] = [
  { id: '9:16', label: '9:16 TikTok', width: 1080, height: 1920 },
  { id: '4:5', label: '4:5 אינסטגרם', width: 1080, height: 1350 },
  { id: '1:1', label: '1:1 ריבוע', width: 1080, height: 1080 },
  { id: '16:9', label: '16:9 לרוחב', width: 1920, height: 1080 },
];

/** Output size of the open project. Follows Project.format (the store keeps it in step). */
export const OUTPUT: { width: number; height: number; fps: number } = { width: 1080, height: 1920, fps: 30 };
export function setOutputFormat(f: Format | undefined) {
  const s = FORMATS.find((x) => x.id === f) ?? FORMATS[0];
  OUTPUT.width = s.width;
  OUTPUT.height = s.height;
}
/** True when a picture of this size already has the project's shape (nothing would be cut). */
export const matchesOutput = (w: number, h: number) => w > 0 && h > 0 && Math.abs(w / h - OUTPUT.width / OUTPUT.height) < 0.02;
/** Whole picture with a blurred background, instead of filling the frame and cutting the edges. */
export const isFit = (c: { fit?: 'fill' | 'fit'; effect?: string }) => c.fit === 'fit' || c.effect === 'blur-bg';

export interface MediaRef {
  id: string;
  name: string;
  kind: 'video' | 'audio' | 'image';
  duration: number;
  width: number;
  height: number;
  fps: number | null;
  hasAudio: boolean;
  /** True once the file was copied into app storage, so it survives closing the app. */
  stored: boolean;
}

export type FilterId = 'none' | 'vivid' | 'warm' | 'cool' | 'mono' | 'film' | 'fade' | 'noir' | 'vintage' | 'sunset' | 'ice' | 'drama' | 'pastel' | 'cyber' | 'golden';
export type TransitionId = 'none' | 'fade-black' | 'flash' | 'zoom' | 'blur' | 'fade-white' | 'whip' | 'spin' | 'glitch' | 'zoom-blur' | 'shake' | 'slide-up';
export type Karaoke = 'none' | 'highlight' | 'pop' | 'box' | 'reveal';
export type TextAnim = 'none' | 'fade' | 'pop' | 'slide' | 'typewriter' | 'bounce' | 'zoom' | 'rise' | 'float';
export type MotionId = 'none' | 'zoom-in' | 'zoom-out' | 'pan-left' | 'pan-right' | 'ken-burns';
export type RampId = 'none' | 'montage' | 'hero' | 'bullet' | 'flash-in';
export type VoiceFx = 'none' | 'clean' | 'radio' | 'echo' | 'hall';
export interface Adjust { brightness: number; contrast: number; saturation: number; warmth: number }
export type EffectId = 'none' | 'shake' | 'punch' | 'vhs' | 'vignette' | 'blur-bg' | 'glitch' | 'grain' | 'leak' | 'pulse' | 'flicker' | 'cinema';

export interface Clip {
  id: string;
  mediaId: string;
  /** Start and end inside the source file. */
  in: number;
  out: number;
  speed: number;
  volume: number; // 0..2
  muted: boolean;
  /** 9:16 window: center position (0..1 of the free space) and zoom (1 = fill). */
  frame: { x: number; y: number; zoom: number };
  filter: FilterId;
  filterAmount: number; // 0..1
  /** Transition played at the cut before this clip. */
  transition: TransitionId;
  /** Why the auto-edit chose this part (shown to the user). */
  note?: string;
  /** Camera move over the clip (slow zoom or pan), strength 0..1. */
  motion?: MotionId;
  motionStrength?: number;
  /** Speed curve on top of `speed` (fast-slow-fast etc.). */
  ramp?: RampId;
  effect?: EffectId;
  /** fill: cover the frame (edges may be cut). fit: the whole picture over a blurred copy. */
  fit?: 'fill' | 'fit';
  /** Colour adjust, each -1..1 (0 = unchanged). */
  adjust?: Adjust;
  /** Mirror the picture left-right. */
  flip?: boolean;
  /** A held still frame of the source at `in`, lasting this many seconds. */
  freeze?: number;
  /** Keyframes of the framing (position and zoom), key times in source seconds. */
  keys?: ClipKey[];
  /** Voice effect on the clip's own sound (e.g. clean up a windy vlog). */
  voice?: VoiceFx;
}

export interface TextItem {
  id: string;
  text: string;
  start: number;
  duration: number;
  font: string;
  size: number; // px at 1080 width
  color: string;
  stroke: string | null;
  background: string | null;
  bold: boolean;
  /** Center of the text box, 0..1 of the frame. */
  x: number;
  y: number;
  anim: TextAnim;
  /** True for automatic captions (they share one style and can be replaced together). */
  caption?: boolean;
  /** One word to draw in highlightColor (captions: the key word). */
  keyword?: string;
  highlightColor?: string | null;
  /** Word by word, timed to the speech: the spoken word lights up, pops, gets a box, or words appear one by one. */
  karaoke?: Karaoke;
  /** Keyframes of position and size, key times in seconds from the text's start. */
  keys?: TextKey[];
}

export interface AudioItem {
  id: string;
  mediaId: string;
  kind: 'music' | 'voiceover' | 'sfx';
  start: number; // timeline position
  in: number;
  out: number;
  volume: number;
  /** Music only: get quieter while someone speaks (default on), and fade in/out in seconds. */
  duck?: boolean;
  fadeIn?: number;
  fadeOut?: number;
  /** Voice effect (narration). */
  voice?: VoiceFx;
}

/** A video or photo shown on top of the main video (picture-in-picture). */
export type MaskId = 'none' | 'circle' | 'heart' | 'star' | 'rect' | 'fade-top' | 'fade-bottom';
export type BlendId = 'normal' | 'screen' | 'multiply' | 'overlay' | 'lighten' | 'darken' | 'difference' | 'color-dodge';

export interface Overlay {
  id: string;
  mediaId: string;
  start: number; // timeline position
  in: number; // inside the source (photos: 0)
  out: number;
  /** Center of the layer (0..1 of the frame) and its width as a share of the frame width. */
  x: number;
  y: number;
  scale: number;
  round: boolean;
  border: boolean;
  /** Shape the layer is cut to, how it mixes with the video below, see-through (0..1), and a colour to remove (green screen). */
  mask?: MaskId;
  blend?: BlendId;
  opacity?: number;
  key?: { color: string; amount: number } | null;
  /** Keyframes of position, size and see-through, key times in source seconds. */
  keys?: LayerKey[];
  /** Remove the background behind the person (on-device model). */
  cutout?: boolean;
}

export interface Project {
  version: 1;
  id: string;
  name: string;
  media: Record<string, MediaRef>;
  clips: Clip[];
  texts: TextItem[];
  audio: AudioItem[];
  /** Picture-in-picture layers on top of the main video. */
  overlays?: Overlay[];
  /** Shape of the finished video. Missing = 9:16. */
  format?: Format;
  updatedAt: number;
}

export const uid = () => Math.random().toString(36).slice(2, 10);

export function emptyProject(): Project {
  return { version: 1, id: uid(), name: 'הפרויקט הראשון שלי', media: {}, clips: [], texts: [], audio: [], updatedAt: Date.now() };
}

// ---------- speed ramps ----------
/** Speed multiplier at source progress p (0..1) for each ramp preset. Never below 0.2. */
export function rampRate(ramp: RampId | undefined, p: number): number {
  switch (ramp) {
    case 'montage': return 0.35 + 1.9 * Math.abs(2 * p - 1) ** 1.5; // fast - slow - fast
    case 'hero': return 1 - 0.75 * Math.exp(-(((p - 0.5) / 0.16) ** 2)); // normal - slow moment - normal
    case 'bullet': return Math.max(0.2, 2.4 - 2.2 * p); // fast, then very slow
    case 'flash-in': return 0.35 + 2.1 * p; // slow, then fast
    default: return 1;
  }
}

const N = 64;
const tables = new Map<string, Float64Array>();
/** Cumulative output time (as a fraction of the plain length) at N+1 source points. */
function rampTable(ramp: RampId): Float64Array {
  let t = tables.get(ramp);
  if (!t) {
    t = new Float64Array(N + 1);
    for (let i = 1; i <= N; i++) t[i] = t[i - 1] + 1 / N / rampRate(ramp, (i - 0.5) / N);
    tables.set(ramp, t);
  }
  return t;
}
const hasRamp = (c: Clip) => !!c.ramp && c.ramp !== 'none';

export const clipLength = (c: Clip) => (c.freeze ? c.freeze : ((c.out - c.in) / c.speed) * (hasRamp(c) ? rampTable(c.ramp!)[N] : 1));

/** Source time for a local (output) time inside the clip. */
export function sourceAt(c: Clip, local: number): number {
  if (c.freeze) return c.in; // a held still frame
  if (!hasRamp(c)) return c.in + local * c.speed;
  const tab = rampTable(c.ramp!);
  const base = (c.out - c.in) / c.speed;
  const x = Math.max(0, Math.min(tab[N], local / base));
  let i = 0;
  while (i < N && tab[i + 1] < x) i++;
  const f = (x - tab[i]) / Math.max(1e-9, tab[i + 1] - tab[i]);
  return c.in + ((i + Math.min(1, f)) / N) * (c.out - c.in);
}

/** Local (output) time for a source time inside the clip (inverse of sourceAt). */
export function localAt(c: Clip, source: number): number {
  if (c.freeze) return 0;
  if (!hasRamp(c)) return (source - c.in) / c.speed;
  const tab = rampTable(c.ramp!);
  const p = Math.max(0, Math.min(1, (source - c.in) / Math.max(1e-9, c.out - c.in))) * N;
  const i = Math.min(N - 1, Math.floor(p));
  return (tab[i] + (p - i) * (tab[i + 1] - tab[i])) * ((c.out - c.in) / c.speed);
}

/** Playback rate at a local time (for the live preview). */
export function rateAt(c: Clip, local: number): number {
  if (c.freeze) return 0;
  return c.speed * (hasRamp(c) ? rampRate(c.ramp, (sourceAt(c, local) - c.in) / Math.max(1e-9, c.out - c.in)) : 1);
}

/** Start time of each clip on the timeline, plus total duration. */
export function layout(p: Project): { starts: number[]; duration: number } {
  const starts: number[] = [];
  let t = 0;
  for (const c of p.clips) { starts.push(t); t += clipLength(c); }
  const textEnd = Math.max(0, ...p.texts.map((x) => x.start + x.duration));
  const audioEnd = Math.max(0, ...p.audio.map((a) => a.start + (a.out - a.in)));
  return { starts, duration: Math.max(t, p.clips.length ? 0 : Math.max(textEnd, audioEnd)) };
}

/** Which clip plays at timeline time t, and where inside the source. */
export function clipAt(p: Project, t: number): { index: number; clip: Clip; local: number; source: number } | null {
  const { starts } = layout(p);
  for (let i = 0; i < p.clips.length; i++) {
    const c = p.clips[i];
    const len = clipLength(c);
    if (t < starts[i] + len || i === p.clips.length - 1) {
      const local = Math.min(Math.max(0, t - starts[i]), len);
      return { index: i, clip: c, local, source: sourceAt(c, local) };
    }
  }
  return null;
}

/** Basic validation so a broken plan (e.g. from AI) is never applied. */
export function validate(p: Project): string[] {
  const errs: string[] = [];
  if (p.version !== 1) errs.push('version');
  for (const c of p.clips) {
    const m = p.media[c.mediaId];
    if (!m) errs.push(`clip ${c.id}: missing media`);
    else if (c.in < 0 || c.out > m.duration + 0.05 || c.out - c.in < 0.05) errs.push(`clip ${c.id}: bad range`);
    if (!(c.speed >= 0.1 && c.speed <= 10)) errs.push(`clip ${c.id}: bad speed`);
  }
  for (const t of p.texts) if (t.duration <= 0) errs.push(`text ${t.id}: bad duration`);
  return errs;
}
