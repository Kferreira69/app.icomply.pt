/**
 * two-factor.spec.ts
 *
 * Turning 2FA on and off on the security screen, and signing in with it. A refused code shows the
 * reason the server gives and leaves the person where they were.
 *
 * The API is stubbed, so no backend or test account is needed:
 *   npm run build && npm run test:session
 */

import { test, expect, type Page, type Route } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

const USED = 'This 2FA code has already been used. Wait for the next one.';
const user = { id: 'u1', email: 'user@example.test', firstName: 'Test', lastName: 'User', role: 'ADMIN', organizationId: 'o1' };
// 1x1 transparent GIF: what the QR code image shows does not matter here.
const qrCodeUrl = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';

async function reply(route: Route, status: number, body: unknown) {
  const request = route.request();
  await route.fulfill({
    status: request.method() === 'OPTIONS' ? 204 : status,
    headers: {
      'access-control-allow-origin': request.headers().origin ?? '*',
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers': 'authorization, content-type, accept-language',
      'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE',
    },
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

/** A server that takes each code once: "111111" and "222222" are right, anything else is wrong. */
async function stubApi(page: Page, account = { enabled: false }) {
  const used = new Set<string>();
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    if (request.method() === 'OPTIONS') return reply(route, 204, {});

    const accept = (code: string) => {
      if (!['111111', '222222'].includes(code)) return 'Invalid 2FA code';
      if (used.has(code)) return USED;
      used.add(code);
      return null;
    };

    if (path === '/auth/login') {
      const { totpCode } = request.postDataJSON();
      if (!totpCode) return reply(route, 200, { mfaRequired: true });
      const refusal = accept(totpCode);
      if (refusal) return reply(route, 401, { message: refusal });
      return reply(route, 200, { accessToken: 'test-access-token', refreshToken: 'test-refresh-token', user });
    }
    if (path === '/auth/refresh') return reply(route, 200, { accessToken: 'test-access-token' });
    if (path === '/auth/2fa/status') return reply(route, 200, { enabled: account.enabled });
    if (path === '/auth/2fa/setup') return reply(route, 201, { secret: 'JBSWY3DPEHPK3PXP', qrCodeUrl });
    if (path === '/auth/2fa/verify' || path === '/auth/2fa/disable') {
      const refusal = accept(request.postDataJSON().token);
      if (refusal) return reply(route, 401, { message: refusal });
      account.enabled = path.endsWith('verify');
      return reply(route, 201, {});
    }
    if (path === '/legal/status') return reply(route, 200, { dpa: { required: false }, unreadNotices: 0 });
    if (path === '/permissions/me') return reply(route, 200, {});
    return reply(route, 200, []);
  });
}

// The interface language of the test browser may vary: find things by structure, not by text.
const code = (page: Page) => page.locator('main input[inputmode="numeric"], main input[autocomplete="one-time-code"]');

test('the security screen turns 2FA on and off, and says why a code was refused', async ({ page }) => {
  test.slow();
  await stubApi(page);
  await page.goto('/login');
  await page.evaluate((state) => {
    localStorage.setItem('icomply-auth', JSON.stringify({ state, version: 0 }));
    document.cookie = 'icomply-auth-session=1; path=/; SameSite=Lax';
  }, {
    user, accessToken: 'test-access-token', refreshToken: 'test-refresh-token',
    isAuthenticated: true, rememberMe: false, rememberMeStoredAt: null,
  });
  await page.goto('/settings/security');

  // On: setup, then the code of the app.
  await page.locator('main button:has(svg.lucide-shield)').click();
  await code(page).fill('111111');
  await page.locator('main button:has(svg.lucide-shield-check)').click();
  const turnOff = page.locator('main button:has(svg.lucide-shield-off)');
  await expect(turnOff).toBeVisible();

  // Off with the code just used: refused, with the reason, and still on the same step.
  await turnOff.click();
  await code(page).fill('111111');
  await page.locator('main button.bg-red-600').click();
  await expect(page.getByText(USED)).toBeVisible();
  await expect(code(page)).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/settings/security');

  // Off with the next one.
  await code(page).fill('222222');
  await page.locator('main button.bg-red-600').click();
  await expect(page.locator('main button:has(svg.lucide-shield)')).toBeVisible();
  await expect(page.getByText(USED)).toBeHidden();
});

test('signing in asks for the code, and shows why one was refused', async ({ page }) => {
  test.slow();
  await stubApi(page, { enabled: true });
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(user.email);
  await page.locator('input[type="password"]').fill('example-password');
  await page.locator('button[type="submit"]').click();

  await page.locator('#totpCode').fill('999999');
  await page.locator('button[type="submit"]').click();
  await expect(page.getByText('Invalid 2FA code')).toBeVisible();

  await page.locator('#totpCode').fill('111111');
  await page.locator('button[type="submit"]').click();
  await page.waitForURL('**/dashboard');
});
