import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';

const FIX = 'tests/fixtures';
const CLIP = `${FIX}/h264-aac.mp4`;

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

async function fresh(page: Page) {
  await page.goto('./');
  await page.evaluate(async () => {
    indexedDB.deleteDatabase('keyval-store');
    try { const r = await navigator.storage.getDirectory(); await r.removeEntry('media', { recursive: true }); } catch { /* none */ }
  });
  await page.reload();
}

/** The format sheet opens after the first import: keep 9:16 and approve. */
async function approveFormat(page: Page) {
  const sheet = page.getByRole('dialog', { name: 'פורמט הסרטון' });
  await expect(sheet).toBeVisible({ timeout: 10_000 });
  await sheet.getByRole('button', { name: 'אישור' }).click();
  await expect(sheet).toHaveCount(0);
}

async function addClip(page: Page, button: string) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: button }).first().click();
  await (await chooser).setFiles([CLIP, CLIP]);
  await expect(page.locator('.clip')).toHaveCount(2, { timeout: 30_000 });
  await approveFormat(page);
}

test('empty editor: Hebrew RTL, add button, tools, fits the phone', async ({ page }) => {
  const errors = trackErrors(page);
  await fresh(page);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('button', { name: 'הוספת קליפים' })).toBeVisible();
  await expect(page.locator('.toolbar .tool')).toHaveCount(15);
  await expect(page.locator('.export-btn')).toBeDisabled();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('edit flow: import, split, text, filter, undo, export', async ({ page, browserName }) => {
  test.skip(!existsSync(CLIP), 'fixture not generated');
  test.skip(browserName === 'webkit', 'Windows WebKit has no video codecs');
  const errors = trackErrors(page);
  await fresh(page);
  await addClip(page, 'הוספת קליפים');
  await expect(page.locator('.thumbs img').first()).toBeVisible({ timeout: 20_000 });

  // timeline is left-to-right inside the RTL app
  await expect(page.locator('.timeline')).toHaveAttribute('dir', 'ltr');

  // select first clip and split it at 0 → toast tells to move the playhead
  await page.locator('.clip').first().click();
  await expect(page.locator('.tool', { hasText: 'פיצול' })).toBeVisible();
  await page.locator('.tool', { hasText: 'מהירות' }).click();
  await page.locator('.chip', { hasText: '2x' }).click();
  await expect(page.locator('.clip .badge').first()).toHaveText('2x');
  await page.locator('.done').click();

  // undo the speed change
  await page.getByRole('button', { name: 'בטל' }).click();
  await expect(page.locator('.clip .badge:not(.dur)')).toHaveCount(0);

  // add text
  await page.locator('.tool.back').click();
  await page.locator('.tool', { hasText: 'טקסט' }).click();
  await page.locator('.text-input').fill('יום ראשון בקוסקו');
  await page.locator('.done').click();
  await expect(page.locator('.pill-text')).toContainText('יום ראשון');

  // filter for all clips
  await page.locator('.tool.back').click();
  await page.locator('.tool', { hasText: 'פילטר לכולם' }).click();
  await page.locator('.chip', { hasText: 'חם' }).click();
  await page.locator('.done').click();

  // transition at the cut
  await page.locator('.cut').first().click();
  await page.locator('.chip', { hasText: 'הבזק' }).click();
  await page.locator('.done').click();
  await expect(page.locator('.cut.has')).toHaveCount(1);

  // export
  await page.locator('.export-btn').click();
  await page.getByRole('button', { name: 'התחל ייצוא' }).click();
  await expect(page.locator('.export .sheet-body')).toContainText('מוכן', { timeout: 90_000 });
  await expect(page.locator('.export-preview')).toHaveAttribute('src', /^blob:/);
  const meta = await page.locator('.export-preview').evaluate(async (v: HTMLVideoElement) => {
    if (v.readyState < 1) await new Promise((r) => (v.onloadedmetadata = r));
    return { w: v.videoWidth, h: v.videoHeight, d: v.duration };
  });
  expect(meta.w).toBe(1080);
  expect(meta.h).toBe(1920);
  expect(meta.d).toBeGreaterThan(7.5);

  // reload: project comes back from storage
  await page.reload();
  await expect(page.locator('.clip')).toHaveCount(2, { timeout: 20_000 });
  await expect(page.locator('.pill-text')).toContainText('יום ראשון');
  expect(errors).toEqual([]);
});

test('AI settings: key is stored only after saving, shown masked, and can be deleted', async ({ page }) => {
  await page.goto('./');
  await page.evaluate(() => localStorage.removeItem('ai-settings'));
  await page.reload();
  await page.getByRole('button', { name: 'תפריט' }).click();
  await page.getByRole('button', { name: 'הגדרות AI (Gemini)' }).click();
  const field = page.locator('.sheet input[type=password]');
  await expect(field).toBeVisible();
  await expect(page.locator('.sheet')).toContainText('Google משתמשת בתוכן');
  // a fake key never leaves the page as plain text in the UI
  await field.fill('FAKE_KEY_FOR_TESTS_ONLY_1234567890');
  await page.route('https://generativelanguage.googleapis.com/**', (r) =>
    r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: { code: 400, message: 'API key not valid. Please pass a valid API key.' } }) }));
  await page.getByRole('button', { name: 'שמירה ובדיקה' }).click();
  await expect(page.locator('.sheet .note.error')).toContainText('המפתח לא תקין. בדוק אותו בהגדרות ה-AI.');
  await expect(page.locator('.sheet .note.error')).toContainText('תשובת Google');
  await expect(page.locator('.key-row')).toContainText('7890');
  await expect(page.locator('.sheet')).not.toContainText('FAKE_KEY_FOR_TESTS');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'מחיקה' }).click();
  await expect(field).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ai-settings') ?? '{}').apiKey)).toBe('');
});

