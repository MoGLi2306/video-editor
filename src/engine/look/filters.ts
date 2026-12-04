// Colour filters and colour adjustment (one CSS filter string, used by the preview and the export).
import type { Adjust, FilterId } from '../../project/types';

type Fn = [name: string, value: number, identity: number, unit: string];
const FILTERS: Record<Exclude<FilterId, 'none'>, Fn[]> = {
  vivid: [['saturate', 1.5, 1, ''], ['contrast', 1.1, 1, '']],
  warm: [['sepia', 0.3, 0, ''], ['saturate', 1.3, 1, ''], ['hue-rotate', -10, 0, 'deg']],
  cool: [['saturate', 1.1, 1, ''], ['hue-rotate', 15, 0, 'deg'], ['brightness', 1.03, 1, '']],
  mono: [['grayscale', 1, 0, ''], ['contrast', 1.1, 1, '']],
  film: [['contrast', 1.15, 1, ''], ['saturate', 0.85, 1, ''], ['sepia', 0.15, 0, '']],
  fade: [['contrast', 0.85, 1, ''], ['brightness', 1.08, 1, ''], ['saturate', 0.8, 1, '']],
  noir: [['grayscale', 1, 0, ''], ['contrast', 1.45, 1, ''], ['brightness', 0.92, 1, '']],
  vintage: [['sepia', 0.45, 0, ''], ['contrast', 0.9, 1, ''], ['saturate', 0.85, 1, ''], ['brightness', 1.05, 1, '']],
  sunset: [['sepia', 0.25, 0, ''], ['saturate', 1.45, 1, ''], ['hue-rotate', -18, 0, 'deg'], ['contrast', 1.05, 1, '']],
  ice: [['hue-rotate', 22, 0, 'deg'], ['saturate', 0.85, 1, ''], ['brightness', 1.07, 1, ''], ['contrast', 1.05, 1, '']],
  drama: [['contrast', 1.35, 1, ''], ['saturate', 1.2, 1, ''], ['brightness', 0.94, 1, '']],
  pastel: [['saturate', 0.65, 1, ''], ['brightness', 1.12, 1, ''], ['contrast', 0.88, 1, '']],
  cyber: [['hue-rotate', 45, 0, 'deg'], ['saturate', 1.7, 1, ''], ['contrast', 1.15, 1, '']],
  golden: [['sepia', 0.4, 0, ''], ['saturate', 1.55, 1, ''], ['brightness', 1.06, 1, '']],
};

export const FILTER_LIST: { id: FilterId; label: string }[] = [
  { id: 'none', label: 'ללא' }, { id: 'vivid', label: 'חי' }, { id: 'warm', label: 'חם' },
  { id: 'cool', label: 'קריר' }, { id: 'mono', label: 'שחור-לבן' }, { id: 'film', label: 'פילם' },
  { id: 'fade', label: 'דהוי' }, { id: 'noir', label: 'נואר' }, { id: 'vintage', label: 'וינטג׳' },
  { id: 'sunset', label: 'שקיעה' }, { id: 'ice', label: 'קרח' }, { id: 'drama', label: 'דרמה' }, { id: 'pastel', label: 'פסטל' },
  { id: 'cyber', label: 'סייבר' }, { id: 'golden', label: 'שעת זהב' },
];

export function cssFilter(id: FilterId, amount: number, extraBlurPx = 0, adjust?: Adjust): string {
  const parts: string[] = [];
  if (id !== 'none') {
    for (const [name, v, idv, unit] of FILTERS[id]) parts.push(`${name}(${(idv + (v - idv) * amount).toFixed(3)}${unit})`);
  }
  if (adjust) {
    const { brightness: b, contrast: c, saturation: s, warmth: w } = adjust;
    if (b) parts.push(`brightness(${(1 + b * 0.5).toFixed(3)})`);
    if (c) parts.push(`contrast(${(1 + c * 0.5).toFixed(3)})`);
    if (s) parts.push(`saturate(${(1 + s).toFixed(3)})`);
    // warm = a touch of sepia and a nudge towards orange; cool = a nudge towards blue
    if (w > 0) parts.push(`sepia(${(w * 0.35).toFixed(3)})`, `hue-rotate(${(-8 * w).toFixed(1)}deg)`);
    if (w < 0) parts.push(`hue-rotate(${(18 * -w).toFixed(1)}deg)`, `saturate(${(1 - 0.15 * -w).toFixed(3)})`);
  }
  if (extraBlurPx > 0.1) parts.push(`blur(${extraBlurPx.toFixed(1)}px)`);
  return parts.join(' ') || 'none';
}
