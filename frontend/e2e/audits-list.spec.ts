/**
 * audits-list.spec.ts
 *
 * GET /audits answers with a plain array. The audits page and the dashboard used to read `data.data`
 * and showed zero audits although there were records.
 *
 * The API is stubbed, so no backend or test account is needed:
 *   npm run build && npm run test:session
 */

import { test, expect, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

/** A date `days` from today, as the API sends it. */
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10) + 'T00:00:00.000Z';

const AUDITS = [
  { id: 'a1', title: 'Audit planned', type: 'INTERNAL', status: 'PLANNED' },
  { id: 'a2', title: 'Audit running one', type: 'INTERNAL', status: 'IN_PROGRESS' },
  { id: 'a3', title: 'Audit running two', type: 'EXTERNAL', status: 'IN_PROGRESS' },
  { id: 'a4', title: 'Audit done', type: 'INTERNAL', status: 'COMPLETED' },
];

async function openSignedIn(page: Page, path: string, audits: object[] = AUDITS) {
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const status = url.searchParams.get('status');
    let body: unknown = [];
    if (url.pathname.endsWith('/legal/status')) body = { dpa: { required: false }, unreadNotices: 0 };
    else if (url.pathname.endsWith('/permissions/me')) body = { audits: 2 };
    else if (url.pathname.endsWith('/api/v1/audits')) body = audits.filter((a: any) => !status || a.status === status);
    await route.fulfill({
      status: request.method() === 'OPTIONS' ? 204 : 200,
      headers: {
        'access-control-allow-origin': request.headers().origin ?? '*',
        'access-control-allow-credentials': 'true',
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE',
      },
      contentType: 'application/json',
      body: JSON.stringify(body),
    });
  });

  await page.goto('/login');
  await page.evaluate((state) => {
    localStorage.setItem('icomply-auth', JSON.stringify({ state, version: 0 }));
    document.cookie = 'icomply-auth-session=1; path=/; SameSite=Lax';
  }, {
    user: { id: 'u1', email: 'user@example.test', firstName: 'Test', lastName: 'User', role: 'ADMIN', organizationId: 'o1' },
    accessToken: 'test-access-token',
    refreshToken: 'test-refresh-token',
    isAuthenticated: true,
    rememberMe: false,
    rememberMeStoredAt: null,
  });
  await page.goto(path);
}

test('the audits page lists, counts and filters the audits', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/audits');

  const rows = page.locator('main tbody tr');
  await expect(rows).toHaveCount(AUDITS.length);

  // Summary cards: planned, in progress, completed
  const counters = page.locator('main p.text-2xl');
  await expect(counters).toHaveText(['1', '2', '1']);

  await page.locator('main select').selectOption('IN_PROGRESS');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('Audit running one');
  await expect(counters).toHaveText(['0', '2', '0']);

  await page.locator('main select').selectOption('');
  await expect(rows).toHaveCount(AUDITS.length);
});

test('"upcoming" leaves out finished, cancelled and past audits, nearest first', async ({ page }) => {
  test.slow();
  const audit = (title: string, status: string, start: number, end?: number) => ({
    id: title, title, type: 'INTERNAL', status, startDate: inDays(start), endDate: end === undefined ? null : inDays(end),
  });
  await openSignedIn(page, '/audits', [
    audit('Starts in a month', 'PLANNED', 30),
    audit('Running now', 'IN_PROGRESS', -10, 0),
    audit('Starts next week', 'PLANNED', 7),
    audit('Completed one', 'COMPLETED', 5),
    audit('Cancelled one', 'CANCELLED', 5),
    audit('Already over', 'PLANNED', -40, -20),
    audit('Too far ahead', 'PLANNED', 120),
  ]);
  await expect(page.locator('main tbody tr')).toHaveCount(7);

  const upcoming = page.locator('main div.p-5', { has: page.locator('h3') }).locator('p.text-sm');
  await expect(upcoming).toHaveText(['Running now', 'Starts next week', 'Starts in a month']);
});