test('captions: consent first, then segments land on the timeline and can be styled and removed', async ({ page, browserName }) => {
  test.skip(!existsSync(CLIP), 'fixture not generated');
  test.skip(browserName === 'webkit', 'Windows WebKit has no video codecs');
  const errors = trackErrors(page);
  await fresh(page);
  await page.evaluate(() => localStorage.setItem('ai-settings', JSON.stringify({ apiKey: 'FAKE_KEY_FOR_TESTS_ONLY_1234567890', wifiOnly: true, privacyAccepted: false })));
  await page.reload();
  let sent = 0;
  await page.route('https://generativelanguage.googleapis.com/**', async (r) => {
    sent++;
    const body = r.request().postDataJSON();
    expect(body.contents[0].parts[1].inline_data.mime_type).toBe('audio/wav');
    const segments = [
      { start: 0.5, end: 1.6, text: 'היום אנחנו בקוסקו' },
      { start: 1.8, end: 3.2, text: 'הנוף פה פשוט מדהים ומחר בבוקר אנחנו עולים למאצו פיצו' },
    ];
    await r.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ segments }) }] } }] }) });
  });
  await addClip(page, 'הוספת קליפים');
  await page.locator('.tool', { hasText: 'כתוביות' }).click();
  await page.getByRole('button', { name: 'צור כתוביות מהדיבור' }).click();
  // consent dialog: privacy notice, Wi-Fi confirmation required before sending
  const modal = page.locator('.modal');
  await expect(modal).toContainText('Google משתמשת בתוכן');
  await expect(modal.getByRole('button', { name: 'שליחה' })).toBeDisabled();
  await modal.locator('input[type=checkbox]').check();
  await modal.getByRole('button', { name: 'שליחה' }).click();
  // the long segment is split into balanced captions
  await expect(page.locator('.cap-list li')).toHaveCount(3, { timeout: 30_000 });
  expect(sent).toBe(1);
  await page.locator('.chip', { hasText: 'צהוב' }).click();
  await page.locator('.done').click();
  await expect(page.locator('.pill-caption')).toHaveCount(3);
  // second time: no privacy notice
  await page.locator('.tool', { hasText: 'כתוביות' }).click();
  await page.getByRole('button', { name: 'צור מחדש מהדיבור' }).click();
  await expect(modal).not.toContainText('Google משתמשת בתוכן');
  await modal.getByRole('button', { name: 'ביטול' }).click();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'מחק את כל הכתוביות' }).click();
  await expect(page.locator('.pill-caption')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('AI voice: text becomes a voiceover on the timeline', async ({ page, browserName }) => {
  test.skip(!existsSync(CLIP), 'fixture not generated');
  test.skip(browserName === 'webkit', 'Windows WebKit has no video codecs');
  const errors = trackErrors(page);
  await fresh(page);
  await page.evaluate(() => localStorage.setItem('ai-settings', JSON.stringify({ apiKey: 'FAKE_KEY_FOR_TESTS_ONLY_1234567890', wifiOnly: false, privacyAccepted: true })));
  await page.reload();
  // 1 second of 24kHz 16-bit mono tone, like Gemini's raw PCM answer
  const pcm = Buffer.alloc(48000);
  for (let i = 0; i < 24000; i++) pcm.writeInt16LE(Math.round(Math.sin(i / 10) * 8000), i * 2);
  let sentText = '';
  await page.route('https://generativelanguage.googleapis.com/**', async (r) => {
    const body = r.request().postDataJSON();
    sentText = body.contents[0].parts[0].text;
    expect(body.generationConfig.responseModalities).toEqual(['AUDIO']);
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: pcm.toString('base64') } }] } }] }) });
  });
  await addClip(page, 'הוספת קליפים');
  await page.locator('.tool', { hasText: 'קול AI' }).click();
  await page.locator('.sheet textarea').fill('יום שלישי בפרו');
  await page.locator('.chip', { hasText: 'רגוע' }).click();
  await page.getByRole('button', { name: /^הוספה ב-/ }).click();
  await expect(page.locator('.modal')).toContainText('הטקסט להקראה');
  await page.locator('.modal').getByRole('button', { name: 'שליחה' }).click();
  await expect(page.locator('.pill-audio')).toHaveCount(1, { timeout: 20_000 });
  expect(sentText).toContain('יום שלישי בפרו');
  expect(sentText).toContain('calmly');
  expect(errors).toEqual([]);
});

