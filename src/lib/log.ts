// Error log for "send me a report from the road". Keeps the last 80 entries on the device; keys are never stored.
const KEY = 'error-log';
const MAX = 80;

export interface Entry { t: string; kind: string; msg: string }

function scrub(s: string): string {
  // remove anything key-like (API keys) and long base64 blobs
  return s.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[key]').replace(/[A-Za-z0-9_-]{32,}/g, '[…]').slice(0, 600);
}

export function read(): Entry[] {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; }
}

export function log(kind: string, err: unknown) {
  const msg = err instanceof Error ? `${err.name}: ${err.message}` : typeof err === 'string' ? err : JSON.stringify(err);
  const list = read();
  list.push({ t: new Date().toISOString(), kind, msg: scrub(msg) });
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX))); } catch { /* full */ }
}

export function clear() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }

/** Catches errors anywhere in the app. Call once at start. */
export function installErrorLog() {
  window.addEventListener('error', (e) => log('error', e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => { if ((e.reason as Error)?.name !== 'AbortError') log('promise', e.reason); });
  const orig = console.error.bind(console);
  console.error = (...args: unknown[]) => { log('console', args.map((a) => (a instanceof Error ? `${a.name}: ${a.message}` : String(a))).join(' ')); orig(...args); };
}

/** Plain-text report: device, app state and recent errors (no key, no file contents). */
export function report(extra: Record<string, string | number | boolean>): string {
  const lines = [
    '=== Video editor report ===',
    `time: ${new Date().toISOString()}`,
    `userAgent: ${navigator.userAgent}`,
    `standalone: ${matchMedia('(display-mode: standalone)').matches}`,
    ...Object.entries(extra).map(([k, v]) => `${k}: ${v}`),
    '', '--- errors (newest last) ---',
    ...(read().map((e) => `[${e.t}] ${e.kind}: ${e.msg}`)),
  ];
  return lines.join('\n');
}
