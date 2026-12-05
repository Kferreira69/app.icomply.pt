/**
 * audits-defects.spec.ts
 *
 * The audit and CAPA screens: the exported checklist matches the screen, a CAPA can be given a
 * person and a finding and have its fields emptied, readers are not offered what they cannot do,
 * and a refused or missing audit says so instead of showing a blank page.
 *
 * The API is stubbed, so no backend or test account is needed:
 *   npm run build && npm run test:session
 */

import { readFileSync } from 'fs';
import { test, expect, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

const AUDIT = { id: 'a1', title: 'Audit one', type: 'INTERNAL', status: 'PLANNED', startDate: '2099-01-10T00:00:00.000Z', findings: [{ id: 'f1', title: 'No MFA', severity: 'MINOR', status: 'OPEN', createdAt: '2026-01-01T00:00:00.000Z' }] };
const CAPAS = [
  { id: 'c1', title: 'Action one', description: 'D', status: 'OPEN', rootCause: 'Old cause', dueDate: '2099-12-31T00:00:00.000Z', assignee: { id: 'u7', firstName: 'Former', lastName: 'Person' }, finding: null },
  { id: 'c2', title: 'Action two', description: 'D', status: 'PENDING_VERIFICATION', assignee: null, finding: null },
];

type Sent = { method: string; path: string; body: any };
type Stub = { permissions?: Record<string, number>; missingAudit?: boolean };

async function openSignedIn(page: Page, path: string, { permissions = { audits: 2, capa: 2, reports: 2 }, missingAudit }: Stub = {}) {
  const sent: Sent[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    let status = method === 'OPTIONS' ? 204 : 200;
    let body: unknown = [];
    if (url.pathname.endsWith('/legal/status')) body = { dpa: { required: false }, unreadNotices: 0 };
    else if (url.pathname.endsWith('/permissions/me')) body = permissions;
    else if (url.pathname.endsWith('/capa/options')) body = { assignees: [{ id: 'u2', firstName: 'Ana', lastName: 'Silva' }], findings: [{ id: 'f1', title: 'No MFA', audit: { title: 'Audit one' } }] };
    else if (url.pathname.endsWith('/capa')) body = CAPAS;
    else if (url.pathname.endsWith('/evidence')) body = { data: [{ id: 'e1', title: '=Políticas "internas"', status: 'APPROVED' }] };
    else if (url.pathname.endsWith('/audits/a1')) {
      body = missingAudit ? { message: 'Audit not found' } : AUDIT;
      if (missingAudit && method === 'GET') status = 404;
    }
    if (method !== 'GET' && method !== 'OPTIONS') sent.push({ method, path: url.pathname, body: request.postDataJSON() });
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
  return sent;
}

test('the exported checklist says what the screen says', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/audits/a1');
  // Exported without ever opening the checklist section.
  await page.getByRole('button', { name: 'Ações do Auditor' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Exportar checklist/ }).click(),
  ]);
  const csv = readFileSync(await download.path(), 'utf-8');
  expect(csv.charCodeAt(0)).toBe(0xfeff);
  const lines = csv.slice(1).split('\r\n');
  expect(lines).toHaveLength(9);
  expect(lines[1]).toBe('"Políticas de Segurança da Informação","Disponível","\'=Políticas ""internas"""');
  expect(lines[2]).toBe('"Controlo de Acessos e Autenticação","Em falta",""');
});

test('a CAPA gets a person and a finding, and emptied fields are sent as empty', async ({ page }) => {
  test.slow();
  const sent = await openSignedIn(page, '/capa');
  await page.getByRole('row', { name: /Action one/ }).getByTitle('Editar').click();
  // The current person stays chosen although they are no longer among the options.
  await expect(page.getByLabel('Responsável')).toHaveValue('u7');
  await page.getByLabel('Achado').selectOption('f1');
  await page.locator('form textarea[name="rootCause"]').fill('');
  await page.locator('form input[name="dueDate"]').fill('');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].method).toBe('PATCH');
  expect(sent[0].body).toMatchObject({ title: 'Action one', assigneeId: 'u7', findingId: 'f1', rootCause: null, dueDate: null });

  await page.getByRole('button', { name: 'Nova CAPA' }).click();
  await page.locator('form input[name="title"]').fill('Third');
  await page.locator('form textarea[name="description"]').fill('D');
  await page.getByLabel('Responsável').selectOption('u2');
  await page.locator('form button[type="submit"]').click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1].body).toEqual({ title: 'Third', description: 'D', assigneeId: 'u2' });
});

