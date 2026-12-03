// Editing actions used by the toolbar. Each one is a single undoable change.
import { project, change } from '../../project/store';
import { clipAt, clipLength, matchesOutput, uid, type Clip, type TextItem } from '../../project/types';
import { importAudio, importImage, importVideo, waveform, WAVE_STEP, type StoreResult } from '../../engine/library';
import { FONTS } from '../../engine/look';
import { player, time } from './preview/player';
import { busy, say, select, selection, panel, fitQueue } from './state';

function pickFiles(accept: string, multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.onchange = () => resolve([...(input.files ?? [])]);
    input.click();
  });
}

let warnedAt = 0;
function markStored(id: string) {
  return (r: StoreResult) => {
    if (r === 'ok') { change((p) => { if (p.media[id]) p.media[id].stored = true; }); return; }
    if (Date.now() - warnedAt < 10_000) return; // one notice per import, not one per clip
    warnedAt = Date.now();
    say(r === 'full'
      ? 'אין מספיק מקום פנוי בטלפון לשמור עותק של הקליפ. אפשר להמשיך לערוך, אבל אחרי סגירת האפליקציה תצטרך לבחור אותו שוב. אפשר לפנות מקום בתפריט ← אחסון.'
      : 'לא הצלחתי לשמור עותק של הקליפ בתוך האפליקציה (זה לא קשור למקום). אפשר להמשיך לערוך, אבל אחרי סגירת האפליקציה תצטרך לבחור אותו שוב.', 7000);
  };
}

export async function addClips(given?: File[]) {
  const files = given ?? (await pickFiles('video/*,.mp4,.mov', true));
  if (!files.length) return;
  // No space check up front: Safari reports a small guessed quota, which gave a false "no space"
  // warning. A real shortage is reported when a copy actually fails (markStored).
  void navigator.storage.persist?.().catch(() => false); // ask the browser not to clear the copies
  const firstTime = !project.value.format;
  const added: string[] = [];
  let done = 0;
  for (const f of files) {
    busy.value = `מייבא ${done + 1} מתוך ${files.length}…`;
    const id = uid();
    try {
      const m = await importVideo(f, id, markStored(id));
      const clipId = uid();
      change((p) => {
        p.media[id] = m;
        p.clips.push({
          id: clipId, mediaId: id, in: 0, out: m.duration, speed: 1, volume: 1, muted: false,
          frame: { x: 0.5, y: 0.5, zoom: 1 }, filter: 'none', filterAmount: 1, transition: 'none',
        });
      });
      added.push(clipId);
    } catch (e) {
      say(e instanceof Error ? e.message : String(e), 5000);
    }
    done++;
  }
  busy.value = null;
  // Ask about the shape: always on the first import (to pick the video format), later only
  // when a new clip was filmed in another shape than the video.
  const odd = added.some((cid) => {
    const c = project.value.clips.find((x) => x.id === cid);
    const m = c && project.value.media[c.mediaId];
    return m && !matchesOutput(m.width, m.height);
  });
  if (added.length && (firstTime || odd)) {
    select(null);
    fitQueue.value = added;
    panel.value = 'format';
  }
}

const selectedClip = (): Clip | undefined =>
  selection.value?.kind === 'clip' ? project.value.clips.find((c) => c.id === selection.value!.id) : undefined;

export function splitAtPlayhead() {
  const p = project.value;
  const t = time.value;
  const s = selection.value;
  // text, music, voice or a layer: split the selected item at the playhead
  if (s && s.kind !== 'clip') {
    const it = s.kind === 'text' ? p.texts.find((x) => x.id === s.id) : s.kind === 'audio' ? p.audio.find((x) => x.id === s.id) : p.overlays?.find((x) => x.id === s.id);
    if (!it) return;
    const len = 'duration' in it ? it.duration : it.out - it.in;
    const local = t - it.start;
    if (local < 0.1 || len - local < 0.1) { say('הזז את הסמן לתוך הפריט הנבחר כדי לפצל'); return; }
    const newId = uid();
    change((d) => {
      const list = (s.kind === 'text' ? d.texts : s.kind === 'audio' ? d.audio : d.overlays!) as (typeof it)[];
      const i = list.findIndex((x) => x.id === s.id);
      const a = list[i];
      const b = { ...structuredClone(a), id: newId, start: t };
      if ('duration' in a && 'duration' in b) {
        a.duration = local; b.duration = len - local;
        if (b.keys) b.keys = b.keys.map((k) => ({ ...k, t: k.t - local })); // text keys count from the text's start
      }
      else if ('in' in a && 'in' in b) { a.out = a.in + local; b.in = a.in + local; }
      list.splice(i + 1, 0, b);
    });
    say('פוצל לשניים');
    return;
  }
  const at = clipAt(p, t);
  if (!at) return;
  const c = at.clip;
  if (c.freeze) { say('אי אפשר לפצל עצירת תמונה. אפשר לקצר אותה בגרירת הקצה.'); return; }
  if (at.local < 0.1 || clipLength(c) - at.local < 0.1) { say('הזז את הסמן לאמצע הקליפ כדי לפצל'); return; }
  const rightId = uid();
  change((d) => {
    const i = d.clips.findIndex((q) => q.id === c.id);
    const first = d.clips[i];
    const second: Clip = { ...structuredClone(first), id: rightId, in: at.source, transition: 'none' };
    first.out = at.source;
    d.clips.splice(i + 1, 0, second);
  });
  select({ kind: 'clip', id: rightId }); // the piece from the playhead on, ready to delete or split again
  say('הקליפ פוצל לשניים');
}

