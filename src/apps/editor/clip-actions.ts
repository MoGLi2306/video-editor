// Clip tools that make new media (reverse, extract the sound) and keyframes for clips, layers and texts.
import { project, change } from '../../project/store';
import { OUTPUT, clipLength, isFit, layout, uid } from '../../project/types';
import { getFile, importAudio, importVideo, type StoreResult } from '../../engine/library';
import { cleanSound } from '../../engine/denoise';
import { reverseVideo } from '../../engine/reverse';
import { busy, say, select, selection } from './state';
import { time } from './preview/player';
import { clipKeyTime, clipNow, layerKeyTime, layerNow, textNow, toggleKey } from '../../project/keys';
import { selectedClip } from './actions';

let running: AbortController | null = null;

/** Marks a new file as saved on the phone once it is copied to storage. */
const stored = (id: string) => (r: StoreResult) => { if (r === 'ok') change((p) => { if (p.media[id]) p.media[id].stored = true; }); };

/** Replaces the selected clip with the same part played backwards (made on the phone, a new file). */
export async function reverseSelected() {
  const c = selectedClip();
  if (!c || running) return;
  if (c.freeze) { say('בעצירת תמונה אין מה להפוך'); return; }
  const f = getFile(c.mediaId);
  if (!f) { say('הקובץ של הקליפ חסר. בחר אותו שוב בתפריט ← אחסון.'); return; }
  if (c.out - c.in > 60) { say('אפשר להפוך עד דקה. פצל את הקליפ קודם.', 5000); return; }
  running = new AbortController();
  busy.value = 'הופך את הקליפ… 0%';
  try {
    const file = await reverseVideo(f, c.in, c.out, (p) => { busy.value = `הופך את הקליפ… ${Math.round(p * 100)}%`; }, running.signal);
    const id = uid();
    const m = await importVideo(file, id, stored(id));
    change((p) => {
      p.media[id] = m;
      const x = p.clips.find((q) => q.id === c.id);
      if (!x) return;
      x.mediaId = id;
      x.in = 0;
      x.out = m.duration;
      x.ramp = 'none';
    });
    say('הקליפ מתנגן עכשיו הפוך. ביטול (↶) מחזיר אותו.');
  } catch (e) {
    if (!(e instanceof DOMException && e.name === 'AbortError')) say(`לא הצלחתי להפוך: ${e instanceof Error ? e.message : String(e)}`, 6000);
  } finally {
    running = null;
    busy.value = null;
  }
}

/** Moves the selected clip's sound to its own track under the video (and mutes the clip), so it can be cut, moved and treated apart. */
export function extractAudio() {
  const c = selectedClip();
  if (!c) return;
  const p0 = project.value;
  if (!p0.media[c.mediaId]?.hasAudio || c.freeze) { say('אין קול בקליפ הזה'); return; }
  if (c.muted) { say('הקול של הקליפ כבר כבוי או חולץ'); return; }
  if (c.speed !== 1 || (c.ramp && c.ramp !== 'none')) { say('אפשר לחלץ קול רק במהירות רגילה (1x). החזר את המהירות ונסה שוב.', 5000); return; }
  const i = p0.clips.findIndex((q) => q.id === c.id);
  const start = layout(p0).starts[i];
  const id = uid();
  change((p) => {
    const x = p.clips.find((q) => q.id === c.id)!;
    x.muted = true;
    p.audio.push({ id, mediaId: c.mediaId, kind: 'voiceover', start, in: c.in, out: c.in + clipLength(c), volume: c.volume, voice: c.voice });
  });
  select({ kind: 'audio', id });
  say('הקול חולץ לפס נפרד. אפשר לקצר, להזיז ולשנות אותו בלי הווידאו.');
}

// ---------- keyframes ----------
/** Where the playhead is inside a clip (seconds from the clip's start on the timeline). */
export function clipLocal(id: string): number {
  const p = project.value;
  const i = p.clips.findIndex((c) => c.id === id);
  if (i < 0) return 0;
  return Math.max(0, Math.min(clipLength(p.clips[i]), time.value - layout(p).starts[i]));
}

