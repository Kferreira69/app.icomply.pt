/**
 * session-cache.spec.ts
 *
 * The query cache follows the session: after signing out and in again in the same
 * tab, the screens show the data of the current session.
 *
 * The API is stubbed, so no backend or test account is needed:
 *   npm run build && npm run test:session
 */

import { test, expect, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

const ACCOUNTS = {
  'ana@alpha.example.test': { id: 'u-alpha', firstName: 'Ana', organizationId: 'org-alpha', task: 'Alpha access review' },
  'bruno@beta.example.test': { id: 'u-beta', firstName: 'Bruno', organizationId: 'org-beta', task: 'Beta supplier audit' },
} as const;
type Email = keyof typeof ACCOUNTS;

/** Answers according to who is asking. `release` lets the second organisation's list through. */
async function stubApi(page: Page) {
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const reply = (body: unknown) => route.fulfill({
      status: request.method() === 'OPTIONS' ? 204 : 200,
      headers: {
        'access-control-allow-origin': request.headers().origin ?? '*',
        'access-control-allow-credentials': 'true',
        'access-control-allow-headers': 'authorization, content-type, accept-language',
        'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE',
      },
      contentType: 'application/json',
      body: JSON.stringify(body),
    });

    if (request.method() === 'OPTIONS') return reply([]);

    if (path.endsWith('/auth/login')) {
      const email = request.postDataJSON().email as Email;
      const { id, firstName, organizationId } = ACCOUNTS[email];
      return reply({
        accessToken: `token-${organizationId}`,
        refreshToken: `refresh-${organizationId}`,
        user: { id, email, firstName, lastName: 'Test', role: 'ADMIN', organizationId },
      });
    }

    if (path.endsWith('/tasks')) {
      const token = request.headers().authorization;
      const account = Object.values(ACCOUNTS).find((a) => token === `Bearer token-${a.organizationId}`);
      if (account?.organizationId === 'org-beta') await held;
      return reply({ data: account ? [{ id: `t-${account.organizationId}`, title: account.task, status: 'TODO', priority: 'LOW' }] : [] });
    }

    return reply(path.endsWith('/legal/status') ? { dpa: { required: false }, unreadNotices: 0 } : []);
  });

  return { release: () => release() };
}

async function signIn(page: Page, email: Email) {
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill('test-password-only');
  await page.locator('form button[type="submit"]').click();
}

test('screens show the data of the current session', async ({ page }) => {
  test.slow();
  const api = await stubApi(page);
  const alpha = page.getByText(ACCOUNTS['ana@alpha.example.test'].task);
  const beta = page.getByText(ACCOUNTS['bruno@beta.example.test'].task);

  await page.goto('/login');
  await signIn(page, 'ana@alpha.example.test');
  await page.waitForURL('**/dashboard');
  await page.locator('a[href="/tasks"]').first().click();
  await expect(alpha).toBeVisible();

  // The point is the cache, so the document must stay the same from here on.
  await page.evaluate(() => { (window as any).sameDocument = true; });

  await page.locator('header button', { hasText: 'Ana' }).first().click();
  await page.getByRole('button', { name: /terminar sess|logout|sign out|sair/i }).click();
  await page.waitForURL('**/login');

  await signIn(page, 'bruno@beta.example.test');
  await expect(page.locator('header button', { hasText: 'Bruno' })).toBeVisible();
  await page.locator('a[href="/tasks"]').first().click();
  await page.waitForURL('**/tasks');

  // While the new organisation's list is still on its way.
  await page.waitForTimeout(1_000);
  await expect(alpha).toHaveCount(0);

  api.release();
  await expect(beta).toBeVisible();
  await expect(alpha).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).sameDocument)).toBe(true);
});
