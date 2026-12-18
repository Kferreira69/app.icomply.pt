import { defineConfig, devices } from '@playwright/test';

// Tests with a stubbed API: no backend, no global login. Needs `npm run build` first
// (or set BASE_URL to a server that is already running).
const baseURL = process.env.BASE_URL || 'http://localhost:3000';

export default defineConfig({
  testDir: './e2e',
  testMatch: /(nav-menu|session-reload|audits-list|intake-options|plan-gate|notifications-list|excel-import|audits-actions|audits-defects|auditor-portal-actions|two-factor|dashboard|settings-menu|billing-access|session-cache|channel-team-changes|screen-fixes|nis2-law|dashboard-roles|nav-roles|access-errors|dsar-public)\.spec\.ts/,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  workers: 1,
  timeout: 60_000, // the first browser launch can be slow
  use: { baseURL },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: process.env.BASE_URL
    ? undefined
    : { command: 'npm run start', url: `${baseURL}/login`, reuseExistingServer: true },
});
