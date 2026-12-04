// Shared helpers for the editor tests (one spec file per area of the app).
import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
export { test, expect, existsSync };

export const FIX = 'tests/fixtures';
export const CLIP = `${FIX}/h264-aac.mp4`;

export function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

export async function fresh(page: Page) {
  await page.goto('./');
  await page.evaluate(async () => {
    indexedDB.deleteDatabase('keyval-store');
    try { const r = await navigator.storage.getDirectory(); await r.removeEntry('media', { recursive: true }); } catch { /* none */ }
  });
  await page.reload();
}

/** The format sheet opens after the first import: keep 9:16 and approve. */
export async function approveFormat(page: Page) {
  const sheet = page.getByRole('dialog', { name: 'פורמט הסרטון' });
  await expect(sheet).toBeVisible({ timeout: 10_000 });
  await sheet.getByRole('button', { name: 'אישור' }).click();
  await expect(sheet).toHaveCount(0);
}

export async function addClip(page: Page, button: string) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: button }).first().click();
  await (await chooser).setFiles([CLIP, CLIP]);
  await expect(page.locator('.clip')).toHaveCount(2, { timeout: 30_000 });
  await approveFormat(page);
}
