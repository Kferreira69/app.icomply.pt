/**
 * audits-actions.spec.ts
 *
 * "Request evidence" and "Request additional documentation" send an email to the person asked, record
 * the request on the audit and say what happened (sent, recorded but not sent, failed, refused); the
 * PDF export carries today's date.
 *
 * The API is stubbed, so no backend or test account is needed:
 *   npm run build && npm run test:session
 */

import { test, expect, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

const AUDIT = { id: 'a1', title: 'Audit one', type: 'INTERNAL', status: 'PLANNED', findings: [] };

type Stub = {
  requestStatus?: 'SENT' | 'NOT_SENT' | 'FAILED';
  requestRefusal?: string | null;
  requestAborted?: boolean;
  requests?: unknown[];
  permissions?: Record<string, number>;
};

async function openSignedIn(page: Page, path: string, stub: Stub = {}) {
  const sent: { method: string; path: string; body: string | null }[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const cors = {
      'access-control-allow-origin': request.headers().origin ?? '*',
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers': 'authorization, content-type',
      'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (request.method() !== 'GET') sent.push({ method: request.method(), path: url.pathname, body: request.postData() });
    if (request.method() === 'POST' && url.pathname.endsWith('/document-requests')) {
      if (stub.requestAborted) return route.abort('failed');
      if (stub.requestRefusal) {
        return route.fulfill({ status: 400, headers: cors, contentType: 'application/json', body: JSON.stringify({ message: stub.requestRefusal }) });
      }
      return route.fulfill({
        status: 201, headers: cors, contentType: 'application/json',
        body: JSON.stringify({ id: 'r9', status: stub.requestStatus ?? 'SENT', recipientEmail: 'owner@example.test' }),
      });
    }
    let body: unknown = [];
    if (url.pathname.endsWith('/legal/status')) body = { dpa: { required: false }, unreadNotices: 0 };
    else if (url.pathname.endsWith('/permissions/me')) body = stub.permissions ?? { audits: 2 };
    else if (url.pathname.endsWith('/audits/a1/document-requests')) body = stub.requests ?? [];
    else if (url.pathname.endsWith('/audits/a1')) body = AUDIT;
    await route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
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

async function askForDocuments(page: Page) {
  const dialog = page.getByRole('dialog', { name: 'Solicitar Documentação Adicional' });
  await page.getByRole('button', { name: 'Ações do Auditor' }).click();
  await page.getByRole('button', { name: 'Solicitar documentação adicional' }).click();
  await dialog.locator('input[name="recipient"]').fill('owner@example.test');
  await dialog.locator('textarea[name="docs"]').fill('Access policy');
  await dialog.locator('input[name="deadline"]').fill('2999-01-31');
  await dialog.getByRole('button', { name: 'Enviar pedido' }).click();
  return dialog;
}

test('asking for documents sends the request to the server with the recipient, the text and the language', async ({ page }) => {
  test.slow();
  const sent = await openSignedIn(page, '/audits/a1');
  const dialog = page.getByRole('dialog', { name: 'Solicitar Documentação Adicional' });

  await page.getByRole('button', { name: 'Ações do Auditor' }).click();
  await page.getByRole('button', { name: 'Solicitar documentação adicional' }).click();
  // the browser stops an empty form before anything leaves
  await dialog.getByRole('button', { name: 'Enviar pedido' }).click();
  await expect(dialog).toBeVisible();
  expect(sent).toEqual([]);

  await dialog.locator('input[name="recipient"]').fill('owner@example.test');
  await dialog.locator('textarea[name="docs"]').fill('Access policy');
  await dialog.locator('input[name="deadline"]').fill('2999-01-31');
  await dialog.getByRole('button', { name: 'Enviar pedido' }).click();

  await expect(dialog.getByText('Pedido enviado')).toBeVisible();
  await expect(dialog.getByText('owner@example.test', { exact: false })).toBeVisible();
  expect(sent).toHaveLength(1);
  expect(sent[0].path.endsWith('/audits/a1/document-requests')).toBe(true);
  expect(JSON.parse(sent[0].body!)).toEqual({ recipient: 'owner@example.test', documents: 'Access policy', language: 'pt', deadline: '2999-01-31' });
});

test('says so when the request was recorded but this environment cannot send email', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/audits/a1', { requestStatus: 'NOT_SENT' });
  const dialog = await askForDocuments(page);
  await expect(dialog.getByText('Pedido registado, email não enviado')).toBeVisible();
  await expect(dialog.getByText('não tem serviço de email configurado', { exact: false })).toBeVisible();
  await expect(dialog.getByText('Pedido enviado', { exact: true })).toHaveCount(0);
});

test('says so when the email could not be sent, and lets the person try again with the same text', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/audits/a1', { requestStatus: 'FAILED' });
  const dialog = await askForDocuments(page);
  await expect(dialog.getByText('Não foi possível enviar o email')).toBeVisible();
  await expect(dialog.getByText('Pedido enviado', { exact: true })).toHaveCount(0);

  await dialog.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(dialog.locator('input[name="recipient"]')).toHaveValue('owner@example.test');
  await expect(dialog.locator('textarea[name="docs"]')).toHaveValue('Access policy');
});

test('shows the server\'s reason when the request is refused, and keeps the form', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/audits/a1', { requestRefusal: 'Indique um email válido para o destinatário' });
  const dialog = await askForDocuments(page);
  await expect(dialog.getByRole('alert')).toHaveText('Indique um email válido para o destinatário');
  await expect(dialog.locator('textarea[name="docs"]')).toHaveValue('Access policy');
});

test('shows a message, not silence, when the server cannot be reached', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/audits/a1', { requestRefusal: null, requestAborted: true });
  const dialog = await askForDocuments(page);
  await expect(dialog.getByRole('alert')).toHaveText('Não foi possível registar o pedido. Tente de novo.');
});

