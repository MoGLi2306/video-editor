// Picture-in-picture layer: size, position, length, rounded corners and border.
import { project, live, change } from '../../../project/store';
import type { Overlay } from '../../../project/types';
import { selection } from '../state';
import { Sheet, Slider } from '../ui/Sheet';

export function OverlayPanel() {
  const s = selection.value;
  const o = s?.kind === 'overlay' ? project.value.overlays?.find((x) => x.id === s.id) : undefined;
  if (!o) return null;
  const m = project.value.media[o.mediaId];
  const edit = (f: (x: Overlay) => void) => live((p) => { const x = p.overlays?.find((q) => q.id === o.id); if (x) f(x); });
  const set = (f: (x: Overlay) => void) => change((p) => { const x = p.overlays?.find((q) => q.id === o.id); if (x) f(x); });
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <Sheet title="שכבה" help="סרטון או תמונה מעל הסרטון הראשי (וידאו בתוך וידאו). שכבת וידאו מוצגת בלי קול.">
      <Slider label="גודל" value={o.scale} min={0.15} max={1} step={0.01} format={pct} onInput={(v) => edit((x) => (x.scale = v))} />
      <Slider label="ימינה / שמאלה" value={o.x} min={0} max={1} step={0.01} format={pct} onInput={(v) => edit((x) => (x.x = v))} />
      <Slider label="למעלה / למטה" value={o.y} min={0} max={1} step={0.01} format={pct} onInput={(v) => edit((x) => (x.y = v))} />
      <Slider label="משך" value={o.out - o.in} min={0.5} max={m?.kind === 'image' ? 30 : Math.max(0.5, (m?.duration ?? 1) - o.in)} step={0.1}
        format={(v) => `${v.toFixed(1)} שנ׳`} onInput={(v) => edit((x) => (x.out = x.in + v))} />
      <div class="toggles">
        <button class={`toggle ${o.round ? 'on' : ''}`} aria-pressed={o.round} onClick={() => set((x) => (x.round = !x.round))}>פינות מעוגלות</button>
        <button class={`toggle ${o.border ? 'on' : ''}`} aria-pressed={o.border} onClick={() => set((x) => (x.border = !x.border))}>מסגרת לבנה</button>
      </div>
    </Sheet>
  );
}
