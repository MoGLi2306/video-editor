// Filter panel (one clip, or every clip when nothing is selected) and the transition panel.
import { project, live, change } from '../../project/store';
import type { Adjust, EffectId, FilterId } from '../../project/types';
import { EFFECT_LIST, FILTER_LIST, TRANSITION_LIST } from '../../engine/look';
import { selection, transitionTarget, say } from '../../apps/editor/state';
import { Sheet, Slider, Chips } from '../../apps/editor/ui/Sheet';

export function FilterPanel() {
  const s = selection.value;
  const all = s?.kind !== 'clip';
  const clips = project.value.clips;
  const c = all ? clips[0] : clips.find((x) => x.id === s!.id);
  if (!c) return null;
  const targets = (p: typeof project.value) => (all ? p.clips : p.clips.filter((x) => x.id === c.id));
  return (
    <Sheet title={all ? 'פילטר לכל הקליפים' : 'פילטר'} help="משנה את הצבעים והאווירה של הסרטון. העוצמה קובעת כמה חזק הפילטר.">
      <Chips<FilterId> items={FILTER_LIST} value={c.filter}
        onPick={(f) => change((p) => { for (const x of targets(p)) x.filter = f; })} />
      {c.filter !== 'none' && (
        <Slider label="עוצמה" value={c.filterAmount} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`}
          onInput={(v) => live((p) => { for (const x of targets(p)) x.filterAmount = v; })} />
      )}
    </Sheet>
  );
}

export function ClipEffectPanel() {
  const s = selection.value;
  const c = s?.kind === 'clip' ? project.value.clips.find((x) => x.id === s.id) : undefined;
  if (!c) return null;
  const m = project.value.media[c.mediaId];
  return (
    <Sheet title="אפקט" help="אפקט על כל הקליפ: רעידה, זום-פאנץ' בתחילתו, מראה VHS, וינייט (פינות כהות), או רקע מטושטש שמראה צילום לרוחב בשלמותו.">
      <Chips<EffectId> items={EFFECT_LIST} value={c.effect ?? 'none'} onPick={(e) => change((p) => { p.clips.find((x) => x.id === c.id)!.effect = e; })} />
      {c.effect === 'blur-bg' && m && m.width <= m.height && <p class="note">רקע מטושטש מתאים בעיקר לקליפים שצולמו לרוחב.</p>}
      <button class="toggle" onClick={() => change((p) => { for (const x of p.clips) x.effect = c.effect; })}>אותו אפקט בכל הקליפים</button>
    </Sheet>
  );
}

const NO_ADJUST: Adjust = { brightness: 0, contrast: 0, saturation: 0, warmth: 0 };
const ADJUST_ROWS: { key: keyof Adjust; label: string }[] = [
  { key: 'brightness', label: 'בהירות' }, { key: 'contrast', label: 'ניגודיות' },
  { key: 'saturation', label: 'רוויה' }, { key: 'warmth', label: 'חום' },
];

export function AdjustPanel() {
  const s = selection.value;
  const c = s?.kind === 'clip' ? project.value.clips.find((x) => x.id === s.id) : undefined;
  if (!c) return null;
  const a = c.adjust ?? NO_ADJUST;
  const fmt = (v: number) => (v === 0 ? '0' : `${v > 0 ? '+' : ''}${Math.round(v * 100)}`);
  return (
    <Sheet title="התאמת צבע" help="מתקן את התמונה: בהירות לצילום חשוך, ניגודיות ורוויה לצבעים חיים יותר, וחום לגוון חם (כתום) או קר (כחול).">
      {ADJUST_ROWS.map((r) => (
        <Slider key={r.key} label={r.label} value={a[r.key]} min={-1} max={1} step={0.05} format={fmt}
          onInput={(v) => live((p) => { const x = p.clips.find((q) => q.id === c.id); if (x) x.adjust = { ...(x.adjust ?? NO_ADJUST), [r.key]: v }; })} />
      ))}
      <div class="toggles">
        <button class="toggle" onClick={() => change((p) => { for (const x of p.clips) x.adjust = { ...a }; })}>אותה התאמה לכל הקליפים</button>
        <button class="toggle" onClick={() => change((p) => { p.clips.find((x) => x.id === c.id)!.adjust = undefined; })}>איפוס</button>
      </div>
    </Sheet>
  );
}

export function TransitionPanel() {
  const i = transitionTarget.value;
  const c = project.value.clips[i];
  if (!c) return null;
  return (
    <Sheet title="מעבר" help="אפקט קצר שמחבר בין שני קליפים, במקום חיתוך חד.">
      <Chips items={TRANSITION_LIST} value={c.transition}
        onPick={(t) => change((p) => { p.clips[i].transition = t; })} />
      <div class="toggles">
        <button class="toggle" onClick={() => change((p) => { for (const x of p.clips.slice(1)) x.transition = c.transition; })}>
          אותו מעבר בכל החיבורים
        </button>
        {c.transition !== 'none' && (
          <button class="toggle danger" onClick={() => { change((p) => { p.clips[i].transition = 'none'; }); say('המעבר הוסר'); }}>
            מחק את המעבר הזה
          </button>
        )}
        {project.value.clips.some((x, k) => k > 0 && x.transition !== 'none') && (
          <button class="toggle danger" onClick={() => { change((p) => { for (const x of p.clips) x.transition = 'none'; }); say('כל המעברים הוסרו'); }}>
            מחק את כל המעברים
          </button>
        )}
      </div>
    </Sheet>
  );
}
