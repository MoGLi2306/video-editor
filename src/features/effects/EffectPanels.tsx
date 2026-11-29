// Filter panel (one clip, or every clip when nothing is selected) and the transition panel.
import { project, live, change } from '../../project/store';
import type { FilterId } from '../../project/types';
import { FILTER_LIST, TRANSITION_LIST } from '../../engine/look';
import { selection, transitionTarget } from '../../apps/editor/state';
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

export function TransitionPanel() {
  const i = transitionTarget.value;
  const c = project.value.clips[i];
  if (!c) return null;
  return (
    <Sheet title="מעבר" help="אפקט קצר שמחבר בין שני קליפים, במקום חיתוך חד.">
      <Chips items={TRANSITION_LIST} value={c.transition}
        onPick={(t) => change((p) => { p.clips[i].transition = t; })} />
      <button class="toggle" onClick={() => change((p) => { for (const x of p.clips.slice(1)) x.transition = c.transition; })}>
        אותו מעבר בכל החיבורים
      </button>
    </Sheet>
  );
}
