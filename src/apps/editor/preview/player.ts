// Live preview playback. Two <video> elements take turns so cuts don't stall;
// sound goes through Web Audio because iOS ignores element.volume.
import { signal } from '@preact/signals';
import { project, timeline } from '../../../project/store';
import { clipAt, clipLength, localAt, rateAt, type Clip } from '../../../project/types';
import { objectUrl } from '../../../engine/library';
import { connectFx } from '../../../engine/voicefx';
import type { VoiceFx } from '../../../project/types';

export const time = signal(0);
export const playing = signal(false);

let ctx: AudioContext | null = null;
const gains = new WeakMap<HTMLMediaElement, GainNode>();
const unlocked = new WeakSet<HTMLMediaElement>();

function gainFor(el: HTMLMediaElement): GainNode | null {
  if (!ctx) return null;
  let g = gains.get(el);
  if (!g) {
    try {
      const src = ctx.createMediaElementSource(el);
      g = ctx.createGain();
      src.connect(g).connect(ctx.destination);
      gains.set(el, g);
    } catch { return null; }
  }
  return g;
}

const fxOf = new WeakMap<HTMLMediaElement, VoiceFx>();
/** Routes an element's sound through a voice effect (rebuilt only when the effect changes). */
function setFx(el: HTMLMediaElement, fx: VoiceFx | undefined) {
  const g = gainFor(el);
  const want = fx ?? 'none';
  if (!g || !ctx || (fxOf.get(el) ?? 'none') === want) return;
  g.disconnect();
  connectFx(ctx, g, ctx.destination, want);
  fxOf.set(el, want);
}

function setVolume(el: HTMLMediaElement, v: number) {
  const g = gainFor(el);
  if (g) g.gain.value = v;
  else el.volume = Math.min(1, v);
}

export class Player {
  videos: HTMLVideoElement[] = [];
  active = 0;
  private activeClipId: string | null = null;
  private nextClipId: string | null = null;
  private raf = 0;
  private lastTick = 0;
  private audios = new Map<string, HTMLAudioElement>();
  onFrame: (t: number) => void = () => {};

  attach(a: HTMLVideoElement, b: HTMLVideoElement) {
    this.videos = [a, b];
    for (const v of this.videos) { v.playsInline = true; v.preload = 'auto'; }
    this.seek(time.value);
  }

  get video() { return this.videos[this.active]; }

  private load(el: HTMLVideoElement, clip: Clip, source: number) {
    const url = objectUrl(clip.mediaId);
    if (!url) return;
    if (el.dataset.src !== url) { el.src = url; el.dataset.src = url; }
    if (Math.abs(el.currentTime - source) > 0.04) el.currentTime = source;
    el.playbackRate = Math.max(0.1, Math.min(8, rateAt(clip, localAt(clip, source))));
    el.muted = clip.muted || clip.volume === 0 || (!!clip.ramp && clip.ramp !== 'none');
    setVolume(el, clip.volume);
    setFx(el, clip.voice);
  }

  /** Prepares clip `i` (and preloads i+1) at timeline time t. */
  private show(t: number) {
    const p = project.value;
    const at = clipAt(p, t);
    if (!at) { this.activeClipId = null; this.onFrame(t); return; }
    const el = this.video;
    const prev = this.activeClipId ? p.clips.find((c) => c.id === this.activeClipId) : undefined;
    // a split clip goes on in the same file where the last part ended: keep the same element
    // playing (no seek, no swap), so there is no stop at the cut
    const flows = playing.value && !!prev && this.activeClipId !== at.clip.id && !prev.freeze && !at.clip.freeze &&
      prev.mediaId === at.clip.mediaId &&
      el.dataset.src === objectUrl(at.clip.mediaId) && Math.abs(el.currentTime - at.source) < 0.15;
    if (flows) {
      this.activeClipId = at.clip.id;
      if (this.nextClipId === at.clip.id) this.nextClipId = null;
      el.playbackRate = Math.max(0.1, Math.min(8, rateAt(at.clip, localAt(at.clip, at.source))));
      el.muted = at.clip.muted || at.clip.volume === 0 || (!!at.clip.ramp && at.clip.ramp !== 'none');
      setVolume(el, at.clip.volume);
      setFx(el, at.clip.voice);
    } else if (this.activeClipId !== at.clip.id && this.nextClipId === at.clip.id) {
      // the other element already holds this clip: swap
      this.active = 1 - this.active;
      this.nextClipId = null;
    }
    this.activeClipId = at.clip.id;
    if (!flows) this.load(this.video, at.clip, at.source);
    if (el !== this.video) el.pause();
    const next = p.clips[at.index + 1];
    if (next && this.nextClipId !== next.id) {
      this.load(this.videos[1 - this.active], next, next.in);
      this.nextClipId = next.id;
    }
    this.onFrame(t);
  }

