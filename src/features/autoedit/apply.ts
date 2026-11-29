// Turns Gemini's segment list into the project: safe cut points, style transitions, opening title, captions.
import { change, project } from '../../project/store';
import { uid, type Clip, type TextItem } from '../../project/types';
import { FONTS } from '../../engine/look';
import type { ClipInfo, Edit, StyleId } from './plan';
import { STYLES } from './plan';
import { splitLong } from '../captions/transcribe';

export interface Applied { count: number; seconds: number; dropped: number }

/** Never cut in the middle of a spoken sentence: widen the segment to the sentence edges. */
function safeRange(start: number, end: number, info: ClipInfo): [number, number] {
  let s = start, e = end;
  for (const sp of info.analysis.speech) {
    if (sp.start < s && s < sp.end - 0.1) s = sp.start;
    if (sp.start + 0.1 < e && e < sp.end) e = sp.end + 0.1;
  }
  s = Math.max(0, s);
  e = Math.min(info.duration, e);
  return [s, e];
}

export function applyEdit(edit: Edit, clips: ClipInfo[], style: StyleId, withCaptions: boolean): Applied {
  const byId = new Map(clips.map((c) => [c.mediaId, c]));
  const st = STYLES.find((s) => s.id === style)!;
  const fresh: Clip[] = [];
  let dropped = 0;
  for (const seg of edit.segments) {
    const info = byId.get(seg.mediaId);
    const m = project.value.media[seg.mediaId];
    if (!info || !m) { dropped++; continue; }
    const [s, e] = safeRange(Number(seg.start) || 0, Number(seg.end) || 0, info);
    if (e - s < 0.6) { dropped++; continue; }
    fresh.push({
      id: uid(), mediaId: seg.mediaId, in: s, out: e, speed: 1, volume: 1, muted: false,
      frame: { x: 0.5, y: 0.5, zoom: 1 }, filter: 'none', filterAmount: 1,
      transition: 'none', note: String(seg.reason ?? '').slice(0, 80),
    });
  }
  if (!fresh.length) throw new Error('Gemini לא החזיר קטעים שאפשר להשתמש בהם. נסה שוב או שנה את התיאור.');

  // style transitions: calm everywhere, the others at a few cuts so it doesn't get tiring
  fresh.forEach((c, i) => {
    if (i === 0 || st.transition === 'none') return;
    if (style === 'calm' || i % 3 === 0) c.transition = st.transition;
  });

  // timeline positions, for the title and the captions
  const starts: number[] = [];
  let t = 0;
  for (const c of fresh) { starts.push(t); t += c.out - c.in; }

  const texts: TextItem[] = [];
  if (edit.title) {
    texts.push({ id: uid(), text: edit.title, start: 0, duration: Math.min(2.5, fresh[0].out - fresh[0].in), font: FONTS[3].family,
      size: 120, color: '#ffffff', stroke: '#000000', background: null, bold: false, x: 0.44, y: 0.32, anim: 'pop' });
  }
  if (withCaptions) {
    fresh.forEach((c, i) => {
      const info = byId.get(c.mediaId)!;
      for (const sp of info.analysis.speech) {
        const a = Math.max(sp.start, c.in), b = Math.min(sp.end, c.out);
        if (b - a < 0.3) continue;
        for (const piece of splitLong({ start: starts[i] + (a - c.in), end: starts[i] + (b - c.in), text: sp.text })) texts.push({ id: uid(), text: piece.text, start: piece.start, duration: piece.end - piece.start, caption: true, font: FONTS[0].family,
          size: 72, color: '#ffffff', stroke: '#000000', background: null, bold: true, x: 0.44, y: 0.7, anim: 'none' });
      }
    });
  }

  change((p) => {
    p.clips = fresh;
    p.texts = [...p.texts.filter((x) => !x.caption && !x.id.startsWith('auto-')), ...texts.map((x) => ({ ...x, id: `auto-${x.id}` }))];
  });
  return { count: fresh.length, seconds: t, dropped };
}
