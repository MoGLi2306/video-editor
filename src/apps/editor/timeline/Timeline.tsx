// Timeline (left to right): fixed playhead in the middle, scroll to scrub, pinch to zoom,
// tap to select, drag the edges of the selected item to trim, long-press a clip to move it.
import { useEffect, useRef, useState } from 'preact/hooks';
import { project, timeline, change } from '../../../project/store';
import { clipLength, type Clip } from '../../../project/types';
import { thumbnails, thumbStep, libraryVersion } from '../../../engine/library';
import { player, time, playing } from '../preview/player';
import { pxPerSec, selection, select, panel, transitionTarget } from '../state';
import { Wave, BeatTicks } from './Wave';
import type { MediaRef } from '../../../project/types';

const MIN_PPS = 12, MAX_PPS = 400;

export function Timeline({ onAdd }: { onAdd: () => void }) {
  const scroller = useRef<HTMLDivElement>(null);
  const userScroll = useRef(false);
  const pinch = useRef<{ d: number; pps: number } | null>(null);
  const pps = pxPerSec.value;
  const p = project.value;
  const { starts, duration } = timeline.value;

  // follow the playhead while playing / after seeks from elsewhere
  useEffect(() => {
    const el = scroller.current;
    if (!el || userScroll.current) return;
    el.scrollLeft = time.value * pps;
  }, [time.value, pps]);

  function onScroll() {
    const el = scroller.current!;
    if (playing.value || !userScroll.current) return;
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
      <div
        class="tl-scroll" ref={scroller} onScroll={onScroll}
        onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}
        onWheel={() => { userScroll.current = true; window.setTimeout(() => (userScroll.current = false), 200); }}
        onMouseDown={() => (userScroll.current = true)} onMouseUp={() => (userScroll.current = false)}
      >
        <div class="tl-content" style={{ width: `calc(100% + ${duration * pps}px)` }}>
          <Ruler duration={duration} pps={pps} />
          <div class="track track-main">
            {p.clips.map((c, i) => (
              <ClipBlock key={c.id} clip={c} index={i} left={starts[i] * pps} pps={pps} />
            ))}
            {p.clips.slice(1).map((c, i) => (
              <button
                key={`t${c.id}`} class={`cut ${c.transition !== 'none' ? 'has' : ''}`}
                style={{ left: `${starts[i + 1] * pps}px` }} aria-label="מעבר"
                onClick={(e) => { e.stopPropagation(); transitionTarget.value = i + 1; select(null); panel.value = 'transition'; }}
              >
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="1.6" fill="none" /></svg>
              </button>
            ))}
            <button class="add-clip" style={{ left: `${duration * pps + 12}px` }} onClick={onAdd} aria-label="הוסף קליפ">+</button>
          </div>
          <div class="track track-text">
            {p.texts.map((t) => (
              <Pill key={t.id} kind="text" caption={t.caption} id={t.id} start={t.start} len={t.duration} pps={pps} label={t.text.split('\n')[0] || 'טקסט'} />
            ))}
          </div>
          {(p.overlays ?? []).length > 0 && <div class="track track-pip">
            {(p.overlays ?? []).map((o) => (
              <Pill key={o.id} kind="overlay" id={o.id} start={o.start} len={o.out - o.in} pps={pps} label={`שכבה: ${p.media[o.mediaId]?.name ?? ""}`} />
            ))}
          </div>}
          <div class="track track-audio">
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
      {marks.map((t) => <span key={t} style={{ left: `${t * pps}px` }}>{Math.floor(t / 60)}:{String(Math.round(t % 60)).padStart(2, '0')}</span>)}
    </div>
  );
}

