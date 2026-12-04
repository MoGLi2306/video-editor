// 9:16 preview stage: the playing video, framing, filter, transitions and a canvas with the texts.
import { useEffect, useRef } from 'preact/hooks';
import { project, timeline, change, canUndo, canRedo, undo, redo } from '../../../project/store';
import { Icon } from '../ui/icons';
import { clipAt, clipLength, OUTPUT, isFit } from '../../../project/types';
import { containRect, cssFilter, cutsOf, drawEffectOverlay, drawOverlay, drawTexts, effectMotion, frameAt, overlayRect, sourceRect, transitionAt, SAFE } from '../../../engine/look';
import { player, time, playing } from './player';
import { bitmap, objectUrl } from '../../../engine/library';
import { cutoutOn, drawLayer, enableCutout, isFancy } from '../../../engine/layer';
import { layerAt, placeText, textAt } from '../../../project/keys';
import { selection, select } from '../state';
import { fmtTime } from '../ui/format';

export function Preview() {
  const stage = useRef<HTMLDivElement>(null);
  const a = useRef<HTMLVideoElement>(null);
  const b = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const bg = useRef<HTMLCanvasElement>(null);
  const pip = useRef<HTMLVideoElement>(null);
  const layerCv = useRef<HTMLCanvasElement>(null);
  const images = useRef(new Map<string, ImageBitmap | 'loading'>());
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const snap = useRef({ x: false, y: false });

  useEffect(() => {
    player.attach(a.current!, b.current!);
    player.onFrame = (t) => paint(t);
    const ro = new ResizeObserver(() => paint(time.value));
    ro.observe(stage.current!);
    // when paused, repaint once the video actually has the frame (needed for the blurred background)
    const repaint = () => { if (!playing.value) paint(time.value); };
    for (const v of [a.current!, b.current!, pip.current!]) { v.addEventListener('seeked', repaint); v.addEventListener('loadeddata', repaint); }
    return () => {
      ro.disconnect();
      for (const v of [a.current, b.current, pip.current]) { v?.removeEventListener('seeked', repaint); v?.removeEventListener('loadeddata', repaint); }
    };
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
      const b = bg.current!;
      if (m) {
        const r = sourceRect(m.width, m.height, frameAt(at.clip, at.local / Math.max(0.001, clipLength(at.clip))));
        const filter = cssFilter(at.clip.filter, at.clip.filterAmount, tr.blurPx * k, at.clip.adjust);
        if (isFit(at.clip)) {
          // whole picture in front, a blurred enlarged copy behind (same shrink-and-enlarge trick as the export)
          const box = containRect(m.width, m.height, W, H);
          Object.assign(v.style, { visibility: 'visible', width: `${box.w}px`, height: `${box.h}px`, transform: `translate(${box.x}px, ${box.y}px)`, filter });
          if (v.readyState >= 2) { try { b.getContext('2d')!.drawImage(v, r.sx, r.sy, r.sw, r.sh, 0, 0, b.width, b.height); } catch { /* not ready */ } }
          b.style.filter = `${filter === 'none' ? '' : filter} blur(${Math.round(4 * (W / 375) + 2)}px)`;
          b.hidden = false;
        } else {
          const s = W / r.sw;
          Object.assign(v.style, {
            visibility: 'visible',
            width: `${m.width * s}px`, height: `${m.height * s}px`,
            transform: `translate(${-r.sx * s}px, ${-r.sy * s}px)`,
            filter,
          });
          b.hidden = true;
        }
      }
      const fx = effectMotion(at.clip.effect, at.local);
      st.style.setProperty('--zoom', String(tr.zoom * fx.zoom));
      st.style.setProperty('--dx', `${fx.dx * k + tr.dx * W}px`);
      st.style.setProperty('--dy', `${fx.dy * k + tr.dy * H}px`);
      st.style.setProperty('--rot', `${tr.rotate}deg`);
      st.style.setProperty('--flip', at.clip.flip ? '-1' : '1');
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    if (tr.overlay) { g.globalAlpha = tr.alpha; g.fillStyle = tr.overlay; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    if (at) drawEffectOverlay(g, at.clip.effect, t, W, H);
    paintLayers(g, t, W, H, k, dpr);
    drawTexts(g, p.texts, t, k);
    const sel = selection.value;
    if (drag.current && (snap.current.x || snap.current.y)) {
      g.strokeStyle = '#ffc861';
      g.lineWidth = 1.5;
      if (snap.current.x) { g.beginPath(); g.moveTo(W / 2, 0); g.lineTo(W / 2, H); g.stroke(); }
      if (snap.current.y) { g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke(); }
    }
    if (sel?.kind === 'text' || drag.current) {
      g.strokeStyle = 'rgba(255,255,255,.35)';
      g.setLineDash([4, 4]);
      g.strokeRect(SAFE.left * W, SAFE.top * H, (SAFE.right - SAFE.left) * W, (SAFE.bottom - SAFE.top) * H);
      g.setLineDash([]);
    }
  }

  /** Picture-in-picture: photos are drawn on the overlay canvas, a video layer uses its own <video>. */
  function paintLayers(g: CanvasRenderingContext2D, t: number, W: number, H: number, k: number, dpr: number) {
    const lc = layerCv.current!;
    if (lc.width !== Math.round(W * dpr)) { lc.width = Math.round(W * dpr); lc.height = Math.round(H * dpr); }
    const lg = lc.getContext('2d')!;
    lg.setTransform(dpr, 0, 0, dpr, 0, 0);
    lg.clearRect(0, 0, W, H);
    let blend = 'normal';
    const p = project.value;
    const pv = pip.current!;
    let videoShown = false;
    for (const o0 of p.overlays ?? []) {
      const o = layerAt(o0, t - o0.start);
      if (o.cutout && !cutoutOn()) void enableCutout().then(() => paint(time.value), () => {});
      const m = p.media[o.mediaId];
      if (!m || t < o.start || t >= o.start + (o.out - o.in)) continue;
      const rect = overlayRect(o, m.width, m.height, W, H);
      if (m.kind === 'image') {
        const got = images.current.get(m.id);
        if (got && got !== 'loading') {
          if (isFancy(o)) { drawLayer(lg, got, rect, o, k); blend = o.blend ?? 'normal'; } else drawOverlay(g, (x, y, w, h) => g.drawImage(got, x, y, w, h), rect, o.border, k);
        }
        else if (!got) {
          // the file may not be restored yet after reopening the app: try again on a later paint
          const load = bitmap(m.id);
          if (load) { images.current.set(m.id, 'loading'); void load.then((b) => { images.current.set(m.id, b); paint(time.value); }, () => images.current.delete(m.id)); }
        }
      } else if (!videoShown) {
        videoShown = true;
        const url = objectUrl(m.id);
        if (url && pv.dataset.src !== url) { pv.src = url; pv.dataset.src = url; }
        const want = o.in + (t - o.start);
        if (Math.abs(pv.currentTime - want) > (playing.value ? 0.3 : 0.05)) pv.currentTime = want;
        if (playing.value && pv.paused) void pv.play().catch(() => {});
        if (!playing.value && !pv.paused) pv.pause();
        Object.assign(pv.style, {
          left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px`,
          borderRadius: `${rect.r}px`, outline: o.border ? `${Math.max(1, 6 * k)}px solid #fff` : 'none',
        });
        pv.hidden = false;
        // masks, green screen and blends are drawn on the layer canvas from this video (which stays invisible)
        const fancy = isFancy(o);
        pv.style.opacity = fancy ? '0' : '';
        if (fancy && pv.readyState >= 2) { drawLayer(lg, pv, rect, o, k); blend = o.blend ?? 'normal'; }
      }
    }
    if (!videoShown && !pv.hidden) { pv.pause(); pv.hidden = true; }
    lc.style.mixBlendMode = blend;
  }

  // Drag a visible text to move it.
  function onPointerDown(e: PointerEvent) {
    const st = stage.current!;
    const r = st.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    const t = time.value;
    const shown = (tx: (typeof project.value.texts)[number]) => textAt(tx, t - tx.start);
    const hit = [...project.value.texts].reverse().find((tx) =>
      t >= tx.start && t <= tx.start + tx.duration && Math.abs(shown(tx).x - x) < 0.3 && Math.abs(shown(tx).y - y) < (shown(tx).size / OUTPUT.height) * 1.2);
    if (hit) {
      select({ kind: 'text', id: hit.id });
      drag.current = { id: hit.id, dx: shown(hit).x - x, dy: shown(hit).y - y };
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
    if (tx) {
      // snap to the centre lines (and the TikTok-safe middle), with a guide while snapped
      const sx = Math.abs(x - 0.5) < 0.025, sy = Math.abs(y - 0.5) < 0.02;
      snap.current = { x: sx, y: sy };
      placeText(tx, time.value - tx.start, { x: sx ? 0.5 : clamp(x, SAFE.left, SAFE.right), y: sy ? 0.5 : clamp(y, SAFE.top, SAFE.bottom) });
      paint(time.value);
    }
  }
  function onPointerUp() {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    snap.current = { x: false, y: false };
    const tx = project.value.texts.find((q) => q.id === d.id);
    if (tx) { const local = time.value - tx.start; const { x, y } = textAt(tx, local); change((p) => { placeText(p.texts.find((z) => z.id === d.id)!, local, { x, y }); }); }
  }

  const empty = project.value.clips.length === 0;
  return (
    <section class="preview">
      <div class="stage" ref={stage} style={OUTPUT.width > OUTPUT.height ? { aspectRatio: `${OUTPUT.width} / ${OUTPUT.height}`, width: "100%", height: "auto", flex: "none", margin: "auto 0" } : { aspectRatio: `${OUTPUT.width} / ${OUTPUT.height}` }} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}>
        <div class="stage-zoom">
          <canvas ref={bg} class="stage-bg" width={Math.round(OUTPUT.width / 20)} height={Math.round(OUTPUT.height / 20)} hidden />
          <video ref={a} playsInline muted={false} />
          <video ref={b} playsInline muted={false} />
        </div>
        <video ref={pip} class="stage-pip" playsInline muted hidden />
        <canvas ref={layerCv} class="stage-overlay stage-layers" />
        <canvas ref={canvas} class="stage-overlay" />
        {empty && <p class="stage-empty">הוסף קליפים כדי להתחיל</p>}
      </div>
      <div class="transport">
        <span class="tc" dir="ltr">{fmtTime(time.value)} <span class="tc-total">/ {fmtTime(timeline.value.duration)}</span></span>
        <button class="play" aria-label={playing.value ? 'השהה' : 'נגן'} onClick={() => player.toggle()} disabled={empty}>
          <svg viewBox="0 0 24 24" aria-hidden="true">{playing.value
            ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" />
            : <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />}</svg>
        </button>
        <span class="transport-end">
          <button class="icon-btn" aria-label="בטל" disabled={!canUndo.value} onClick={undo}><Icon name="undo" size={21} /></button>
          <button class="icon-btn" aria-label="בצע שוב" disabled={!canRedo.value} onClick={redo}><Icon name="redo" size={21} /></button>
        </span>
      </div>
    </section>
  );
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
