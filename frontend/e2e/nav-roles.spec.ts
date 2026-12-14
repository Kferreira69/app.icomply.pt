/**
 * nav-roles.spec.ts
 *
 * The menu offers only the pages the role can open; what the plan closes stays, with a lock.
 *
 * The API is stubbed, so no backend or test account is needed:
 *   npm run build && npm run test:session
 */

import { test, expect, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

const FLAGS = { audits: 'STARTER', aml: 'PROFESSIONAL', tasks: 'FREE' };

// the modules of the server (permissions.service.ts) that the menu asks about
const MODULES = [
  'diagnostic', 'projects', 'tasks', 'risks', 'evidence', 'audits', 'capa', 'policies', 'reports', 'soa', 'nis2', 'dora',
  'gdpr', 'vendors', 'iguard', 'aiAssistant', 'trustCenter', 'excelImport', 'denuncias', 'hrCompliance', 'aiGovernance',
  'esg', 'bcp', 'itsm', 'aml', 'iso27701', 'soc2', 'cis', 'tisax', 'antiBribery', 'workforce', 'quality',
  'environment', 'regulatoryChange', 'governance', 'automation', 'approvals',
];
const everyModule = (level: number, changes: Record<string, number> = {}) =>
  ({ ...Object.fromEntries(MODULES.map((m) => [m, level])), ...changes });

// reads only risks, policies and the workforce
const READER = everyModule(0, { risks: 1, policies: 1, workforce: 1 });

async function open(page: Page, path: string, role: string, permissions: Record<string, number>, plan = 'ENTERPRISE') {
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    let body: unknown = [];
    if (url.pathname.endsWith('/legal/status')) body = { dpa: { required: false }, unreadNotices: 0 };
    else if (url.pathname.endsWith('/permissions/me')) body = permissions;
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
  await page.evaluate(([state]) => {
    localStorage.setItem('icomply-auth', JSON.stringify({ state, version: 0 }));
    document.cookie = 'icomply-auth-session=1; path=/; SameSite=Lax';
  }, [{
    user: {
      id: 'u1', email: 'user@example.test', firstName: 'Test', lastName: 'User', role, organizationId: 'o1',
      organization: { id: 'o1', name: 'Test', slug: 'test', plan },
    },
    accessToken: 'test-access-token',
    refreshToken: 'test-refresh-token',
    isAuthenticated: true,
    rememberMe: false,
    rememberMeStoredAt: null,
  }] as const);
  await page.goto(path);
}

const rail = (page: Page) => page.getByRole('navigation', { name: 'Áreas' });
const areaButton = (page: Page, name: string) => rail(page).getByRole('button', { name, exact: true });
const createButton = (page: Page) => rail(page).getByRole('button', { name: 'Criar novo', exact: true });

/** The addresses the menu offers, going through every area. */
async function offered(page: Page) {
  await expect(rail(page)).toBeVisible();
  const buttons = rail(page).locator('button[data-area]');
  const hrefs = new Set<string>();
  for (let i = 0; i < await buttons.count(); i++) {
    await buttons.nth(i).click();
    for (const href of await page.locator('nav a[href^="/"]').evaluateAll((links) => links.map((a) => a.getAttribute('href') ?? ''))) hrefs.add(href);
  }
  return hrefs;
}

test('a page the role cannot open is not in the menu, nor an area left without pages', async ({ page }) => {
  test.slow();
  await open(page, '/dashboard', 'VIEWER', READER);
  await expect(areaButton(page, 'Governação de Segurança')).toHaveCount(0);
  const hrefs = await offered(page);
  for (const href of ['/risks', '/policies', '/workforce', '/quality/documents', '/dashboard', '/signatures', '/approvals']) {
    expect(hrefs, href).toContain(href);
  }
  for (const href of ['/dora', '/audits', '/evidence', '/vendors', '/ai-assistant', '/integrations', '/excel-import']) {
    expect(hrefs, href).not.toContain(href);
  }
});

test('the stored integrations are offered to administrators only', async ({ page }) => {
  test.slow();
  await open(page, '/dashboard', 'CISO', everyModule(2));
  const hrefs = await offered(page);
  expect(hrefs).toContain('/dora');
  expect(hrefs).not.toContain('/integrations');
});

test('what the plan closes stays in the menu', async ({ page }) => {
  test.slow();
  await open(page, '/dashboard', 'ADMIN', everyModule(2), 'FREE');
  const hrefs = await offered(page);
  expect(hrefs).toContain('/audits');
  expect(hrefs).toContain('/aml');
  expect(hrefs).toContain('/integrations');
});

test('"create new" offers only what the role can write, and is not there without any', async ({ page }) => {
  test.slow();
  await open(page, '/dashboard', 'VIEWER', READER);
  await expect(rail(page)).toBeVisible();
  await expect(createButton(page)).toHaveCount(0);

  await open(page, '/dashboard', 'TECNICO_IT', everyModule(1, { tasks: 2, evidence: 2 }));
  await createButton(page).click();
  const dialog = page.getByRole('dialog', { name: /Criar novo/ }); // the help panel is a dialog too
  await expect(dialog.getByRole('button')).toHaveCount(3); // close, evidence, task
});
