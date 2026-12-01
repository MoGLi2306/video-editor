// 9:16 preview stage: the playing video, framing, filter, transitions and a canvas with the texts.
import { useEffect, useRef } from 'preact/hooks';
import { project, timeline, change } from '../../../project/store';
import { clipAt, clipLength, OUTPUT } from '../../../project/types';
import { cssFilter, cutsOf, drawTexts, frameAt, sourceRect, transitionAt, SAFE } from '../../../engine/look';
import { player, time, playing } from './player';
import { selection, select } from '../state';
import { fmtTime } from '../ui/format';

export function Preview() {
  const stage = useRef<HTMLDivElement>(null);
  const a = useRef<HTMLVideoElement>(null);
  const b = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);

  useEffect(() => {
    player.attach(a.current!, b.current!);
    player.onFrame = (t) => paint(t);
    const ro = new ResizeObserver(() => paint(time.value));
    ro.observe(stage.current!);
    return () => ro.disconnect();
  }, []);

  // repaint when the project changes (e.g. a filter was picked)
  useEffect(() => { player.seek(time.value); }, [project.value]);

  function paint(t: number) {
    const st = stage.current, cv = canvas.current;
    if (!st || !cv) return;
    const W = st.clientWidth, H = st.clientHeight;
    const k = W / OUTPUT.width;
    const p = project.value;
    const at = clipAt(p, t);
    const tr = transitionAt(t, cutsOf(p.clips, timeline.value.starts));
    for (const v of player.videos) v.style.visibility = 'hidden';
    if (at) {
      const m = p.media[at.clip.mediaId];
      const v = player.video;
      if (m) {
        const r = sourceRect(m.width, m.height, frameAt(at.clip, at.local / Math.max(0.001, clipLength(at.clip))));
        const s = W / r.sw;
        Object.assign(v.style, {
          visibility: 'visible',
          width: `${m.width * s}px`, height: `${m.height * s}px`,
          transform: `translate(${-r.sx * s}px, ${-r.sy * s}px)`,
          filter: cssFilter(at.clip.filter, at.clip.filterAmount, tr.blurPx * k),
        });
      }
      st.style.setProperty('--zoom', String(tr.zoom));
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    if (tr.overlay) { g.globalAlpha = tr.alpha; g.fillStyle = tr.overlay; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    drawTexts(g, p.texts, t, k);
    const sel = selection.value;
    if (sel?.kind === 'text' || drag.current) {
      g.strokeStyle = 'rgba(255,255,255,.35)';
      g.setLineDash([4, 4]);
      g.strokeRect(SAFE.left * W, SAFE.top * H, (SAFE.right - SAFE.left) * W, (SAFE.bottom - SAFE.top) * H);
      g.setLineDash([]);
    }
  }

  // Drag a visible text to move it.
  function onPointerDown(e: PointerEvent) {
    const st = stage.current!;
    const r = st.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    const t = time.value;
    const hit = [...project.value.texts].reverse().find((tx) =>
      t >= tx.start && t <= tx.start + tx.duration && Math.abs(tx.x - x) < 0.3 && Math.abs(tx.y - y) < (tx.size / OUTPUT.height) * 1.2);
    if (hit) {
      select({ kind: 'text', id: hit.id });
      drag.current = { id: hit.id, dx: hit.x - x, dy: hit.y - y };
      st.setPointerCapture(e.pointerId);
    } else if (!playing.value) player.toggle();
    else player.pause();
  }
  function onPointerMove(e: PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const r = stage.current!.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width + d.dx, y = (e.clientY - r.top) / r.height + d.dy;
    const tx = project.value.texts.find((q) => q.id === d.id);
    if (tx) { tx.x = clamp(x, SAFE.left, SAFE.right); tx.y = clamp(y, SAFE.top, SAFE.bottom); paint(time.value); }
  }
  function onPointerUp() {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    const tx = project.value.texts.find((q) => q.id === d.id);
    if (tx) { const { x, y } = tx; change((p) => { const q = p.texts.find((z) => z.id === d.id)!; q.x = x; q.y = y; }); }
  }

  const empty = project.value.clips.length === 0;
  return (
    <section class="preview">
      <div class="stage" ref={stage} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}>
        <div class="stage-zoom">
          <video ref={a} playsInline muted={false} />
          <video ref={b} playsInline muted={false} />
        </div>
        <canvas ref={canvas} class="stage-overlay" />
        {empty && <p class="stage-empty">הוסף קליפים כדי להתחיל</p>}
      </div>
      <div class="transport">
        <span class="tc" dir="ltr">{fmtTime(time.value)} / {fmtTime(timeline.value.duration)}</span>
        <button class="play" aria-label={playing.value ? 'השהה' : 'נגן'} onClick={() => player.toggle()} disabled={empty}>
          <svg viewBox="0 0 24 24" aria-hidden="true">{playing.value
            ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" />
            : <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />}</svg>
        </button>
        <span class="tc-spacer" />
      </div>
    </section>
  );
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
