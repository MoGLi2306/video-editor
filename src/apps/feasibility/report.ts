// Collects every check result in one place, renders rows and builds the copyable report.
// The report never contains keys or file contents.

export type Status = 'ok' | 'bad' | 'warn' | 'na' | 'running';

export interface CheckResult {
  id: string;
  label: string;
  status: Status;
  detail?: string;
}

const STATUS_TEXT: Record<Status, string> = {
  ok: 'עבר',
  bad: 'נכשל',
  warn: 'לשים לב',
  na: 'לא נבדק',
  running: 'רץ...',
};

const STATUS_EN: Record<Status, string> = {
  ok: 'PASS',
  bad: 'FAIL',
  warn: 'WARN',
  na: 'NOT TESTED',
  running: 'RUNNING',
};

const results = new Map<string, CheckResult & { group: string }>();
const errors: string[] = [];
export const meta: Record<string, string> = {};

export function setResult(group: string, list: HTMLElement, r: CheckResult): void {
  results.set(r.id, { ...r, group });
  let li = list.querySelector<HTMLLIElement>(`li[data-id="${r.id}"]`);
  if (!li) {
    li = document.createElement('li');
    li.dataset.id = r.id;
    li.innerHTML = '<span class="label"></span><span class="status"></span><span class="detail"></span>';
    list.appendChild(li);
  }
  li.querySelector('.label')!.textContent = r.label;
  const st = li.querySelector<HTMLElement>('.status')!;
  st.textContent = STATUS_TEXT[r.status];
  st.className = `status ${r.status === 'running' ? 'na' : r.status}`;
  const d = li.querySelector<HTMLElement>('.detail')!;
  d.textContent = r.detail ?? '';
  d.hidden = !r.detail;
}

export function getResult(id: string): CheckResult | undefined {
  return results.get(id);
}

export function resultsInGroup(group: string): CheckResult[] {
  return [...results.values()].filter((r) => r.group === group);
}

export function logError(where: string, err: unknown): void {
  const msg = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  errors.push(`[${new Date().toISOString()}] ${where}: ${msg}`);
  if (errors.length > 50) errors.shift();
}

export function buildReport(): string {
  const lines: string[] = [];
  lines.push('=== Video editor - stage 0 report ===');
  lines.push(`time: ${new Date().toISOString()}`);
  for (const [k, v] of Object.entries(meta)) lines.push(`${k}: ${v}`);
  let group = '';
  for (const r of results.values()) {
    if (r.group !== group) {
      group = r.group;
      lines.push('', `--- ${group} ---`);
    }
    lines.push(`[${STATUS_EN[r.status]}] ${r.id}${r.detail ? ' | ' + r.detail : ''}`);
  }
  lines.push('', '--- errors ---');
  lines.push(errors.length ? errors.join('\n') : '(none)');
  return lines.join('\n');
}
