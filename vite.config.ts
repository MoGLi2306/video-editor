import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// GitHub Pages serves the site at /video-editor/
export default defineConfig({
  base: '/video-editor/',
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
