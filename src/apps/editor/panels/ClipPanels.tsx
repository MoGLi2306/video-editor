// Panels for a selected clip: speed, volume and framing (which part of the picture shows in 9:16).
import { project, live, change } from '../../../project/store';
import type { Clip, MotionId, RampId, VoiceFx } from '../../../project/types';
import { VOICE_FX } from '../../../engine/voicefx';
import { MOTION_LIST } from '../../../engine/look';
import { selection } from '../state';
import { Sheet, Slider, Chips } from '../ui/Sheet';
import { autoReframe, clipLocal } from '../clip-actions';
import { clipKeyTime, clipNow, setKeyed } from '../../../project/keys';

function useClip(): Clip | undefined {
  const s = selection.value;
  return s?.kind === 'clip' ? project.value.clips.find((c) => c.id === s.id) : undefined;
}
const edit = (id: string, f: (c: Clip) => void) => live((p) => { const c = p.clips.find((x) => x.id === id); if (c) f(c); });

const SPEEDS = [0.25, 0.5, 1, 1.5, 2, 3];

export function SpeedPanel() {
  const c = useClip();
  if (!c) return null;
  const fps = project.value.media[c.mediaId]?.fps ?? 30;
  const smooth = fps / 30 >= 1 / c.speed - 0.01;
  return (
    <Sheet title="מהירות" help="מאט או מאיץ את הקליפ. בהאטה, קליפ שצולם ב-60 או ב-120 פריימים לשנייה יישאר חלק.">
      <Chips items={SPEEDS.map((s) => ({ id: s, label: `${s}x` }))} value={c.speed}
        onPick={(s) => change((p) => { p.clips.find((x) => x.id === c.id)!.speed = s; })} />
      <Slider label="מדויק" value={c.speed} min={0.1} max={4} step={0.05} format={(v) => `${v.toFixed(2)}x`}
        onInput={(v) => edit(c.id, (x) => (x.speed = v))} />
      {c.speed < 1 && (
        <p class="note">{smooth ? `הקליפ צולם ב-${Math.round(fps)} פריימים לשנייה, אז ההאטה תהיה חלקה.` : `הקליפ צולם ב-${Math.round(fps)} פריימים לשנייה. בהאטה כזו התנועה תיראה קצת קופצנית.`}</p>
      )}
      <p class="field-label">שינוי מהירות הדרגתי</p>
      <Chips items={RAMPS} value={c.ramp ?? 'none'} onPick={(r) => change((p) => { p.clips.find((x) => x.id === c.id)!.ramp = r; })} />
      {c.ramp && c.ramp !== 'none' && <p class="note">בשינוי מהירות הדרגתי הקול של הקליפ מושתק, כי הוא לא יכול לעקוב אחרי העקומה. אפשר להוסיף מוזיקה או קריינות.</p>}
    </Sheet>
  );
}

const RAMPS: { id: RampId; label: string }[] = [
  { id: 'none', label: 'ללא' }, { id: 'montage', label: 'מהיר-איטי-מהיר' }, { id: 'hero', label: 'רגע איטי באמצע' },
  { id: 'bullet', label: 'מהיר ואז איטי' }, { id: 'flash-in', label: 'איטי ואז מהיר' },
];

export function MotionPanel() {
  const c = useClip();
  if (!c) return null;
  return (
    <Sheet title="תנועה" help="תנועת מצלמה איטית לאורך הקליפ: זום או הזזה. מוסיף חיים לצילומי נוף ולקליפים סטטיים.">
      <Chips<MotionId> items={MOTION_LIST} value={c.motion ?? 'none'}
        onPick={(m) => change((p) => { const x = p.clips.find((q) => q.id === c.id)!; x.motion = m; x.motionStrength ??= 0.5; })} />
      {c.motion && c.motion !== 'none' && (
        <Slider label="עוצמה" value={c.motionStrength ?? 0.5} min={0.1} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`}
          onInput={(v) => edit(c.id, (x) => (x.motionStrength = v))} />
      )}
    </Sheet>
  );
}

export function VolumePanel() {
  const c = useClip();
  if (!c) return null;
  return (
    <Sheet title="עוצמת קול" help="משנה את עוצמת הקול של הקליפ, או משתיק אותו לגמרי.">
      <Slider label="עוצמה" value={c.volume} min={0} max={2} step={0.05} format={(v) => `${Math.round(v * 100)}%`}
        onInput={(v) => edit(c.id, (x) => { x.volume = v; x.muted = false; })} />
      <button class={`toggle ${c.muted ? 'on' : ''}`} aria-pressed={c.muted}
        onClick={() => change((p) => { const x = p.clips.find((q) => q.id === c.id)!; x.muted = !x.muted; })}>
        {c.muted ? 'מושתק. לחץ להחזיר קול' : 'השתק את הקליפ'}
      </button>
      <p class="field-label">אפקט קול</p>
      <Chips<VoiceFx> items={VOICE_FX} value={c.voice ?? 'none'} onPick={(v) => change((p) => { p.clips.find((x) => x.id === c.id)!.voice = v; })} />
      {c.voice === 'clean' && <p class="note">"קול נקי" מחליש רוח ורעש נמוך, מאזן את העוצמה ומבליט את הדיבור.</p>}
    </Sheet>
  );
}

export function FramePanel() {
  const c = useClip();
  if (!c) return null;
  const m = project.value.media[c.mediaId];
  const landscape = m && m.width > m.height;
  const local = clipLocal(c.id);
  const fr = clipNow(c, local);
  const setFrame = (patch: Partial<Clip["frame"]>) => edit(c.id, (x) => setKeyed(x, clipKeyTime(x, local), clipNow(x, local), patch, (pt) => Object.assign(x.frame, pt)));
  return (
    <Sheet title="מסגור" help="בוחר איזה חלק מהתמונה יופיע במסך של הטלפון (9:16). שימושי במיוחד בקליפ שצולם לרוחב.">
      <button class="toggle" onClick={() => void autoReframe()}>מסגור חכם: עקוב אחרי הפנים</button>
      {!!c.keys?.length && <p class="note">יש {c.keys.length} נקודות תנועה. שינוי כאן נשמר בנקודה שבמקום הסמן (או יוצר אחת חדשה).</p>}
      <Slider label="ימינה / שמאלה" value={fr.x} min={0} max={1} step={0.01} format={(v) => `${Math.round(v * 100)}%`}
        onInput={(v) => setFrame({ x: v })} />
      {!landscape && <Slider label="למעלה / למטה" value={fr.y} min={0} max={1} step={0.01} format={(v) => `${Math.round(v * 100)}%`}
        onInput={(v) => setFrame({ y: v })} />}
      <Slider label="זום" value={fr.zoom} min={1} max={3} step={0.05} format={(v) => `${v.toFixed(2)}x`}
        onInput={(v) => setFrame({ zoom: v })} />
      {landscape && fr.zoom > 1 && <Slider label="למעלה / למטה" value={fr.y} min={0} max={1} step={0.01} format={(v) => `${Math.round(v * 100)}%`}
        onInput={(v) => setFrame({ y: v })} />}
      <button class="toggle" onClick={() => change((p) => { const x = p.clips.find((q) => q.id === c.id)!; x.frame = { x: 0.5, y: 0.5, zoom: 1 }; x.keys = undefined; })}>
        {c.keys?.length ? "חזרה למרכז (מוחק את נקודות התנועה)" : "חזרה למרכז"}
      </button>
    </Sheet>
  );
}
