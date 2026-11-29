// Device checks at startup: fills the technical rows, the status chip and the blocker message.
import { getResult, logError } from './report';
import { runEnvChecks } from './checks';
import { $ } from './ui';

/** Runs all device checks. Returns true when the phone cannot run the editor. */
export async function startEnv(list: HTMLElement): Promise<boolean> {
  let blocked = false;
  const chip = $('device-chip');
  try {
    await runEnvChecks(list);
  } catch (e) { logError('env', e); }
  const critical = ['webcodecs-video', 'webcodecs-audio', 'h264-encode'];
  const failedCritical = critical.filter((id) => getResult(id)?.status === 'bad');
  const ios = getResult('ios-version');
  const iosOld = ios?.status === 'bad';
  $('ios-field').hidden = ios?.status !== 'warn';
  if (failedCritical.length || iosOld) {
    blocked = true;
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
  return blocked;
}
