/**
 * screen-fixes.spec.ts
 *
 * Small faults found on the screens of version 2026.12.59: counters that only changed on
 * reload, buttons the server would refuse, an empty list in place of "no access", a menu
 * that opened out of sight and an overdue counter stuck at zero.
 *
 * The API is stubbed, so no backend or test account is needed:
 *   npm run build && npm run test:session
 */

import { test, expect, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

type Handler = (method: string, path: string) => unknown;

async function openSignedIn(page: Page, path: string, permissions: Record<string, number>, handler: Handler = () => undefined) {
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const method = request.method();
    const api = new URL(request.url()).pathname.replace(/^.*\/api\/v1/, '');
    let body: unknown = method === 'OPTIONS' ? undefined : handler(method, api);
    if (body === undefined) {
      if (api === '/legal/status') body = { dpa: { required: false }, unreadNotices: 0 };
      else if (api === '/permissions/me') body = permissions;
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
      id: 'u1', email: 'user@example.test', firstName: 'Test', lastName: 'User', role: 'ADMIN', organizationId: 'o1',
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

/** The number shown by the card that carries this label. */
const card = (page: Page, label: string) =>
  page.locator('main').getByText(label, { exact: true }).first().locator('xpath=ancestor::div[contains(@class,"rounded-xl")][1]');

test('voting updates "for me" and the counters without reloading', async ({ page }) => {
  test.slow();
  let voted = false;
  const request = {
    id: 'ap1', title: 'Approve the access policy', entityType: 'POLICY', status: 'PENDING', threshold: 1,
    requestedBy: { firstName: 'Ana', lastName: 'Silva' },
    votes: [{ id: 'v1', approverId: 'u1', decision: null, approver: { firstName: 'Test', lastName: 'User' } }],
  };
  await openSignedIn(page, '/approvals', { approvals: 2 }, (method, api) => {
    if (method === 'PATCH' && api === '/approvals/ap1/vote') { voted = true; return {}; }
    if (api === '/approvals/me') return voted ? [] : [request];
    if (api === '/approvals/summary') return voted ? { pendingForMe: 0, totalPending: 0, totalResolved: 1 } : { pendingForMe: 1, totalPending: 1, totalResolved: 0 };
    return undefined;
  });

  await page.getByText('Approve the access policy').waitFor();
  await page.locator('main button:has(svg.lucide-chevron-down)').click();
  await page.getByRole('button', { name: 'Aprovado' }).click();

  await expect(page.getByText('Approve the access policy')).toBeHidden();
  await expect(card(page, 'Total pendentes')).toContainText('0');
});

const POLICY = { id: 'p1', title: 'Access policy', status: 'APPROVED', version: 1, content: 'Text', _count: { acknowledgments: 0, versions: 1 } };

test('a read-only profile is not offered to create, edit, delete or archive policies', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/policies', { policies: 1 }, (_method, api) => {
    if (api === '/policies') return [POLICY];
    if (api === '/policies/p1') return POLICY;
    if (api === '/policies/stats') return {};
    if (api === '/signatures/features') return { addon: false };
    return undefined;
  });

  await page.getByRole('button', { name: 'Access policy' }).click();
  await expect(page.getByRole('button', { name: 'Confirmar leitura' })).toBeVisible();
  for (const name of ['Nova Política', 'Editar', 'Eliminar', 'Arquivar']) {
    await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
  }
});

test('ITSM without access says so instead of showing an empty list', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/itsm', { itsm: 0 });

  await expect(page.getByRole('heading', { name: 'Acesso Restrito' })).toBeVisible();
  await expect(page.getByText('Nenhum incidente registado')).toHaveCount(0);
});

test('the RACI menu opens inside the window with the role names whole', async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 640 });
  await openSignedIn(page, '/policies', { policies: 2, approvals: 0 }, (_method, api) => {
    if (api === '/policies') return [POLICY];
    if (api === '/policies/p1') return { ...POLICY, content: 'Line\n'.repeat(30) };
    if (api === '/policies/stats') return {};
    if (api === '/feature-flags/public') return { raci: 'FREE' };
    if (api === '/signatures/features') return { addon: false };
    if (api === '/raci/entity/POLICY/p1') return { assignments: [], grouped: { R: [], A: [], C: [], I: [] } };
    if (api === '/raci/people') return [1, 2, 3, 4, 5, 6].map((n) => ({ id: `u${n}`, firstName: 'Person', lastName: String(n) }));
    return undefined;
  });

  await page.getByRole('button', { name: 'Access policy' }).click();
  const add = page.getByRole('button', { name: 'Adicionar', exact: true });
  // As a person would: scroll until the button is at the bottom of the window.
  await add.evaluate((el) => el.scrollIntoView({ block: 'end' }));
  await add.click();

  await expect(page.getByText('Person 6')).toBeAttached();
  const menu = page.getByText('Atribuir papel RACI').locator('xpath=..');
  const box = (await menu.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(640);
  await expect(menu.getByRole('button', { name: 'A — Accountable' })).toBeVisible();
});

test('the overdue CAPA counter counts what the list shows in red', async ({ page }) => {
  test.slow();
  const capa = (id: string, status: string, dueDate: string) => ({ id, title: `Action ${id}`, status, dueDate });
  await openSignedIn(page, '/capa', { capa: 2 }, (_method, api) =>
    api === '/capa'
      ? [capa('1', 'OPEN', '2020-01-01'), capa('2', 'IN_PROGRESS', '2020-01-01'), capa('3', 'CLOSED', '2020-01-01'), capa('4', 'OPEN', '2999-01-01')]
      : undefined);

  await page.getByText('Action 1').waitFor();
  const overdue = page.locator('main div.grid p', { hasText: /^Em Atraso$/ }).locator('xpath=..');
  await expect(overdue.locator('p').first()).toHaveText('2');

  await page.locator('main select').first().selectOption('OVERDUE');
  await expect(page.locator('main tbody tr')).toHaveCount(2);
});

test('the data breach counter changes without reloading', async ({ page }) => {
  test.slow();
  let removed = false;
  const breach = { id: 'b1', title: 'Lost laptop', status: 'IDENTIFIED', severity: 'LOW', discoveredAt: '2026-01-01T10:00:00.000Z' };
  await openSignedIn(page, '/gdpr?tab=breaches', { gdpr: 2 }, (method, api) => {
    if (method === 'DELETE' && api === '/gdpr/breaches/b1') { removed = true; return {}; }
    if (api === '/gdpr/breaches') return removed ? [] : [breach];
    if (api === '/gdpr/dashboard') return { activities: {}, dpias: {}, breaches: removed ? { total: 0, open: 0 } : { total: 1, open: 1 } };
    return undefined;
  });

  await page.getByText('Lost laptop').waitFor();
  const counter = page.locator('main div.bg-red-50.rounded-xl').first();
  await expect(counter).toContainText('1');

  page.on('dialog', (dialog) => dialog.accept());
  await page.locator('main tbody tr button:has(svg.lucide-trash2, svg.lucide-trash-2)').click();

  await expect(page.getByText('Lost laptop')).toBeHidden();
  await expect(counter.locator('div.text-3xl')).toHaveText('0');
});
