import './style.css';
import type { Conversion } from 'mediabunny';
import { setResult, buildReport, logError, meta, getResult, type CheckResult, type Status } from './report';
import { runEnvChecks } from './env';
import { probe, decodeBenchmark, runExport, copyTest, clearExport, type ProbeInfo } from './media';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

window.addEventListener('error', (e) => logError('window.error', e.error ?? e.message));
window.addEventListener('unhandledrejection', (e) => logError('unhandledrejection', e.reason));

// ---------- state ----------
type Step = 1 | 2 | 3 | 4;
let step: Step = 1;
let file: File | null = null;
let info: ProbeInfo | null = null;
let exported: File | null = null;
let exportRatio: number | null = null;
let running = false;
let cancelFn: (() => void) | null = null;
let envBlocked = false;
let shareTried = false;

const rows = {
  env: $('env-rows'), file: $('file-rows'), test: $('test-rows'), save: $('save-rows'),
};
const put = (group: keyof typeof rows, r: CheckResult) => setResult(group, rows[group], r);

const btnMain = $<HTMLButtonElement>('btn-main');
const btnBack = $<HTMLButtonElement>('btn-back');
const fileInput = $<HTMLInputElement>('file-input');

// ---------- helpers ----------
const icon = (s: Status) =>
  `<svg class="is-${s === 'running' ? 'na' : s}" aria-hidden="true"><use href="#i-${s === 'running' ? 'na' : s}"/></svg>`;

function line(el: HTMLElement, s: Status, text: string): void {
  const p = document.createElement('p');
  p.className = 'verdict-line';
  p.innerHTML = icon(s);
  const span = document.createElement('span');
  span.textContent = text;
  p.appendChild(span);
  el.appendChild(p);
}

