import { defineConfig } from '@playwright/test';

// Runs the built scripts in Chromium against a fake game server (e2e/fake-game.ts).
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  workers: 1,
  reporter: 'list',
  use: {
    browserName: 'chromium',
    headless: true,
    locale: 'en-US',
    launchOptions: { args: ['--no-sandbox'] },
  },
});
