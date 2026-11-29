import './style.css';
import type { Conversion } from 'mediabunny';
import { setResult, buildReport, logError, meta, type CheckResult } from './report';
import { runEnvChecks } from './env';
import { probe, decodeBenchmark, runExport, copyTest, clearExport, type ProbeInfo } from './media';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const envRows = $('env-rows');
const fileRows = $('file-rows');
const testRows = $('test-rows');
const saveRows = $('save-rows');
const fileInput = $<HTMLInputElement>('file-input');
const btnDecode = $<HTMLButtonElement>('btn-decode');
const btnExport = $<HTMLButtonElement>('btn-export');
const btnCopy = $<HTMLButtonElement>('btn-copy');
const btnCancel = $<HTMLButtonElement>('btn-cancel');
const progress = $('progress');
const progressBar = $('progress-bar');
const progressText = $('progress-text');
const saveSection = $('save-section');
const btnShare = $<HTMLButtonElement>('btn-share');
const btnDownload = $<HTMLAnchorElement>('btn-download');
const btnReport = $<HTMLButtonElement>('btn-report');
const reportText = $<HTMLTextAreaElement>('report-text');
const reportStatus = $('report-status');
const iosManual = $<HTMLInputElement>('ios-manual');

window.addEventListener('error', (e) => logError('window.error', e.error ?? e.message));
window.addEventListener('unhandledrejection', (e) => logError('unhandledrejection', e.reason));

let currentFile: File | null = null;
let currentInfo: ProbeInfo | null = null;
let exported: File | null = null;
let cancelFn: (() => void) | null = null;
let busy = false;

const fmtMB = (n: number) => `${(n / 1e6).toFixed(0)}MB`;
const fmtSec = (ms: number) => `${(ms / 1000).toFixed(1)} שניות`;

function setBusy(on: boolean): void {
  busy = on;
  const ready = !!currentInfo && !on;
  btnDecode.disabled = !ready;
  btnExport.disabled = !ready;
  btnCopy.disabled = !ready;
  fileInput.disabled = on;
  progress.hidden = !on;
}

function showProgress(p: number, startedAt: number, label: string): void {
  const pct = Math.max(0, Math.min(1, p));
  progressBar.style.width = `${(pct * 100).toFixed(1)}%`;
  const elapsed = (performance.now() - startedAt) / 1000;
  const left = pct > 0.02 ? elapsed / pct - elapsed : NaN;
  progressText.textContent =
    `${label}: ${(pct * 100).toFixed(0)}% · עברו ${elapsed.toFixed(0)} שניות` +
    (Number.isFinite(left) ? ` · נשארו בערך ${left.toFixed(0)}` : '');
}

let wakeLock: WakeLockSentinel | null = null;
async function keepAwake(on: boolean): Promise<void> {
  try {
    if (on && 'wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen');
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) { logError('wakeLock', e); }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && busy) logError('visibility', 'הדף עבר לרקע בזמן עבודה');
  if (document.visibilityState === 'visible' && busy && !wakeLock) void keepAwake(true);
});

// ---------- file selection ----------
fileInput.addEventListener('change', async () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  currentFile = file;
  currentInfo = null;
  exported = null;
  saveSection.hidden = true;
  fileRows.innerHTML = '';
  testRows.innerHTML = '';
  setBusy(false);
  const source = document.querySelector<HTMLInputElement>('input[name="source"]:checked')?.value ?? 'not set';
  meta.importSource = source;

  const put = (r: CheckResult) => setResult('file', fileRows, r);
  put({
    id: 'file-basic',
    label: 'קובץ שהתקבל',
    status: 'ok',
    detail: `${file.name} · ${fmtMB(file.size)} · ${file.type || 'סוג לא ידוע'} · מקור: ${source === 'photos' ? 'תמונות' : source === 'files' ? 'קבצים' : 'לא סומן'}`,
  });
  put({ id: 'probe', label: 'קריאת פרטי הקובץ', status: 'running' });
  const t0 = performance.now();
  try {
    const info = await probe(file);
    currentInfo = info;
    const ms = performance.now() - t0;
    put({ id: 'probe', label: 'קריאת פרטי הקובץ', status: 'ok', detail: `לקח ${fmtSec(ms)}` });
    const isHevc = info.videoCodec === 'hevc';
    put({
      id: 'codec',
      label: 'קידוד וידאו',
      status: info.canDecode ? (isHevc ? 'ok' : 'warn') : 'bad',
      detail:
        `${info.videoCodec ?? '?'} (${info.codecString ?? '?'}) · ${info.bitDepth}` +
        (isHevc ? '' : ' · לא HEVC: ייתכן ש-iOS המיר את הקובץ בדרך') +
        (info.canDecode ? '' : ' · הדפדפן לא יכול לפענח את הקובץ הזה'),
    });
    put({
      id: 'video-format',
      label: 'רזולוציה וקצב',
      status: 'ok',
      detail: `${info.displayWidth}x${info.displayHeight} (מקודד ${info.codedWidth}x${info.codedHeight}, סיבוב ${info.rotation}°) · ${info.fps ? info.fps.toFixed(2) : '?'}fps${info.fpsConstant === false ? ' משתנה' : ''} · ${info.duration.toFixed(1)} שניות · ${info.container}`,
    });
    put({
      id: 'color',
      label: 'צבע',
      status: info.hdr ? 'warn' : 'ok',
      detail: `${info.hdr ? 'HDR: צריך המרה ל-SDR, לבדוק בעין אחרי הייצוא · ' : ''}${info.colorSpace}`,
    });
    put({
      id: 'audio',
      label: 'שמע',
      status: info.audioCodec ? 'ok' : 'warn',
      detail: info.audioCodec ? `${info.audioCodec} · ${info.audioChannels}ch · ${info.audioSampleRate}Hz` : 'אין ערוץ שמע בקובץ',
    });
    if (info.duration < 60) {
      put({ id: 'duration-note', label: 'אורך', status: 'warn', detail: 'הקליפ קצר מ-60 שניות. לבדיקה מלאה כדאי קליפ ארוך יותר.' });
    }
  } catch (e) {
    logError('probe', e);
    put({ id: 'probe', label: 'קריאת פרטי הקובץ', status: 'bad', detail: e instanceof Error ? e.message : String(e) });
  }
  setBusy(false);
});

