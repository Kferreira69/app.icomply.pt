/**
 * excel-import.spec.ts
 *
 * The import history shows what the server returns, and a template that cannot be downloaded says so.
 *
 * The API is stubbed, so no backend or test account is needed:
 *   npm run build && npm run test:session
 */

import { test, expect, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

const HISTORY = [
  { id: 'i1', fileName: 'risks.xlsx', type: 'RISKS', status: 'COMPLETED', rowsTotal: 3, rowsProcessed: 2, errors: [{ row: 3, error: 'bad value' }], createdAt: '2026-01-02T10:00:00.000Z' },
  { id: 'i2', fileName: 'tasks.xlsx', type: 'TASKS', status: 'FAILED', errors: [{ message: 'not a workbook' }], createdAt: '2026-01-01T10:00:00.000Z' },
];

async function openSignedIn(page: Page, path: string) {
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    let status = request.method() === 'OPTIONS' ? 204 : 200;
    let body: unknown = [];
    if (url.pathname.endsWith('/legal/status')) body = { dpa: { required: false }, unreadNotices: 0 };
    else if (url.pathname.endsWith('/permissions/me')) body = { excelImport: 2 };
    else if (url.pathname.endsWith('/excel-import/history')) body = HISTORY;
    else if (url.pathname.endsWith('/excel-import/template') && request.method() === 'GET') {
      status = 400;
      body = { message: 'No template' };
    }
    await route.fulfill({
      status,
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

test('the history lists each import with its state and rows', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/excel-import');
  await expect(page.getByRole('row', { name: /risks\.xlsx/ })).toContainText('Concluído');
  await expect(page.getByRole('row', { name: /risks\.xlsx/ })).toContainText('2 / 3');
  await expect(page.getByRole('row', { name: /tasks\.xlsx/ })).toContainText('Falhado');
});

test('a template that cannot be downloaded says why', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/excel-import');
  const dialog = page.waitForEvent('dialog');
  await page.getByRole('button', { name: 'Descarregar' }).first().click();
  const alert = await dialog;
  expect(alert.message()).toBe('No template');
  await alert.dismiss();
});
