// Keyframes: an item's values at chosen moments, with a smooth glide between them.
// Clips keep key times in source seconds (so trims and splits keep them in place);
// layers in source seconds too; texts in seconds from the text's start.
import { clipLength, localAt, sourceAt, type Clip, type Overlay, type TextItem } from './types.ts';

export type ClipKey = { t: number; x: number; y: number; zoom: number };
export type LayerKey = { t: number; x: number; y: number; scale: number; opacity: number };
export type TextKey = { t: number; x: number; y: number; size: number };

const NEAR = 0.06; // seconds: a key this close to the playhead counts as "here"

/** Smoothly interpolated values at time t (holds the first/last key outside the range). */
export function valueAt<K extends { t: number }>(keys: K[], t: number): Omit<K, 't'> {
  const ks = keys;
  if (t <= ks[0].t) return strip(ks[0]);
  const last = ks[ks.length - 1];
  if (t >= last.t) return strip(last);
  let i = 0;
  while (ks[i + 1].t < t) i++;
  const a = ks[i], b = ks[i + 1];
  const u = (t - a.t) / Math.max(1e-9, b.t - a.t);
  const e = u * u * (3 - 2 * u); // ease in-out
  const out: Record<string, number> = {};
  for (const k of Object.keys(a)) if (k !== 't') out[k] = (a as Record<string, number>)[k] + ((b as Record<string, number>)[k] - (a as Record<string, number>)[k]) * e;
  return out as Omit<K, 't'>;
}
const strip = <K extends { t: number }>(k: K): Omit<K, 't'> => { const { t: _t, ...rest } = k; return rest; };

// ---------- per item: "now" values and where in the item's own time the playhead is ----------
export const clipKeyTime = (c: Clip, local: number) => sourceAt(c, Math.max(0, Math.min(clipLength(c), local)));
export const clipKeyLocal = (c: Clip, keyT: number) => localAt(c, keyT);
export function clipFrame(c: Clip, local: number): Clip['frame'] {
  return c.keys?.length ? valueAt(c.keys, clipKeyTime(c, local)) : c.frame;
}

export const layerKeyTime = (o: Overlay, local: number) => o.in + local;
export function layerAt(o: Overlay, local: number): Overlay {
  if (!o.keys?.length) return o;
  return { ...o, ...valueAt(o.keys, layerKeyTime(o, local)) };
}

export function textAt(x: TextItem, local: number): TextItem {
  if (!x.keys?.length) return x;
  return { ...x, ...valueAt(x.keys, local) };
}

// ---------- editing ----------
/** Index of the key at time t, or -1. */
export const keyIndex = (keys: { t: number }[] | undefined, t: number) => keys?.findIndex((k) => Math.abs(k.t - t) < NEAR) ?? -1;

/** Adds a key at t holding the values shown now, or removes the one already there. Returns true when added. */
export function toggleKey<K extends { t: number }>(item: { keys?: K[] }, t: number, now: Omit<K, 't'>): boolean {
  const keys = item.keys ?? [];
  const i = keyIndex(keys, t);
  if (i >= 0) {
    keys.splice(i, 1);
    item.keys = keys.length ? keys : undefined;
    return false;
  }
  keys.push({ ...now, t } as K);
  keys.sort((a, b) => a.t - b.t);
  item.keys = keys;
  return true;
}

/** Applies an edit: with keyframes it goes into the key at t (made if missing), otherwise into the item itself. */
export function setKeyed<K extends { t: number }>(item: { keys?: K[] }, t: number, now: Omit<K, 't'>, patch: Partial<Omit<K, 't'>>, base: (patch: Partial<Omit<K, 't'>>) => void) {
  if (!item.keys?.length) { base(patch); return; }
  let i = keyIndex(item.keys, t);
  if (i < 0) {
    item.keys.push({ ...now, t } as K);
    item.keys.sort((a, b) => a.t - b.t);
    i = keyIndex(item.keys, t);
  }
  Object.assign(item.keys[i], patch);
}

// ---------- the values a new key would hold ----------
export const clipNow = (c: Clip, local: number): Omit<ClipKey, 't'> => ({ ...clipFrame(c, local) });
export const layerNow = (o: Overlay, local: number): Omit<LayerKey, 't'> => { const v = layerAt(o, local); return { x: v.x, y: v.y, scale: v.scale, opacity: v.opacity ?? 1 }; };
export const textNow = (x: TextItem, local: number): Omit<TextKey, 't'> => { const v = textAt(x, local); return { x: v.x, y: v.y, size: v.size }; };

/** Moves a text (into its key at this moment when it has keyframes). */
export function placeText(q: TextItem, local: number, patch: Partial<Omit<TextKey, 't'>>) {
  setKeyed(q, local, textNow(q, local), patch, (pt) => Object.assign(q, pt));
}
