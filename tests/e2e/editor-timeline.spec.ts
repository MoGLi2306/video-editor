// Timeline: trimming, cutting out, format, pro trimming, moving clips.
import { test, expect, existsSync, FIX, CLIP, trackErrors, fresh, approveFormat, addClip } from './helpers';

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
