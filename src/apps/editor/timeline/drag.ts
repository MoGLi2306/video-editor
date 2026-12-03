// Dragging an edge of a timeline item (trim). Shared by clips, texts, music and layers.
// - the edge stays under the finger, also while the timeline scrolls by itself near the screen edge
// - the edge snaps to the playhead (with a short vibration), like pro editors
import { signal } from '@preact/signals';

/** Set while an edge is dragged. shift: px the whole timeline content is moved right
 *  (trimming a clip's start: everything before it follows the finger, everything after stays). */
export const trimming = signal<{ shift: number } | null>(null);

const SNAP_PX = 10;
const EDGE_PX = 44; // finger this close to the screen edge: the timeline scrolls
const SCROLL_PX = 7; // per animation frame

export function dragEdge(e: PointerEvent, edgeX: number, onDelta: (dx: number) => void, onEnd: (cancelled: boolean) => void) {
  e.stopPropagation();
  e.preventDefault();
  const el = e.currentTarget as HTMLElement;
  el.setPointerCapture(e.pointerId);
  const sc = document.querySelector('.tl-scroll') as HTMLElement;
  const box = sc.getBoundingClientRect();
  const playX = box.left + box.width / 2;
  const x0 = e.clientX, scroll0 = sc.scrollLeft;
  let x = x0, raf = 0, snapped = false;
  trimming.value = { shift: 0 };

  const apply = () => {
    let dx = x - x0 + (sc.scrollLeft - scroll0);
    const edgeOnScreen = edgeX + (x - x0);
    if (Math.abs(edgeOnScreen - playX) < SNAP_PX) {
      dx += playX - edgeOnScreen;
      if (!snapped) navigator.vibrate?.(8);
      snapped = true;
    } else snapped = false;
    onDelta(dx);
  };
  const tick = () => {
    const dir = x < box.left + EDGE_PX ? -1 : x > box.right - EDGE_PX ? 1 : 0;
    if (dir) {
      const before = sc.scrollLeft;
      sc.scrollLeft += dir * SCROLL_PX;
      if (sc.scrollLeft !== before) apply();
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  const move = (ev: PointerEvent) => { x = ev.clientX; apply(); };
  const up = (ev: PointerEvent) => {
    cancelAnimationFrame(raf);
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', up);
    onEnd(ev.type === 'pointercancel');
  };
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
}
