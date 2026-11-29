import { defineConfig } from 'vite';

// GitHub Pages serves the site at /video-editor/
export default defineConfig({
  base: '/video-editor/',
  build: { target: 'es2022' },
});
