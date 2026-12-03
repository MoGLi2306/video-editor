// Beat sync: find the music's beats and cut the clips so every cut lands on a beat.
import { useEffect, useState } from 'preact/hooks';
import { project, change } from '../../project/store';
import { clipLength } from '../../project/types';
import { beats as findBeats } from '../../engine/library';
import type { Beats } from '../../engine/beats';
import { selection, say, panel } from '../../apps/editor/state';
import { Sheet, Chips } from '../../apps/editor/ui/Sheet';

const EVERY = [1, 2, 4].map((n) => ({ id: n, label: n === 1 ? 'כל פעימה' : `כל ${n} פעימות` }));

export function BeatPanel() {
  const s = selection.value;
  const a = s?.kind === 'audio' ? project.value.audio.find((x) => x.id === s.id) : undefined;
  const m = a ? project.value.media[a.mediaId] : undefined;
  const [b, setB] = useState<Beats | null>(null);
  const [every, setEvery] = useState(2);
  useEffect(() => { if (m) void findBeats(m).then(setB); }, [m?.id]);
  if (!a || !m) return null;

  function sync() {
    if (!a || !b?.beats.length) return;
    // beat times on the timeline
    const marks = b.beats.map((t) => a.start + (t - a.in)).filter((t) => t >= 0 && t <= a.start + (a.out - a.in));
    const cuts = marks.filter((_, i) => i % every === 0);
    let short = 0;
    change((p) => {
      let t = 0, k = cuts.findIndex((c) => c > 0.2);
      for (const c of p.clips) {
        const media = p.media[c.mediaId];
        if (k < 0 || k >= cuts.length) break;
        const want = cuts[k] - t; // this clip should last until the next cut
        const maxLen = ((media?.duration ?? c.out) - c.in) / c.speed;
        if (want > 0.2 && want <= maxLen) { c.out = c.in + want * c.speed; c.ramp = 'none'; }
        else short++;
        t += clipLength(c);
        while (k < cuts.length && cuts[k] <= t + 0.05) k++;
      }
    });
    say(short ? `החיתוכים סונכרנו לקצב. ${short} קליפים קצרים מדי נשארו כמו שהם.` : 'כל החיתוכים נופלים עכשיו על הקצב.');
    panel.value = null;
  }

  return (
    <Sheet title="סנכרון לקצב" help="מוצא את הפעימות במוזיקה, ומקצר את הקליפים כך שכל חיתוך נופל בדיוק על פעימה. נראה מקצועי במיוחד בסרטוני אקשן.">
      {!b ? <p class="note">מחפש את הקצב…</p> : !b.beats.length ? <p class="note">לא מצאתי קצב ברור בשיר הזה.</p> : <>
        <p class="note">קצב: {Math.round(b.bpm)} פעימות לדקה. הפעימות מסומנות על המוזיקה בציר הזמן.</p>
        <p class="field-label">חיתוך</p>
        <Chips items={EVERY} value={every} onPick={setEvery} />
        <button class="btn-primary" onClick={sync} disabled={!project.value.clips.length}>חתוך את הקליפים לפי הקצב</button>
      </>}
    </Sheet>
  );
}