// ---------- decode benchmark ----------
btnDecode.addEventListener('click', async () => {
  if (!currentFile || !currentInfo) return;
  const put = (r: CheckResult) => setResult('tests', testRows, r);
  setBusy(true);
  btnCancel.hidden = true;
  progressBar.style.width = '0';
  progressText.textContent = 'מפענח את 5 השניות הראשונות...';
  put({ id: 'decode', label: 'פענוח', status: 'running' });
  try {
    const r = await decodeBenchmark(currentFile, 5);
    const realtime = currentInfo.fps ? r.fps / currentInfo.fps : NaN;
    put({
      id: 'decode',
      label: 'פענוח',
      status: r.frames > 0 ? (realtime >= 1 || !Number.isFinite(realtime) ? 'ok' : 'warn') : 'bad',
      detail: `${r.frames} פריימים ב-${fmtSec(r.ms)} · ${r.fps.toFixed(0)} פריימים לשנייה` +
        (Number.isFinite(realtime) ? ` · פי ${realtime.toFixed(1)} ממהירות רגילה` : ''),
    });
  } catch (e) {
    logError('decode', e);
    put({ id: 'decode', label: 'פענוח', status: 'bad', detail: e instanceof Error ? e.message : String(e) });
  }
  btnCancel.hidden = false;
  setBusy(false);
});

// ---------- export ----------
btnExport.addEventListener('click', async () => {
  if (!currentFile || !currentInfo) return;
  const put = (r: CheckResult) => setResult('tests', testRows, r);
  setBusy(true);
  saveSection.hidden = true;
  await clearExport();
  await keepAwake(true);
  let conv: Conversion | null = null;
  let canceled = false;
  cancelFn = () => { canceled = true; void conv?.cancel(); };
  const started = performance.now();
  showProgress(0, started, 'מייצא');
  put({ id: 'export', label: 'ייצוא 1080x1920 ‏30fps', status: 'running' });
  try {
    const r = await runExport(currentFile, currentInfo, (p) => showProgress(p, started, 'מייצא'), (c) => { conv = c; });
    exported = r.file;
    const ratio = r.ms / 1000 / r.outSeconds;
    put({
      id: 'export',
      label: 'ייצוא 1080x1920 ‏30fps',
      status: 'ok',
      detail: `${r.outSeconds.toFixed(0)} שניות וידאו יוצאו ב-${fmtSec(r.ms)} (פי ${ratio.toFixed(2)} מאורך הסרטון) · ${fmtMB(r.file.size)} · AAC: ${r.aacMode === 'native' ? 'מובנה' : 'מקודד חלופי'} · אחסון: ${r.storage === 'opfs-stream' ? 'זרימה לקובץ' : 'זיכרון'}`,
    });
    await verifyOutput(r.file, put);
    showSave(r.file);
  } catch (e) {
    const partial = (e as { partial?: File }).partial;
    if (canceled) {
      put({ id: 'export', label: 'ייצוא 1080x1920 ‏30fps', status: 'na', detail: 'בוטל' });
    } else {
      logError('export', e);
      put({ id: 'export', label: 'ייצוא 1080x1920 ‏30fps', status: 'bad', detail: e instanceof Error ? e.message : String(e) });
      if (partial) { exported = partial; await verifyOutput(partial, put); showSave(partial); }
    }
  }
  cancelFn = null;
  await keepAwake(false);
  setBusy(false);
});