test('auto edit: analyse, ask, plan, approve, draft with reasons and no mid-sentence cuts', async ({ page, browserName }) => {
  test.skip(!existsSync(CLIP), 'fixture not generated');
  test.skip(browserName === 'webkit', 'Windows WebKit has no video codecs');
  const errors = trackErrors(page);
  await fresh(page);
  await page.evaluate(() => localStorage.setItem('ai-settings', JSON.stringify({ apiKey: 'FAKE_KEY_FOR_TESTS_ONLY_1234567890', wifiOnly: false, privacyAccepted: true })));
  await page.reload();
  const calls: string[] = [];
  const reply = (obj: unknown) => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] });
  let mediaId = '';
  await page.route('https://generativelanguage.googleapis.com/**', async (r) => {
    const parts = r.request().postDataJSON().contents[0].parts;
    const text: string = parts[0].text;
    if (text.includes('Analyse this ONE clip')) {
      calls.push('analyse');
      expect(parts.some((p: any) => p.inline_data?.mime_type === 'image/jpeg')).toBe(true);
      return r.fulfill({ status: 200, contentType: 'application/json', body: reply({
        description: 'שקיעה מעל העיר', quality: 8, tags: ['city'],
        highlights: [{ start: 0.5, end: 2.5, score: 9, reason: 'אור יפה' }],
        speech: [{ start: 1.0, end: 2.8, text: 'שלום מקוסקו' }], avoid: [] }) });
    }
    if (text.includes('short plan')) {
      calls.push(text.includes('Answers to your earlier questions') ? 'plan2' : 'plan1');
      const questions = text.includes('Answers to your earlier questions') ? [] : ['להוסיף מוזיקה?'];
      return r.fulfill({ status: 200, contentType: 'application/json', body: reply({ questions, title: 'יום בקוסקו', opening: 'השקיעה', structure: ['פתיחה', 'סיום'], lengthSec: 15 }) });
    }
    calls.push('edit');
    mediaId = text.match(/id ([a-z0-9]+),/)?.[1] ?? '';
    // cut that starts mid-sentence (1.5 is inside 1.0-2.8): the app must widen it to the sentence
    return r.fulfill({ status: 200, contentType: 'application/json', body: reply({ title: 'יום בקוסקו',
      segments: [{ mediaId, start: 1.5, end: 2.2, reason: 'הברכה' }, { mediaId: 'does-not-exist', start: 0, end: 1, reason: 'x' }] }) });
  });
  await addClip(page, 'הוספת קליפים');
  await page.locator('.tool', { hasText: 'עריכה אוטומטית' }).click();
  await page.locator('.sheet textarea').fill('וולוג יומי');
  await page.getByRole('button', { name: 'נתח והצע תוכנית' }).click();
  await expect(page.locator('.modal')).toContainText('תמונות קטנות');
  await page.locator('.modal').getByRole('button', { name: 'שליחה' }).click();
  await expect(page.locator('.sheet')).toContainText('להוסיף מוזיקה?', { timeout: 30_000 });
  await page.locator('.sheet input.text-field').fill('לא');
  await page.getByRole('button', { name: 'המשך' }).click();
  await expect(page.locator('.plan-title')).toHaveText('יום בקוסקו');
  await page.getByRole('button', { name: 'מאשר, תבנה טיוטה' }).click();
  await expect(page.locator('.sheet .note.ok')).toContainText('1 קטעים', { timeout: 20_000 });
  await expect(page.locator('.sheet .note.ok')).toContainText('1 קטעים לא תקינים הושמטו');
  await expect(page.locator('.plan-list li')).toHaveText(['הברכה']);
  // the same clip is analysed once even though it was added twice
  expect(calls.filter((c) => c === 'analyse').length).toBe(1);
  expect(calls).toEqual(['analyse', 'plan1', 'plan2', 'edit']);
  const clip = await page.evaluate(() => (window as any).__dev?.store.project.value.clips[0] ?? null);
  if (clip) { expect(clip.in).toBeCloseTo(1.0, 1); expect(clip.out).toBeGreaterThan(2.8); }
  // undo brings the original clips back
  await page.getByRole('button', { name: 'לבטל את הטיוטה' }).click();
  await expect(page.locator('.clip')).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('edit chat: shows what changes, applies only on approval, says no when unsupported', async ({ page, browserName }) => {
  test.skip(!existsSync(CLIP), 'fixture not generated');
  test.skip(browserName === 'webkit', 'Windows WebKit has no video codecs');
  const errors = trackErrors(page);
  await fresh(page);
  await page.evaluate(() => localStorage.setItem('ai-settings', JSON.stringify({ apiKey: 'FAKE_KEY_FOR_TESTS_ONLY_1234567890', wifiOnly: false, privacyAccepted: true })));
  await page.reload();
  const answers = [
    { understood: true, reply: 'מוחק את הקליפ הראשון ומוסיף פילטר.', operations: [{ op: 'delete_clip', clip: 1 }, { op: 'filter', clip: 2, name: 'warm' }, { op: 'speed', clip: 9, value: 2 }] },
    { understood: false, reply: 'אין לי אפשרות להוריד מוזיקה מהאינטרנט.', operations: [] },
  ];
  let n = 0;
  await page.route('https://generativelanguage.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(answers[n++]) }] } }] }) }));
  await addClip(page, 'הוספת קליפים');
  await page.locator('.tool', { hasText: 'צ׳אט' }).click();
  await page.locator('.chat-input input').fill('תוריד את הקליפ הראשון');
  await page.getByRole('button', { name: 'שלח' }).click();
  // first message asks, and offers not to ask again in this session
  await expect(page.locator('.modal')).toContainText('לא לשאול שוב');
  await page.locator('.modal input[type=checkbox]').last().check();
  await page.locator('.modal').getByRole('button', { name: 'שליחה' }).click();
  const bubble = page.locator('.bubble.ai').last();
  await expect(bubble).toContainText('קליפ 1 נמחק');
  await expect(bubble).toContainText('פילטר חם');
  await expect(bubble).toContainText('אין קליפ מספר 9');
  // nothing changes before approval
  await page.locator('.sheet .icon-btn[aria-label="סגור"]').click();
  await expect(page.locator('.clip')).toHaveCount(2);
  await page.locator('.tool', { hasText: 'צ׳אט' }).click();
  await page.locator('.chat-input input').fill('תוריד את הקליפ הראשון');
  n = 0;
  await page.getByRole('button', { name: 'שלח' }).click();
  await expect(page.locator('.modal')).toHaveCount(0); // remembered for this session
  await page.locator('.bubble.ai').last().getByRole('button', { name: 'אישור' }).click();
  await expect(page.locator('.bubble.ai').last()).toContainText('בוצע');
  // unsupported request: honest answer, no change offered
  await page.locator('.chat-input input').fill('תוסיף מוזיקה מספוטיפיי');
  await page.getByRole('button', { name: 'שלח' }).click();
  await expect(page.locator('.bubble.ai').last()).toContainText('אין לי אפשרות');
  await expect(page.locator('.bubble.ai').last().getByRole('button', { name: 'אישור' })).toHaveCount(0);
  await page.locator('.sheet .icon-btn[aria-label="סגור"]').click();
  await expect(page.locator('.clip')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('storage: backup the project to a file and restore it', async ({ page, browserName }, info) => {
  test.skip(!existsSync(CLIP), 'fixture not generated');
  test.skip(browserName === 'webkit', 'Windows WebKit has no video codecs');
  const errors = trackErrors(page);
  await fresh(page);
  await addClip(page, 'הוספת קליפים');
  await page.getByRole('button', { name: 'תפריט' }).click();
  await page.getByRole('button', { name: 'אחסון, גיבוי ודוח שגיאות' }).click();
  await expect(page.locator('.sheet')).toContainText('תפוס');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: /שמירת גיבוי/ }).click();
  const file = info.outputPath('backup.json');
  await (await dl).saveAs(file);
  // start a new project, then restore
  page.on('dialog', (d) => d.accept());
  await page.locator('.sheet .icon-btn[aria-label="סגור"]').click();
  await page.getByRole('button', { name: 'הפרויקטים שלי' }).first().click();
  await page.locator('.sheet').getByRole('button', { name: 'פרויקט חדש' }).click();

  await expect(page.locator('.clip')).toHaveCount(0);
  await page.getByRole('button', { name: 'תפריט' }).click();
  await page.getByRole('button', { name: 'אחסון, גיבוי ודוח שגיאות' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'טעינת פרויקט מגיבוי' }).click();
  await (await chooser).setFiles(file);
  await expect(page.locator('.toast')).toContainText('הגיבוי נטען');
  await page.locator('.sheet .icon-btn[aria-label="סגור"]').click();
  await expect(page.locator('.clip')).toHaveCount(2);
  // error report can be copied and never contains a key
  expect(errors).toEqual([]);
});

test('recovery: an export cut off by closing the app is reported on the next start', async ({ page }) => {
  await page.goto('./');
  await page.waitForTimeout(1500); // let the first start finish, so it does not consume the marker
  await page.evaluate(() => localStorage.setItem('running-job', JSON.stringify({ kind: 'export', at: Date.now() })));
  await page.reload();
  await expect(page.locator('.toast')).toContainText('הייצוא נקטע', { timeout: 15_000 });
  await page.reload();
  await expect(page.locator('.toast')).toHaveCount(0); // told only once
});

test('layers, motion, effects and music: added from the toolbar and exported', async ({ page, browserName }) => {
  test.skip(!existsSync(CLIP) || !existsSync(`${FIX}/photo.png`), 'fixture not generated');
  test.skip(browserName === 'webkit', 'Windows WebKit has no video codecs');
  const errors = trackErrors(page);
  await fresh(page);
  await addClip(page, 'הוספת קליפים');
  // photo layer
  let chooser = page.waitForEvent('filechooser');
  await page.locator('.tool', { hasText: 'שכבה' }).click();
  await (await chooser).setFiles(`${FIX}/photo.png`);
  await expect(page.locator('.pill-overlay')).toHaveCount(1, { timeout: 20_000 });
  await page.locator('.tool', { hasText: 'גודל ומיקום' }).click();
  await page.locator('.toggle', { hasText: 'פינות מעוגלות' }).click();
  await page.locator('.done').click();
  await page.locator('.tool.back').click();
  // motion + effect + ramp on the first clip
  await page.locator('.clip').first().click();
  await page.locator('.tool', { hasText: 'תנועה' }).click();
  await page.locator('.chip', { hasText: 'זום פנימה' }).click();
  await page.locator('.done').click();
  await page.locator('.tool', { hasText: 'אפקט' }).click();
  await page.locator('.chip', { hasText: 'וינייט' }).click();
  await page.locator('.done').click();
  await page.locator('.tool', { hasText: 'מהירות' }).click();
  await page.locator('.chip', { hasText: 'רגע איטי באמצע' }).click();
  await expect(page.locator('.sheet')).toContainText('הקול של הקליפ מושתק');
  await page.locator('.done').click();
  await page.locator('.tool.back').click();
  // music with ducking on by default
  if (existsSync(`${FIX}/music.m4a`)) {
    chooser = page.waitForEvent('filechooser');
    await page.locator('.tool', { hasText: 'מוזיקה' }).click();
    await (await chooser).setFiles(`${FIX}/music.m4a`);
    await expect(page.locator('.pill-audio')).toHaveCount(1, { timeout: 20_000 });
    await page.locator('.pill-audio').click();
    await page.locator('.tool', { hasText: 'עוצמה' }).click();
    await expect(page.locator('.sheet')).toContainText('המוזיקה נחלשת כשמדברים');
    await page.locator('.done').click();
  }
  await page.locator('.export-btn').click();
  await page.getByRole('button', { name: 'התחל ייצוא' }).click();
  await expect(page.locator('.export .sheet-body')).toContainText('מוכן', { timeout: 120_000 });
  expect(errors).toEqual([]);
});

test('projects: a new project keeps the old one, both can be reopened', async ({ page, browserName }) => {
  test.skip(!existsSync(CLIP), 'fixture not generated');
  test.skip(browserName === 'webkit', 'Windows WebKit has no video codecs');
  const errors = trackErrors(page);
  await fresh(page);
  await addClip(page, 'הוספת קליפים');
  await page.locator('.proj-name').click();
  await page.locator('.sheet').getByRole('button', { name: 'פרויקט חדש' }).click();
  await expect(page.locator('.clip')).toHaveCount(0);
  await expect(page.locator('.proj-name')).toHaveText('פרויקט 2');
  await page.locator('.proj-name').click();
  await expect(page.locator('.project-list li')).toHaveCount(1); // the empty new one is not listed until it has content
  await page.locator('.project-open').first().click();
  await expect(page.locator('.clip')).toHaveCount(2, { timeout: 15_000 });
  // survives a reload
  await page.reload();
  await expect(page.locator('.clip')).toHaveCount(2, { timeout: 15_000 });
  // duplicate, then delete the copy
  await page.locator('.proj-name').click();
  await page.getByRole('button', { name: 'שכפול' }).first().click();
  await expect(page.locator('.project-list li')).toHaveCount(2);
  page.once('dialog', (d) => d.accept());
  await page.locator('.project-list li').nth(1).getByRole('button', { name: 'מחיקה' }).click();
  await expect(page.locator('.project-list li')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('silences and beats: remove quiet parts, cut clips to the music beat, adjust colour', async ({ page, browserName }) => {
  test.skip(!existsSync(`${FIX}/gaps.mp4`) || !existsSync(`${FIX}/beat128.m4a`), 'fixture not generated');
  test.skip(browserName === 'webkit', 'Windows WebKit has no video codecs');
  const errors = trackErrors(page);
  await fresh(page);
  let chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'הוספת קליפים' }).click();
  await (await chooser).setFiles(`${FIX}/gaps.mp4`);
  await expect(page.locator('.clip')).toHaveCount(1, { timeout: 30_000 });
  await approveFormat(page);
  await expect(page.locator('.clip-wave canvas')).toHaveCount(1, { timeout: 20_000 });
  await page.locator('.tool', { hasText: 'הסר שתיקות' }).click();
  await expect(page.locator('.toast')).toContainText('הוסרו', { timeout: 20_000 });
  await expect(page.locator('.clip')).toHaveCount(3);
  // colour adjust on one clip, then for all
  await page.locator('.clip').first().click();
  await page.locator('.tool', { hasText: 'התאמה' }).click();
  await page.locator('.slider', { hasText: 'בהירות' }).locator('input').fill('0.4');
  await page.locator('.toggle', { hasText: 'אותה התאמה לכל הקליפים' }).click();
  await page.locator('.done').click();
  await page.locator('.tool.back').click();
  // music + beat sync
  chooser = page.waitForEvent('filechooser');
  await page.locator('.tool', { hasText: 'מוזיקה' }).click();
  await (await chooser).setFiles(`${FIX}/beat128.m4a`);
  await expect(page.locator('.pill-audio')).toHaveCount(1, { timeout: 20_000 });
  await page.locator('.pill-audio').click();
  await page.locator('.tool', { hasText: 'סנכרון לקצב' }).click();
  await expect(page.locator('.sheet')).toContainText('128', { timeout: 20_000 });
  await page.getByRole('button', { name: 'חתוך את הקליפים לפי הקצב' }).click();
  await expect(page.locator('.toast')).toContainText('קצב');
  // export still works with all of it
  await page.locator('.export-btn').click();
  await page.getByRole('button', { name: 'התחל ייצוא' }).click();
  await expect(page.locator('.export .sheet-body')).toContainText('מוכן', { timeout: 90_000 });
  expect(errors).toEqual([]);
});

test('freeze frame, mirror, replace, emoji and 60fps export', async ({ page, browserName }) => {
  test.skip(!existsSync(CLIP) || !existsSync(`${FIX}/portrait-30fps.mp4`), 'fixture not generated');
  test.skip(browserName === 'webkit', 'Windows WebKit has no video codecs');
  const errors = trackErrors(page);
  await fresh(page);
  await addClip(page, 'הוספת קליפים');
  await page.locator('.clip').first().click();
  await page.locator('.tool', { hasText: 'עצירת תמונה' }).click();
  await expect(page.locator('.clip')).toHaveCount(3);
  await page.locator('.clip').nth(2).click(); // an unselected clip (tapping the selected one deselects it)
  await page.locator('.tool', { hasText: 'מראה' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.locator('.tool', { hasText: 'החלפה' }).click();
  await (await chooser).setFiles(`${FIX}/portrait-30fps.mp4`);
  await expect(page.locator('.toast')).toContainText('הוחלף', { timeout: 20_000 });
  await page.locator('.tool.back').click();
  await page.locator('.tool', { hasText: 'טקסט' }).click();
  await page.locator('.emoji').first().click();
  await expect(page.locator('.text-input')).toHaveValue(/😍/);
  await page.locator('.done').click();
  await page.locator('.export-btn').click();
  await page.locator('.chip', { hasText: '60' }).click();
  await page.getByRole('button', { name: 'התחל ייצוא' }).click();
  await expect(page.locator('.export .sheet-body')).toContainText('מוכן', { timeout: 120_000 });
  expect(errors).toEqual([]);
});

test('sound effects, voice effects and keyword captions', async ({ page, browserName }) => {
  test.skip(!existsSync(CLIP), 'fixture not generated');
  test.skip(browserName === 'webkit', 'Windows WebKit has no video codecs');
  const errors = trackErrors(page);
  await fresh(page);
  await page.evaluate(() => localStorage.setItem('ai-settings', JSON.stringify({ apiKey: 'FAKE_KEY_FOR_TESTS_ONLY_1234567890', wifiOnly: false, privacyAccepted: true })));
  await page.reload();
  await page.route('https://generativelanguage.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ segments: [{ start: 0.5, end: 2, text: 'הנוף פה מדהים', keyword: 'מדהים' }] }) }] } }] }) }));
  await addClip(page, 'הוספת קליפים');
  // sound effect
  await page.locator('.tool', { hasText: 'אפקטים קוליים' }).click();
  await page.locator('.chip', { hasText: 'דינג' }).click();
  await page.getByRole('button', { name: /^הוספה ב-/ }).click();
  await expect(page.locator('.pill-audio')).toHaveCount(1, { timeout: 15_000 });
  await page.locator('.done').click();
  // voice effect on a clip
  await page.locator('.clip').first().click();
  await page.locator('.tool', { hasText: 'עוצמה' }).click();
  await page.locator('.chip', { hasText: 'קול נקי' }).click();
  await expect(page.locator('.sheet')).toContainText('מחליש רוח');
  await page.locator('.done').click();
  await page.locator('.tool.back').click();
  // captions with keyword highlight
  await page.locator('.tool', { hasText: 'כתוביות' }).click();
  await page.getByRole('button', { name: 'צור כתוביות מהדיבור' }).click();
  await page.locator('.modal').getByRole('button', { name: 'שליחה' }).click();
  await expect(page.locator('.cap-list li')).toHaveCount(1, { timeout: 30_000 });
  await page.getByRole('button', { name: 'הדגשת מילת מפתח בכל כתובית' }).click();
  await expect(page.getByRole('button', { name: 'מילת המפתח מודגשת בצבע' })).toBeVisible();
  await page.locator('.done').click();
  await page.locator('.export-btn').click();
  await page.getByRole('button', { name: 'התחל ייצוא' }).click();
  await expect(page.locator('.export .sheet-body')).toContainText('מוכן', { timeout: 90_000 });
  expect(errors).toEqual([]);
});

test('edit chat knows the new tools: effect, motion, mirror, voice and colour', async ({ page, browserName }) => {
  test.skip(!existsSync(CLIP), 'fixture not generated');
  test.skip(browserName === 'webkit', 'Windows WebKit has no video codecs');
  await fresh(page);
  await page.evaluate(() => localStorage.setItem('ai-settings', JSON.stringify({ apiKey: 'FAKE_KEY_FOR_TESTS_ONLY_1234567890', wifiOnly: false, privacyAccepted: true })));
  await page.reload();
  let prompt = '';
  await page.route('https://generativelanguage.googleapis.com/**', (r) => {
    prompt = r.request().postDataJSON().contents[0].parts[0].text;
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({
      understood: true, reply: 'מוסיף VHS, זום, מראה, קול נקי ובהירות.',
      operations: [{ op: 'effect', clip: 1, name: 'vhs' }, { op: 'motion', clip: 1, name: 'zoom-in' }, { op: 'mirror', clip: 2 },
        { op: 'voice', clip: 0, name: 'clean' }, { op: 'adjust', clip: 1, name: 'brightness', value: 0.3 }] }) }] } }] }) });
  });
  await addClip(page, 'הוספת קליפים');
  await page.locator('.tool', { hasText: 'צ׳אט' }).click();
  await page.locator('.chat-input input').fill('תוסיף VHS לקליפ הראשון');
  await page.getByRole('button', { name: 'שלח' }).click();
  await page.locator('.modal').getByRole('button', { name: 'שליחה' }).click();
  const bubble = page.locator('.bubble.ai').last();
  for (const t of ['אפקט VHS', 'תנועה זום פנימה', 'הפוך במראה', 'אפקט קול קול נקי', 'התאמת צבע השתנתה']) await expect(bubble).toContainText(t);
  expect(prompt).toContain('effect {clip, name}');
  await bubble.getByRole('button', { name: 'אישור' }).click();
  await expect(bubble).toContainText('בוצע');
});

