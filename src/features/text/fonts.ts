// Built-in fonts are bundled (OFL). Your own fonts are kept on the device in IndexedDB.
import { signal } from '@preact/signals';
import { get, set } from 'idb-keyval';
import '@fontsource-variable/heebo/wght.css';
import '@fontsource-variable/assistant/wght.css';
import '@fontsource/secular-one/400.css';
import '@fontsource/suez-one/400.css';
import '@fontsource/karantina/700.css';
// more free (OFL) fonts: TikTok-style display faces with Hebrew, and English display faces
import '@fontsource/rubik-bubbles/400.css';
import '@fontsource/rubik-glitch/400.css';
import '@fontsource/rubik-wet-paint/400.css';
import '@fontsource/rubik-spray-paint/400.css';
import '@fontsource/amatic-sc/700.css';
import '@fontsource/varela-round/400.css';
import '@fontsource-variable/frank-ruhl-libre/wght.css';
import '@fontsource/bellefair/400.css';
import '@fontsource-variable/playpen-sans-hebrew/wght.css';
import '@fontsource/bebas-neue/400.css';
import '@fontsource/anton/400.css';
import '@fontsource-variable/montserrat/wght.css';
import '@fontsource/pacifico/400.css';
import '@fontsource/permanent-marker/400.css';
import '@fontsource/bangers/400.css';

const KEY = 'fonts:custom';
export const customFonts = signal<{ family: string; label: string }[]>([]);

async function register(name: string, data: ArrayBuffer) {
  const face = new FontFace(name, data);
  await face.load();
  document.fonts.add(face);
}

export async function loadCustomFonts() {
  try {
    const list = (await get<{ name: string; data: ArrayBuffer }[]>(KEY)) ?? [];
    for (const f of list) await register(f.name, f.data);
    customFonts.value = list.map((f) => ({ family: f.name, label: f.name }));
  } catch (e) { console.warn('custom fonts', e); }
}

export function addCustomFont(): Promise<boolean> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.ttf,.otf,.woff,.woff2,font/*';
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return resolve(false);
      const name = f.name.replace(/\.[^.]+$/, '');
      try {
        const data = await f.arrayBuffer();
        await register(name, data);
        const list = (await get<{ name: string; data: ArrayBuffer }[]>(KEY)) ?? [];
        list.push({ name, data });
        await set(KEY, list);
        customFonts.value = [...customFonts.value, { family: name, label: name }];
        resolve(true);
      } catch {
        resolve(false);
      }
    };
    input.click();
  });
}

/** Waits until a font family is ready to draw on a canvas. */
export async function ensureFont(family: string, bold: boolean, text = "") {
  try { await document.fonts.load(`${bold ? 700 : 400} 40px "${family}"`, `אבג abc ${text}`); } catch { /* ignore */ }
}
