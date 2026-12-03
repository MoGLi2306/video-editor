// Music/voiceover volume, and recording a voiceover from the microphone at the playhead.
import { useEffect, useRef, useState } from 'preact/hooks';
import { project, live, change } from '../../project/store';
import { selection, panel, say } from '../../apps/editor/state';
import { Sheet, Slider, Chips } from '../../apps/editor/ui/Sheet';
import { VOICE_FX } from '../../engine/voicefx';
import type { VoiceFx } from '../../project/types';
import { player, time } from '../../apps/editor/preview/player';
import { addVoiceover } from '../../apps/editor/actions';
import { fmtTime } from '../../apps/editor/ui/format';

export function AudioVolumePanel() {
  const s = selection.value;
  const a = s?.kind === 'audio' ? project.value.audio.find((x) => x.id === s.id) : undefined;
  if (!a) return null;
  return (
    <Sheet title="עוצמה" help="עוצמת המוזיקה או הקריינות ביחס לקול של הקליפים. במוזיקה: הנמכה אוטומטית כשמדברים, והתחלה וסיום רכים.">
      <Slider label="עוצמה" value={a.volume} min={0} max={2} step={0.05} format={(v) => `${Math.round(v * 100)}%`}
        onInput={(v) => live((p) => { const x = p.audio.find((q) => q.id === a.id); if (x) x.volume = v; })} />
      {a.kind === 'voiceover' && <>
        <p class="field-label">אפקט קול</p>
        <Chips<VoiceFx> items={VOICE_FX} value={a.voice ?? 'none'} onPick={(v) => change((p) => { const x = p.audio.find((q) => q.id === a.id); if (x) x.voice = v; })} />
      </>}
      {a.kind === 'music' && <>
        <button class={`toggle ${a.duck !== false ? 'on' : ''}`} aria-pressed={a.duck !== false}
          onClick={() => change((p) => { const x = p.audio.find((q) => q.id === a.id)!; x.duck = x.duck === false; })}>
          {a.duck !== false ? 'המוזיקה נחלשת כשמדברים' : 'המוזיקה לא נחלשת כשמדברים'}
        </button>
        <Slider label="כניסה רכה" value={a.fadeIn ?? 1} min={0} max={5} step={0.5} format={(v) => `${v} שנ׳`}
          onInput={(v) => live((p) => { const x = p.audio.find((q) => q.id === a.id); if (x) x.fadeIn = v; })} />
        <Slider label="סיום רך" value={a.fadeOut ?? 1.5} min={0} max={5} step={0.5} format={(v) => `${v} שנ׳`}
          onInput={(v) => live((p) => { const x = p.audio.find((q) => q.id === a.id); if (x) x.fadeOut = v; })} />
      </>}
    </Sheet>
  );
}

function pickMime(): string | undefined {
  for (const m of ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm']) if (MediaRecorder.isTypeSupported?.(m)) return m;
  return undefined;
}

export function RecordPanel() {
  const [state, setState] = useState<'idle' | 'recording' | 'saving'>('idle');
  const [elapsed, setElapsed] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const startAt = useRef(0);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => { rec.current?.stream.getTracks().forEach((t) => t.stop()); clearInterval(timer.current); }, []);

  async function start() {
    if (!('MediaRecorder' in window)) { say('הדפדפן לא תומך בהקלטה'); return; }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      say('אין גישה למיקרופון. אשר גישה כשהטלפון שואל, או בהגדרות ← Safari ← מיקרופון.', 5000);
      return;
    }
    const chunks: Blob[] = [];
    const mime = pickMime();
    const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      setState('saving');
      try {
        await addVoiceover(new Blob(chunks, { type: r.mimeType || mime || 'audio/mp4' }), startAt.current);
        say('הקריינות נוספה לציר הזמן');
        panel.value = null;
      } catch (e) {
        say(`ההקלטה לא נשמרה: ${e instanceof Error ? e.message : e}`, 5000);
        setState('idle');
      }
    };
    startAt.current = time.value;
    rec.current = r;
    r.start(250);
    void player.play(); // play the video so you can talk over it
    setElapsed(0);
    const t0 = performance.now();
    timer.current = window.setInterval(() => setElapsed((performance.now() - t0) / 1000), 200);
    setState('recording');
  }

  function stop() {
    clearInterval(timer.current);
    player.pause();
    rec.current?.stop();
  }

  return (
    <Sheet title="הקלטת קול" help="מקליט את הקול שלך מהמיקרופון, מהמקום של הסמן. הסרטון מתנגן בזמן ההקלטה כדי שתוכל לדבר עליו.">
      <div class="record">
        {state === 'recording'
          ? <button class="rec-btn on" onClick={stop} aria-label="עצור הקלטה"><span /></button>
          : <button class="rec-btn" onClick={() => void start()} disabled={state === 'saving'} aria-label="התחל הקלטה"><span /></button>}
        <p class="note" dir="auto">
          {state === 'recording' ? `מקליט… ${fmtTime(elapsed)}` : state === 'saving' ? 'שומר…' : `ההקלטה תתחיל ב-${fmtTime(time.value)}`}
        </p>
      </div>
    </Sheet>
  );
}
