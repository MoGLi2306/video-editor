// Picture-in-picture layer: size, position, length, rounded corners and border.
import { project, live, change } from '../../../project/store';
import type { Overlay } from '../../../project/types';
import { say, selection } from '../state';
import { Chips, Sheet, Slider } from '../ui/Sheet';
import { BLENDS, KEY_COLORS, MASKS, enableCutout } from '../../../engine/layer';
import { useState } from 'preact/hooks';
import { bitmap } from '../../../engine/library';
import { layerKeyTime, layerNow, setKeyed } from '../../../project/keys';
import { time } from '../preview/player';

export function OverlayPanel() {
  const [loading, setLoading] = useState(false);
  const s = selection.value;
  const o = s?.kind === 'overlay' ? project.value.overlays?.find((x) => x.id === s.id) : undefined;
  if (!o) return null;
  const m = project.value.media[o.mediaId];
  const edit = (f: (x: Overlay) => void) => live((p) => { const x = p.overlays?.find((q) => q.id === o.id); if (x) f(x); });
  const set = (f: (x: Overlay) => void) => change((p) => { const x = p.overlays?.find((q) => q.id === o.id); if (x) f(x); });
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  async function toggleCutout() {
    if (o!.cutout) { set((x) => (x.cutout = false)); return; }
    setLoading(true);
    try { await enableCutout(); set((x) => (x.cutout = true)); }
    catch (e) { say(e instanceof Error ? e.message : String(e), 6000); }
    finally { setLoading(false); }
  }
  const local = Math.max(0, Math.min(o.out - o.in, time.value - o.start));
  const now = layerNow(o, local);
  const move = (patch: Partial<typeof now>) => edit((x) => setKeyed(x, layerKeyTime(x, local), layerNow(x, local), patch, (pt) => Object.assign(x, pt)));
  return (
    <Sheet title="שכבה" help="סרטון או תמונה מעל הסרטון הראשי (וידאו בתוך וידאו). שכבת וידאו מוצגת בלי קול. מסך ירוק: מוחק צבע אחד מהשכבה, למשל רקע ירוק, כך שרואים את הסרטון שמתחת. מיזוג: איך השכבה מתערבבת עם הסרטון שמתחת.">
      <Slider label="גודל" value={now.scale} min={0.15} max={1} step={0.01} format={pct} onInput={(v) => move({ scale: v })} />
      <Slider label="ימינה / שמאלה" value={now.x} min={0} max={1} step={0.01} format={pct} onInput={(v) => move({ x: v })} />
      <Slider label="למעלה / למטה" value={now.y} min={0} max={1} step={0.01} format={pct} onInput={(v) => move({ y: v })} />
      <Slider label="משך" value={o.out - o.in} min={0.5} max={m?.kind === 'image' ? 30 : Math.max(0.5, (m?.duration ?? 1) - o.in)} step={0.1}
        format={(v) => `${v.toFixed(1)} שנ׳`} onInput={(v) => edit((x) => (x.out = x.in + v))} />
      <div class="toggles">
        <button class={`toggle ${o.round ? 'on' : ''}`} aria-pressed={o.round} onClick={() => set((x) => (x.round = !x.round))}>פינות מעוגלות</button>
        <button class={`toggle ${o.border ? 'on' : ''}`} aria-pressed={o.border} onClick={() => set((x) => (x.border = !x.border))}>מסגרת לבנה</button>
      </div>
      <button class={`toggle ${o.cutout ? 'on' : ''}`} aria-pressed={!!o.cutout} disabled={loading} onClick={() => void toggleCutout()}>
        {loading ? 'מכין את הסרת הרקע…' : o.cutout ? 'הסרת רקע: פועל (רק האדם נשאר)' : 'הסרת רקע בלי מסך ירוק (AI על הטלפון)'}
      </button>
      <p class="field-label">מסך ירוק (הסרת צבע)</p>
      <div class="chips">
        <button class={`chip ${!o.key ? 'on' : ''}`} onClick={() => set((x) => (x.key = null))}>כבוי</button>
        <button class="chip" onClick={() => void autoKey(o.mediaId, m?.kind === 'image').then((c) => set((x) => (x.key = { color: c, amount: x.key?.amount ?? 0.5 })))}>זיהוי אוטומטי</button>
        {KEY_COLORS.map((k) => <button key={k.c} class={`chip ${o.key?.color === k.c ? 'on' : ''}`} onClick={() => set((x) => (x.key = { color: k.c, amount: x.key?.amount ?? 0.5 }))}><span class="dot" style={{ background: k.c }} /> {k.label}</button>)}
      </div>
      {o.key && <Slider label="עוצמת ההסרה" value={o.key.amount} min={0} max={1} step={0.01} format={pct} onInput={(v) => edit((x) => { if (x.key) x.key.amount = v; })} />}
      <p class="field-label">צורה (מסכה)</p>
      <Chips items={MASKS} value={o.mask ?? 'none'} onPick={(v) => set((x) => (x.mask = v))} />
      <p class="field-label">מיזוג עם הסרטון שמתחת</p>
      <Chips items={BLENDS} value={o.blend ?? 'normal'} onPick={(v) => set((x) => (x.blend = v))} />
      <Slider label="אטימות" value={now.opacity} min={0.05} max={1} step={0.01} format={pct} onInput={(v) => move({ opacity: v })} />
    </Sheet>
  );
}

/** Guesses the background colour to remove: the most common colour along the layer's edges. */
async function autoKey(mediaId: string, image: boolean): Promise<string> {
  const src: CanvasImageSource | null = image ? await bitmap(mediaId) ?? null : document.querySelector<HTMLVideoElement>('.stage-pip');
  if (!src) return '#00d000';
  const c = new OffscreenCanvas(48, 48);
  const g = c.getContext('2d')!;
  g.drawImage(src, 0, 0, 48, 48);
  const d = g.getImageData(0, 0, 48, 48).data;
  const bins = new Map<string, { n: number; r: number; g: number; b: number }>();
  for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) {
    if (x > 3 && x < 44 && y > 3 && y < 44) continue; // edges only
    const i = (y * 48 + x) * 4, r = d[i], gg = d[i + 1], b = d[i + 2];
    const key = `${r >> 5},${gg >> 5},${b >> 5}`;
    const e = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    e.n++; e.r += r; e.g += gg; e.b += b;
    bins.set(key, e);
  }
  const best = [...bins.values()].sort((a, b) => b.n - a.n)[0];
  const hex = (v: number) => Math.round(v / best.n).toString(16).padStart(2, '0');
  return `#${hex(best.r)}${hex(best.g)}${hex(best.b)}`;
}
