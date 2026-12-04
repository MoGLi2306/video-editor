// Editing tools: layers, effects, music, silences and beats, freeze, sound effects, pro tools, 4K.
import { test, expect, existsSync, FIX, CLIP, trackErrors, fresh, approveFormat, addClip } from './helpers';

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
