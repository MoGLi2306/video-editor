// Text panels: content, style (font, size, colours) and animation, plus adding your own font.
import { project, live, change } from '../../project/store';
import type { TextAnim, TextItem } from '../../project/types';
import { FONTS } from '../../engine/look';
import { selection, say } from '../../apps/editor/state';
import { Sheet, Slider, Chips } from '../../apps/editor/ui/Sheet';
import { addCustomFont, customFonts } from './fonts';
import { placeText, textNow } from '../../project/keys';
import { time } from '../../apps/editor/preview/player';

function useText(): TextItem | undefined {
  const s = selection.value;
  return s?.kind === 'text' ? project.value.texts.find((t) => t.id === s.id) : undefined;
}
const edit = (id: string, f: (t: TextItem) => void) => live((p) => { const t = p.texts.find((x) => x.id === id); if (t) f(t); });
const set = (id: string, f: (t: TextItem) => void) => change((p) => { const t = p.texts.find((x) => x.id === id); if (t) f(t); });

const EMOJI = ['😍', '🔥', '😂', '🤯', '❤️', '✨', '✈️', '🏔️', '🌎', '🦙', '🌮', '📍', '📸', '🎒', '☀️', '👀'];
const COLORS = ['#ffffff', '#000000', '#ffc861', '#ff5d5d', '#4fd1c5', '#6aa8ff', '#b28cff', '#ff8fd0'];

export function TextEditPanel() {
  const t = useText();
  if (!t) return null;
  return (
    <Sheet title="עריכת טקסט" help="כתוב את הטקסט. שורה חדשה עם Enter. גרור את הטקסט על התמונה כדי להזיז אותו.">
      <textarea class="text-input" rows={3} dir="auto" value={t.text}
        onInput={(e) => edit(t.id, (x) => (x.text = (e.target as HTMLTextAreaElement).value))} />
      <div class="emoji-row" aria-label="אימוג'י">
        {EMOJI.map((e) => (
          <button key={e} class="emoji" onClick={() => set(t.id, (x) => (x.text = `${x.text}${x.text.endsWith(' ') || !x.text ? '' : ' '}${e}`))}>{e}</button>
        ))}
      </div>
      <Slider label="משך" value={t.duration} min={0.5} max={15} step={0.1} format={(v) => `${v.toFixed(1)} שנ׳`}
        onInput={(v) => edit(t.id, (x) => (x.duration = v))} />
    </Sheet>
  );
}

export function TextStylePanel() {
  const t = useText();
  if (!t) return null;
  const fonts = [...FONTS, ...customFonts.value];
  return (
    <Sheet title="סגנון טקסט" help="בחר פונט, גודל וצבע. קו מתאר ורקע עוזרים לקרוא טקסט על תמונה בהירה.">
      <div class="chips">
        {fonts.map((f) => (
          <button key={f.family} class={`chip font ${t.font === f.family ? 'on' : ''}`} style={{ fontFamily: `"${f.family}"` }}
            onClick={() => set(t.id, (x) => (x.font = f.family))}>{f.label}</button>
        ))}
        <button class="chip" onClick={() => void addCustomFont().then((ok) => ok && say('הפונט נוסף'))}>+ פונט משלי</button>
      </div>
      <Slider label="גודל" value={textNow(t, time.value - t.start).size} min={28} max={220} step={2} format={(v) => String(v)}
        onInput={(v) => edit(t.id, (x) => placeText(x, time.value - x.start, { size: v }))} />
      <p class="field-label">צבע</p>
      <div class="swatches">
        {COLORS.map((c) => (
          <button key={c} class={`swatch ${t.color === c ? 'on' : ''}`} style={{ background: c }} aria-label={c}
            onClick={() => set(t.id, (x) => (x.color = c))} />
        ))}
      </div>
      <div class="toggles">
        <button class={`toggle ${t.bold ? 'on' : ''}`} aria-pressed={t.bold} onClick={() => set(t.id, (x) => (x.bold = !x.bold))}>מודגש</button>
        <button class={`toggle ${t.stroke ? 'on' : ''}`} aria-pressed={!!t.stroke}
          onClick={() => set(t.id, (x) => (x.stroke = x.stroke ? null : x.color === '#000000' ? '#ffffff' : '#000000'))}>קו מתאר</button>
        <button class={`toggle ${t.background ? 'on' : ''}`} aria-pressed={!!t.background}
          onClick={() => set(t.id, (x) => (x.background = x.background ? null : 'rgba(0,0,0,0.55)'))}>רקע</button>
      </div>
    </Sheet>
  );
}

const ANIMS: { id: TextAnim; label: string }[] = [
  { id: 'none', label: 'ללא' }, { id: 'pop', label: 'קפיצה' }, { id: 'fade', label: 'דהייה' }, { id: 'slide', label: 'החלקה' },
  { id: 'typewriter', label: 'מכונת כתיבה' }, { id: 'bounce', label: 'הקפצה' }, { id: 'zoom', label: 'זום' }, { id: 'rise', label: 'עלייה' }, { id: 'float', label: 'ריחוף' },
];

export function TextAnimPanel() {
  const t = useText();
  if (!t) return null;
  return (
    <Sheet title="אנימציה" help="איך הטקסט נכנס למסך ויוצא ממנו.">
      <Chips items={ANIMS} value={t.anim} onPick={(a) => set(t.id, (x) => (x.anim = a))} />
    </Sheet>
  );
}
