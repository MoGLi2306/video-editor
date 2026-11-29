// Device / browser capability checks. Everything is detected at runtime, never by device name.
import { setResult, meta, logError, type CheckResult } from './report';

const GROUP = 'device';

export function detectVersions(): { safari: string | null; iosUa: string | null; standalone: boolean } {
  const ua = navigator.userAgent;
  meta.userAgent = ua;
  // Safari 26+ freezes the "iPhone OS" part of the UA; "Version/xx" tracks the real iOS version in Safari.
  const safari = ua.match(/Version\/(\d+(?:\.\d+)*)/)?.[1] ?? null;
  const iosUa = ua.match(/OS (\d+_\d+(?:_\d+)?) like Mac OS X/)?.[1]?.replace(/_/g, '.') ?? null;
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return { safari, iosUa, standalone };
}

async function videoDecodeSupported(codec: string, w = 3840, h = 2160): Promise<boolean> {
  if (!('VideoDecoder' in window)) return false;
  try {
    const r = await VideoDecoder.isConfigSupported({ codec, codedWidth: w, codedHeight: h });
    return r.supported === true;
  } catch (e) {
    logError(`VideoDecoder.isConfigSupported(${codec})`, e);
    return false;
  }
}

export async function runEnvChecks(list: HTMLElement): Promise<void> {
  const put = (r: CheckResult) => setResult(GROUP, list, r);

  const v = detectVersions();
  const major = v.safari ? parseInt(v.safari, 10) : NaN;
  put({
    id: 'ios-version',
    label: 'גרסת iOS / Safari',
    status: v.safari ? (major >= 26 ? 'ok' : 'bad') : 'warn',
    detail: v.safari
      ? `Safari ${v.safari}${major >= 26 ? '' : ' - צריך iOS 26 ומעלה'}`
      : `לא זוהה (ייתכן בגלל מצב מסך הבית). מערכת לפי הדפדפן: ${v.iosUa ?? 'לא ידוע'}. אפשר להקליד ידנית למטה.`,
  });
  meta.safariVersion = v.safari ?? 'unknown';

  put({
    id: 'display-mode',
    label: 'אופן הפתיחה',
    status: 'ok',
    detail: v.standalone ? 'אפליקציה ממסך הבית' : 'דפדפן Safari',
  });
  meta.displayMode = v.standalone ? 'standalone' : 'browser';

  put({
    id: 'secure-context',
    label: 'חיבור מאובטח (HTTPS)',
    status: window.isSecureContext ? 'ok' : 'bad',
  });

  const hasWebCodecs = 'VideoDecoder' in window && 'VideoEncoder' in window;
  put({ id: 'webcodecs-video', label: 'WebCodecs וידאו', status: hasWebCodecs ? 'ok' : 'bad' });
  const hasAudio = 'AudioEncoder' in window && 'AudioDecoder' in window;
  put({
    id: 'webcodecs-audio',
    label: 'WebCodecs שמע (AudioEncoder)',
    status: hasAudio ? 'ok' : 'bad',
    detail: hasAudio ? undefined : 'בלי זה אין ייצוא שמע בדפדפן',
  });

  const hevc8 = await videoDecodeSupported('hvc1.1.6.L153.B0');
  put({ id: 'hevc-8bit-decode', label: 'פענוח HEVC, ‏8 ביט, ‏4K', status: hevc8 ? 'ok' : 'bad' });
  const hevc10 = await videoDecodeSupported('hvc1.2.4.L153.B0');
  put({ id: 'hevc-10bit-decode', label: 'פענוח HEVC, ‏10 ביט, ‏4K', status: hevc10 ? 'ok' : 'bad' });

  let avcEnc = false;
  if ('VideoEncoder' in window) {
    try {
      const r = await VideoEncoder.isConfigSupported({
        codec: 'avc1.640028', width: 1080, height: 1920, bitrate: 10_000_000, framerate: 30,
      });
      avcEnc = r.supported === true;
    } catch (e) { logError('VideoEncoder.isConfigSupported(avc)', e); }
  }
  put({ id: 'h264-encode', label: 'קידוד H.264 לגודל TikTok', status: avcEnc ? 'ok' : 'bad' });

  let aacEnc = false;
  if ('AudioEncoder' in window) {
    try {
      const r = await AudioEncoder.isConfigSupported({
        codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 128000,
      });
      aacEnc = r.supported === true;
    } catch (e) { logError('AudioEncoder.isConfigSupported(aac)', e); }
  }
  put({
    id: 'aac-encode',
    label: 'קידוד AAC',
    status: aacEnc ? 'ok' : 'warn',
    detail: aacEnc ? undefined : 'לא נתמך בדפדפן. בייצוא ננסה מקודד חלופי (תוכנה).',
  });

  // Storage
  try {
    const est = await navigator.storage?.estimate?.();
    if (est?.quota) {
      const gb = (n = 0) => (n / 1e9).toFixed(1);
      put({
        id: 'storage-quota',
        label: 'מקום לאתר',
        status: est.quota > 20e9 ? 'ok' : 'warn',
        detail: `מותר עד ${gb(est.quota)}GB, תפוס ${gb(est.usage)}GB`,
      });
    } else put({ id: 'storage-quota', label: 'מקום לאתר', status: 'na', detail: 'הדפדפן לא מדווח' });
  } catch (e) {
    logError('storage.estimate', e);
    put({ id: 'storage-quota', label: 'מקום לאתר', status: 'bad' });
  }
  try {
    const persisted = await navigator.storage?.persisted?.();
    put({
      id: 'storage-persist',
      label: 'אחסון קבוע (persistent)',
      status: persisted ? 'ok' : 'warn',
      detail: persisted ? 'מאושר' : 'לא מאושר עדיין. בדרך כלל מאושר אחרי התקנה למסך הבית.',
    });
  } catch (e) { logError('storage.persisted', e); }

  let opfs = false;
  let writable = false;
  try {
    const root = await navigator.storage.getDirectory();
    opfs = true;
    const fh = await root.getFileHandle('probe.tmp', { create: true });
    writable = typeof (fh as FileSystemFileHandle & { createWritable?: unknown }).createWritable === 'function';
    await root.removeEntry('probe.tmp');
  } catch (e) { logError('OPFS', e); }
  put({
    id: 'opfs',
    label: 'אחסון קבצים פנימי (OPFS)',
    status: opfs ? (writable ? 'ok' : 'warn') : 'bad',
    detail: opfs ? (writable ? 'כולל כתיבה בזרימה' : 'בלי createWritable: הייצוא יישמר בזיכרון') : undefined,
  });

  put({
    id: 'wake-lock',
    label: 'מניעת כיבוי מסך (Wake Lock)',
    status: 'wakeLock' in navigator ? 'ok' : 'warn',
  });

  let shareFiles = false;
  try {
    const f = new File([new Uint8Array(8)], 'x.mp4', { type: 'video/mp4' });
    shareFiles = !!navigator.canShare?.({ files: [f] });
  } catch (e) { logError('canShare', e); }
  put({
    id: 'share-files',
    label: 'גיליון שיתוף עם קובץ',
    status: shareFiles ? 'ok' : 'warn',
    detail: shareFiles ? undefined : 'אין שיתוף קבצים. נשתמש בהורדה לקבצים.',
  });
}
