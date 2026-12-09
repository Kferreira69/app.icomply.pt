/**
 * nav-menu.spec.ts
 *
 * The menu is one: the rail of areas with a panel of pages. What the old menu had, this one has too:
 * favourites, recent pages, hiding and reordering, a locked page that says which plan it needs, the page
 * that is open marked as such, and a panel that is a layer over the page on small screens.
 *
 * The API is stubbed, so no backend or test account is needed:
 *   npm run build && npm run test:session
 */

import { test, expect, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

const FLAGS = { audits: 'STARTER', aml: 'PROFESSIONAL', tasks: 'FREE' };

async function open(page: Page, path: string, plan = 'ENTERPRISE', before?: Record<string, string>) {
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    let body: unknown = [];
    if (url.pathname.endsWith('/legal/status')) body = { dpa: { required: false }, unreadNotices: 0 };
    else if (url.pathname.endsWith('/permissions/me')) body = {};
    else if (url.pathname.endsWith('/feature-flags/public')) body = FLAGS;
    else if (url.pathname.endsWith('/licensing/my')) body = null;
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
  await page.evaluate(([state, extra]) => {
    localStorage.setItem('icomply-auth', JSON.stringify({ state, version: 0 }));
    document.cookie = 'icomply-auth-session=1; path=/; SameSite=Lax';
    for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, v);
  }, [{
    user: {
      id: 'u1', email: 'user@example.test', firstName: 'Test', lastName: 'User', role: 'ADMIN', organizationId: 'o1',
      organization: { id: 'o1', name: 'Test', slug: 'test', plan },
    },
    accessToken: 'test-access-token',
    refreshToken: 'test-refresh-token',
    isAuthenticated: true,
    rememberMe: false,
    rememberMeStoredAt: null,
  }, before ?? {}] as const);
  await page.goto(path);
}

const rail = (page: Page) => page.getByRole('navigation', { name: 'Áreas' });
const area = (page: Page, name: string) => rail(page).getByRole('button', { name, exact: true });

test('the panel shows the pages of the area where the user is, and the page is marked', async ({ page }) => {
  test.slow();
  await open(page, '/nis2/incidents');
  const panel = page.getByRole('navigation', { name: 'Governação de Segurança' });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('link', { name: 'Conformidade NIS2' })).toBeVisible();
  // the longest address wins: the sub-page is the current one, not NIS2
  await expect(panel.locator('a[aria-current="page"]')).toHaveCount(1);
  await expect(panel.locator('a[aria-current="page"]')).toContainText(/Incidentes/);
});

test('every governance has its own area, and Other is not there', async ({ page }) => {
  test.slow();
  await open(page, '/dashboard');
  await expect(rail(page)).toBeVisible();
  await expect(rail(page).getByRole('button', { name: 'Outros', exact: true })).toHaveCount(0);
  // 10 governances + home, favourites, work, risk, audit, docs, tools
  await expect(rail(page).locator('button[data-area]')).toHaveCount(17);
});

test('a page starred in any area is in Favourites, and stays after reloading', async ({ page }) => {
  test.slow();
  await open(page, '/dashboard');
  await area(page, 'Auditoria').click();
  await page.getByRole('button', { name: /Adicionar Auditorias aos favoritos/ }).click({ force: true });
  await area(page, 'Favoritos').click();
  await expect(page.getByRole('navigation', { name: 'Favoritos' }).getByRole('link', { name: 'Auditorias' })).toBeVisible();
  await page.reload();
  await area(page, 'Favoritos').click();
  await expect(page.getByRole('navigation', { name: 'Favoritos' }).getByRole('link', { name: 'Auditorias' })).toBeVisible();
});

test('areas can be hidden and put back', async ({ page }) => {
  test.slow();
  await open(page, '/dashboard');
  await page.getByRole('button', { name: 'Personalizar o menu' }).dispatchEvent('click'); // the dev tools badge of `next dev` sits on top of it
  await page.getByRole('switch', { name: 'Ferramentas' }).click();
  await page.keyboard.press('Escape');
  await expect(area(page, 'Ferramentas')).toHaveCount(0);
  await page.reload();
  await expect(area(page, 'Ferramentas')).toHaveCount(0);
  await page.getByRole('button', { name: 'Personalizar o menu' }).dispatchEvent('click'); // the dev tools badge of `next dev` sits on top of it
  await page.getByRole('button', { name: 'Repor' }).click();
  await page.keyboard.press('Escape');
  await expect(area(page, 'Ferramentas')).toBeVisible();
});

test('a page of a higher plan says which plan it needs instead of opening', async ({ page }) => {
  test.slow();
  await open(page, '/dashboard', 'FREE');
  await area(page, 'Governação de Segurança').click();
  await page.getByRole('navigation', { name: 'Governação de Segurança' }).getByRole('link', { name: /SoA/ }).first().click();
  await expect(page.getByRole('status').filter({ hasText: 'Plano Starter necessário' })).toBeVisible();
  await expect(page).toHaveURL(/\/dashboard/);
});

test('the choice of the panel is remembered, and the old menu choice is ignored', async ({ page }) => {
  test.slow();
  await open(page, '/dashboard', 'ENTERPRISE', { 'icomply-nav-style': 'classic', 'icomply-nav-pinned': 'true' });
  const panel = page.getByRole('navigation', { name: 'Início' });
  await expect(panel).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('icomply-nav-style'))).toBeNull();
  await panel.getByRole('button', { name: 'Recolher o painel' }).click();
  await expect(panel).toHaveCount(0);
  await page.reload();
  await expect(rail(page)).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Início' })).toHaveCount(0);
});

test('on a small screen the panel is closed, opens over the page and closes by tapping outside', async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page, '/dashboard');
  await expect(rail(page)).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Início' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Expandir menu' }).click();
  await expect(page.getByRole('navigation', { name: 'Início' })).toBeVisible();
  await page.mouse.click(370, 400);
  await expect(page.getByRole('navigation', { name: 'Início' })).toHaveCount(0);
});

test('the keyboard reaches the pages of an area', async ({ page }) => {
  test.slow();
  await open(page, '/dashboard');
  await area(page, 'Auditoria').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('navigation', { name: 'Auditoria' }).getByRole('link').first()).toBeFocused();
});