test('the CAPA counters keep the totals when the list is filtered', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/capa');
  await expect(page.getByRole('row', { name: /Action one/ })).toBeVisible();
  await page.locator('main select').first().selectOption('PENDING_VERIFICATION');
  await expect(page.getByRole('row', { name: /Action one/ })).toBeHidden();
  const counter = (label: string) => page.locator('main .grid-cols-5 > div', { hasText: label }).locator('p').first();
  await expect(counter('Aberto')).toHaveText('1');
  await expect(counter('A Verificar')).toHaveText('1');
});

test('a reader is not offered what the server would refuse', async ({ page }) => {
  test.slow();
  const reader = { audits: 1, capa: 1, reports: 1 };
  await openSignedIn(page, '/capa', { permissions: reader });
  await expect(page.getByRole('row', { name: /Action one/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nova CAPA' })).toHaveCount(0);
  await expect(page.getByTitle('Editar')).toHaveCount(0);
  await expect(page.locator('main tbody select')).toHaveCount(0);
  // The whole action can still be read, with nothing to change.
  await page.getByRole('row', { name: /Action one/ }).getByTitle('Ver CAPA').click();
  await expect(page.locator('form textarea[name="rootCause"]')).toHaveValue('Old cause');
  await expect(page.locator('form textarea[name="rootCause"]')).toBeDisabled();
  await expect(page.getByLabel('Responsável')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Guardar' })).toHaveCount(0);

  await page.goto('/audits');
  await expect(page.getByRole('button', { name: 'PDF' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nova Auditoria' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Achados', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Novo Achado' })).toHaveCount(0);

  await page.goto('/audits/a1');
  await expect(page.getByRole('heading', { name: 'Audit one' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Registar Achado' })).toHaveCount(0);
  await expect(page.locator('main select')).toHaveCount(0);
  await page.getByRole('button', { name: 'Ações do Auditor' }).click();
  await expect(page.getByRole('button', { name: /Exportar checklist/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Gerar relatório/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Marcar como concluída' })).toHaveCount(0);
});

test('an audit without access or that does not exist is explained', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/audits/a1', { permissions: { audits: 0 } });
  await expect(page.getByRole('heading', { name: 'Acesso Restrito' })).toBeVisible();

  await page.unrouteAll();
  await openSignedIn(page, '/audits/a1', { missingAudit: true });
  await expect(page.getByText('Auditoria não encontrada.')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('link', { name: 'Voltar às auditorias' })).toBeVisible();
});

test('the audit screens name things correctly and refuse a period that ends before it starts', async ({ page }) => {
  test.slow();
  const sent = await openSignedIn(page, '/audits/a1');
  await expect(page.getByText('Recolha de Evidências')).toHaveCount(0);
  await page.getByRole('button', { name: 'Linha do Tempo' }).click();
  await expect(page.getByText('Início previsto')).toBeVisible();

  await page.goto('/audits');
  await page.getByRole('button', { name: 'Nova Auditoria' }).click();
  await expect(page.getByText('Projeto', { exact: true }).last()).toBeVisible();
  await page.locator('form input[name="title"]').fill('New one');
  await page.locator('form input[name="startDate"]').fill('2026-05-10');
  await page.locator('form input[name="endDate"]').fill('2026-05-09');
  await page.locator('form button[type="submit"]').click();
  await expect(page.getByRole('alert').filter({ hasText: 'A data de fim não pode ser anterior' })).toBeVisible();
  expect(sent).toEqual([]);
});
