import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';

const FIX = 'test-results/fixtures';

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

async function waitForDevice(page: Page): Promise<void> {
  await expect(page.locator('#device-chip')).not.toHaveText('בודק את הטלפון…', { timeout: 20_000 });
}

async function pickClip(page: Page, name: string, source: 'photos' | 'files' = 'files'): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await page.click(`.choice[data-source="${source}"]`);
  await (await chooser).setFiles(`${FIX}/${name}`);
}

const main = (page: Page) => page.locator('#btn-main');

test('opens on step 1 in Hebrew RTL, fits a phone screen', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('./diagnostics.html');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('#step-dots li.current')).toHaveText('קליפ');
  await expect(page.locator('[data-screen="1"] h1')).toBeVisible();
  await waitForDevice(page);
  await expect(main(page)).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  // The main action stays inside the bottom third of the screen (thumb reach)
  const box = await main(page).boundingBox();
  const vh = page.viewportSize()!.height;
  expect(box!.y).toBeGreaterThan(vh * 0.66);
  expect(errors).toEqual([]);
});

test('a browser without video support gets a clear blocker', async ({ page }) => {
  await page.goto('./diagnostics.html');
  await waitForDevice(page);
  const hasCodecs = await page.evaluate(async () => {
    if (!('VideoEncoder' in window)) return false;
    const r = await VideoEncoder.isConfigSupported({ codec: 'avc1.640028', width: 1080, height: 1920, bitrate: 1e7, framerate: 30 });
    return !!r.supported && 'AudioEncoder' in window;
  });
  test.skip(hasCodecs, 'this browser supports video, blocker not expected');
  await expect(page.locator('#blocker')).toBeVisible();
  await expect(page.locator('.choice').first()).toBeDisabled();
  await expect(main(page)).toBeDisabled();
});

test('full flow: pick, export, save, summary, report', async ({ page, browserName }) => {
  test.skip(!existsSync(`${FIX}/h264-aac.mp4`), 'fixture not generated');
  const errors = trackErrors(page);
  await page.goto('./diagnostics.html');
  await waitForDevice(page);
  test.skip(await page.locator('#blocker').isVisible(), `no video codecs in ${browserName}`);

  await pickClip(page, 'h264-aac.mp4');
  await expect(main(page)).toHaveText('המשך לבדיקה', { timeout: 30_000 });
  await expect(page.locator('#clip-facts')).toContainText('1080p');
  await expect(page.locator('#clip-verdict')).toContainText('קצר מדקה');
  await main(page).click();

  await expect(page.locator('#step-dots li.current')).toHaveText('בדיקה');
  await expect(main(page)).toHaveText('התחל ייצוא');
  await main(page).click();
  await expect(main(page)).toHaveText('המשך לשמירה', { timeout: 90_000 });
  await expect(page.locator('#run-result')).toContainText('הייצוא הצליח');
  await main(page).click();

  await expect(page.locator('#step-dots li.current')).toHaveText('שמירה');
  await expect(page.locator('#preview')).toHaveAttribute('src', /^blob:/);
  await page.click('.question[data-q="gallery"] button[data-answer="yes"]');
  await page.click('.question[data-q="color"] button[data-answer="yes"]');
  await expect(main(page)).toHaveText('המשך לסיכום');
  await main(page).click();

  await expect(page.locator('#step-dots li.current')).toHaveText('סיכום');
  // The fixture is H.264, not camera HEVC, so "reading the clip" is flagged and the verdict is "almost ready".
  await expect(page.locator('#t4')).toHaveText('כמעט הכל מוכן');
  await expect(page.locator('#summary-list li')).toHaveCount(6);
  await expect(page.locator('#summary-list li', { hasText: 'ייצוא ל-TikTok' }).locator('svg')).toHaveClass('is-ok');
  await expect(page.locator('#summary-list li', { hasText: 'שמירה בגלריה' }).locator('svg')).toHaveClass('is-ok');
  await main(page).click();
  const report = await page.inputValue('#report-text');
  expect(report).toContain('stage 0 report');
  expect(report).toContain('[PASS] export-verify');
  expect(report).toContain('importSource: files');
  expect(errors).toEqual([]);
});

test('a clip the browser cannot read is explained, not crashed on', async ({ page }) => {
  test.skip(!existsSync(`${FIX}/hevc-10bit.mp4`), 'fixture not generated');
  await page.goto('./diagnostics.html');
  await waitForDevice(page);
  test.skip(await page.locator('#blocker').isVisible(), 'no video codecs in this browser');
  const canHevc = await page.evaluate(async () =>
    (await VideoDecoder.isConfigSupported({ codec: 'hvc1.2.4.L120.90', codedWidth: 1920, codedHeight: 1080 })).supported);
  test.skip(!!canHevc, 'this browser decodes HEVC');
  await pickClip(page, 'hevc-10bit.mp4', 'photos');
  await expect(main(page)).toHaveText('בחר קליפ אחר', { timeout: 30_000 });
  await expect(page.locator('#clip-verdict')).toContainText('לא מצליח לקרוא');
});
