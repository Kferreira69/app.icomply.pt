import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // one at a time: the backend limits requests per IP
  workers: 1,
  // a browser page can take several seconds to open on a busy machine
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: 'html',
  globalSetup: './e2e/global-setup',
  use: {
    baseURL: process.env.BASE_URL || 'http://localhost:3000',
    trace: 'on-first-retry',
    // Suppress console error assertions globally — individual tests opt-in
    ignoreHTTPSErrors: true,
  },
  projects: [
    {
      // Default project: authenticated, storageState from global-setup
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        storageState: 'e2e/.auth/user.json',
      },
      testIgnore: [/auth\.spec\.ts/, /global-setup\.ts/],
    },
    {
      // Auth tests run without any storageState
      name: 'unauthenticated',
      use: {
        ...devices['Desktop Chrome'],
        storageState: { cookies: [], origins: [] },
      },
      testMatch: /auth\.spec\.ts/,
    },
  ],
});
