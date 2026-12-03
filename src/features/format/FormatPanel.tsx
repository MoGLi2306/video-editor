// Video format: pick the shape of the finished video, and for every clip that was filmed in another
// shape choose "fill the screen" (shows exactly what gets cut) or "whole picture" (blurred background).
// Nothing changes until the user approves.
import { useEffect, useRef, useState } from 'preact/hooks';
import { project, change } from '../../project/store';
import { FORMATS, type Clip, type Format, type MediaRef } from '../../project/types';
import { poster, libraryVersion } from '../../engine/library';
import { panel, fitQueue, say } from '../../apps/editor/state';
import { Sheet, Chips } from '../../apps/editor/ui/Sheet';

type Choice = { fit: 'fill' | 'fit'; x: number; y: number };

const sizeOf = (f: Format) => FORMATS.find((x) => x.id === f) ?? FORMATS[0];
const sameShape = (m: MediaRef, f: Format) => { const s = sizeOf(f); return Math.abs(m.width / m.height - s.width / s.height) < 0.02; };

/** Part of the source that stays when filling an output of size W x H (same maths as the export). */
function keptRect(mw: number, mh: number, W: number, H: number, x: number, y: number) {
  const scale = Math.max(W / mw, H / mh);
  const sw = W / scale, sh = H / scale;
  return { sx: (mw - sw) * x, sy: (mh - sh) * y, sw, sh, lost: 1 - (sw * sh) / (mw * mh) };
}

export function FormatPanel() {
  const p = project.value;
  const [fmt, setFmt] = useState<Format>(p.format ?? '9:16');
  const ids = fitQueue.value ?? p.clips.map((c) => c.id);
  const clips = ids.map((id) => p.clips.find((c) => c.id === id)).filter((c): c is Clip => !!c && !!p.media[c.mediaId]);
  const [choice, setChoice] = useState<Record<string, Choice>>(() =>
    Object.fromEntries(clips.map((c) => [c.id, { fit: c.fit ?? (c.effect === 'blur-bg' ? 'fit' : 'fill'), x: c.frame.x, y: c.frame.y }])));
  const odd = clips.filter((c) => !sameShape(p.media[c.mediaId], fmt));
  const set = (id: string, patch: Partial<Choice>) => setChoice((s) => ({ ...s, [id]: { ...s[id], ...patch } }));
  const all = (fit: Choice['fit']) => setChoice((s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, { ...v, fit }])));

  function approve() {
    change((d) => {
      d.format = fmt;
      for (const c of d.clips) {
        const ch = choice[c.id];
        if (!ch) continue;
        c.fit = ch.fit;
        c.frame = { ...c.frame, x: ch.x, y: ch.y };
        if (ch.fit === 'fill' && c.effect === 'blur-bg') c.effect = 'none';
      }
    });
    fitQueue.value = null;
    panel.value = null;
    say(`הסרטון בפורמט ${sizeOf(fmt).label}`);
  }

  return (
    <Sheet title="פורמט הסרטון" onDone={approve}
      help="בוחרים את הצורה של הסרטון הסופי. קליפ שצולם בצורה אחרת אפשר למתוח עד שימלא את המסך (חלק מהתמונה נחתך, ורואים בדיוק איזה), או להכניס שלם עם רקע מטושטש מאחוריו. שום דבר לא משתנה עד האישור.">
      <Chips items={FORMATS.map((f) => ({ id: f.id, label: f.label }))} value={fmt} onPick={setFmt} />
      {odd.length === 0 ? (
        <p class="note">{clips.length ? 'כל הקליפים צולמו בצורה הזאת, אז שום דבר לא נחתך.' : 'אין עדיין קליפים.'}</p>
      ) : <>
        <p class="field-label">{odd.length === 1 ? 'קליף אחד צולם בצורה אחרת:' : `${odd.length} קליפים צולמו בצורה אחרת:`}</p>
        {odd.length > 1 && (
          <div class="toggles">
            <button class="toggle" onClick={() => all('fill')}>לכולם: למלא את המסך</button>
            <button class="toggle" onClick={() => all('fit')}>לכולם: תמונה מלאה</button>
          </div>
        )}
        <ul class="fit-list">
          {odd.map((c) => {
            const m = p.media[c.mediaId], ch = choice[c.id];
            return (
              <li key={c.id}>
                <CropPreview media={m} fmt={fmt} choice={ch} onMove={(x, y) => set(c.id, { x, y })} />
                <div class="chips">
                  <button class={`chip ${ch.fit === 'fill' ? 'on' : ''}`} onClick={() => set(c.id, { fit: 'fill' })}>למלא את המסך (חותך)</button>
                  <button class={`chip ${ch.fit === 'fit' ? 'on' : ''}`} onClick={() => set(c.id, { fit: 'fit' })}>תמונה מלאה (בלי חיתוך)</button>
                </div>
              </li>
            );
          })}
        </ul>
      </>}
      <button class="btn-primary" onClick={approve}>אישור</button>
    </Sheet>
  );
}

/** The clip's picture with what gets cut shaded (fill), or the result with a blurred background (fit). */
function CropPreview({ media: m, fmt, choice, onMove }: { media: MediaRef; fmt: Format; choice: Choice; onMove: (x: number, y: number) => void }) {
  const [src, setSrc] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { void poster(m).then(setSrc); }, [m.id, libraryVersion.value]);
  const { width: W, height: H } = sizeOf(fmt);

  if (choice.fit === 'fit') {
    // the finished frame: whole picture in the middle, blurred copy behind
    const k = Math.min(240 / W, 150 / H);
    return (
      <figure class="fit-prev">
        <div class="fit-frame" style={{ width: `${W * k}px`, height: `${H * k}px` }}>
          {src && <img class="fit-bg" src={src} alt="" />}
          {src && <img class="fit-fg" src={src} alt="" />}
        </div>
        <figcaption>שום דבר לא נחתך. מאחורי התמונה יש עותק מטושטש שלה.</figcaption>
      </figure>
    );
  }

  const r = keptRect(m.width, m.height, W, H, choice.x, choice.y);
  const k = Math.min(300 / m.width, 170 / m.height);
  const canX = r.sw < m.width - 1, canY = r.sh < m.height - 1;

  function drag(e: PointerEvent) {
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const x0 = e.clientX, y0 = e.clientY, bx = choice.x, by = choice.y;
    const move = (ev: PointerEvent) => {
      const nx = canX ? Math.max(0, Math.min(1, bx + (ev.clientX - x0) / ((m.width - r.sw) * k))) : bx;
      const ny = canY ? Math.max(0, Math.min(1, by + (ev.clientY - y0) / ((m.height - r.sh) * k))) : by;
      onMove(nx, ny);
    };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  return (
    <figure class="fit-prev">
      <div class="crop-src" ref={box} style={{ width: `${m.width * k}px`, height: `${m.height * k}px` }} dir="ltr">
        {src && <img src={src} alt="" />}
        <div class="crop-keep" onPointerDown={(e) => drag(e as unknown as PointerEvent)}
          style={{ left: `${r.sx * k}px`, top: `${r.sy * k}px`, width: `${r.sw * k}px`, height: `${r.sh * k}px` }}>
          {(canX || canY) && <span class="crop-hint">{canX ? '⟷' : '↕'}</span>}
        </div>
      </div>
      <figcaption>
        <b class="lost">נחתך {Math.round(r.lost * 100)}% מהתמונה</b> (האזור האדום לא יופיע בסרטון).
        {(canX || canY) && ' גרור את המסגרת כדי לבחור איזה חלק נשאר.'}
      </figcaption>
    </figure>
  );
}