test('the requests of the audit are listed with what happened to each', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/audits/a1', {
    requests: [
      { id: 'r1', recipientEmail: 'one@example.test', documents: 'Access policy', requestedByName: 'Rui Costa', status: 'SENT', createdAt: '2026-12-05T10:00:00Z', deadline: null },
      { id: 'r2', recipientEmail: 'two@example.test', documents: 'Backup log', requestedByName: 'Rui Costa', status: 'NOT_SENT', createdAt: '2026-12-04T10:00:00Z', deadline: '2999-01-31T00:00:00Z' },
    ],
  });
  await page.getByRole('button', { name: 'Pedidos de documentação' }).click();
  const rows = page.locator('li', { hasText: '@example.test' });
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Enviado');
  await expect(rows.nth(0)).toContainText('Pedido por Rui Costa');
  await expect(rows.nth(1)).toContainText('Não enviado');
  await expect(rows.nth(1)).toContainText('31/01/2999');
});

test('with no requests the list says so', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/audits/a1');
  await page.getByRole('button', { name: 'Pedidos de documentação' }).click();
  await expect(page.getByText('Ainda não há pedidos de documentação nesta auditoria.')).toBeVisible();
});

test('who can only read audits is not offered the request buttons', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/audits/a1', { permissions: { audits: 1 } });
  await page.getByRole('button', { name: 'Ações do Auditor' }).click();
  await expect(page.getByRole('button', { name: 'Exportar checklist' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Solicitar documentação adicional' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Checklist de Evidências' }).click();
  await expect(page.getByRole('button', { name: 'Solicitar evidência' })).toHaveCount(0);
});

test('a missing checklist item starts the request with its name', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/audits/a1');
  await page.getByRole('button', { name: 'Checklist de Evidências' }).click();

  const row = page.locator('main div.gap-3', { has: page.getByRole('button', { name: 'Solicitar evidência' }) }).first();
  const item = (await row.locator('p').first().innerText()).trim();
  await row.getByRole('button', { name: 'Solicitar evidência' }).click();

  await expect(page.getByRole('dialog', { name: 'Solicitar Evidência' }).locator('textarea[name="docs"]')).toHaveValue(item);
});

test('the exported PDF is dated today', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/audits');
  const now = new Date();
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'PDF' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(`icomply-auditorias-${today}.pdf`);
});
