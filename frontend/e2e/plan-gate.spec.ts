/**
 * plan-gate.spec.ts
 *
 * The menu locked the pages of a higher plan only on click: typing the address opened them.
 *
 * The API is stubbed, so no backend or test account is needed:
 *   npm run build && npm run test:session
 */

import { test, expect, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

const FLAGS = { audits: 'STARTER', aml: 'PROFESSIONAL', tasks: 'FREE' };

async function open(page: Page, path: string, plan: string, licence: unknown = null) {
  const asked: string[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'GET') asked.push(url.pathname);
    let body: unknown = [];
    if (url.pathname.endsWith('/legal/status')) body = { dpa: { required: false }, unreadNotices: 0 };
    else if (url.pathname.endsWith('/permissions/me')) body = { audits: 2, aml: 2 }; // the role allows both pages
    else if (url.pathname.endsWith('/feature-flags/public')) body = FLAGS;
    else if (url.pathname.endsWith('/licensing/my')) body = licence;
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
      id: 'u1', email: 'user@example.test', firstName: 'Test', lastName: 'User', role: 'ADMIN', organizationId: 'o1',
      organization: { id: 'o1', name: 'Test', slug: 'test', plan },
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

const locked = (page: Page, plan: string) => page.getByRole('heading', { name: `Plano ${plan} necessário` });

test('typing the address of a higher plan page does not open it', async ({ page }) => {
  test.slow();
  const asked = await open(page, '/soa', 'FREE');
  await expect(locked(page, 'Starter')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Exportar CSV' })).toHaveCount(0);
  expect(asked.filter((p) => /\/api\/v1\/soa(\/|$)/.test(p))).toEqual([]);
});

test('the page opens for a plan that includes it', async ({ page }) => {
  test.slow();
  const asked = await open(page, '/soa', 'STARTER');
  await expect.poll(() => asked.some((p) => /\/api\/v1\/soa(\/|$)/.test(p))).toBe(true);
  await expect(locked(page, 'Starter')).toHaveCount(0);
});

test('a paid add-on opens its page below the plan, and only with it', async ({ page }) => {
  test.slow();
  const licence = { modules: [], addons: [{ addonKey: 'identity_verification', enabled: true }] };
  const asked = await open(page, '/identity-verification', 'STARTER', licence);
  await expect.poll(() => asked.some((p) => p.includes('/identity-verification/'))).toBe(true);
  await expect(locked(page, 'Professional')).toHaveCount(0);
});

test('without the add-on the same page stays locked', async ({ page }) => {
  test.slow();
  await open(page, '/identity-verification', 'STARTER', { modules: [], addons: [] });
  await expect(locked(page, 'Professional')).toBeVisible();
});
