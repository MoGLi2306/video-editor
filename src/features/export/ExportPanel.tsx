// Export: renders the project to MP4 and hands it to the share sheet ("Save Video") or Files.
import { OUTPUT } from '../../project/types';
import { useEffect, useRef, useState } from 'preact/hooks';
import { project, saveNow } from '../../project/store';
import { canExport4K, renderProject } from '../../engine/render';
import { panel } from '../../apps/editor/state';
import { player } from '../../apps/editor/preview/player';
import { Icon } from '../../apps/editor/ui/icons';
import { ensureFont } from '../text/fonts';
import { startJob, endJob } from '../../lib/jobs';

type Phase = 'setup' | 'running' | 'done' | 'error';

export function ExportPanel() {
  const [phase, setPhase] = useState<Phase>('setup');
  const [withMusic, setWithMusic] = useState(true);
  const [fps, setFps] = useState<30 | 60>(30);
  const [best, setBest] = useState(false);
  const [res, setRes] = useState<1 | 2>(1);
  const [has4K, setHas4K] = useState(false);
  const [progress, setProgress] = useState(0);
  const [label, setLabel] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [url, setUrl] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const wake = useRef<WakeLockSentinel | null>(null);
  const hasMusic = project.value.audio.some((a) => a.kind === 'music');

  useEffect(() => { void canExport4K(fps).then((ok) => { setHas4K(ok); if (!ok) setRes(1); }); }, [fps]);
  useEffect(() => () => { abort.current?.abort(); void wake.current?.release(); if (url) URL.revokeObjectURL(url); }, []);

  async function start() {
    player.pause();
    await saveNow();
    setPhase('running');
    startJob('export');
    setProgress(0);
    abort.current = new AbortController();
    try { wake.current = await navigator.wakeLock?.request('screen'); } catch { /* optional */ }
    const t0 = performance.now();
    try {
      for (const t of project.value.texts) await ensureFont(t.font, t.bold, t.text);
      const out = await renderProject(project.value, {
        withMusic, fps, best, scale: res, signal: abort.current.signal,
        onProgress: (p, l) => { setProgress(p); setLabel(l); },
      });
      setFile(out);
      setUrl(URL.createObjectURL(out));
      setLabel(`מוכן תוך ${Math.round((performance.now() - t0) / 1000)} שניות`);
      setPhase('done');
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') { setPhase('setup'); return; }
      console.error(e);
      setError(e instanceof Error ? e.message : String(e));
      setPhase('error');
    } finally {
      void wake.current?.release();
      wake.current = null;
      endJob();
    }
  }

  async function share() {
    if (!file) return;
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch { /* closed */ }
    } else {
      const a = document.createElement('a');
      a.href = url!; a.download = file.name; a.click();
    }
  }

  return (
    <div class="sheet export" role="dialog" aria-label="ייצוא">
      <header class="sheet-head">
        <h2>ייצוא לגלריה</h2>
        <span class="grow" />
        {phase !== 'running' && <button class="icon-btn" aria-label="סגור" onClick={() => (panel.value = null)}><Icon name="close" size={20} /></button>}
      </header>
      <div class="sheet-body">
        {phase === 'setup' && <>
          <p class="note">הסרטון יישמר ב-{OUTPUT.width * res}x{OUTPUT.height * res}. אפשר לשנות צורה בכלי "פורמט".</p>
          <p class="field-label">רזולוציה</p>
          <div class="chips">
            <button class={`chip ${res === 1 ? 'on' : ''}`} onClick={() => setRes(1)}>1080p (מומלץ לרשתות)</button>
            <button class={`chip ${res === 2 ? 'on' : ''}`} disabled={!has4K} onClick={() => setRes(2)}>{has4K ? '4K (איטי יותר, קובץ גדול)' : '4K (המכשיר לא תומך)'}</button>
          </div>
          <p class="field-label">פריימים לשנייה</p>
          <div class="chips">
            <button class={`chip ${fps === 30 ? 'on' : ''}`} onClick={() => setFps(30)}>30 (מהיר יותר)</button>
            <button class={`chip ${fps === 60 ? 'on' : ''}`} onClick={() => setFps(60)}>60 (חלק יותר)</button>
          </div>
          <button class={`toggle ${best ? 'on' : ''}`} aria-pressed={best} onClick={() => setBest(!best)}>{best ? 'איכות מקסימלית (קובץ גדול יותר)' : 'איכות רגילה'}</button>
          {hasMusic && (
            <button class={`toggle ${!withMusic ? 'on' : ''}`} aria-pressed={!withMusic} onClick={() => setWithMusic(!withMusic)}>
              {withMusic ? 'עם המוזיקה' : 'בלי המוזיקה (אוסיף מוזיקה ב-TikTok)'}
            </button>
          )}
          <button class="btn-primary" onClick={() => void start()}>התחל ייצוא</button>
        </>}
        {phase === 'running' && <>
          <div class="bar"><span style={{ width: `${progress * 100}%` }} /></div>
          <p class="note" aria-live="polite">{label}</p>
          <p class="note">השאר את האפליקציה פתוחה והמסך דולק עד הסוף.</p>
          <button class="toggle danger" onClick={() => abort.current?.abort()}>ביטול</button>
        </>}
        {phase === 'done' && <>
          {url && <video class="export-preview" src={url} controls playsInline />}
          <p class="note">{label}. לחץ "שמירה", ובחלון שנפתח בחר "שמור וידאו".</p>
          <button class="btn-primary" onClick={() => void share()}>שמירה לגלריה</button>
          {url && <a class="link" href={url} download={file?.name}>הורדה לאפליקציית הקבצים</a>}
        </>}
        {phase === 'error' && <>
          <p class="note error">הייצוא נכשל: {error}</p>
          <p class="note">אפשר לנסות שוב. אם זה חוזר, פתח תפריט ← אבחון ושלח לי את הדוח.</p>
          <button class="btn-primary" onClick={() => setPhase('setup')}>נסה שוב</button>
        </>}
      </div>
    </div>
  );
}
