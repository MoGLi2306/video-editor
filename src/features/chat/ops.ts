// Editing chat: Gemini answers only with structured operations. The app checks them, applies them to a copy,
// lists what changed, and changes the project only after the user approves.
import { clipLength, layout, uid, validate, type Adjust, type EffectId, type FilterId, type MotionId, type Project, type TransitionId, type VoiceFx } from '../../project/types';
import { EFFECT_LIST, FILTER_LIST, FONTS, MOTION_LIST, TRANSITION_LIST } from '../../engine/look';
import { VOICE_FX } from '../../engine/voicefx';
import type { ClipAnalysis } from '../autoedit/analyze-ai';

export interface Op {
  op: 'trim' | 'delete_clip' | 'move_clip' | 'speed' | 'volume' | 'filter' | 'transition'
    | 'add_text' | 'edit_text' | 'delete_text' | 'delete_captions' | 'caption_style'
    | 'effect' | 'motion' | 'mirror' | 'voice' | 'adjust';
  /** 1-based clip number, or 0 for all clips. */
  clip?: number;
  to?: number;
  start?: number;
  end?: number;
  value?: number;
  muted?: boolean;
  name?: string;
  text?: string;
  id?: string;
  duration?: number;
  y?: number;
  size?: number;
}

export interface Answer { understood: boolean; reply: string; operations: Op[] }

export const SCHEMA = {
  type: 'object',
  properties: {
    understood: { type: 'boolean' },
    reply: { type: 'string' },
    operations: { type: 'array', items: { type: 'object', properties: {
      op: { type: 'string', enum: ['trim', 'delete_clip', 'move_clip', 'speed', 'volume', 'filter', 'transition', 'add_text', 'edit_text', 'delete_text', 'delete_captions', 'caption_style', 'effect', 'motion', 'mirror', 'voice', 'adjust'] },
      clip: { type: 'integer' }, to: { type: 'integer' }, start: { type: 'number' }, end: { type: 'number' },
      value: { type: 'number' }, muted: { type: 'boolean' }, name: { type: 'string' }, text: { type: 'string' },
      id: { type: 'string' }, duration: { type: 'number' }, y: { type: 'number' }, size: { type: 'number' },
    }, required: ['op'] } },
  },
  required: ['understood', 'reply', 'operations'],
};

export const RULES = [
  'Operations you may use (clip numbers start at 1; clip 0 means all clips):',
  '- trim {clip, start, end}: new start/end in seconds INSIDE the source file of that clip (see its "source" range).',
  '- delete_clip {clip}  - move_clip {clip, to}',
  '- speed {clip, value} value 0.25-4  - volume {clip, value 0-2, muted?}',
  `- filter {clip, name} name one of: ${FILTER_LIST.map((f) => f.id).join(', ')}; value = strength 0-1 (optional)`,
  `- transition {clip, name} transition before that clip, name one of: ${TRANSITION_LIST.map((t) => t.id).join(', ')}`,
  '- add_text {text, start, duration} (timeline seconds)  - edit_text {id, text?, start?, duration?}  - delete_text {id}',
  '- delete_captions {}  - caption_style {size? 40-140, y? 0.15-0.78}',
  `- effect {clip, name} name one of: ${EFFECT_LIST.map((e) => e.id).join(', ')}  - motion {clip, name} name one of: ${MOTION_LIST.map((m) => m.id).join(', ')}, value = strength 0-1`,
  `- mirror {clip}  - voice {clip, name} voice effect on the clip sound, one of: ${VOICE_FX.map((v) => v.id).join(', ')}`,
  '- adjust {clip, name, value} name one of: brightness, contrast, saturation, warmth; value -1..1 (0 = unchanged)',
  'If the request is unclear or cannot be done with these operations (e.g. adding new footage, music from the internet, special effects that do not exist),',
  'set understood=false, explain briefly in Hebrew in reply, and return no operations. Never pretend something was done.',
  'reply: one or two short Hebrew sentences saying what you will change.',
].join('\n');

