/**
 * settings-menu.spec.ts
 *
 * The name menu only offers the settings the role can open, and clearing the deadline of an
 * extended data subject request keeps the extended deadline.
 *
 * The API is stubbed, so no backend or test account is needed:
 *   npm run build && npm run test:session
 */

import { test, expect, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

type Handler = (method: string, path: string, body: any) => unknown;

async function openSignedIn(page: Page, path: string, role: string, handler: Handler = () => undefined) {
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const method = request.method();
    const api = new URL(request.url()).pathname.replace(/^.*\/api\/v1/, '');
    let body: unknown = method === 'OPTIONS' ? undefined : handler(method, api, request.postDataJSON());
    if (body === undefined) {
      if (api === '/legal/status') body = { dpa: { required: false }, unreadNotices: 0 };
      else if (api === '/permissions/me') body = { gdpr: 2 };
      else body = [];
    }
    await route.fulfill({
      status: method === 'OPTIONS' ? 204 : 200,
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
      organization: { id: 'o1', name: 'Test', slug: 'test', plan: 'ENTERPRISE' },
    },
    accessToken: 'test-access-token',
    refreshToken: 'test-refresh-token',
    isAuthenticated: true,
    rememberMe: false,
    rememberMeStoredAt: null,
  });
  await page.goto(path);
}

const settingsLinks = (page: Page) => page.locator('header a[href^="/settings/"]');

test('a person who is not an administrator is only offered what opens', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/settings/profile', 'VIEWER');

  await page.locator('header').getByRole('button', { name: /Test User/ }).click();
  await expect(settingsLinks(page)).toHaveCount(2);
  expect(await settingsLinks(page).evaluateAll((links) => links.map((a) => a.getAttribute('href'))))
    .toEqual(['/settings/profile', '/settings/notifications']);
  // The tabs of the settings pages follow the same rule.
  await expect(page.locator('main nav a')).toHaveCount(1);
  await expect(page.locator('main nav a')).toHaveAttribute('href', '/settings/security');
});

test('an administrator keeps every setting in the menu', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/settings/profile', 'ADMIN');

  await page.locator('header').getByRole('button', { name: /Test User/ }).click();
  await expect(settingsLinks(page)).toHaveCount(11);
});

test('clearing the deadline of an extended request keeps the extended one', async ({ page }) => {
  test.slow();
  let saved: any;
  const request = {
    id: 'd1', requestType: 'ACCESS', status: 'IN_PROGRESS', subjectName: 'Maria Costa', subjectEmail: 'maria@example.test',
    receivedAt: '2026-01-05T00:00:00.000Z', dueAt: '2026-04-05T00:00:00.000Z', extendedAt: '2026-01-20T00:00:00.000Z',
  };
  await openSignedIn(page, '/gdpr?tab=dsar', 'ADMIN', (method, api, body) => {
    if (method === 'PATCH' || method === 'PUT') { saved = body; return request; }
    if (api === '/gdpr/dsar') return [request];
    if (api === '/gdpr/dashboard') return { activities: {}, dpias: {}, breaches: {} };
    return undefined;
  });

  await page.getByRole('button', { name: 'Editar pedido', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#dsar-due').fill('');
  await dialog.getByRole('button', { name: 'Guardar', exact: true }).click();

  await expect.poll(() => saved).toBeTruthy();
  // Left out of the request, so the server keeps the extended deadline.
  expect(saved.dueAt).toBeUndefined();
});
