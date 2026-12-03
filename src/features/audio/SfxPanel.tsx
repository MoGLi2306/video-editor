// Sound effects: tap to hear, then add at the playhead.
import { useRef, useState } from 'preact/hooks';
import { change } from '../../project/store';
import { uid } from '../../project/types';
import { importAudio } from '../../engine/library';
import { makeSfx, SFX_LIST, type SfxId } from '../../engine/sfx';
import { say } from '../../apps/editor/state';
import { Sheet, Chips } from '../../apps/editor/ui/Sheet';
import { time } from '../../apps/editor/preview/player';
import { fmtTime } from '../../apps/editor/ui/format';

export function SfxPanel() {
  const [pick, setPick] = useState<SfxId>('whoosh');
  const audio = useRef<HTMLAudioElement | null>(null);

  async function listen(id: SfxId) {
    setPick(id);
    const blob = await makeSfx(id);
    audio.current?.pause();
    audio.current = new Audio(URL.createObjectURL(blob));
    void audio.current.play().catch(() => {});
  }

  async function add() {
    const blob = await makeSfx(pick);
    const id = uid();
    const label = SFX_LIST.find((x) => x.id === pick)!.label;
    const m = await importAudio(blob, `אפקט: ${label}`, id, () => {});
    change((p) => { p.media[id] = m; p.audio.push({ id: uid(), mediaId: id, kind: 'sfx', start: time.value, in: 0, out: m.duration, volume: 0.8 }); });
    say(`האפקט "${label}" נוסף ב-${fmtTime(time.value)}`);
  }

  return (
    <Sheet title="אפקטים קוליים" help="צלילים קצרים שמדגישים רגע: ווש למעבר, פופ לטקסט שקופץ, דינג לרגע מצחיק. לחיצה משמיעה, ו'הוספה' שמה את הצליל במקום הסמן.">
      <Chips<SfxId> items={SFX_LIST} value={pick} onPick={(id) => void listen(id)} />
      <button class="btn-primary" onClick={() => void add()}>הוספה ב-{fmtTime(time.value)}</button>
    </Sheet>
  );
}