export function deleteSelected() {
  const s = selection.value;
  if (!s) return;
  change((p) => {
    if (s.kind === 'clip') p.clips = p.clips.filter((c) => c.id !== s.id);
    if (s.kind === 'text') p.texts = p.texts.filter((t) => t.id !== s.id);
    if (s.kind === 'audio') p.audio = p.audio.filter((a) => a.id !== s.id);
    if (s.kind === 'overlay') p.overlays = (p.overlays ?? []).filter((o) => o.id !== s.id);
    // forget media nothing uses anymore (the file in storage stays until cleanup)
    const used = new Set([...p.clips.map((c) => c.mediaId), ...p.audio.map((a) => a.mediaId), ...(p.overlays ?? []).map((o) => o.mediaId)]);
    for (const id of Object.keys(p.media)) if (!used.has(id)) delete p.media[id];
  });
  select(null);
  player.seek(time.value);
}

export function duplicateSelected() {
  const s = selection.value;
  if (!s) return;
  change((p) => {
    if (s.kind === 'clip') {
      const i = p.clips.findIndex((c) => c.id === s.id);
      p.clips.splice(i + 1, 0, { ...structuredClone(p.clips[i]), id: uid() });
    } else if (s.kind === 'text') {
      const t = p.texts.find((x) => x.id === s.id)!;
      p.texts.push({ ...structuredClone(t), id: uid(), start: t.start + t.duration });
    }
  });
}

export function addText(): string {
  const id = uid();
  const item: TextItem = {
    id, text: 'טקסט חדש', start: time.value, duration: 3, font: FONTS[0].family, size: 120,
    color: '#ffffff', stroke: '#000000', background: null, bold: true, x: 0.44, y: 0.55, anim: 'pop',
  };
  change((p) => { p.texts.push(item); });
  select({ kind: 'text', id });
  return id;
}

export async function addMusic() {
  const [f] = await pickFiles('audio/*,.mp3,.m4a,.aac,.wav', false);
  if (!f) return;
  busy.value = 'מייבא מוזיקה…';
  const id = uid();
  try {
    const m = await importAudio(f, f.name, id, markStored(id));
    const len = Math.min(m.duration, Math.max(1, project.value.clips.reduce((s, c) => s + clipLength(c), 0)));
    change((p) => { p.media[id] = m; p.audio.push({ id: uid(), mediaId: id, kind: 'music', start: 0, in: 0, out: len, volume: 0.6 }); });
    say('המוזיקה נוספה. אפשר לשנות עוצמה בלחיצה עליה.');
  } catch (e) {
    say(e instanceof Error ? e.message : String(e), 5000);
  }
  busy.value = null;
}

export async function addVoiceover(blob: Blob, start: number) {
  const id = uid();
  const m = await importAudio(blob, 'קריינות', id, markStored(id));
  change((p) => { p.media[id] = m; p.audio.push({ id: uid(), mediaId: id, kind: 'voiceover', start, in: 0, out: m.duration, volume: 1 }); });
}

export { selectedClip };

/** Adds a video or photo as a picture-in-picture layer at the playhead. */
export async function addLayer() {
  const [f] = await pickFiles('video/*,image/*,.mp4,.mov,.jpg,.jpeg,.png,.heic', false);
  if (!f) return;
  busy.value = 'מוסיף שכבה…';
  const id = uid();
  try {
    const isImage = f.type.startsWith('image/') || /\.(jpe?g|png|heic|webp)$/i.test(f.name);
    const m = isImage ? await importImage(f, id, markStored(id)) : await importVideo(f, id, markStored(id));
    const total = project.value.clips.reduce((s, c) => s + clipLength(c), 0);
    const len = isImage ? 3 : Math.min(m.duration, Math.max(1, total - time.value));
    const oid = uid();
    change((p) => {
      p.media[id] = m;
      p.overlays = [...(p.overlays ?? []), { id: oid, mediaId: id, start: time.value, in: 0, out: len, x: 0.7, y: 0.3, scale: 0.4, round: true, border: true }];
    });
    select({ kind: 'overlay', id: oid });
    say(isImage ? 'התמונה נוספה כשכבה. אפשר לשנות גודל ומיקום.' : 'הסרטון נוסף כשכבה (בלי קול). אפשר לשנות גודל ומיקום.');
  } catch (e) {
    say(e instanceof Error ? e.message : String(e), 5000);
  }
  busy.value = null;
}

