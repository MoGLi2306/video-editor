import { defineConfig, type Plugin } from 'vite';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

/**
 * Emits sw.js: the app works offline after the first visit.
 * Small files are stored at install; big ones (the ~28MB speech engine) are stored the first time they are used.
 */
function serviceWorker(): Plugin {
  return {
    name: 'offline-service-worker',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = Object.values(bundle).map((f) => f.fileName);
      const size = (f: (typeof bundle)[string]) => (f.type === 'chunk' ? f.code.length : typeof f.source === 'string' ? f.source.length : f.source.byteLength);
      const precache = Object.values(bundle).filter((f) => size(f) < 3_000_000 && !f.fileName.endsWith('.map')).map((f) => f.fileName);
      const publicFiles = ['manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png'];
      const version = createHash('sha1').update(files.sort().join('|')).digest('hex').slice(0, 10);
      const template = readFileSync(resolve(import.meta.dirname, 'src/sw-template.js'), 'utf8');
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template.replace('__VERSION__', version).replace('__PRECACHE__', JSON.stringify(['./', ...precache, ...publicFiles])),
      });
    },
  };
}

// GitHub Pages serves the site at /video-editor/
export default defineConfig({
  base: '/video-editor/',
  plugins: [serviceWorker()],
  build: {
    target: 'es2022',
    rolldownOptions: {
      input: {
        editor: resolve(import.meta.dirname, 'index.html'),
        diagnostics: resolve(import.meta.dirname, 'diagnostics.html'),
      },
    },
  },
});