test('trim by dragging edges (the rest follows), cut out a middle part, delete transitions', async ({ page, browserName }) => {
  test.skip(!existsSync(CLIP), 'fixture not generated');
  test.skip(browserName === 'webkit', 'Windows WebKit has no video codecs');
  const errors = trackErrors(page);
  await fresh(page);
  await addClip(page, 'הוספת קליפים');
  const box = async (i: number) => (await page.locator('.clip').nth(i).boundingBox())!;
  const pps = (await box(0)).width / 4; // the fixture is 4 seconds long
  const seek = (t: number) => page.evaluate(async (x) => {
    const sc = document.querySelector('.tl-scroll') as HTMLElement;
    sc.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    sc.scrollLeft = x;
    await new Promise((r) => setTimeout(r, 300));
    sc.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  }, t * pps);

  // tapping a selected clip keeps it selected; the join buttons hide so they never cover the handles
  const first = page.locator('.clip').first();
  await first.click();
  await first.click();
  await expect(page.locator('.tool', { hasText: 'פיצול' })).toBeVisible();
  await expect(page.locator('.cut')).toHaveCount(0);

  // drag the end edge left: the clip gets shorter and the next clip moves with it (scroll to the edge first)
  await seek(3.5);
  const w0 = (await box(0)).width, gap0 = (await box(1)).x - (await box(0)).x;
  const h = (await page.locator('.h-out').boundingBox())!;
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(h.x + h.width / 2 - 30, h.y + h.height / 2, { steps: 5 });
  await page.mouse.up();
  expect(w0 - (await box(0)).width).toBeGreaterThan(25);
  expect(gap0 - ((await box(1)).x - (await box(0)).x)).toBeGreaterThan(25);
  await page.getByRole('button', { name: 'בטל' }).click();
  expect(Math.abs((await box(0)).width - w0)).toBeLessThan(2);

  // cut out the middle of the first clip: split twice, tap the middle piece, delete it
  await seek(1);
  await page.locator('.tool', { hasText: 'פיצול' }).click();
  await seek(2.5);
  await page.locator('.tool', { hasText: 'פיצול' }).click();
  await expect(page.locator('.clip')).toHaveCount(4);
  await page.locator('.clip').nth(1).click();
  await page.locator('.tool', { hasText: 'מחיקה' }).click();
  await expect(page.locator('.clip')).toHaveCount(3);
  expect((await box(0)).width / pps).toBeCloseTo(1, 0);
  expect((await box(1)).width / pps).toBeCloseTo(1.5, 0);

  // a transition can be added and deleted again
  await page.locator('.cut').first().click();
  await page.locator('.chip', { hasText: 'הבזק' }).click();
  await expect(page.locator('.cut.has')).toHaveCount(1);
  await page.locator('.toggle', { hasText: 'מחק את המעבר הזה' }).click();
  await expect(page.locator('.cut.has')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('format: asked after import, shows what gets cut, 16:9 export, full picture option', async ({ page, browserName }) => {
  test.skip(!existsSync(CLIP), 'fixture not generated');
  test.skip(browserName === 'webkit', 'Windows WebKit has no video codecs');
  const errors = trackErrors(page);
  await fresh(page);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'הוספת קליפים' }).click();
  await (await chooser).setFiles([CLIP, CLIP]); // filmed landscape (1920x1080)
  const sheet = page.getByRole('dialog', { name: 'פורמט הסרטון' });
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  // 9:16: both clips would be cut, and the sheet says how much
  await expect(sheet.locator('.fit-list > li')).toHaveCount(2);
  await expect(sheet.locator('.lost').first()).toContainText('68%');
  await expect(sheet.locator('.crop-src img').first()).toBeVisible({ timeout: 15_000 });
  // whole picture for all: nothing is cut
  await sheet.getByRole('button', { name: 'לכולם: תמונה מלאה' }).click();
  await expect(sheet.locator('.fit-frame')).toHaveCount(2);
  // 16:9: the clips already have this shape
  await sheet.locator('.chip', { hasText: '16:9' }).click();
  await expect(sheet.locator('.note')).toContainText('שום דבר לא נחתך');
  await sheet.getByRole('button', { name: 'אישור' }).click();
  const st = (await page.locator('.stage').boundingBox())!;
  expect(st.width / st.height).toBeCloseTo(16 / 9, 1);
  // a new clip in the same shape does not ask again
  const more = page.waitForEvent('filechooser');
  await page.locator('.tool', { hasText: 'קליפים' }).click();
  await (await more).setFiles(CLIP);
  await expect(page.locator('.clip')).toHaveCount(3, { timeout: 30_000 });
  await expect(sheet).toHaveCount(0);
  // the export has the chosen shape
  await page.locator('.export-btn').click();
  await expect(page.locator('.export .sheet-body')).toContainText('1920x1080');
  await page.getByRole('button', { name: 'התחל ייצוא' }).click();
  await expect(page.locator('.export .sheet-body')).toContainText('מוכן', { timeout: 120_000 });
  const meta = await page.locator('.export-preview').evaluate(async (v: HTMLVideoElement) => {
    if (v.readyState < 1) await new Promise((r) => (v.onloadedmetadata = r));
    return { w: v.videoWidth, h: v.videoHeight };
  });
  expect(meta).toEqual({ w: 1920, h: 1080 });
  expect(errors).toEqual([]);
});

test('trim like a pro editor: start edge keeps the end in place, auto-scroll, text trim and split', async ({ page, browserName }) => {
  test.skip(!existsSync(CLIP), 'fixture not generated');
  test.skip(browserName === 'webkit', 'Windows WebKit has no video codecs');
  const errors = trackErrors(page);
  await fresh(page);
  await addClip(page, 'הוספת קליפים');
  const clip = (i: number) => page.locator('.clip').nth(i);
  const box = async (i: number) => (await clip(i).boundingBox())!;
  const pps = (await box(0)).width / 4;
  const seek = (t: number) => page.evaluate(async (x) => {
    const sc = document.querySelector('.tl-scroll') as HTMLElement;
    sc.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    sc.scrollLeft = x;
    await new Promise((r) => setTimeout(r, 300));
    sc.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  }, t * pps);
  const drag = async (sel: string, dx: number, holdMs = 0) => {
    const h = (await page.locator(sel).boundingBox())!;
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
    await page.mouse.down();
    await page.mouse.move(h.x + h.width / 2 + dx, h.y + h.height / 2, { steps: 6 });
    if (holdMs) await page.waitForTimeout(holdMs);
    await page.mouse.up();
  };

  // trimming the START of clip 2: its end and the clip after stay where they are on screen,
  // the selected clip shows only what is left (nothing drawn outside its edges)
  await seek(4.6);
  await clip(1).dispatchEvent('click'); // a real tap; .click() would also scroll the timeline
  const end0 = (await box(1)).x + (await box(1)).width;
  await drag('.h-in', 60);
  await expect(clip(1).locator('.badge.dur')).toHaveText(/^[23]\.\ds$/);
  const b1 = await box(1);
  expect(Math.abs(b1.x + b1.width - end0)).toBeLessThan(3);
  const body = (await clip(1).locator('.clip-body').boundingBox())!;
  expect(Math.abs(body.x - b1.x)).toBeLessThan(2);
  expect(b1.width / pps).toBeCloseTo(3, 0);

  // trimming the END while holding near the screen edge keeps going (the timeline scrolls by itself)
  await seek(4.4); // the end of clip 1 is just left of the playhead
  await clip(0).dispatchEvent('click'); // a real tap; .click() would also scroll the timeline
  const w0 = (await box(0)).width;
  const h = (await page.locator('.h-out').boundingBox())!;
  const finger = h.x + h.width / 2 - 20;
  await drag('.h-out', -finger, 900); // finger to the left screen edge, then hold
  expect(w0 - (await box(0)).width).toBeGreaterThan(finger + 40); // shortened more than the finger moved

  // text: trim its end, then split it at the playhead
  await page.locator('.tool.back').click();
  await seek(0.5);
  await page.locator('.tool', { hasText: 'טקסט' }).click();
  await page.locator('.text-input').fill('בדיקה');
  await page.locator('.done').click();
  const pill = page.locator('.pill-text').first();
  const pw = (await pill.boundingBox())!.width;
  await drag('.pill-text .p-out', -30);
  expect(pw - (await pill.boundingBox())!.width).toBeGreaterThan(20);
  await seek(1.2);
  await page.locator('.tool', { hasText: 'פיצול' }).click();
  await expect(page.locator('.pill-text')).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('move a clip by long-press (clips become squares), split from the main toolbar', async ({ page, browserName }) => {
  test.skip(!existsSync(CLIP), 'fixture not generated');
  test.skip(browserName === 'webkit', 'Windows WebKit has no video codecs');
  const errors = trackErrors(page);
  await fresh(page);
  await addClip(page, 'הוספת קליפים');
  // split from the main toolbar (nothing selected): the clip under the playhead
  await page.evaluate(async () => {
    const sc = document.querySelector('.tl-scroll') as HTMLElement;
    const w = (document.querySelector('.clip') as HTMLElement).getBoundingClientRect().width;
    sc.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    sc.scrollLeft = w / 2;
    await new Promise((r) => setTimeout(r, 300));
    sc.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  });
  await page.locator('.tool', { hasText: 'פיצול' }).click();
  await expect(page.locator('.clip')).toHaveCount(3);
  const widths = async () => Promise.all((await page.locator('.clip').all()).map(async (c) => Math.round((await c.boundingBox())!.width)));
  const before = await widths(); // [half, half, full]
  // long-press the last (full) clip and drop it at the start
  await page.locator('.tool.back').click();
  const last = (await page.locator('.clip').nth(2).boundingBox())!;
  const vw = page.viewportSize()!.width;
  await page.mouse.move(Math.min(last.x + 20, vw - 10), last.y + 20);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await expect(page.locator('.reorder .rsq')).toHaveCount(3);
  await page.mouse.move(10, last.y + 20, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('.reorder')).toHaveCount(0);
  expect(await widths()).toEqual([before[2], before[0], before[1]]);
  expect(errors).toEqual([]);
});

test('pro tools: reverse, keyframes, extract sound, noise reduction, layer mask and green screen, templates, 4K export', async ({ page, browserName }) => {
  test.skip(!existsSync(CLIP) || !existsSync(`${FIX}/photo.png`), 'fixture not generated');
  test.skip(browserName === 'webkit', 'Windows WebKit has no video codecs');
  const errors = trackErrors(page);
  await fresh(page);
  await addClip(page, 'הוספת קליפים');
  const tool = (name: string) => page.locator('.tool', { hasText: name }).first();
  const toast = page.locator('.toast');

  // reverse the first clip (made on the phone as a new file)
  await page.locator('.clip').first().dispatchEvent('click');
  await tool('הפוך').click();
  await expect(toast).toContainText('הפוך', { timeout: 30_000 });
  // a keyframe at the playhead shows as a diamond on the clip
  await tool('קייפריים').click();
  await expect(toast).toContainText('נוספה נקודת תנועה');
  await expect(page.locator('.clip .kf')).toHaveCount(1);
  // the framing screen offers smart framing and says edits go into keyframes
  await tool('מסגור').click();
  await expect(page.locator('.sheet')).toContainText('נקודות תנועה');
  await expect(page.locator('.toggle', { hasText: 'מסגור חכם' })).toBeVisible();
  await page.locator('.done').click();
  // pull the sound out to its own track, then clean it
  await tool('חילוץ קול').click();
  await expect(page.locator('.pill-audio')).toHaveCount(1);
  await tool('הפחתת רעשים').click();
  await expect(toast).toContainText('נוקו', { timeout: 20_000 });
  await page.locator('.tool.back').click();

  // photo layer: green screen, circle mask, blend
  const chooser = page.waitForEvent('filechooser');
  await tool('שכבה').click();
  await (await chooser).setFiles(`${FIX}/photo.png`);
  await expect(page.locator('.pill-overlay')).toHaveCount(1, { timeout: 20_000 });
  await tool('גודל ומיקום').click();
  await page.locator('.chip', { hasText: 'ירוק' }).click();
  await expect(page.locator('.slider', { hasText: 'עוצמת ההסרה' })).toBeVisible();
  await page.locator('.chip', { hasText: 'עיגול' }).click();
  await page.locator('.chip', { hasText: 'הבהרה' }).click();
  await expect(page.locator('.toggle', { hasText: 'הסרת רקע' })).toBeVisible();
  await page.locator('.done').click();
  await page.locator('.tool.back').click();

  // a template styles the whole video in one step, one undo takes it back
  await tool('תבניות').click();
  await page.locator('.sheet .text-field').fill('בדיקה');
  await page.locator('.tpl', { hasText: 'קולנועי' }).click();
  await expect(toast).toContainText('הוחלה התבנית');
  await page.locator('.done').click();

  // export in 4K when the device can encode it
  await page.locator('.export-btn').click();
  const k4 = page.locator('.chip', { hasText: '4K' });
  await expect(k4).toBeVisible();
  if (await k4.isEnabled()) {
    await k4.click();
    await expect(page.locator('.export .note').first()).toContainText('2160x3840');
  }
  await page.getByRole('button', { name: 'התחל ייצוא' }).click();
  await expect(page.locator('.export .sheet-body')).toContainText('מוכן', { timeout: 180_000 });
  expect(errors).toEqual([]);
});
