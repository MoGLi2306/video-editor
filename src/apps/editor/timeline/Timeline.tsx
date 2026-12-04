// Timeline (left to right): fixed playhead in the middle, scroll to scrub, pinch to zoom,
// tap to select, drag the edges of the selected item to trim, long-press a clip to move it.
import { useEffect, useRef, useState } from 'preact/hooks';
import { project, timeline, change, live, commit, rollback } from '../../../project/store';
import { clipLength, type Clip, type Project, type TextItem, type AudioItem, type Overlay } from '../../../project/types';
import { thumbnails, thumbStep, libraryVersion } from '../../../engine/library';
import { player, time, playing } from '../preview/player';
import { pxPerSec, selection, select, panel, transitionTarget } from '../state';
import { Wave, BeatTicks } from './Wave';
import type { MediaRef } from '../../../project/types';
import { dragEdge, trimming } from './drag';
import { reorder, startReorder, ReorderStrip } from './Reorder';
import { clipKeyLocal } from '../../../project/keys';
import { addMusic, addText } from '../actions';

const fmtLen = (s: number) => (s < 10 ? s.toFixed(1) : String(Math.round(s))) + 's';

const MIN_PPS = 12, MAX_PPS = 400;

export function Timeline({ onAdd }: { onAdd: () => void }) {
  const scroller = useRef<HTMLDivElement>(null);
  const userScroll = useRef(false);
  const pinch = useRef<{ d: number; pps: number } | null>(null);
  const pps = pxPerSec.value;
  const p = project.value;
  const { starts, duration } = timeline.value;

  // follow the playhead while playing / after seeks from elsewhere
  // (not while an edge is dragged: the preview then shows the edge's frame, the view stays put)
  useEffect(() => {
    const el = scroller.current;
    if (!el || userScroll.current || trimming.value) return;
    el.scrollLeft = time.value * pps;
  }, [time.value, pps]);

  function onScroll() {
    const el = scroller.current!;
    if (playing.value || !userScroll.current || trimming.value) return;
    player.seek(el.scrollLeft / pps);
  }

  function onTouchStart(e: TouchEvent) {
    userScroll.current = true;
    if (e.touches.length === 2) {
      pinch.current = { d: dist(e.touches), pps };
      if (playing.value) player.pause();
    }
  }
  function onTouchMove(e: TouchEvent) {
    if (pinch.current && e.touches.length === 2) {
      e.preventDefault();
      pxPerSec.value = Math.max(MIN_PPS, Math.min(MAX_PPS, pinch.current.pps * (dist(e.touches) / pinch.current.d)));
    }
  }
  function onTouchEnd(e: TouchEvent) {
    if (e.touches.length < 2) pinch.current = null;
    if (e.touches.length === 0) window.setTimeout(() => (userScroll.current = false), 150);
  }

  return (
    <section class="timeline" dir="ltr">
      <div class="playhead" aria-hidden="true" />
      <ReorderStrip />
      <div
        class="tl-scroll" ref={scroller} onScroll={onScroll}
        onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}
        onWheel={() => { userScroll.current = true; window.setTimeout(() => (userScroll.current = false), 200); }}
        onMouseDown={() => (userScroll.current = true)} onMouseUp={() => (userScroll.current = false)}
      >
        <div class="tl-content" style={{ width: `calc(100% + ${duration * pps}px)`, transform: trimming.value?.shift ? `translateX(${trimming.value.shift}px)` : undefined }}
          onClick={() => { if (selection.value) select(null); }}>
          <Ruler duration={duration} pps={pps} />
          <div class="track track-main">
            {p.clips.map((c, i) => (
              <ClipBlock key={c.id} clip={c} index={i} left={starts[i] * pps} pps={pps} />
            ))}
            {/* transition buttons sit on the joins; hidden while a clip is selected so they never cover its trim handles */}
            {selection.value?.kind !== 'clip' && p.clips.slice(1).map((c, i) => (
              <button
                key={`t${c.id}`} class={`cut ${c.transition !== 'none' ? 'has' : ''}`}
                style={{ left: `${starts[i + 1] * pps}px` }} aria-label={c.transition !== 'none' ? 'מעבר (לחץ לשינוי או הסרה)' : 'הוספת מעבר'}
                onClick={(e) => { e.stopPropagation(); transitionTarget.value = i + 1; select(null); panel.value = 'transition'; }}
              >
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 3l6 5-6 5zM14 3L8 8l6 5z" fill={c.transition !== 'none' ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" /></svg>
              </button>
            ))}
            <button class="add-clip" style={{ left: `${duration * pps + 12}px` }} onClick={onAdd} aria-label="הוסף קליפ">+</button>
          </div>
          <div class="track track-text">
            {p.texts.length === 0 && <button class="track-hint" onClick={(e) => { e.stopPropagation(); addText(); panel.value = 'text-edit'; }}><b>+</b> הוסף טקסט</button>}
            {p.texts.map((t) => (
              <Pill key={t.id} kind="text" caption={t.caption} id={t.id} start={t.start} len={t.duration} pps={pps} keys={t.keys?.map((k) => k.t)} label={t.text.split('\n')[0] || 'טקסט'} />
            ))}
          </div>
          {(p.overlays ?? []).length > 0 && <div class="track track-pip">
            {(p.overlays ?? []).map((o) => (
              <Pill key={o.id} kind="overlay" id={o.id} start={o.start} len={o.out - o.in} pps={pps} keys={o.keys?.map((k) => k.t - o.in)} label={`שכבה: ${p.media[o.mediaId]?.name ?? ""}`} />
            ))}
          </div>}
          <div class="track track-audio">
            {p.audio.length === 0 && <button class="track-hint" onClick={(e) => { e.stopPropagation(); void addMusic(); }}><b>+</b> הוסף מוזיקה</button>}
            {p.audio.map((a) => (
              <Pill key={a.id} kind="audio" id={a.id} start={a.start} len={a.out - a.in} pps={pps} wave={{ media: p.media[a.mediaId], from: a.in }}
                label={a.kind === 'voiceover' ? 'קריינות' : p.media[a.mediaId]?.name ?? 'מוזיקה'} />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function Ruler({ duration, pps }: { duration: number; pps: number }) {
  const step = pps > 120 ? 1 : pps > 50 ? 2 : pps > 25 ? 5 : 10;
  const marks: number[] = [];
  for (let t = 0; t <= duration + 0.001; t += step) marks.push(t);
  return (
    <div class="ruler" aria-hidden="true">
      {marks.map((t) => <span key={t} style={{ left: `${t * pps}px` }}>{String(Math.floor(t / 60)).padStart(2, '0')}:{String(Math.round(t % 60)).padStart(2, '0')}</span>)}
      {marks.map((t) => t + step / 2 <= duration && <i key={`d${t}`} style={{ left: `${(t + step / 2) * pps}px` }} />)}
    </div>
  );
}

function ClipBlock({ clip, index, left, pps }: { clip: Clip; index: number; left: number; pps: number }) {
  const m = project.value.media[clip.mediaId];
  const [thumbs, setThumbs] = useState<string[]>([]);
  const press = useRef<number | undefined>(undefined);
  const sel = selection.value?.kind === 'clip' && selection.value.id === clip.id;

  useEffect(() => { if (m) void thumbnails(m).then(setThumbs); }, [m?.id, libraryVersion.value]);

  const cin = clip.in, cout = clip.out;
  const width = clipLength(clip) * pps;
  const slot = ((m ? thumbStep(m) : 1) / clip.speed) * pps;

  // Drag an edge to trim (ripple, one undo step on release):
  // - end edge: the clip gets shorter/longer and everything after it follows the finger
  // - start edge: everything before it (and the edge) follows the finger, everything after stays put;
  //   on release the gap closes and the view is scrolled so nothing jumps
  // While dragging, the preview shows the frame at the edge.
  function startTrim(side: 'in' | 'out', e: PointerEvent) {
    if (playing.value) player.pause();
    const t0 = time.value;
    const base = { in: clip.in, out: clip.out, freeze: clip.freeze }, len0 = clipLength(clip);
    const max = m?.duration ?? clip.out;
    const rect = (e.currentTarget as HTMLElement).parentElement!.getBoundingClientRect();
    dragEdge(e, side === 'in' ? rect.left : rect.right, (dx) => {
      let len = len0;
      live((p) => {
        const c = p.clips.find((q) => q.id === clip.id);
        if (!c) return;
        if (base.freeze) {
          // a held still: either edge just changes how long it is held
          c.freeze = Math.min(30, Math.max(0.3, base.freeze + (side === 'out' ? dx : -dx) / pps));
        } else {
          const ds = (dx / pps) * clip.speed;
          if (side === 'in') c.in = Math.min(Math.max(0, base.in + ds), base.out - 0.2);
          else c.out = Math.max(Math.min(max, base.out + ds), base.in + 0.2);
        }
        len = clipLength(c);
      });
      if (side === 'in') trimming.value = { shift: (len0 - len) * pps };
      const st = timeline.value.starts[index] ?? 0;
      player.seek(side === 'in' ? st + 0.001 : st + Math.max(0, len - 0.04));
    }, (cancelled) => {
      const sh = trimming.value?.shift ?? 0;
      trimming.value = null;
      const sc = document.querySelector('.tl-scroll') as HTMLElement;
      if (cancelled) { rollback(); player.seek(t0); return; }
      commit();
      if (sh) sc.scrollLeft = Math.max(0, sc.scrollLeft - sh);
      player.seek(sc.scrollLeft / pps);
    });
  }

  // long-press: every clip shrinks to a square and this one follows the finger (see Reorder.tsx)
  function onPointerDown(e: PointerEvent) {
    if (project.value.clips.length < 2) return;
    const x0 = e.clientX, y0 = e.clientY;
    let x = x0, y = y0;
    const track = (ev: PointerEvent) => { x = ev.clientX; y = ev.clientY; };
    window.addEventListener('pointermove', track);
    const stop = () => { clearTimeout(press.current); window.removeEventListener('pointermove', track); };
    cancelRef.current = stop;
    press.current = window.setTimeout(() => {
      stop();
      if (Math.hypot(x - x0, y - y0) > 10) return; // the finger moved: that was a scroll
      if (playing.value) player.pause();
      startReorder(clip.id, x);
    }, 420);
  }
  const cancelRef = useRef<() => void>(() => {});
  const cancelPress = () => cancelRef.current();

  return (
    <div
      class={`clip ${sel ? 'selected' : ''} ${reorder.value?.id === clip.id ? 'moving' : ''}`}
      style={{ left: `${left}px`, width: `${width}px` }}
      onPointerDown={onPointerDown} onPointerUp={cancelPress} onPointerCancel={cancelPress}
      onClick={(e) => { e.stopPropagation(); if (!reorder.value && !sel) select({ kind: 'clip', id: clip.id }); }}
    >
      {/* everything drawn inside the clip is cut at the clip's own edges (the handles sit outside) */}
      <div class="clip-body">
        {clip.freeze ? (
          <div class="thumbs freeze">{thumbs.length > 0 && <img src={thumbs[Math.min(thumbs.length - 1, Math.floor(cin / (m ? thumbStep(m) : 1)))]} alt="" draggable={false} />}</div>
        ) : (
          <div class="thumbs" style={{ transform: `translateX(${(-cin / clip.speed) * pps}px)` }}>
            {thumbs.map((src, i) => <img key={i} src={src} style={{ width: `${slot}px` }} alt="" draggable={false} />)}
          </div>
        )}
        {!clip.muted && !clip.freeze && <div class="clip-wave"><Wave media={m} from={cin} to={cout} rate={clip.speed} pps={pps} height={18} color="rgba(255,255,255,0.8)" /></div>}
        {clip.speed !== 1 && <span class="badge">{clip.speed}x</span>}
        {(clip.muted || clip.volume === 0) && <span class="badge mute">ללא קול</span>}
        {sel && <span class="badge dur">{fmtLen(clipLength(clip))}</span>}
        {clip.keys?.map((k) => <i key={k.t} class="kf" style={{ left: `${clipKeyLocal(clip, k.t) * pps}px` }} />)}
      </div>
      {sel && <>
        <span class="handle h-in" onPointerDown={(e) => startTrim('in', e as unknown as PointerEvent)} />
        <span class="handle h-out" onPointerDown={(e) => startTrim('out', e as unknown as PointerEvent)} />
      </>}
    </div>
  );
}

function Pill({ kind, id, start, len, pps, label, caption, wave, keys }: { kind: 'text' | 'audio' | 'overlay'; id: string; start: number; len: number; pps: number; label: string; caption?: boolean; wave?: { media: MediaRef | undefined; from: number }; /** keyframe times, seconds from the item's start */ keys?: number[] }) {
  const sel = selection.value?.kind === kind && selection.value.id === id;
  const [dx, setDx] = useState(0);

  function onPointerDown(e: PointerEvent) {
    if (!sel) return;
    e.stopPropagation();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const x0 = e.clientX;
    const move = (ev: PointerEvent) => setDx(ev.clientX - x0);
    const up = (ev: PointerEvent) => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      setDx(0);
      if (ev.type === 'pointercancel') return;
      const ns = Math.max(0, start + (ev.clientX - x0) / pps);
      if (Math.abs(ns - start) > 0.02) change((p) => {
        const item = kind === 'text' ? p.texts.find((t) => t.id === id) : kind === 'overlay' ? p.overlays?.find((o) => o.id === id) : p.audio.find((a) => a.id === id);
        if (item) item.start = ns;
      });
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  // drag an edge to make it start later / end earlier (or longer, up to the file's length)
  function startTrim(side: 'in' | 'out', e: PointerEvent) {
    if (playing.value) player.pause();
    const t0 = time.value;
    const b = structuredClone(findItem(project.value, kind, id));
    if (!b) return;
    const fileLen = 'mediaId' in b ? project.value.media[b.mediaId]?.duration ?? Infinity : Infinity;
    const rect = (e.currentTarget as HTMLElement).parentElement!.getBoundingClientRect();
    dragEdge(e, side === 'in' ? rect.left : rect.right, (dx) => {
      const ds = dx / pps;
      let edge = 0;
      live((p) => {
        const it = findItem(p, kind, id);
        if (!it) return;
        if ('duration' in it && 'duration' in b) { // text
          if (side === 'in') { const ns = Math.min(Math.max(0, b.start + ds), b.start + b.duration - 0.2); it.start = ns; it.duration = b.duration - (ns - b.start); edge = ns; }
          else { it.duration = Math.max(0.2, b.duration + ds); edge = it.start + it.duration; }
        } else if ('in' in it && 'in' in b) { // music, voice, layer: trims the file, keeps it in sync
          if (side === 'in') { const d = Math.max(-b.in, -b.start, Math.min(ds, b.out - b.in - 0.2)); it.in = b.in + d; it.start = b.start + d; edge = it.start; }
          else { it.out = Math.max(b.in + 0.2, Math.min(fileLen, b.out + ds)); edge = it.start + (it.out - it.in); }
        }
      });
      player.seek(Math.max(0, side === 'in' ? edge + 0.001 : edge - 0.04));
    }, (cancelled) => {
      trimming.value = null;
      if (cancelled) rollback(); else commit();
      player.seek(t0);
    });
  }

  return (
    <div class={`pill pill-${kind} ${caption ? 'pill-caption' : ''} ${sel ? 'selected' : ''}`}
      style={{ left: `${start * pps + dx}px`, width: `${Math.max(24, len * pps)}px` }}
      onPointerDown={(e) => onPointerDown(e as unknown as PointerEvent)}
      onClick={(e) => { e.stopPropagation(); if (!sel) select({ kind, id }); }}>
      {wave && <div class="pill-wave"><Wave media={wave.media} from={wave.from} to={wave.from + len} rate={1} pps={pps} height={22} color="rgba(255,255,255,0.45)" /><BeatTicks media={wave.media} from={wave.from} len={len} pps={pps} /></div>}
      <span>{label}</span>
      {keys?.map((k) => <i key={k} class="kf" style={{ left: `${k * pps}px` }} />)}
      {sel && <>
        <span class="handle p-in" onPointerDown={(e) => startTrim('in', e as unknown as PointerEvent)} />
        <span class="handle p-out" onPointerDown={(e) => startTrim('out', e as unknown as PointerEvent)} />
      </>}
    </div>
  );
}

function findItem(p: Project, kind: 'text' | 'audio' | 'overlay', id: string): TextItem | AudioItem | Overlay | undefined {
  return kind === 'text' ? p.texts.find((t) => t.id === id) : kind === 'overlay' ? p.overlays?.find((o) => o.id === id) : p.audio.find((a) => a.id === id);
}

const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
