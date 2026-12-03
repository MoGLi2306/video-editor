// Run: node tests/unit/keys.test.ts  (Node 24 strips the types)
import { valueAt, toggleKey, setKeyed, clipFrame, layerAt, textAt, type ClipKey } from '../../src/project/keys.ts';
import type { Clip, Overlay, TextItem } from '../../src/project/types.ts';
let fail = 0;
const ok = (name: string, cond: boolean, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name} ${info}`); if (!cond) fail++; };
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

// glide between keys, hold outside them, ease in the middle
const ks: ClipKey[] = [{ t: 1, x: 0, y: 0.5, zoom: 1 }, { t: 3, x: 1, y: 0.5, zoom: 3 }];
ok('before first key holds it', near(valueAt(ks, 0).zoom, 1));
ok('after last key holds it', near(valueAt(ks, 9).zoom, 3));
ok('middle is halfway', near(valueAt(ks, 2).zoom, 2) && near(valueAt(ks, 2).x, 0.5));
ok('eases (slow start)', valueAt(ks, 1.2).zoom - 1 < 0.2 * 2, String(valueAt(ks, 1.2).zoom));

// add, find, remove
const item: { keys?: ClipKey[] } = {};
ok('toggle adds', toggleKey(item, 2, { x: 0.5, y: 0.5, zoom: 1 }) && item.keys!.length === 1);
toggleKey(item, 0.5, { x: 0.2, y: 0.5, zoom: 1 });
ok('keys stay sorted', item.keys![0].t === 0.5 && item.keys![1].t === 2);
ok('toggle near an existing key removes it', !toggleKey(item, 2.03, { x: 0, y: 0, zoom: 1 }) && item.keys!.length === 1);
toggleKey(item, 0.5, { x: 0, y: 0, zoom: 1 });
ok('last key removed clears the list', item.keys === undefined);

// edits: without keys they change the item, with keys they go into (or make) the key at the playhead
const plain = { keys: undefined as ClipKey[] | undefined, zoom: 1 };
setKeyed(plain, 1, { x: 0.5, y: 0.5, zoom: 1 }, { zoom: 2 }, (p) => Object.assign(plain, p));
ok('edit without keys changes the item', plain.zoom === 2 && !plain.keys);
const keyed: { keys?: ClipKey[] } = { keys: [{ t: 0, x: 0.5, y: 0.5, zoom: 1 }] };
setKeyed(keyed, 2, { x: 0.5, y: 0.5, zoom: 1 }, { zoom: 2.5 }, () => { throw new Error('base changed'); });
ok('edit with keys makes a new key', keyed.keys!.length === 2 && keyed.keys![1].zoom === 2.5);
setKeyed(keyed, 2.02, { x: 0.5, y: 0.5, zoom: 2.5 }, { x: 0.8 }, () => {});
ok('edit next to a key changes that key', keyed.keys!.length === 2 && keyed.keys![1].x === 0.8);

// item helpers: clips use source time (speed 2: 1s on the timeline = 2s of source)
const clip = { id: 'c', mediaId: 'm', in: 10, out: 14, speed: 2, volume: 1, muted: false, frame: { x: 0.5, y: 0.5, zoom: 1 }, filter: 'none', filterAmount: 1, transition: 'none',
  keys: [{ t: 10, x: 0.5, y: 0.5, zoom: 1 }, { t: 14, x: 0.5, y: 0.5, zoom: 3 }] } as Clip;
ok('clip keys follow the source (speed 2)', near(clipFrame(clip, 1).zoom, 2), String(clipFrame(clip, 1).zoom));
const layer = { id: 'o', mediaId: 'm', start: 5, in: 2, out: 6, x: 0.5, y: 0.5, scale: 0.5, round: false, border: false,
  keys: [{ t: 2, x: 0, y: 0.5, scale: 0.5, opacity: 1 }, { t: 6, x: 1, y: 0.5, scale: 0.5, opacity: 0 }] } as Overlay;
ok('layer keys in source time', near(layerAt(layer, 2).x, 0.5) && near(layerAt(layer, 2).opacity!, 0.5));
const text = { id: 't', text: 'a', start: 3, duration: 2, font: 'Rubik', size: 80, color: '#fff', stroke: null, background: null, bold: true, x: 0.5, y: 0.5, anim: 'none',
  keys: [{ t: 0, x: 0.5, y: 0.2, size: 80 }, { t: 2, x: 0.5, y: 0.8, size: 160 }] } as TextItem;
ok('text keys from its start', near(textAt(text, 1).y, 0.5) && near(textAt(text, 1).size, 120));

if (fail) { console.error(`${fail} keyframe checks failed`); process.exit(1); }
console.log('keyframes: all ok');
