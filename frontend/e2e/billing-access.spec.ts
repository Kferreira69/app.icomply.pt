/**
 * billing-access.spec.ts
 *
 * Billing is for whoever administers the licence: the others are not offered the screen, and typing its address says so.
 *
 * The API is stubbed, so no backend or test account is needed:
 *   npm run build && npm run test:session
 */

import { test, expect, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

async function open(page: Page, path: string, role: string, access: unknown = {}) {
  const asked: string[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'GET') asked.push(url.pathname);
    let body: unknown = [];
    if (url.pathname.endsWith('/legal/status')) body = { dpa: { required: false }, unreadNotices: 0 };
    else if (url.pathname.endsWith('/permissions/me') || url.pathname.endsWith('/feature-flags/public')) body = {};
    else if (url.pathname.endsWith('/licensing/my/access')) body = access;
    else if (url.pathname.endsWith('/licensing/my')) body = null;
    else if (url.pathname.endsWith('/search')) body = { hits: [] };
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
    user: {
      id: 'u1', email: 'user@example.test', firstName: 'Test', lastName: 'User', role, organizationId: 'o1',
      organization: { id: 'o1', name: 'Test', slug: 'test', plan: 'PROFESSIONAL' },
    },
    accessToken: 'test-access-token',
    refreshToken: 'test-refresh-token',
    isAuthenticated: true,
    rememberMe: false,
    rememberMeStoredAt: null,
  });
  await page.goto(path);
  return asked;
}

const notice = (page: Page) => page.getByRole('heading', { name: 'Faturação reservada à administração' });
const billingLinks = (page: Page) => page.locator('a[href="/settings/billing"]');
const userMenu = (page: Page) => page.getByRole('button', { name: /Test User/ });
const BILLING_DATA = /\/licensing\/my\/(events|payment|billing-preview)$/;
const OVERDUE = { reason: 'PAYMENT', enforced: false, level: 'FULL' };

for (const role of ['VIEWER', 'COMPLIANCE_MANAGER']) {
  test(`${role}: typing the billing address says it is for administrators`, async ({ page }) => {
    test.slow();
    const asked = await open(page, '/settings/billing', role, OVERDUE);
    await expect(notice(page)).toBeVisible();
    await expect(page).toHaveURL(/\/settings\/billing$/);
    await userMenu(page).click();
    await expect(page.locator('a[href="/settings/notifications"]')).toBeVisible();
    await expect(billingLinks(page)).toHaveCount(0); // user menu, settings tabs and payment warning
    await expect(page.getByText('Fale com o administrador da sua organização.')).toBeVisible();
    expect(asked.filter((p) => BILLING_DATA.test(p))).toEqual([]);
  });
}

test('the administrator keeps the links to billing', async ({ page }) => {
  test.slow();
  await open(page, '/help', 'ADMIN', OVERDUE);
  await expect(page.getByRole('link', { name: 'Ver faturação' })).toBeVisible();
  await userMenu(page).click();
  await expect(billingLinks(page)).toHaveCount(2); // payment warning and user menu
});

test('search only offers the billing screen to the administrator', async ({ page }) => {
  test.slow();
  await open(page, '/help', 'VIEWER');
  await expect(userMenu(page)).toBeVisible();
  await page.keyboard.press('Control+k');
  await page.keyboard.type('faturação e plano');
  await expect(page.getByText('Faturação e plano', { exact: true })).toHaveCount(0);
});

test('search offers it to the administrator', async ({ page }) => {
  test.slow();
  await open(page, '/help', 'ADMIN');
  await expect(userMenu(page)).toBeVisible();
  await page.keyboard.press('Control+k');
  await page.keyboard.type('faturação e plano');
  await expect(page.getByText('Faturação e plano', { exact: true }).first()).toBeVisible();
});
