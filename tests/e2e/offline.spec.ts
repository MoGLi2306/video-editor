import { test, expect } from '@playwright/test';

test('the app opens without internet after the first visit', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'service worker offline mode is checked in Chromium');
  await page.goto('./');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload(); // now controlled by the service worker
  await expect(page.locator('.export-btn')).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.export-btn')).toBeVisible();
  await expect(page.getByRole('button', { name: 'הוספת קליפים' })).toBeVisible();
  await context.setOffline(false);
});
