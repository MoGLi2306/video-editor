// Step 4: plain-language summary, the verdict stamp and copying the report.
import { buildReport, meta, getResult, type Status } from './report';
import { $, icon } from './ui';

function worst(...ids: string[]): Status {
  const order: Status[] = ['bad', 'na', 'warn', 'ok'];
  const sts: Status[] = ids.map((id) => getResult(id)?.status ?? 'na').map((s) => (s === 'running' ? 'na' : s));
  for (const s of order) if (sts.includes(s)) return s;
  return 'na';
}


export function buildSummary(envBlocked: boolean, exportRatio: number | null): void {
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

export async function copyReport(): Promise<void> {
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