const fmtSize = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)}GB` : `${Math.max(1, Math.round(n / 1e6))}MB`);
const fmtDur = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
function resLabel(w: number, h: number): string {
  const short = Math.min(w, h);
  if (short >= 2160) return '4K';
  if (short >= 1500) return '2.7K';
  if (short >= 1080) return '1080p';
  if (short >= 720) return '720p';
  return `${w}x${h}`;
}

function setMain(text: string, opts: { disabled?: boolean; danger?: boolean } = {}): void {
  btnMain.textContent = text;
  btnMain.disabled = !!opts.disabled;
  btnMain.classList.toggle('danger', !!opts.danger);
}

function go(next: Step): void {
  step = next;
  document.querySelectorAll<HTMLElement>('.screen').forEach((s) => (s.hidden = s.dataset.screen !== String(next)));
  document.querySelectorAll<HTMLLIElement>('#step-dots li').forEach((li) => {
    const n = Number(li.dataset.step);
    li.classList.toggle('done', n < next);
    li.classList.toggle('current', n === next);
    if (n === next) li.setAttribute('aria-current', 'step');
    else li.removeAttribute('aria-current');
  });
  btnBack.hidden = next === 1 || running;
  window.scrollTo({ top: 0 });
  render();
}

/** Sets the main button for the current step and state. */
function render(): void {
  if (step === 1) {
    if (envBlocked) setMain('הטלפון לא מתאים כרגע', { disabled: true });
    else if (!file) setMain('בחר מאיפה הקליפ', { disabled: true });
    else if (!info) setMain('קורא את הקליפ…', { disabled: true });
    else setMain(info.canDecode ? 'המשך לבדיקה' : 'בחר קליפ אחר', { disabled: false });
  } else if (step === 2) {
    if (running) setMain('ביטול', { danger: true });
    else if (exported) setMain('המשך לשמירה');
    else if (getResult('export')?.status === 'bad') setMain('לסיכום ושליחת דוח');
    else setMain('התחל ייצוא');
  } else if (step === 3) {
    setMain(shareTried ? 'המשך לסיכום' : 'שמירה לגלריה');
  } else {
    setMain('העתק דוח');
  }
}

let wakeLock: WakeLockSentinel | null = null;
async function keepAwake(on: boolean): Promise<void> {
  try {
    if (on && 'wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen');
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) { logError('wakeLock', e); }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && running) logError('visibility', 'app went to background during work');
  if (document.visibilityState === 'visible' && running && !wakeLock) void keepAwake(true);
});

// ---------- device checks ----------
async function startEnv(): Promise<void> {
  const chip = $('device-chip');
  try {
    await runEnvChecks(rows.env);
  } catch (e) { logError('env', e); }
  const critical = ['webcodecs-video', 'webcodecs-audio', 'h264-encode'];
  const failedCritical = critical.filter((id) => getResult(id)?.status === 'bad');
  const ios = getResult('ios-version');
  const iosOld = ios?.status === 'bad';
  $('ios-field').hidden = ios?.status !== 'warn';
  if (failedCritical.length || iosOld) {
    envBlocked = true;
    chip.textContent = 'הטלפון: יש בעיה';
    chip.className = 'device-chip bad';
    const b = $('blocker');
    b.hidden = false;
    b.innerHTML = '<strong></strong><span></span>';
    b.querySelector('strong')!.textContent = iosOld ? 'צריך לעדכן את ה-iPhone' : 'הדפדפן הזה לא יודע לערוך וידאו';
    b.querySelector('span')!.textContent = iosOld
      ? 'עדכן ל-iOS 26 ומעלה: הגדרות ← כללי ← עדכון תוכנה. אחר כך פתח את הדף שוב.'
      : 'פתח את הדף ב-Safari ב-iPhone עם iOS 26 ומעלה. אם זה כבר המצב, שלח לי את הדוח מהשלב האחרון.';
    document.querySelectorAll<HTMLButtonElement>('.choice').forEach((c) => (c.disabled = true));
  } else {
    chip.textContent = 'הטלפון תומך בעריכת וידאו';
    chip.className = 'device-chip ok';
  }
  render();
}

// ---------- step 1: pick ----------
let pendingSource = 'not set';
document.querySelectorAll<HTMLButtonElement>('.choice').forEach((c) =>
  c.addEventListener('click', () => {
    pendingSource = c.dataset.source ?? 'not set';
    fileInput.value = '';
    fileInput.click();
  }),
);
$('btn-other-clip').addEventListener('click', () => resetClip());

function resetClip(): void {
  file = null; info = null; exported = null; exportRatio = null; shareTried = false;
  for (const k of ['file', 'test', 'save'] as const) rows[k].innerHTML = '';
  $('clip').hidden = true;
  $('source-choices').hidden = false;
  $('run-result').textContent = '';
  $('copy-result').textContent = '';
  $('meter').hidden = true;
  go(1);
}

fileInput.addEventListener('change', async () => {
  const f = fileInput.files?.[0];
  if (!f) return;
  file = f; info = null; exported = null; exportRatio = null; shareTried = false;
  meta.importSource = pendingSource;
  for (const k of ['test', 'save'] as const) rows[k].innerHTML = '';
  rows.file.innerHTML = '';
  $('source-choices').hidden = true;
  const clip = $('clip');
  clip.hidden = false;
  $('clip-name').textContent = f.name;
  $('clip-facts').textContent = `${fmtSize(f.size)} · קורא…`;
  const verdict = $('clip-verdict');
  verdict.innerHTML = '';
  render();

  put('file', {
    id: 'file-basic', label: 'קובץ', status: 'ok',
    detail: `${f.name} · ${fmtSize(f.size)} · ${f.type || '?'} · source: ${pendingSource}`,
  });
  const t0 = performance.now();
  try {
    const i = await probe(f);
    info = i;
    put('file', { id: 'probe', label: 'קריאת פרטי הקובץ', status: 'ok', detail: `${((performance.now() - t0) / 1000).toFixed(1)}s` });
    const landscape = i.displayWidth > i.displayHeight;
    $('clip-facts').textContent =
      `${fmtDur(i.duration)} דקות · ${resLabel(i.displayWidth, i.displayHeight)} · ${i.fps ? Math.round(i.fps) : '?'} פריימים לשנייה · ${i.bitDepth === '10-bit' ? '10 ביט' : i.bitDepth === '8-bit' ? '8 ביט' : 'עומק צבע לא ידוע'} · ${landscape ? 'לרוחב' : 'לאורך'} · ${fmtSize(f.size)}`;

    const isHevc = i.videoCodec === 'hevc';
    const codecStatus: Status = !i.canDecode ? 'bad' : isHevc ? 'ok' : 'warn';
    put('file', {
      id: 'codec', label: 'קידוד וידאו', status: codecStatus,
      detail: `${i.videoCodec} (${i.codecString}) · ${i.bitDepth} · canDecode=${i.canDecode}`,
    });
    put('file', {
      id: 'video-format', label: 'פורמט', status: 'ok',
      detail: `${i.displayWidth}x${i.displayHeight} coded ${i.codedWidth}x${i.codedHeight} rot ${i.rotation} · ${i.fps?.toFixed(2)}fps const=${i.fpsConstant} · ${i.duration.toFixed(2)}s · ${i.container}`,
    });
    put('file', { id: 'color', label: 'צבע', status: i.hdr ? 'warn' : 'ok', detail: `hdr=${i.hdr} · ${i.colorSpace}` });
    put('file', {
      id: 'audio', label: 'שמע', status: i.audioCodec ? 'ok' : 'warn',
      detail: i.audioCodec ? `${i.audioCodec} ${i.audioChannels}ch ${i.audioSampleRate}Hz` : 'no audio track',
    });

    if (!i.canDecode) line(verdict, 'bad', 'הטלפון לא מצליח לקרוא את הקליפ הזה. נסה קליפ אחר, ואם גם הוא לא נקרא, שלח לי את הדוח.');
    else line(verdict, 'ok', 'הטלפון יודע לקרוא את הקליפ הזה');
    if (i.canDecode && !isHevc) line(verdict, 'warn', 'הקליפ הגיע בקידוד אחר מזה של המצלמה, כנראה iOS המיר אותו בדרך. כדאי לנסות גם מאפליקציית הקבצים.');
    if (!i.audioCodec) line(verdict, 'warn', 'אין שמע בקליפ, אז את הייצוא עם שמע לא נוכל לבדוק עליו');
    if (i.hdr) line(verdict, 'warn', 'הקליפ צולם ב-HDR. בסוף תבדוק בעין שהצבעים יצאו תקינים.');
    if (i.duration < 60) {
      line(verdict, 'warn', `הקליפ קצר מדקה, אז נייצא רק ${Math.floor(i.duration)} שניות`);
      put('file', { id: 'duration-note', label: 'אורך', status: 'warn', detail: `${i.duration.toFixed(1)}s < 60s` });
    }
  } catch (e) {
    logError('probe', e);
    put('file', { id: 'probe', label: 'קריאת פרטי הקובץ', status: 'bad', detail: e instanceof Error ? e.message : String(e) });
    $('clip-facts').textContent = fmtSize(f.size);
    line(verdict, 'bad', 'לא הצלחתי לקרוא את הקובץ. ודא שבחרת סרטון מהמצלמה ונסה שוב.');
    info = { canDecode: false } as ProbeInfo;
  }
  render();
});

// ---------- step 2: run ----------
const RING = 326.7;
function meter(p: number, sub: string): void {
  const pct = Math.max(0, Math.min(1, p));
  $('ring-fill').style.strokeDashoffset = String(RING * (1 - pct));
  $('meter-pct').textContent = `${Math.round(pct * 100)}%`;
  $('meter-sub').textContent = sub;
}

async function runTest(): Promise<void> {
  if (!file || !info) return;
  running = true;
  btnBack.hidden = true;
  exported = null;
  const result = $('run-result');
  result.textContent = '';
  $('meter').hidden = false;
  meter(0, 'בודק פענוח…');
  render();
  await keepAwake(true);

  // 1) quick decode benchmark: first 10% of the ring
  put('test', { id: 'decode', label: 'פענוח 5 שניות', status: 'running' });
  try {
    const d = await decodeBenchmark(file, 5);
    const rt = info.fps ? d.fps / info.fps : NaN;
    put('test', {
      id: 'decode', label: 'פענוח 5 שניות', status: d.frames > 0 ? 'ok' : 'bad',
      detail: `${d.frames} frames in ${(d.ms / 1000).toFixed(2)}s · ${d.fps.toFixed(0)}fps · ${Number.isFinite(rt) ? rt.toFixed(2) + 'x realtime' : ''}`,
    });
  } catch (e) {
    logError('decode', e);
    put('test', { id: 'decode', label: 'פענוח 5 שניות', status: 'bad', detail: String(e) });
  }

  // 2) export: remaining 90%
  await clearExport();
  let conv: Conversion | null = null;
  let canceled = false;
  cancelFn = () => { canceled = true; void conv?.cancel(); };
  const started = performance.now();
  put('test', { id: 'export', label: 'ייצוא 1080x1920', status: 'running' });
  try {
    const r = await runExport(file, info, (p) => {
      const el = (performance.now() - started) / 1000;
      const left = p > 0.03 ? Math.max(0, el / p - el) : NaN;
      meter(0.1 + p * 0.9, Number.isFinite(left) ? `נשארו בערך ${Math.ceil(left)} שניות` : 'מייצא…');
    }, (c) => { conv = c; });
    exported = r.file;
    exportRatio = r.ms / 1000 / r.outSeconds;
    put('test', {
      id: 'export', label: 'ייצוא 1080x1920', status: 'ok',
      detail: `${r.outSeconds.toFixed(1)}s exported in ${(r.ms / 1000).toFixed(1)}s (${exportRatio.toFixed(2)}x) · ${fmtSize(r.file.size)} · aac=${r.aacMode} · storage=${r.storage}`,
    });
    await verifyOutput(r.file);
    meter(1, 'הסתיים');
    const ok = getResult('export-verify')?.status === 'ok';
    result.innerHTML = '';
    line(result, ok ? 'ok' : 'warn', ok
      ? `הייצוא הצליח: ${Math.round(r.outSeconds)} שניות של סרטון יצאו ב-${Math.round(r.ms / 1000)} שניות.`
      : 'הייצוא הסתיים, אבל הקובץ שיצא לא תקין לגמרי. הפרטים נמצאים בדוח.');
  } catch (e) {
    result.innerHTML = '';
    if (canceled) {
      put('test', { id: 'export', label: 'ייצוא 1080x1920', status: 'na', detail: 'canceled' });
      $('meter').hidden = true;
      line(result, 'na', 'הייצוא בוטל. אפשר להתחיל שוב.');
    } else {
      logError('export', e);
      put('test', { id: 'export', label: 'ייצוא 1080x1920', status: 'bad', detail: e instanceof Error ? e.message : String(e) });
      line(result, 'bad', 'הייצוא נכשל. זה בדיוק מה שהבדיקה נועדה לגלות. שלח לי את הדוח מהשלב האחרון.');
      const retry = document.createElement('button');
      retry.className = 'link';
      retry.textContent = 'לנסות שוב';
      retry.addEventListener('click', () => void runTest());
      result.appendChild(retry);
    }
  }
  cancelFn = null;
  running = false;
  btnBack.hidden = false;
  await keepAwake(false);
  render();
}

async function verifyOutput(out: File): Promise<void> {
  try {
    const o = await probe(out);
    const ok = o.displayWidth === 1080 && o.displayHeight === 1920 && o.videoCodec === 'avc' && o.audioCodec === 'aac';
    put('test', {
      id: 'export-verify', label: 'בדיקת הקובץ שיצא', status: ok ? 'ok' : 'bad',
      detail: `${o.videoCodec}/${o.audioCodec ?? 'none'} · ${o.displayWidth}x${o.displayHeight} · ${o.fps?.toFixed(2)}fps · ${o.duration.toFixed(2)}s · ${o.bitDepth} · ${o.colorSpace}`,
    });
  } catch (e) {
    logError('verify', e);
    put('test', { id: 'export-verify', label: 'בדיקת הקובץ שיצא', status: 'bad', detail: String(e) });
  }
}

$('btn-copy').addEventListener('click', async () => {
  if (!file || running) return;
  const out = $('copy-result');
  const btn = $<HTMLButtonElement>('btn-copy');
  btn.disabled = true;
  running = true;
  await keepAwake(true);
  const ac = new AbortController();
  cancelFn = () => ac.abort();
  render();
  put('test', { id: 'copy', label: 'העתקה לאחסון', status: 'running' });
  try {
    const r = await copyTest(file, (p) => { out.textContent = `מעתיק… ${Math.round(p * 100)}%`; }, ac.signal);
    out.textContent = `הועתקו ${fmtSize(file.size)} ב-${Math.round(r.ms / 1000)} שניות (${Math.round(r.mbps)}MB לשנייה). ההעתק נמחק.`;
    put('test', { id: 'copy', label: 'העתקה לאחסון', status: 'ok', detail: `${fmtSize(file.size)} in ${(r.ms / 1000).toFixed(1)}s · ${r.mbps.toFixed(0)}MB/s` });
  } catch (e) {
    if (ac.signal.aborted) {
      out.textContent = 'ההעתקה בוטלה.';
      put('test', { id: 'copy', label: 'העתקה לאחסון', status: 'na', detail: 'canceled' });
    } else {
      logError('copy', e);
      out.textContent = 'ההעתקה נכשלה. הפרטים בדוח.';
      put('test', { id: 'copy', label: 'העתקה לאחסון', status: 'bad', detail: String(e) });
    }
  }
  cancelFn = null;
  running = false;
  btn.disabled = false;
  await keepAwake(false);
  render();
});

// ---------- step 3: save ----------
let previewUrl: string | null = null;
function prepareSave(): void {
  if (!exported) return;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = URL.createObjectURL(exported);
  $<HTMLVideoElement>('preview').src = previewUrl;
  $<HTMLAnchorElement>('btn-download').href = previewUrl;
}

async function share(): Promise<void> {
  if (!exported) return;
  shareTried = true;
  if (!navigator.canShare?.({ files: [exported] })) {
    put('save', { id: 'share', label: 'גיליון שיתוף', status: 'bad', detail: 'canShare=false' });
    alert('גיליון השיתוף לא זמין כאן. לחץ על "הורדה לאפליקציית הקבצים".');
    render();
    return;
  }
  try {
    await navigator.share({ files: [exported] });
    put('save', { id: 'share', label: 'גיליון שיתוף', status: 'ok', detail: 'share resolved' });
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') put('save', { id: 'share', label: 'גיליון שיתוף', status: 'warn', detail: 'closed without action' });
    else { logError('share', e); put('save', { id: 'share', label: 'גיליון שיתוף', status: 'bad', detail: String(e) }); }
  }
  render();
}

$('btn-download').addEventListener('click', () => {
  put('save', { id: 'download', label: 'הורדה לקבצים', status: 'warn', detail: 'tapped' });
});

document.querySelectorAll<HTMLElement>('.question').forEach((q) => {
  const key = q.dataset.q!;
  q.querySelectorAll<HTMLButtonElement>('button').forEach((b) =>
    b.addEventListener('click', () => {
      q.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', 'false'));
      b.setAttribute('aria-pressed', 'true');
      const yes = b.dataset.answer === 'yes';
      put('save', {
        id: key === 'gallery' ? 'gallery' : 'color-check',
        label: key === 'gallery' ? 'נשמר בגלריה (לפי המשתמש)' : 'צבעים תקינים (לפי המשתמש)',
        status: yes ? 'ok' : 'bad',
        detail: yes ? 'yes' : 'no',
      });
      if (key === 'gallery') shareTried = true;
      render();
    }),
  );
});

// ---------- step 4: summary ----------
function worst(...ids: string[]): Status {
  const order: Status[] = ['bad', 'na', 'warn', 'ok'];
  const sts: Status[] = ids.map((id) => getResult(id)?.status ?? 'na').map((s) => (s === 'running' ? 'na' : s));
  for (const s of order) if (sts.includes(s)) return s;
  return 'na';
}

function buildSummary(): void {
  const items: { title: string; s: Status; detail: string }[] = [];
  const envS = envBlocked ? 'bad' : worst('webcodecs-video', 'webcodecs-audio', 'h264-encode');
  items.push({ title: 'הטלפון תומך בעריכת וידאו', s: envS, detail: envS === 'ok' ? 'כל היכולות הדרושות קיימות' : 'חסרה יכולת. הפרטים בדוח.' });

  const codec = getResult('codec')?.status ?? 'na';
  items.push({
    title: 'קריאת הקליפ מהמצלמה', s: codec,
    detail: codec === 'ok' ? 'הקליפ נקרא כמו שצולם' : codec === 'warn' ? 'הקליפ נקרא, אבל iOS כנראה המיר אותו בדרך' : codec === 'na' ? 'לא נבחר קליפ' : 'הקליפ לא נקרא',
  });

  const exp = worst('export', 'export-verify');
  items.push({
    title: 'ייצוא ל-TikTok עם שמע', s: exp,
    detail: exp === 'ok' ? '1080x1920, ‏30 פריימים לשנייה, H.264 עם AAC' : exp === 'na' ? 'לא הורץ' : 'הייצוא לא הצליח',
  });

  if (exportRatio != null) {
    const perMin = Math.round(exportRatio * 60);
    items.push({
      title: 'מהירות', s: exportRatio <= 3 ? 'ok' : 'warn',
      detail: `דקה של סרטון יוצאת בערך ב-${perMin} שניות${exportRatio > 3 ? '. זה איטי, נחפש דרך לשפר.' : ''}`,
    });
  }

  const gal = getResult('gallery')?.status ?? 'na';
  items.push({ title: 'שמירה בגלריה', s: gal, detail: gal === 'ok' ? 'הסרטון נשמר' : gal === 'bad' ? 'הסרטון לא הופיע' : 'לא נבדק' });
  const col = getResult('color-check')?.status ?? 'na';
  items.push({ title: 'צבעים', s: col, detail: col === 'ok' ? 'נראים תקינים' : col === 'bad' ? 'נראים דהויים' : 'לא נבדק' });

  const list = $('summary-list');
  list.innerHTML = '';
  for (const it of items) {
    const li = document.createElement('li');
    li.innerHTML = `${icon(it.s)}<span><span class="s-title"></span><span class="s-detail"></span></span>`;
    li.querySelector('.s-title')!.textContent = it.title;
    li.querySelector('.s-detail')!.textContent = it.detail;
    list.appendChild(li);
  }

  const bad = items.filter((i) => i.s === 'bad').length;
  const open = items.filter((i) => i.s === 'na' || i.s === 'warn').length;
  const stamp = $('stamp');
  const status: Status = bad ? 'bad' : open ? 'warn' : 'ok';
  stamp.className = `stamp ${status === 'ok' ? '' : status}`;
  stamp.querySelector('use')!.setAttribute('href', `#i-${status}`);
  void stamp.offsetWidth;
  stamp.classList.add('reveal');
  $('t4').textContent = bad ? 'משהו לא עבד' : open ? 'כמעט הכל מוכן' : 'הטלפון מוכן';
  $('summary-lead').textContent = bad
    ? 'זה בסדר, בשביל זה בודקים. שלח לי את הדוח ואציע פתרון.'
    : open
      ? 'חלק מהבדיקות לא הושלמו או צריכות תשומת לב.'
      : 'כל הבדיקות עברו. אפשר לעבור לבניית האפליקציה.';
}

