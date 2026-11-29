import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';

const FIX = 'test-results/fixtures';

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

test('page loads in Hebrew RTL and device checks finish', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { name: 'בדיקת היתכנות' })).toBeVisible();
  await expect(page.locator('#env-rows li[data-id="share-files"]')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('#env-rows .status', { hasText: 'רץ...' })).toHaveCount(0);
  // No horizontal scroll on a phone-width screen
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('report button builds a report without secrets', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('#env-rows li[data-id="share-files"]')).toBeVisible({ timeout: 20_000 });
  await page.fill('#ios-manual', '26.1');
  await page.click('#btn-report');
  const text = await page.inputValue('#report-text');
  expect(text).toContain('stage 0 report');
  expect(text).toContain('iosManual: 26.1');
  expect(text).toContain('h264-encode');
  expect(text.toLowerCase()).not.toContain('key');
});

for (const name of ['h264-aac.mp4', 'hevc-10bit.mp4', 'vp9-opus.webm']) {
  test(`probe and export flow with ${name}`, async ({ page }) => {
    test.skip(!existsSync(`${FIX}/${name}`), 'fixture not generated');
    const errors = trackErrors(page);
    await page.goto('./');
    await page.check('input[value="files"]');
    await page.setInputFiles('#file-input', `${FIX}/${name}`);
    const probeRow = page.locator('#file-rows li[data-id="probe"] .status');
    await expect(probeRow).not.toHaveText('רץ...', { timeout: 30_000 });
    const probeOk = (await probeRow.textContent()) === 'עבר';
    test.info().annotations.push({ type: 'probe', description: String(await page.locator('#file-rows').innerText()) });
    if (!probeOk) return; // a clear failure row is an acceptable outcome in a desktop browser

    // Short clip warning must appear (fixtures are 4s)
    await expect(page.locator('#file-rows li[data-id="duration-note"]')).toBeVisible();

    await page.click('#btn-export');
    const exportRow = page.locator('#test-rows li[data-id="export"] .status');
    await expect(exportRow).not.toHaveText('רץ...', { timeout: 90_000 });
    const result = await page.locator('#test-rows').innerText();
    test.info().annotations.push({ type: 'export', description: result });
    if ((await exportRow.textContent()) === 'עבר') {
      await expect(page.locator('#test-rows li[data-id="export-verify"] .status')).toHaveText('עבר');
      await expect(page.locator('#save-section')).toBeVisible();
    }
    // Buttons are usable again after the run
    await expect(page.locator('#btn-export')).toBeEnabled();
    expect(errors).toEqual([]);
  });
}