/** Adds a keyframe at the playhead to the selected clip, layer or text, or removes the one there. */
export function toggleKeyframe() {
  const s = selection.value;
  if (!s) return;
  const p0 = project.value;
  const t = time.value;
  let added = false;
  if (s.kind === 'clip') {
    const c = p0.clips.find((q) => q.id === s.id);
    if (!c) return;
    if (c.freeze) { say('בעצירת תמונה אין תנועה'); return; }
    const local = clipLocal(c.id);
    change((p) => { const x = p.clips.find((q) => q.id === s.id)!; added = toggleKey(x, clipKeyTime(x, local), clipNow(x, local)); });
  } else if (s.kind === 'overlay') {
    const o = p0.overlays?.find((q) => q.id === s.id);
    if (!o) return;
    const local = t - o.start;
    if (local < 0 || local > o.out - o.in) { say('הזז את הסמן אל תוך השכבה'); return; }
    change((p) => { const x = p.overlays!.find((q) => q.id === s.id)!; added = toggleKey(x, layerKeyTime(x, local), layerNow(x, local)); });
  } else if (s.kind === 'text') {
    const tx = p0.texts.find((q) => q.id === s.id);
    if (!tx) return;
    const local = t - tx.start;
    if (local < 0 || local > tx.duration) { say('הזז את הסמן אל תוך הטקסט'); return; }
    change((p) => { const x = p.texts.find((q) => q.id === s.id)!; added = toggleKey(x, local, textNow(x, local)); });
  } else return;
  say(added ? 'נוספה נקודת תנועה. הזז את הסמן, שנה מיקום או גודל, ותיווצר עוד אחת. בין הנקודות זה זז בצורה חלקה.' : 'נקודת התנועה נמחקה', 5000);
}

// ---------- noise reduction ----------
/** Removes background noise (wind, hum, hiss) from the selected clip's sound or narration/music, on the phone. */
export async function reduceNoise() {
  const s = selection.value;
  const p0 = project.value;
  if (!s || busy.value) return;
  busy.value = 'מנקה רעשים…';
  try {
    if (s.kind === 'clip') {
      const c = p0.clips.find((q) => q.id === s.id);
      if (!c) return;
      if (!p0.media[c.mediaId]?.hasAudio || c.freeze || c.muted) { say('אין קול בקליפ הזה'); return; }
      if (c.speed !== 1 || (c.ramp && c.ramp !== 'none')) { say('אפשר לנקות רעשים רק במהירות רגילה (1x).', 5000); return; }
      const f = getFile(c.mediaId);
      if (!f) { say('הקובץ של הקליפ חסר'); return; }
      const wav = await cleanSound(f, c.in, c.out, 0.8);
      const id = uid();
      const m = await importAudio(wav, 'קול נקי', id, stored(id));
      const i = project.value.clips.findIndex((q) => q.id === c.id);
      const start = layout(project.value).starts[i];
      change((p) => {
        p.media[id] = m;
        const x = p.clips.find((q) => q.id === c.id)!;
        x.muted = true;
        p.audio.push({ id: uid(), mediaId: id, kind: 'voiceover', start, in: 0, out: m.duration, volume: c.volume, voice: c.voice });
      });
      say('הרעשים נוקו. הקול הנקי נמצא בפס מתחת לקליפ, והקול המקורי כובה.', 5000);
    } else if (s.kind === 'audio') {
      const a = p0.audio.find((q) => q.id === s.id);
      const f = a && getFile(a.mediaId);
      if (!a || !f) return;
      const wav = await cleanSound(f, a.in, a.out, 0.8);
      const id = uid();
      const m = await importAudio(wav, 'קול נקי', id, stored(id));
      change((p) => { p.media[id] = m; const x = p.audio.find((q) => q.id === a.id)!; x.mediaId = id; x.in = 0; x.out = m.duration; });
      say('הרעשים נוקו. ביטול (↶) מחזיר את המקור.');
    }
  } catch (e) {
    say(`לא הצלחתי לנקות: ${e instanceof Error ? e.message : String(e)}`, 6000);
  } finally {
    busy.value = null;
  }
}

