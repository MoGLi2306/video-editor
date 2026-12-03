// Moving a clip (long-press): like pro editors, every clip shrinks to a small square in one row,
// so a clip can be dragged anywhere in the video, however long it is. Release to drop it there.
import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { project, change } from '../../../project/store';
import { thumbnails } from '../../../engine/library';
import { select } from '../state';

/** The clip being moved and where the finger is (screen x). */
export const reorder = signal<{ id: string; x: number } | null>(null);

const GAP = 6;

/** Starts the move: follows the finger anywhere on the page until it is lifted. */
export function startReorder(id: string, x: number) {
  reorder.value = { id, x };
  navigator.vibrate?.(10);
  const move = (ev: PointerEvent) => { if (reorder.value) reorder.value = { id, x: ev.clientX }; };
  const blockScroll = (ev: TouchEvent) => ev.preventDefault();
  const end = (ev: PointerEvent) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    window.removeEventListener('touchmove', blockScroll);
    const r = reorder.value;
    reorder.value = null;
    if (!r || ev.type === 'pointercancel') return;
    const clips = project.value.clips;
    const from = clips.findIndex((c) => c.id === id);
    const to = targetIndex(ev.clientX, clips.length);
    if (from >= 0 && to !== from) {
      change((p) => { const [c] = p.clips.splice(from, 1); p.clips.splice(to, 0, c); });
      select({ kind: 'clip', id });
    }
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  window.addEventListener('touchmove', blockScroll, { passive: false });
}

/** Square size and where the row starts, so every clip fits on the screen. */
function layoutRow(n: number) {
  const W = window.innerWidth;
  const size = Math.max(28, Math.min(56, (W - 32) / n - GAP));
  const rowW = n * (size + GAP) - GAP;
  return { size, left: (W - rowW) / 2 };
}

function targetIndex(x: number, n: number) {
  const { size, left } = layoutRow(n);
  return Math.max(0, Math.min(n - 1, Math.floor((x - left) / (size + GAP))));
}

export function ReorderStrip() {
  const r = reorder.value;
  const p = project.value;
  if (!r) return null;
  const n = p.clips.length;
  const { size, left } = layoutRow(n);
  const from = p.clips.findIndex((c) => c.id === r.id);
  const to = targetIndex(r.x, n);
  // the others close up around the gap where the moved clip would land
  const order = p.clips.filter((c) => c.id !== r.id);
  return (
    <div class="reorder" dir="ltr" aria-live="polite">
      <p class="reorder-hint">גרור למקום החדש ושחרר</p>
      {order.map((c, k) => {
        const slot = k >= to ? k + 1 : k;
        return <Square key={c.id} mediaId={c.mediaId} x={left + slot * (size + GAP)} size={size} />;
      })}
      {from >= 0 && <Square mediaId={p.clips[from].mediaId} x={Math.min(window.innerWidth - size, Math.max(0, r.x - size / 2))} size={size} lifted />}
    </div>
  );
}

function Square({ mediaId, x, size, lifted }: { mediaId: string; x: number; size: number; lifted?: boolean }) {
  const m = project.value.media[mediaId];
  const [src, setSrc] = useState<string>('');
  useEffect(() => { if (m) void thumbnails(m).then((t) => setSrc(t[0] ?? '')); }, [m?.id]);
  return (
    <div class={`rsq ${lifted ? 'lifted' : ''}`} style={{ left: `${x}px`, width: `${size}px`, height: `${size}px` }}>
      {src && <img src={src} alt="" draggable={false} />}
    </div>
  );
}
