/**
 * notifications-list.spec.ts
 *
 * The notifications page: it lists what the API sends under `items`, each subject tab asks the server for its
 * category, and "load more" adds to the list instead of replacing it.
 *
 * The API is stubbed, so no backend or test account is needed:
 *   npm run build && npm run test:session
 */

import { test, expect, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

const notification = (n: number, type = 'SYSTEM') => ({
  id: `n${n}`, type, title: `Notice number ${n}.`, message: 'Text', read: true, createdAt: new Date().toISOString(),
});

// 25 in all, two of them about tasks
const ALL = Array.from({ length: 25 }, (_, i) => notification(i + 1, i < 2 ? 'TASK_ASSIGNED' : 'SYSTEM'));

async function openSignedIn(page: Page) {
  const asked: URLSearchParams[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    let body: unknown = [];
    if (url.pathname.endsWith('/legal/status')) body = { dpa: { required: false }, unreadNotices: 0 };
    else if (url.pathname.endsWith('/permissions/me')) body = {};
    else if (url.pathname.endsWith('/api/v1/notifications') && request.method() === 'GET') {
      const number = Number(url.searchParams.get('page') ?? 1);
      const limit = Number(url.searchParams.get('limit') ?? 20);
      // The bell asks for a single unread one; only the page's own requests are checked
      if (limit > 1) asked.push(url.searchParams);
      const found = url.searchParams.get('category') === 'tasks' ? ALL.filter((n) => n.type.startsWith('TASK_')) : ALL;
      body = { items: found.slice((number - 1) * limit, number * limit), total: found.length, unreadCount: 0 };
    }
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
  await page.goto('/notifications');
  return asked;
}

test('"load more" adds the next ones, and a subject tab shows only its own', async ({ page }) => {
  test.slow();
  const asked = await openSignedIn(page);

  const titles = page.locator('main').getByText(/^Notice number \d+\.$/);
  await expect(titles).toHaveCount(20);

  const more = page.locator('main').getByRole('button', { name: /load more|carregar mais/i });
  await more.click();
  await expect(titles).toHaveCount(25);
  await expect(titles.first()).toHaveText('Notice number 1.');
  await expect(more).toHaveCount(0);

  await page.locator('main').getByRole('button', { name: /^(tasks|tarefas)$/i }).click();
  await expect(titles).toHaveCount(2);
  expect(asked.at(-1)?.get('category')).toBe('tasks');
  expect(asked.at(-1)?.get('page')).toBe('1');
});
