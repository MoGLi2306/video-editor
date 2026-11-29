// The edit plan: the single source of truth. Manual edits, AI and chat all change this JSON.
// Times are in seconds. Source files are never modified.

export const OUTPUT = { width: 1080, height: 1920, fps: 30 } as const;

export interface MediaRef {
  id: string;
  name: string;
  kind: 'video' | 'audio';
  duration: number;
  width: number;
  height: number;
  fps: number | null;
  hasAudio: boolean;
  /** True once the file was copied into app storage, so it survives closing the app. */
  stored: boolean;
}

export type FilterId = 'none' | 'vivid' | 'warm' | 'cool' | 'mono' | 'film' | 'fade';
export type TransitionId = 'none' | 'fade-black' | 'flash' | 'zoom' | 'blur';
export type TextAnim = 'none' | 'fade' | 'pop' | 'slide';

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
}

export interface AudioItem {
  id: string;
  mediaId: string;
  kind: 'music' | 'voiceover';
  start: number; // timeline position
  in: number;
  out: number;
  volume: number;
}

export interface Project {
  version: 1;
  id: string;
  name: string;
  media: Record<string, MediaRef>;
  clips: Clip[];
  texts: TextItem[];
  audio: AudioItem[];
  updatedAt: number;
}

export const uid = () => Math.random().toString(36).slice(2, 10);

export function emptyProject(): Project {
  return { version: 1, id: uid(), name: 'פרויקט חדש', media: {}, clips: [], texts: [], audio: [], updatedAt: Date.now() };
}

export const clipLength = (c: Clip) => (c.out - c.in) / c.speed;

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
      return { index: i, clip: c, local, source: c.in + local * c.speed };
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
