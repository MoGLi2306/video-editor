// From the user's brief + clip analyses: up to 3 questions, a short plan to approve, then the edit itself.
import { generateJson } from '../ai/gemini';
import type { TransitionId } from '../../project/types';
import type { ClipAnalysis } from './analyze-ai';

export type StyleId = 'vlog' | 'action' | 'calm' | 'guide';
export const STYLES: { id: StyleId; label: string; rules: string; transition: TransitionId; cut: [number, number] }[] = [
  { id: 'vlog', label: 'וולוג יומי', transition: 'zoom', cut: [2, 5],
    rules: 'Daily travel vlog: tell the day in order, mix places and the talking parts, cuts every 2-5 seconds, keep full spoken sentences.' },
  { id: 'action', label: 'אקשן קצבי', transition: 'flash', cut: [0.8, 2.2],
    rules: 'Fast action edit: short punchy cuts of 0.8-2.2 seconds, the most dynamic moments, little talking.' },
  { id: 'calm', label: 'סיכום יום רגוע', transition: 'fade-black', cut: [3, 6],
    rules: 'Calm end-of-day summary: longer shots of 3-6 seconds, beautiful views, gentle pace.' },
  { id: 'guide', label: 'מדריך / המלצה', transition: 'none', cut: [2.5, 7],
    rules: 'Guide or recommendation: built around what is said, keep explanations whole, show what is being talked about.' },
];

export interface ClipInfo { mediaId: string; name: string; duration: number; analysis: ClipAnalysis }

function brief(clips: ClipInfo[]): string {
  return clips.map((c, i) => [
    `Clip ${i + 1} (id ${c.mediaId}, ${c.duration.toFixed(1)}s, quality ${c.analysis.quality}/10, tags: ${c.analysis.tags.join(', ')}):`,
    `  ${c.analysis.description}`,
    `  highlights: ${c.analysis.highlights.map((h) => `${h.start.toFixed(1)}-${h.end.toFixed(1)}s (${h.score}) ${h.reason}`).join('; ') || 'none'}`,
    `  speech: ${c.analysis.speech.map((s) => `${s.start.toFixed(1)}-${s.end.toFixed(1)}s "${s.text}"`).join('; ') || 'none'}`,
    `  avoid: ${c.analysis.avoid.map((a) => `${a.start.toFixed(1)}-${a.end.toFixed(1)}s ${a.reason}`).join('; ') || 'none'}`,
  ].join('\n')).join('\n');
}

export interface Plan { questions: string[]; title: string; opening: string; structure: string[]; lengthSec: number }

const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    questions: { type: 'array', items: { type: 'string' } },
    title: { type: 'string' },
    opening: { type: 'string' },
    structure: { type: 'array', items: { type: 'string' } },
    lengthSec: { type: 'number' },
  },
  required: ['questions', 'title', 'opening', 'structure', 'lengthSec'],
};

/** Asks only if something essential is missing (at most 3), and proposes a short plan in Hebrew. */
export async function makePlan(clips: ClipInfo[], request: string, style: StyleId, lengthSec: number, answers: string, signal: AbortSignal, onWait: (s: number) => void): Promise<Plan> {
  const st = STYLES.find((s) => s.id === style)!;
  const res = await generateJson<Plan>({
    signal, onWait, schema: PLAN_SCHEMA,
    parts: [{ text: [
      'You are a TikTok video editor. The user (Hebrew speaker, travelling in South America) wants an edit from these clips.',
      `User request: "${request || '(none)'}"`,
      `Style: ${st.label}. ${st.rules}`,
      `Target length: about ${lengthSec} seconds.`,
      answers ? `Answers to your earlier questions: ${answers}` : '',
      'Clips:', brief(clips),
      answers
        ? 'Do not ask more questions: return questions as an empty list.'
        : 'questions: ask at most 3 short questions in Hebrew ONLY if something essential is missing to make a good edit. Usually return an empty list.',
      'Then a short plan in Hebrew: title, opening (what happens in the first 2 seconds - it must be the strongest hook), structure (3-6 short bullet lines), lengthSec.',
    ].filter(Boolean).join('\n') }],
  });
  return {
    questions: (res.questions ?? []).map(String).filter(Boolean).slice(0, 3),
    title: String(res.title ?? ''), opening: String(res.opening ?? ''),
    structure: (res.structure ?? []).map(String).slice(0, 6), lengthSec: Number(res.lengthSec) || lengthSec,
  };
}

export interface EditSegment { mediaId: string; start: number; end: number; reason: string }
export interface Edit { segments: EditSegment[]; title: string | null }

const EDIT_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    segments: { type: 'array', items: { type: 'object', properties: {
      mediaId: { type: 'string' }, start: { type: 'number' }, end: { type: 'number' }, reason: { type: 'string' } },
      required: ['mediaId', 'start', 'end', 'reason'] } },
  },
  required: ['segments'],
};

export async function makeEdit(clips: ClipInfo[], request: string, style: StyleId, plan: Plan, signal: AbortSignal, onWait: (s: number) => void): Promise<Edit> {
  const st = STYLES.find((s) => s.id === style)!;
  const res = await generateJson<{ title?: string; segments: EditSegment[] }>({
    signal, onWait, schema: EDIT_SCHEMA,
    parts: [{ text: [
      'Build the edit as an ordered list of segments taken from the clips below.',
      `User request: "${request || '(none)'}". Style: ${st.label}. ${st.rules}`,
      `Approved plan: ${plan.title}. Opening: ${plan.opening}. Structure: ${plan.structure.join(' / ')}.`,
      `Total length must be close to ${Math.round(plan.lengthSec)} seconds (sum of end-start).`,
      'Rules:',
      '- The first segment is the strongest hook and lasts at most 2 seconds before the next cut or is itself gripping.',
      `- Typical segment length ${st.cut[0]}-${st.cut[1]} seconds.`,
      '- Never cut inside a spoken sentence: a segment that contains speech must include the whole sentence (use the speech times).',
      '- Do not use the "avoid" ranges. Prefer high-score highlights. Do not repeat the same moment.',
      '- mediaId must be one of the clip ids. Times are seconds inside that clip.',
      '- reason: one short Hebrew line (max 10 words) saying why this part was chosen.',
      '- title: an optional short on-screen title in Hebrew for the opening (max 4 words), or empty.',
      'Clips:', brief(clips),
    ].join('\n') }],
  });
  return { segments: res.segments ?? [], title: res.title?.trim() || null };
}
