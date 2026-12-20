import { defineConfig } from '@playwright/test';

/**
 * End-to-end tests against the web build (`npm run build:web` → dist/), driven through the demo house.
 * Runs every spec at phone, upright tablet and wall (landscape tablet) sizes.
 * Locally, set CHROME_PATH to use an installed Chrome instead of `npx playwright install chromium`.
 */
const executablePath = process.env.CHROME_PATH || undefined;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:8099',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { executablePath },
  },
  projects: [
    { name: 'phone', use: { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
    { name: 'tablet', use: { viewport: { width: 800, height: 1280 }, hasTouch: true } },
    { name: 'wall', use: { viewport: { width: 1280, height: 800 }, hasTouch: true } },
  ],
  webServer: {
    command: 'node e2e/serve.mjs dist',
    url: 'http://127.0.0.1:8099',
    reuseExistingServer: !process.env.CI,
  },
});