function ClipBlock({ clip, index, left, pps }: { clip: Clip; index: number; left: number; pps: number }) {
  const m = project.value.media[clip.mediaId];
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [trim, setTrim] = useState<{ in: number; out: number } | null>(null);
  const [moveX, setMoveX] = useState<number | null>(null);
  const press = useRef<number | undefined>(undefined);
  const sel = selection.value?.kind === 'clip' && selection.value.id === clip.id;

  useEffect(() => { if (m) void thumbnails(m).then(setThumbs); }, [m?.id, libraryVersion.value]);

  const cin = trim?.in ?? clip.in, cout = trim?.out ?? clip.out;
  const width = clipLength({ ...clip, in: cin, out: cout }) * pps;
  const slot = ((m ? thumbStep(m) : 1) / clip.speed) * pps;

  function startTrim(side: 'in' | 'out', e: PointerEvent) {
    e.stopPropagation();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const x0 = e.clientX, base = { in: clip.in, out: clip.out };
    const max = m?.duration ?? clip.out;
    const move = (ev: PointerEvent) => {
      const ds = ((ev.clientX - x0) / pps) * clip.speed;
      setTrim(side === 'in'
        ? { in: Math.min(Math.max(0, base.in + ds), base.out - 0.2), out: base.out }
        : { in: base.in, out: Math.max(Math.min(max, base.out + ds), base.in + 0.2) });
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      setTrim((t) => {
        if (t) change((p) => { const c = p.clips.find((q) => q.id === clip.id)!; c.in = t.in; c.out = t.out; });
        return null;
      });
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  }

  // long-press to drag the clip to a new position
  function onPointerDown(e: PointerEvent) {
    const el = e.currentTarget as HTMLElement;
    const x0 = e.clientX;
    press.current = window.setTimeout(() => {
      el.setPointerCapture(e.pointerId);
      setMoveX(0);
      navigator.vibrate?.(10);
      const move = (ev: PointerEvent) => setMoveX(ev.clientX - x0);
      const up = (ev: PointerEvent) => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        setMoveX(null);
        const center = left + width / 2 + (ev.clientX - x0);
        const { starts } = timeline.value;
        const clips = project.value.clips;
        let target = clips.findIndex((c, i) => center < (starts[i] + clipLength(c) / 2) * pps);
        if (target === -1) target = clips.length - 1;
        if (target !== index) change((p) => { const [c] = p.clips.splice(index, 1); p.clips.splice(target, 0, c); });
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
    }, 450);
  }
  const cancelPress = () => clearTimeout(press.current);

  return (
    <div
      class={`clip ${sel ? 'selected' : ''} ${moveX !== null ? 'moving' : ''}`}
      style={{ left: `${left}px`, width: `${width}px`, transform: moveX !== null ? `translateX(${moveX}px)` : undefined }}
      onPointerDown={onPointerDown} onPointerUp={cancelPress} onPointerCancel={cancelPress} onPointerLeave={cancelPress}
      onClick={(e) => { e.stopPropagation(); if (moveX === null) select(sel ? null : { kind: 'clip', id: clip.id }); }}
    >
      <div class="thumbs" style={{ transform: `translateX(${(-cin / clip.speed) * pps}px)` }}>
        {thumbs.map((src, i) => <img key={i} src={src} style={{ width: `${slot}px` }} alt="" draggable={false} />)}
      </div>
      {!clip.muted && <div class="clip-wave"><Wave media={m} from={cin} to={cout} rate={clip.speed} pps={pps} height={18} color="rgba(255,255,255,0.8)" /></div>}
      {clip.speed !== 1 && <span class="badge">{clip.speed}x</span>}
      {(clip.muted || clip.volume === 0) && <span class="badge mute">ללא קול</span>}
      {sel && <>
        <span class="handle h-in" onPointerDown={(e) => startTrim('in', e as unknown as PointerEvent)} />
        <span class="handle h-out" onPointerDown={(e) => startTrim('out', e as unknown as PointerEvent)} />
      </>}
    </div>
  );
}

function Pill({ kind, id, start, len, pps, label, caption, wave }: { kind: 'text' | 'audio' | 'overlay'; id: string; start: number; len: number; pps: number; label: string; caption?: boolean; wave?: { media: MediaRef | undefined; from: number } }) {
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
      setDx(0);
      const ns = Math.max(0, start + (ev.clientX - x0) / pps);
      if (Math.abs(ns - start) > 0.02) change((p) => {
        const item = kind === 'text' ? p.texts.find((t) => t.id === id) : kind === 'overlay' ? p.overlays?.find((o) => o.id === id) : p.audio.find((a) => a.id === id);
        if (item) item.start = ns;
      });
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  }

  return (
    <div class={`pill pill-${kind} ${caption ? 'pill-caption' : ''} ${sel ? 'selected' : ''}`}
      style={{ left: `${start * pps + dx}px`, width: `${Math.max(24, len * pps)}px` }}
      onPointerDown={(e) => onPointerDown(e as unknown as PointerEvent)}
      onClick={(e) => { e.stopPropagation(); select(sel ? null : { kind, id }); }}>
      {wave && <div class="pill-wave"><Wave media={wave.media} from={wave.from} to={wave.from + len} rate={1} pps={pps} height={22} color="rgba(255,255,255,0.45)" /><BeatTicks media={wave.media} from={wave.from} len={len} pps={pps} /></div>}
      <span>{label}</span>
    </div>
  );
}

const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