async function copyReport(): Promise<void> {
  const manual = $<HTMLInputElement>('ios-manual').value.trim();
  if (manual) meta.iosManual = manual;
  const text = buildReport();
  const ta = $<HTMLTextAreaElement>('report-text');
  ta.value = text;
  const status = $('report-status');
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = 'הדוח הועתק. הדבק אותו בצ\'אט איתי.';
    ta.hidden = true;
  } catch {
    ta.hidden = false;
    ta.focus();
    ta.select();
    status.textContent = 'לא הצלחתי להעתיק לבד. לחץ לחיצה ארוכה על הטקסט ובחר "העתק".';
  }
}

$('btn-restart').addEventListener('click', () => resetClip());

// ---------- main / back ----------
btnMain.addEventListener('click', () => {
  if (step === 1) {
    if (info?.canDecode) go(2);
    else resetClip();
  } else if (step === 2) {
    if (running) cancelFn?.();
    else if (exported) { prepareSave(); go(3); }
    else if (getResult('export')?.status === 'bad') { buildSummary(); go(4); }
    else void runTest();
  } else if (step === 3) {
    if (shareTried) { buildSummary(); go(4); }
    else void share();
  } else {
    void copyReport();
  }
});

btnBack.addEventListener('click', () => {
  if (running) return;
  if (step === 4 && !exported) go(2);
  else if (step > 1) go((step - 1) as Step);
});

go(1);
void startEnv();
