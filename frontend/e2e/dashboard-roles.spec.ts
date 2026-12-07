/**
 * dashboard-roles.spec.ts
 *
 * The main dashboard does not ask for what the profile may not see (it used to get 403s on the audit
 * trail, tasks and audits) and does not show it as zero or "all up to date" either.
 *
 * The API is stubbed, so no backend or test account is needed:
 *   npm run build && npm run test:session
 */

import { test, expect, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

const NO_ACCESS_CARD = 'O seu perfil não tem acesso a esta informação';

/** Opens the dashboard and returns the API paths the page asked for. */
async function openDashboard(page: Page, role: string, permissions: Record<string, number>) {
  const asked: string[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^.*\/api\/v1/, '');
    if (request.method() === 'GET') asked.push(path);
    let body: unknown = [];
    if (path === '/legal/status') body = { dpa: { required: false }, unreadNotices: 0 };
    else if (path === '/permissions/me') body = permissions;
    else if (path === '/organizations/my/dashboard') body = { risks: { open: 3 }, capa: { open: 2 }, incidents: { critical: 0 }, domainScores: [] };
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
    user: { id: 'u1', email: 'user@example.test', firstName: 'Test', lastName: 'User', role, organizationId: 'o1' },
    accessToken: 'test-access-token',
    refreshToken: 'test-refresh-token',
    isAuthenticated: true,
    rememberMe: false,
    rememberMeStoredAt: null,
  });
  await page.goto('/dashboard');
  await expect(page.locator('main h1')).toBeVisible();
  await page.waitForLoadState('networkidle');
  return asked;
}

/** The KPI card with this title: title, value and the line below. */
const kpi = (page: Page, title: string) => page.locator('main p[title="' + title + '"]').locator('..');

const ALL = { reports: 1, risks: 1, capa: 1, audits: 1, tasks: 1 };

test('a role outside the audit trail does not ask for it', async ({ page }) => {
  test.slow();
  const asked = await openDashboard(page, 'CONSULTANT', ALL);
  expect(asked).not.toContain('/audit-logs');
  expect(asked).toEqual(expect.arrayContaining(['/audits', '/tasks', '/risks']));
  await expect(page.getByText(NO_ACCESS_CARD)).toHaveCount(1);
});

test('a role of the audit trail asks for it and sees every card', async ({ page }) => {
  test.slow();
  const asked = await openDashboard(page, 'LEGAL', ALL);
  expect(asked).toContain('/audit-logs');
  await expect(page.getByText(NO_ACCESS_CARD)).toHaveCount(0);
  await expect(kpi(page, 'Auditorias Ativas')).toContainText('0 total');
});

test('without tasks, the card says so instead of "up to date"', async ({ page }) => {
  test.slow();
  const asked = await openDashboard(page, 'EXTERNAL_AUDITOR', { ...ALL, tasks: 0 });
  expect(asked).not.toContain('/audit-logs');
  expect(asked).not.toContain('/tasks');
  await expect(page.getByText('Em dia — sem tarefas abertas')).toHaveCount(0);
  await expect(page.getByText(NO_ACCESS_CARD)).toHaveCount(2);
});

test('without audits, the card shows no number and the deadlines say they are partial', async ({ page }) => {
  test.slow();
  const asked = await openDashboard(page, 'TECNICO_IT', { ...ALL, audits: 0 });
  expect(asked).not.toContain('/audit-logs');
  expect(asked).not.toContain('/audits');
  await expect(kpi(page, 'Auditorias Ativas')).toContainText('—');
  await expect(kpi(page, 'Auditorias Ativas')).toContainText('Sem acesso');
  await expect(kpi(page, 'Prazos Próximos (30d)')).toContainText('Só nas áreas a que tem acesso');
  await expect(page.locator('main a[href="/audits"]')).toHaveCount(0);
});

test('without risks, the total of the organisation stays and nothing claims there are none', async ({ page }) => {
  test.slow();
  const asked = await openDashboard(page, 'VIEWER', { ...ALL, risks: 0, audits: 0 });
  expect(asked).not.toContain('/risks');
  expect(asked).not.toContain('/audits');
  await expect(kpi(page, 'Riscos Abertos')).toContainText('3');
  await expect(kpi(page, 'Riscos Abertos')).toContainText('Sem acesso ao detalhe');
  await expect(page.getByText('Nenhum crítico')).toHaveCount(0);
  await expect(page.locator('main a[href="/risks"]')).toHaveCount(0);
});
