import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';

const FIX = 'test-results/fixtures';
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

async function addClip(page: Page, button: string) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: button }).first().click();
  await (await chooser).setFiles([CLIP, CLIP]);
  await expect(page.locator('.clip')).toHaveCount(2, { timeout: 30_000 });
}

test('empty editor: Hebrew RTL, add button, tools, fits the phone', async ({ page }) => {
  const errors = trackErrors(page);
  await fresh(page);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('button', { name: 'הוספת קליפים' })).toBeVisible();
  await expect(page.locator('.toolbar .tool')).toHaveCount(7);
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
  await expect(page.locator('.clip .badge')).toHaveCount(0);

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
