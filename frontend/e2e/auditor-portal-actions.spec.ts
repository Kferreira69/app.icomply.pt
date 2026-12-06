/**
 * auditor-portal-actions.spec.ts
 *
 * The auditor access detail used to close an unrelated audit, said "sent" without sending anything,
 * exported a checklist unlike the screen and gave no way to read or answer the auditor's requests.
 *
 * The API is stubbed, so no backend or test account is needed:
 *   npm run build && npm run test:session
 */

import { readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

const UNRELATED = { id: 'a1', title: 'Someone else audit', status: 'PLANNED', leadAuditor: null, findings: [] };
const LINKED = { id: 'a2', title: 'Linked audit', status: 'IN_PROGRESS', leadAuditor: 'Ana Auditora', findings: [] };

const REQUEST = { id: 'r1', type: 'CLARIFICATION', subject: 'Access reviews', message: 'How often?', status: 'OPEN', createdAt: '2026-12-01T10:00:00Z' };

const SESSION = {
  id: 's1', token: 'tk', isActive: true, auditorName: 'Ana Auditora', auditorEmail: 'ana@example.test',
  permissions: ['EVIDENCE'], expiresAt: '2027-12-31T00:00:00Z', createdAt: '2026-12-01T09:00:00Z', requests: [REQUEST],
};

const EVIDENCE = [{ id: 'e1', title: 'Gestão de acessos 2026', status: 'APPROVED' }];

async function openDetail(page: Page, audits: unknown[], permissions: Record<string, number> = { audits: 2, reports: 2 }) {
  const sent: { method: string; path: string; body: string | null }[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (!['GET', 'OPTIONS'].includes(request.method())) sent.push({ method: request.method(), path: url.pathname, body: request.postData() });
    if (request.method() === 'POST' && url.pathname.endsWith('/document-requests')) {
      return route.fulfill({
        status: 201,
        headers: {
          'access-control-allow-origin': request.headers().origin ?? '*',
          'access-control-allow-credentials': 'true',
        },
        contentType: 'application/json',
        body: JSON.stringify({ id: 'r9', status: 'NOT_SENT', recipientEmail: 'owner@example.test' }),
      });
    }
    let body: unknown = [];
    if (url.pathname.endsWith('/legal/status')) body = { dpa: { required: false }, unreadNotices: 0 };
    else if (url.pathname.endsWith('/permissions/me')) body = permissions;
    else if (url.pathname.endsWith('/auditor-portal/sessions')) body = [SESSION];
    else if (url.pathname.endsWith('/audits')) body = audits;
    else if (url.pathname.endsWith('/evidence')) body = EVIDENCE;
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
  await page.goto('/auditor-sessions');
  await page.getByRole('button', { name: 'Detalhes' }).click();
  return sent;
}

test('with no audit of this auditor, no other audit can be opened or closed', async ({ page }) => {
  test.slow();
  await openDetail(page, [UNRELATED]);
  await expect(page.getByText('Nenhuma auditoria ligada a este acesso.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver auditoria' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Ações', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Marcar como concluída' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Gerar relatório de auditoria' })).toHaveCount(0);
});

test('closing names the linked audit and changes only that one', async ({ page }) => {
  test.slow();
  const sent = await openDetail(page, [UNRELATED, LINKED]);
  await page.getByRole('button', { name: 'Ações', exact: true }).click();
  await page.getByRole('button', { name: 'Marcar como concluída' }).click();
  await expect(page.locator('strong', { hasText: 'Linked audit' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar' }).click();

  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].path.endsWith('/audits/a2')).toBe(true);
});

test('requesting documents is recorded on the linked audit and says what happened to the email', async ({ page }) => {
  test.slow();
  const sent = await openDetail(page, [LINKED]);
  await page.getByRole('button', { name: 'Ações', exact: true }).click();
  await page.getByRole('button', { name: 'Solicitar documentação adicional' }).click();
  const dialog = page.getByRole('dialog', { name: 'Solicitar Documentação Adicional' });
  await dialog.locator('input[name="recipient"]').fill('owner@example.test');
  await dialog.locator('textarea[name="docs"]').fill('Access policy');
  await dialog.getByRole('button', { name: 'Enviar pedido' }).click();

  await expect(dialog.getByText('Pedido registado, email não enviado')).toBeVisible();
  expect(sent).toHaveLength(1);
  expect(sent[0].path.endsWith('/audits/a2/document-requests')).toBe(true);
  expect(JSON.parse(sent[0].body!)).toMatchObject({ recipient: 'owner@example.test', documents: 'Access policy' });
});

test('with no linked audit there is nowhere to record a request, so none is offered', async ({ page }) => {
  test.slow();
  await openDetail(page, [UNRELATED]);
  await page.getByRole('button', { name: 'Ações', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Exportar checklist' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Solicitar documentação adicional' })).toHaveCount(0);
});

test('who can only read audits is not offered the request buttons', async ({ page }) => {
  test.slow();
  await openDetail(page, [LINKED], { audits: 1, reports: 1 });
  await page.getByRole('button', { name: 'Ações', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Solicitar documentação adicional' })).toHaveCount(0);
});

test('the exported checklist matches the screen', async ({ page }) => {
  test.slow();
  await openDetail(page, [LINKED]);
  await page.getByRole('button', { name: 'Ações', exact: true }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Exportar checklist' }).click(),
  ]);
  const csv = readFileSync(await download.path(), 'utf8');
  expect(csv).toContain('"Gestão de Riscos","✅ Disponível","Gestão de acessos 2026"');
  expect(csv).toContain('"Continuidade de Negócio","❌ Em falta",""');
});

test('the requests of the auditor can be read and answered', async ({ page }) => {
  test.slow();
  const sent = await openDetail(page, [LINKED]);
  await page.getByRole('button', { name: 'Pedidos (1)' }).click();
  await expect(page.getByText('Access reviews')).toBeVisible();
  await expect(page.getByText('How often?')).toBeVisible();

  // exact: the line "1 pedido por responder" of the card behind is a button too
  const reply = page.getByRole('button', { name: 'Responder', exact: true });
  await expect(reply).toBeDisabled();
  await page.getByRole('textbox', { name: 'Escreva a resposta ao auditor...' }).fill('Every quarter.');
  await reply.click();

  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ method: 'PUT' });
  expect(sent[0].path.endsWith('/auditor-portal/requests/r1/respond')).toBe(true);
  expect(JSON.parse(sent[0].body!)).toEqual({ response: 'Every quarter.' });
});

test('the audit report is only offered to who can generate reports', async ({ page }) => {
  test.slow();
  await openDetail(page, [LINKED], { audits: 2, reports: 1 });
  await page.getByRole('button', { name: 'Ações', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Exportar checklist' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Gerar relatório de auditoria' })).toHaveCount(0);

  await page.unrouteAll();
  await openDetail(page, [LINKED]);
  await page.getByRole('button', { name: 'Ações', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Gerar relatório de auditoria' })).toBeVisible();
});