// ---------- smart framing ----------
/** Follows the main face through the selected clip: makes keyframes so the face stays in the picture. */
export async function autoReframe() {
  const c = selectedClip();
  if (!c || busy.value) return;
  const p0 = project.value;
  const m = p0.media[c.mediaId];
  const f = getFile(c.mediaId);
  if (!m || !f || m.kind !== 'video') return;
  if (c.freeze) { say('בעצירת תמונה אין מה לעקוב'); return; }
  if (isFit(c)) { say('הקליפ מוצג במלואו (התאמה), אז אין מה למסגר. בחר "מילוי" בכלי פורמט.', 6000); return; }
  busy.value = 'מחפש פנים… (בפעם הראשונה מוריד מודל קטן)';
  const ctrl = new AbortController();
  try {
    const [{ faceTrack }, { openInput }, { VideoSampleSink }] = await Promise.all([import('../../engine/vision'), import('../../engine/input'), import('mediabunny')]);
    const input = openInput(f);
    let pts: { t: number; x: number; y: number }[] = [];
    try {
      const track = await input.getPrimaryVideoTrack();
      if (!track) return;
      pts = await faceTrack(new VideoSampleSink(track), await track.getFirstTimestamp(), c.in, c.out, 0.5, ctrl.signal,
        (q) => { busy.value = `עוקב אחרי הפנים… ${Math.round(q * 100)}%`; });
    } finally {
      input.dispose();
    }
    if (!pts.length) { say('לא מצאתי פנים בקליפ הזה', 5000); return; }
    // how much of the picture is visible, so a face position becomes a framing position
    let zoom = c.frame.zoom;
    const vis = (z: number) => { const s = Math.max(OUTPUT.width / m.width, OUTPUT.height / m.height) * Math.max(1, z); return { w: OUTPUT.width / s, h: OUTPUT.height / s }; };
    if (m.width - vis(zoom).w < m.width * 0.05 && m.height - vis(zoom).h < m.height * 0.05) zoom = Math.max(zoom, 1.3); // same shape: zoom in a bit so there is room to follow
    const { w: vw, h: vh } = vis(zoom);
    const to01 = (v: number) => Math.max(0, Math.min(1, v));
    const fx = (cx: number) => (m.width - vw > 1 ? to01((cx * m.width - vw / 2) / (m.width - vw)) : 0.5);
    const fy = (cy: number) => (m.height - vh > 1 ? to01((cy * m.height - vh / 2) / (m.height - vh)) : 0.5);
    // smooth (no jitter), then keep only the points where the framing really moves
    const sm = pts.map((_, i) => {
      const w = pts.slice(Math.max(0, i - 1), i + 2);
      return { t: pts[i].t, x: w.reduce((s, q) => s + fx(q.x), 0) / w.length, y: w.reduce((s, q) => s + fy(q.y), 0) / w.length };
    });
    const keys = [sm[0]];
    for (let i = 1; i < sm.length; i++) {
      const last = keys[keys.length - 1];
      if (i === sm.length - 1 || Math.abs(sm[i].x - last.x) > 0.04 || Math.abs(sm[i].y - last.y) > 0.04) keys.push(sm[i]);
    }
    change((p) => { const x = p.clips.find((q) => q.id === c.id); if (x) x.keys = keys.map((k) => ({ t: k.t, x: k.x, y: k.y, zoom })); });
    say(`המסגור עוקב אחרי הפנים (${keys.length} נקודות תנועה). אפשר לתקן כל נקודה בכלי מסגור.`, 6000);
  } catch (e) {
    say(`לא הצלחתי: ${e instanceof Error ? e.message : String(e)}`, 6000);
  } finally {
    busy.value = null;
  }
}