async function verifyOutput(file: File, put: (r: CheckResult) => void): Promise<void> {
  try {
    const o = await probe(file);
    const okDims = o.displayWidth === 1080 && o.displayHeight === 1920;
    const okCodecs = o.videoCodec === 'avc' && o.audioCodec === 'aac';
    put({
      id: 'export-verify',
      label: 'בדיקת הקובץ שיצא',
      status: okDims && okCodecs ? 'ok' : 'bad',
      detail: `${o.videoCodec}/${o.audioCodec ?? 'ללא שמע'} · ${o.displayWidth}x${o.displayHeight} · ${o.fps?.toFixed(2) ?? '?'}fps · ${o.duration.toFixed(1)} שניות · ${o.bitDepth} · ${o.colorSpace}`,
    });
  } catch (e) {
    logError('verify', e);
    put({ id: 'export-verify', label: 'בדיקת הקובץ שיצא', status: 'bad', detail: String(e) });
  }
}

// ---------- copy test ----------
btnCopy.addEventListener('click', async () => {
  if (!currentFile) return;
  const put = (r: CheckResult) => setResult('tests', testRows, r);
  setBusy(true);
  await keepAwake(true);
  const ac = new AbortController();
  cancelFn = () => ac.abort();
  const started = performance.now();
  put({ id: 'copy', label: 'העתקה לאחסון האפליקציה', status: 'running' });
  try {
    const r = await copyTest(currentFile, (p) => showProgress(p, started, 'מעתיק'), ac.signal);
    put({
      id: 'copy',
      label: 'העתקה לאחסון האפליקציה',
      status: 'ok',
      detail: `${fmtMB(currentFile.size)} ב-${fmtSec(r.ms)} · ${r.mbps.toFixed(0)}MB לשנייה (ההעתקה נמחקה)`,
    });
  } catch (e) {
    if (ac.signal.aborted) put({ id: 'copy', label: 'העתקה לאחסון האפליקציה', status: 'na', detail: 'בוטל' });
    else {
      logError('copy', e);
      put({ id: 'copy', label: 'העתקה לאחסון האפליקציה', status: 'bad', detail: e instanceof Error ? e.message : String(e) });
    }
  }
  cancelFn = null;
  await keepAwake(false);
  setBusy(false);
});

btnCancel.addEventListener('click', () => cancelFn?.());

// ---------- save ----------
let downloadUrl: string | null = null;
function showSave(file: File): void {
  saveSection.hidden = false;
  if (downloadUrl) URL.revokeObjectURL(downloadUrl);
  downloadUrl = URL.createObjectURL(file);
  btnDownload.href = downloadUrl;
}

btnShare.addEventListener('click', async () => {
  if (!exported) return;
  const put = (r: CheckResult) => setResult('save', saveRows, r);
  if (!navigator.canShare?.({ files: [exported] })) {
    put({ id: 'share', label: 'גיליון שיתוף', status: 'bad', detail: 'לא נתמך. השתמש ב"הורדה לקבצים".' });
    return;
  }
  try {
    await navigator.share({ files: [exported] });
    put({ id: 'share', label: 'גיליון שיתוף', status: 'ok', detail: 'הגיליון נפתח והפעולה הסתיימה' });
  } catch (e) {
    const name = (e as Error)?.name;
    if (name === 'AbortError') put({ id: 'share', label: 'גיליון שיתוף', status: 'warn', detail: 'הגיליון נסגר בלי פעולה' });
    else { logError('share', e); put({ id: 'share', label: 'גיליון שיתוף', status: 'bad', detail: String(e) }); }
  }
});
btnDownload.addEventListener('click', () => {
  setResult('save', saveRows, { id: 'download', label: 'הורדה לקבצים', status: 'warn', detail: 'נלחץ. בדוק באפליקציית הקבצים, בתיקיית ההורדות.' });
});

function answerButtons(attr: string, id: string, label: string, yesText: string, noText: string): void {
  document.querySelectorAll<HTMLButtonElement>(`[data-${attr}]`).forEach((b) => {
    b.addEventListener('click', () => {
      document.querySelectorAll(`[data-${attr}]`).forEach((x) => x.classList.remove('selected'));
      b.classList.add('selected');
      const yes = b.dataset[attr] === 'yes';
      setResult('save', saveRows, { id, label, status: yes ? 'ok' : 'bad', detail: yes ? yesText : noText });
    });
  });
}
answerButtons('gallery', 'gallery', 'נשמר בגלריה (לפי המשתמש)', 'כן', 'לא');
answerButtons('color', 'color-check', 'צבעים תקינים (לפי המשתמש)', 'כן', 'נראים דהויים');

// ---------- report ----------
btnReport.addEventListener('click', async () => {
  if (iosManual.value.trim()) meta.iosManual = iosManual.value.trim();
  const text = buildReport();
  reportText.value = text;
  try {
    await navigator.clipboard.writeText(text);
    reportStatus.textContent = 'הדוח הועתק. הדבק אותו בשיחה איתי.';
  } catch {
    reportText.focus();
    reportText.select();
    reportStatus.textContent = 'לא הצלחתי להעתיק אוטומטית. הטקסט מסומן למטה: לחץ עליו לחיצה ארוכה ובחר "העתק".';
  }
});

void runEnvChecks(envRows).catch((e) => logError('env', e));
