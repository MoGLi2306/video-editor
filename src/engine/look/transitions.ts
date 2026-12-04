// Transitions at the cuts: what the picture does around each cut.
import type { Clip, TransitionId } from '../../project/types';
import { noise } from './effects';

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

/** Cut times on the timeline with the transition that plays there. */
export function cutsOf(clips: Clip[], starts: number[]) {
  return clips.slice(1).map((c, i) => ({ time: starts[i + 1], type: c.transition }));
}
