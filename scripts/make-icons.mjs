// Renders the app icon and the iPhone splash screen from scripts/icon.svg (run: node scripts/make-icons.mjs).
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
const svg = readFileSync(new URL('./icon.svg', import.meta.url), 'utf8');
const b = await chromium.launch();
const p = await b.newPage();
async function shot(w, h, html, out) {
  await p.setViewportSize({ width: w, height: h });
  await p.setContent(`<html><body style="margin:0;background:#10182a">${html}</body></html>`);
  await p.screenshot({ path: out, clip: { x: 0, y: 0, width: w, height: h } });
}
for (const s of [180, 192, 512]) await shot(s, s, svg.replace('<svg ', `<svg width="${s}" height="${s}" `), `public/icons/icon-${s}.png`);
// maskable: icon inside the safe circle (80%)
await shot(512, 512, `<div style="width:512px;height:512px;display:grid;place-items:center">${svg.replace('<svg ', '<svg width="410" height="410" ')}</div>`, 'public/icons/maskable-512.png');
// iPhone 16 Pro splash (1206x2622 portrait)
await shot(1206, 2622, `<div style="width:1206px;height:2622px;display:grid;place-items:center;font:600 64px -apple-system,sans-serif;color:#f3efe6">
  <div style="display:grid;justify-items:center;gap:48px">${svg.replace('<svg ', '<svg width="420" height="420" style="border-radius:96px" ')}<div>עורך וידאו</div></div></div>`, 'public/icons/splash-1206x2622.png');
await b.close();
