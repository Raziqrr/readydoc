import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';

const port = Number(process.env.PREVIEW_PORT ?? 4322);
const hasSystemChrome =
  existsSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe') ||
  existsSync('/usr/bin/google-chrome');

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 45_000,
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ['list'],
    ['json', { outputFile: 'artifacts/playwright-report.json' }],
  ],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    channel: !process.env.CI && hasSystemChrome ? 'chrome' : undefined,
    acceptDownloads: true,
    headless: true,
  },
  webServer: {
    command: `node scripts/lib/staticDistServer.mjs --port ${port} --headers`,
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 20_000,
  },
});
