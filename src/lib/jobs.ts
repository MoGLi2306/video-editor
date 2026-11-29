// Remembers a long job (export, auto-edit) while it runs. If iOS closes the app in the middle,
// the next start knows and can tell the user what to do.
export type JobKind = 'export' | 'auto-edit' | 'captions-local';
const KEY = 'running-job';

export function startJob(kind: JobKind) {
  try { localStorage.setItem(KEY, JSON.stringify({ kind, at: Date.now() })); } catch { /* ignore */ }
}
export function endJob() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
/** The job that was running when the app was last closed, if any (and clears it). */
export function interruptedJob(): JobKind | null {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    localStorage.removeItem(KEY);
    return j && Date.now() - j.at < 24 * 3600e3 ? j.kind : null;
  } catch { return null; }
}