/** Project description for the model: numbered clips with what they show and what is said. */
export function describe(p: Project, analyses: Map<string, ClipAnalysis>): string {
  const { starts, duration } = layout(p);
  const lines = [`Total length ${duration.toFixed(1)}s, ${p.clips.length} clips.`];
  p.clips.forEach((c, i) => {
    const a = analyses.get(c.mediaId);
    const said = a?.speech.filter((s) => s.end > c.in && s.start < c.out).map((s) => `"${s.text}"`).join(' ') ?? '';
    lines.push(`Clip ${i + 1}: timeline ${starts[i].toFixed(1)}-${(starts[i] + clipLength(c)).toFixed(1)}s, source ${c.in.toFixed(1)}-${c.out.toFixed(1)}s of "${p.media[c.mediaId]?.name}" (file length ${p.media[c.mediaId]?.duration.toFixed(1)}s), speed ${c.speed}, volume ${c.volume}${c.muted ? ' muted' : ''}, filter ${c.filter}, transition ${c.transition}`
      + (a ? `. Shows: ${a.description}` : '') + (said ? `. Said: ${said}` : '') + (c.note ? `. Chosen because: ${c.note}` : ''));
  });
  const texts = p.texts.filter((t) => !t.caption);
  if (texts.length) lines.push('Texts: ' + texts.map((t) => `[id ${t.id}] "${t.text}" at ${t.start.toFixed(1)}s for ${t.duration.toFixed(1)}s`).join('; '));
  const caps = p.texts.filter((t) => t.caption);
  if (caps.length) lines.push(`Captions: ${caps.length} (size ${caps[0].size}, height ${caps[0].y.toFixed(2)}).`);
  return lines.join('\n');
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const isFilter = (n?: string): n is FilterId => FILTER_LIST.some((f) => f.id === n);
const isTransition = (n?: string): n is TransitionId => TRANSITION_LIST.some((t) => t.id === n);

/** Applies operations to a copy. Returns the copy and the operations that could not be used. */
export function applyOps(p: Project, ops: Op[]): { draft: Project; rejected: string[] } {
  const d: Project = structuredClone(p);
  const rejected: string[] = [];
  // clip numbers refer to the ORIGINAL order, even after deletes or moves in the same answer
  const byNumber = d.clips.map((c) => c.id);
  const targets = (n?: number) => (n === 0 ? d.clips : d.clips.filter((c) => c.id === byNumber[(n ?? -1) - 1]));
  for (const o of ops) {
    const cs = targets(o.clip);
    const need = ['trim', 'delete_clip', 'move_clip', 'speed', 'volume', 'filter', 'transition', 'effect', 'motion', 'mirror', 'voice', 'adjust'].includes(o.op);
    if (need && !cs.length) { rejected.push(`${o.op}: אין קליפ מספר ${o.clip}`); continue; }
    switch (o.op) {
      case 'trim': for (const c of cs) {
        const len = d.media[c.mediaId]?.duration ?? c.out;
        const s = clamp(o.start ?? c.in, 0, len), e = clamp(o.end ?? c.out, 0, len);
        if (e - s < 0.3) { rejected.push('trim: קטע קצר מדי'); continue; }
        c.in = s; c.out = e;
      } break;
      case 'delete_clip': { const ids = new Set(cs.map((c) => c.id)); d.clips = d.clips.filter((c) => !ids.has(c.id)); break; }
      case 'move_clip': {
        const c = cs[0];
        const from = d.clips.indexOf(c);
        const to = clamp((o.to ?? 1) - 1, 0, d.clips.length - 1);
        d.clips.splice(from, 1); d.clips.splice(to, 0, c);
        break;
      }
      case 'speed': for (const c of cs) c.speed = clamp(o.value ?? 1, 0.25, 4); break;
      case 'volume': for (const c of cs) { if (o.value != null) c.volume = clamp(o.value, 0, 2); if (o.muted != null) c.muted = o.muted; } break;
      case 'filter':
        if (!isFilter(o.name)) { rejected.push(`filter: אין פילטר בשם ${o.name}`); break; }
        for (const c of cs) { c.filter = o.name; if (o.value != null) c.filterAmount = clamp(o.value, 0, 1); }
        break;
      case 'transition':
        if (!isTransition(o.name)) { rejected.push(`transition: אין מעבר בשם ${o.name}`); break; }
        for (const c of cs) if (d.clips.indexOf(c) > 0) c.transition = o.name;
        break;
      case 'add_text':
        if (!o.text?.trim()) { rejected.push('add_text: טקסט ריק'); break; }
        d.texts.push({ id: uid(), text: o.text.trim(), start: Math.max(0, o.start ?? 0), duration: clamp(o.duration ?? 3, 0.5, 20),
          font: FONTS[0].family, size: 110, color: '#ffffff', stroke: '#000000', background: null, bold: true, x: 0.44, y: 0.4, anim: 'pop' });
        break;
      case 'edit_text': {
        const t = d.texts.find((x) => x.id === o.id);
        if (!t) { rejected.push(`edit_text: אין טקסט ${o.id}`); break; }
        if (o.text != null) t.text = o.text;
        if (o.start != null) t.start = Math.max(0, o.start);
        if (o.duration != null) t.duration = clamp(o.duration, 0.3, 20);
        break;
      }
      case 'delete_text': {
        const before = d.texts.length;
        d.texts = d.texts.filter((x) => x.id !== o.id);
        if (d.texts.length === before) rejected.push(`delete_text: אין טקסט ${o.id}`);
        break;
      }
      case 'delete_captions': d.texts = d.texts.filter((x) => !x.caption); break;
      case 'effect':
        if (!EFFECT_LIST.some((e) => e.id === o.name)) { rejected.push(`effect: אין אפקט בשם ${o.name}`); break; }
        for (const c of cs) c.effect = o.name as EffectId;
        break;
      case 'motion':
        if (!MOTION_LIST.some((m) => m.id === o.name)) { rejected.push(`motion: אין תנועה בשם ${o.name}`); break; }
        for (const c of cs) { c.motion = o.name as MotionId; c.motionStrength = clamp(o.value ?? c.motionStrength ?? 0.5, 0.1, 1); }
        break;
      case 'mirror': for (const c of cs) c.flip = !c.flip; break;
      case 'voice':
        if (!VOICE_FX.some((v) => v.id === o.name)) { rejected.push(`voice: אין אפקט קול בשם ${o.name}`); break; }
        for (const c of cs) c.voice = o.name as VoiceFx;
        break;
      case 'adjust': {
        const key = o.name as keyof Adjust;
        if (!['brightness', 'contrast', 'saturation', 'warmth'].includes(key)) { rejected.push(`adjust: לא מכיר ${o.name}`); break; }
        for (const c of cs) c.adjust = { ...(c.adjust ?? { brightness: 0, contrast: 0, saturation: 0, warmth: 0 }), [key]: clamp(o.value ?? 0, -1, 1) };
        break;
      }
      case 'caption_style': for (const t of d.texts) if (t.caption) {
        if (o.size != null) t.size = clamp(o.size, 40, 140);
        if (o.y != null) t.y = clamp(o.y, 0.15, 0.78);
      } break;
      default: rejected.push(`פעולה לא מוכרת: ${(o as Op).op}`);
    }
  }
  const errs = validate(d);
  if (errs.length) return { draft: p, rejected: [...rejected, 'השינוי לא תקין ולכן לא הוחל'] };
  return { draft: d, rejected };
}

const sec = (n: number) => `${n.toFixed(1)} שנ׳`;
const fname = (id: TransitionId | FilterId) => [...FILTER_LIST, ...TRANSITION_LIST].find((x) => x.id === id)?.label ?? id;

/** Human-readable list of differences between two versions of the project. */
export function diff(a: Project, b: Project): string[] {
  const out: string[] = [];
  const la = layout(a).duration, lb = layout(b).duration;
  const before = new Map(a.clips.map((c, i) => [c.id, { c, i }]));
  const after = new Map(b.clips.map((c, i) => [c.id, { c, i }]));
  for (const [id, { i }] of before) if (!after.has(id)) out.push(`קליפ ${i + 1} נמחק`);
  for (const [id, { c, i }] of after) {
    const old = before.get(id);
    if (!old) { out.push(`נוסף קליפ במקום ${i + 1}`); continue; }
    const n = `קליפ ${old.i + 1}`;
    if (old.i !== i) out.push(`${n} עבר למקום ${i + 1}`);
    if (Math.abs(clipLength(old.c) - clipLength(c)) > 0.05 || old.c.in !== c.in) out.push(`${n}: ${sec(clipLength(old.c))} ← ${sec(clipLength(c))}`);
    if (old.c.speed !== c.speed) out.push(`${n}: מהירות ${old.c.speed}x ← ${c.speed}x`);
    if (old.c.volume !== c.volume || old.c.muted !== c.muted) out.push(`${n}: ${c.muted ? 'הושתק' : `עוצמה ${Math.round(c.volume * 100)}%`}`);
    if (old.c.filter !== c.filter) out.push(`${n}: פילטר ${fname(c.filter)}`);
    if (old.c.transition !== c.transition) out.push(`${n}: מעבר ${fname(c.transition)}`);
    if ((old.c.effect ?? 'none') !== (c.effect ?? 'none')) out.push(`${n}: אפקט ${EFFECT_LIST.find((e) => e.id === c.effect)?.label ?? 'ללא'}`);
    if ((old.c.motion ?? 'none') !== (c.motion ?? 'none')) out.push(`${n}: תנועה ${MOTION_LIST.find((m) => m.id === c.motion)?.label ?? 'ללא'}`);
    if (!!old.c.flip !== !!c.flip) out.push(`${n}: ${c.flip ? 'הפוך במראה' : 'בלי מראה'}`);
    if ((old.c.voice ?? 'none') !== (c.voice ?? 'none')) out.push(`${n}: אפקט קול ${VOICE_FX.find((v) => v.id === c.voice)?.label ?? 'רגיל'}`);
    if (JSON.stringify(old.c.adjust ?? null) !== JSON.stringify(c.adjust ?? null)) out.push(`${n}: התאמת צבע השתנתה`);
  }
  const ta = new Map(a.texts.map((t) => [t.id, t])), tb = new Map(b.texts.map((t) => [t.id, t]));
  const capsA = a.texts.filter((t) => t.caption).length, capsB = b.texts.filter((t) => t.caption).length;
  if (capsA && !capsB) out.push('כל הכתוביות נמחקו');
  for (const [id, t] of tb) if (!ta.has(id) && !t.caption) out.push(`נוסף טקסט: "${t.text}"`);
  for (const [id, t] of ta) if (!tb.has(id) && !t.caption) out.push(`נמחק טקסט: "${t.text}"`);
  for (const [id, t] of tb) { const o = ta.get(id); if (o && !t.caption && (o.text !== t.text || o.start !== t.start || o.duration !== t.duration)) out.push(`טקסט עודכן: "${t.text}"`); }
  const ca = a.texts.find((t) => t.caption), cb = b.texts.find((t) => t.caption);
  if (ca && cb && (ca.size !== cb.size || ca.y !== cb.y)) out.push('סגנון הכתוביות השתנה');
  if (Math.abs(la - lb) > 0.05) out.push(`אורך הסרטון: ${sec(la)} ← ${sec(lb)}`);
  return out;
}