/** Cuts out quiet stretches (over 0.6s) from the selected clip, or from every clip. One undo step. */
export async function removeSilences(all: boolean) {
  const p = project.value;
  const targets = all ? p.clips : p.clips.filter((c) => selection.value?.kind === 'clip' && c.id === selection.value.id);
  if (!targets.length) return;
  busy.value = 'מחפש שתיקות…';
  const PAD = 0.15, MIN_GAP = 0.6, THR = 0.22;
  const plan = new Map<string, { in: number; out: number }[]>();
  let removed = 0;
  try {
    for (const c of targets) {
      const m = p.media[c.mediaId];
      if (!m?.hasAudio || c.muted) continue;
      const peaks = await waveform(m);
      if (!peaks.length) continue;
      const keep: { in: number; out: number }[] = [];
      let segStart = c.in, quietFrom = -1;
      for (let t = c.in; t <= c.out; t += WAVE_STEP) {
        const loud = (peaks[Math.floor(t / WAVE_STEP)] ?? 0) >= THR;
        if (!loud && quietFrom < 0) quietFrom = t;
        if (loud && quietFrom >= 0) {
          if (t - quietFrom >= MIN_GAP) {
            if (quietFrom + PAD - segStart > 0.3) keep.push({ in: segStart, out: Math.min(c.out, quietFrom + PAD) });
            segStart = Math.max(c.in, t - PAD);
          }
          quietFrom = -1;
        }
      }
      const tailEnd = quietFrom >= 0 && c.out - quietFrom >= MIN_GAP ? quietFrom + PAD : c.out;
      if (tailEnd - segStart > 0.3) keep.push({ in: segStart, out: Math.min(c.out, tailEnd) });
      const kept = keep.reduce((n, k) => n + (k.out - k.in), 0);
      if (keep.length && c.out - c.in - kept > 0.2) { plan.set(c.id, keep); removed += (c.out - c.in - kept) / c.speed; }
    }
  } finally {
    busy.value = null;
  }
  if (!plan.size) { say('לא נמצאו שתיקות ארוכות להסרה'); return; }
  change((d) => {
    d.clips = d.clips.flatMap((c) => {
      const keep = plan.get(c.id);
      if (!keep) return [c];
      return keep.map((k, i) => ({ ...structuredClone(c), id: i === 0 ? c.id : uid(), in: k.in, out: k.out, transition: i === 0 ? c.transition : 'none' }));
    });
  });
  select(null);
  say(`הוסרו ${removed.toFixed(1)} שניות של שקט. אפשר לבטל עם ↶.`);
}

export function toggleMirror() {
  const c = selectedClip();
  if (!c) return;
  change((p) => { const x = p.clips.find((q) => q.id === c.id)!; x.flip = !x.flip; });
}

/** Holds the frame under the playhead for 2 seconds (splits the clip there and inserts a still). */
export function freezeFrame() {
  const p = project.value;
  const at = clipAt(p, time.value);
  if (!at) return;
  const c = at.clip;
  const len = clipLength(c);
  change((d) => {
    const i = d.clips.findIndex((q) => q.id === c.id);
    const still: Clip = { ...structuredClone(d.clips[i]), id: uid(), in: at.source, out: at.source + 0.1, freeze: 2, ramp: 'none', transition: 'none', motion: 'none' };
    if (at.local > 0.1 && len - at.local > 0.1) {
      const second: Clip = { ...structuredClone(d.clips[i]), id: uid(), in: at.source, transition: 'none' };
      d.clips[i].out = at.source;
      d.clips.splice(i + 1, 0, still, second);
    } else {
      d.clips.splice(at.local <= 0.1 ? i : i + 1, 0, still);
    }
  });
  say('נוספה עצירת תמונה של 2 שניות');
}

/** Swaps the selected clip's video for another file, keeping its place, length and settings. */
export async function replaceClip() {
  const c = selectedClip();
  if (!c) return;
  const [f] = await pickFiles('video/*,.mp4,.mov', false);
  if (!f) return;
  busy.value = 'מחליף קליפ…';
  const id = uid();
  try {
    const m = await importVideo(f, id, markStored(id));
    change((p) => {
      p.media[id] = m;
      const x = p.clips.find((q) => q.id === c.id)!;
      const want = (x.out - x.in);
      x.mediaId = id; x.in = 0; x.out = Math.min(m.duration, Math.max(0.5, want)); x.freeze = undefined;
      const used = new Set([...p.clips.map((q) => q.mediaId), ...p.audio.map((a) => a.mediaId), ...(p.overlays ?? []).map((o) => o.mediaId)]);
      for (const k of Object.keys(p.media)) if (!used.has(k)) delete p.media[k];
    });
    say('הקליפ הוחלף. הוא נשאר באותו מקום ובאותו אורך.');
  } catch (e) {
    say(e instanceof Error ? e.message : String(e), 5000);
  }
  busy.value = null;
}
