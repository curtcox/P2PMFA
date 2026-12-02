import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: 'http://localhost:8710', trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    // Playwright's macOS WebKit build crashes the page when a CryptoKey is stored in IndexedDB
    // (real Safari does not; see docs/spikes/web-key-storage.md). Run it on Linux (CI) or with WEBKIT=1.
    ...(process.platform !== 'darwin' || process.env.WEBKIT ? [{ name: 'webkit', use: { ...devices['iPhone 13'] } }] : []),
  ],
  webServer: { command: 'node scripts/serve.mjs 8710 8711', url: 'http://localhost:8710/', reuseExistingServer: !process.env.CI },
});
