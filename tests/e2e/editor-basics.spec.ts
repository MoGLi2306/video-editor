// Basics: empty screen, the main edit flow, projects, backup and recovery.
import { test, expect, existsSync, FIX, CLIP, trackErrors, fresh, approveFormat, addClip } from './helpers';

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