  seek(t: number) {
    const d = timeline.value.duration;
    time.value = Math.max(0, Math.min(t, d));
    this.show(time.value);
    if (!playing.value) this.syncAudio(false);
  }

  /** Must be called from a tap: unlocks audio on iOS. */
  async play() {
    if (!ctx) { try { ctx = new AudioContext(); } catch { /* no web audio */ } }
    await ctx?.resume();
    const all = [...this.videos, ...this.audios.values()];
    for (const el of all) {
      if (unlocked.has(el) || el === this.video) continue;
      unlocked.add(el);
      const wasMuted = el.muted;
      el.muted = true;
      el.play().then(() => { el.pause(); el.muted = wasMuted; }).catch(() => { el.muted = wasMuted; });
    }
    if (time.value >= timeline.value.duration - 0.05) this.seek(0);
    playing.value = true;
    this.show(time.value);
    for (const c of project.value.clips) { const el = this.videos.find((v) => v.dataset.src === objectUrl(c.mediaId)); if (el) setVolume(el, c.volume); }
    void this.video.play().catch((e) => console.warn('play failed', e));
    this.syncAudio(true);
    cancelAnimationFrame(this.raf);
    this.lastTick = 0;
    this.raf = requestAnimationFrame(this.tick);
  }

  pause() {
    playing.value = false;
    cancelAnimationFrame(this.raf);
    for (const v of this.videos) v.pause();
    for (const a of this.audios.values()) a.pause();
  }

  toggle() { if (playing.value) this.pause(); else void this.play(); }

  private tick = () => {
    if (!playing.value) return;
    const p = project.value;
    const at = clipAt(p, time.value);
    const { starts, duration } = timeline.value;
    const now = performance.now();
    const dt = this.lastTick ? (now - this.lastTick) / 1000 : 0;
    this.lastTick = now;
    if (at) {
      const v = this.video;
      // a freeze frame: the video stays paused on its frame while the clock moves on
      if (at.clip.freeze && !v.paused) v.pause();
      const t = at.clip.freeze ? time.value + dt : starts[at.index] + localAt(at.clip, v.currentTime);
      if (!at.clip.freeze) v.playbackRate = Math.max(0.1, Math.min(8, rateAt(at.clip, t - starts[at.index])));
      const end = starts[at.index] + clipLength(at.clip);
      if (t >= end - 0.02 || v.ended) {
        if (at.index + 1 < p.clips.length) {
          time.value = end + 0.001;
          this.show(time.value);
          void this.video.play().catch(() => {});
        } else { time.value = duration; this.pause(); this.onFrame(duration); return; }
      } else {
        time.value = Math.max(time.value, t);
      }
    } else {
      time.value += 1 / 60;
      if (time.value >= duration) { this.pause(); return; }
    }
    this.onFrame(time.value);
    this.musicGains(time.value);
    this.raf = requestAnimationFrame(this.tick);
  };

  /** Music fades, and quieter music while narration plays (the export also ducks under the clips' own speech). */
  private musicGains(t: number) {
    const items = project.value.audio;
    const talking = items.some((a) => a.kind === 'voiceover' && t >= a.start && t < a.start + (a.out - a.in));
    for (const a of items) {
      if (a.kind !== 'music') continue;
      const el = this.audios.get(a.id);
      if (!el) continue;
      const local = t - a.start, len = a.out - a.in;
      if (local < 0 || local > len) continue;
      const fin = Math.min(a.fadeIn ?? 1, len / 2), fout = Math.min(a.fadeOut ?? 1.5, len / 2);
      const fade = Math.max(0, Math.min(1, fin > 0 ? local / fin : 1, fout > 0 ? (len - local) / fout : 1));
      setVolume(el, a.volume * fade * (a.duck !== false && talking ? 0.3 : 1));
      if (local >= len - 0.05) el.pause();
    }
  }

  /** Keeps music and voiceover elements in step with the playhead. */
  private syncAudio(play: boolean) {
    const items = project.value.audio;
    for (const [id, el] of this.audios) if (!items.some((a) => a.id === id)) { el.pause(); this.audios.delete(id); }
    for (const a of items) {
      let el = this.audios.get(a.id);
      const url = objectUrl(a.mediaId);
      if (!url) continue;
      if (!el) { el = new Audio(); el.preload = 'auto'; this.audios.set(a.id, el); }
      if (el.dataset.src !== url) { el.src = url; el.dataset.src = url; }
      setVolume(el, a.volume);
      setFx(el, a.voice);
      const local = time.value - a.start;
      const inside = local >= 0 && local < a.out - a.in;
      if (inside) el.currentTime = a.in + local;
      if (play && inside) void el.play().catch(() => {});
      else if (play && local < 0) {
        const wait = -local * 1000;
        window.setTimeout(() => { if (playing.value) { el!.currentTime = a.in; void el!.play().catch(() => {}); } }, wait);
      } else el.pause();
    }
  }
}

export const player = new Player();
