import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  timeout: 120_000,
  globalSetup: './tests/global-setup.ts',
  use: { baseURL: 'http://localhost:4173/video-editor/' },
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173/video-editor/',
    reuseExistingServer: true,
    timeout: 120_000,
  },
  projects: [
    { name: 'iphone-webkit', use: { ...devices['iPhone 15 Pro'] } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] } },
  ],
});
