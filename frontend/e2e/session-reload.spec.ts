/**
 * session-reload.spec.ts
 *
 * A full page load of a dashboard route (reload or new tab) must keep a valid
 * persisted session, and must still send everyone else to /login.
 *
 * The API is stubbed, so no backend or test account is needed:
 *   npm run build && npm run test:session
 */

import { test, expect, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

const DAY_MS = 24 * 60 * 60 * 1000;

async function stubApi(page: Page, status = 200) {
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    await route.fulfill({
      status: request.method() === 'OPTIONS' ? 204 : status,
      headers: {
        'access-control-allow-origin': request.headers().origin ?? '*',
        'access-control-allow-credentials': 'true',
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE',
      },
      contentType: 'application/json',
      // Empty lists everywhere, except where the layout reads a nested object.
      body: request.url().includes('/legal/status')
        ? JSON.stringify({ dpa: { required: false }, unreadNotices: 0 })
        : '[]',
    });
  });
}

/** Writes what a previous login leaves behind; without `sameBrowser`, as if the browser had been closed since. */
async function storeSession(
  page: Page,
  { rememberMe, sameBrowser = true, storedDaysAgo = 0 }: { rememberMe: boolean; sameBrowser?: boolean; storedDaysAgo?: number },
) {
  await page.goto('/login');
  await page.evaluate(
    ({ state, sameBrowser }) => {
      localStorage.setItem('icomply-auth', JSON.stringify({ state, version: 0 }));
      if (sameBrowser) document.cookie = 'icomply-auth-session=1; path=/; SameSite=Lax';
    },
    {
      sameBrowser,
      state: {
        user: { id: 'u1', email: 'user@example.test', firstName: 'Test', lastName: 'User', role: 'ADMIN', organizationId: 'o1' },
        accessToken: 'test-access-token',
        refreshToken: 'test-refresh-token',
        isAuthenticated: true,
        rememberMe,
        rememberMeStoredAt: rememberMe ? Date.now() - storedDaysAgo * DAY_MS : null,
      },
    },
  );
}

/** Long enough for a client-side redirect, had there been one, to happen. */
async function expectToStayOn(page: Page, path: string) {
  await expect(page.locator('main')).toBeVisible();
  await page.waitForTimeout(1_000);
  expect(new URL(page.url()).pathname).toBe(path);
  expect(await page.evaluate(() => sessionStorage.getItem('redirectAfterLogin'))).toBeNull();
}

async function expectLogin(page: Page) {
  // the sign-in screen may carry the reason the person is back there (?reason=expired)
  await page.waitForURL(/\/login(\?.*)?$/);
  await expect(page.locator('input[type="password"]')).toBeVisible();
}

test.describe('Full page load with a persisted session', () => {
  for (const rememberMe of [true, false]) {
    test(`keeps the page open and survives a reload (remember me: ${rememberMe})`, async ({ page }) => {
      test.slow(); // three full page loads
      await stubApi(page);
      await storeSession(page, { rememberMe });

      await page.goto('/policies');
      await expectToStayOn(page, '/policies');

      await page.reload();
      await expectToStayOn(page, '/policies');
    });

    test(`opens in a new tab with the same session (remember me: ${rememberMe})`, async ({ context, page }) => {
      test.slow();
      await stubApi(page);
      await storeSession(page, { rememberMe });

      const tab = await context.newPage();
      await stubApi(tab);
      await tab.goto('/policies');
      await expectToStayOn(tab, '/policies');
    });
  }
});

test('signing out in one tab signs out the others', async ({ context, page }) => {
  test.slow();
  await stubApi(page);
  await storeSession(page, { rememberMe: false });
  await page.goto('/policies');
  const tab = await context.newPage();
  await stubApi(tab);
  await tab.goto('/policies');
  await expectToStayOn(tab, '/policies');

  await page.locator('header button', { hasText: 'Test' }).first().click();
  await page.getByRole('button', { name: /terminar sess|logout|sair/i }).click();

  await expectLogin(page);
  await expectLogin(tab);
});

test.describe('The dashboard guard still applies', () => {
  test('without a session goes to /login and remembers the page', async ({ page }) => {
    await stubApi(page);

    await page.goto('/policies');
    await expectLogin(page);
    expect(await page.evaluate(() => sessionStorage.getItem('redirectAfterLogin'))).toBe('/policies');
  });

  test('without "remember me", a reopened browser goes to /login', async ({ page }) => {
    await stubApi(page);
    await storeSession(page, { rememberMe: false, sameBrowser: false });

    await page.goto('/policies');
    await expectLogin(page);
  });

  test('a "remember me" session older than 30 days goes to /login', async ({ page }) => {
    await stubApi(page);
    await storeSession(page, { rememberMe: true, storedDaysAgo: 31 });

    await page.goto('/policies');
    await expectLogin(page);
  });

  test('a session the server rejects goes to /login', async ({ page }) => {
    await stubApi(page, 401);
    await storeSession(page, { rememberMe: true });

    await page.goto('/policies');
    await expectLogin(page);
  });
});
