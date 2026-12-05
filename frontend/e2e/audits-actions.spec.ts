/**
 * audits-actions.spec.ts
 *
 * "Request evidence" and "Request additional documentation" used to say "sent" while nothing
 * was sent. They now open the user's email program, and the PDF export carries today's date.
 *
 * The API is stubbed, so no backend or test account is needed:
 *   npm run build && npm run test:session
 */

import { test, expect, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

const AUDIT = { id: 'a1', title: 'Audit one', type: 'INTERNAL', status: 'PLANNED', findings: [] };

async function openSignedIn(page: Page, path: string) {
  // Keep the mailto links the page would hand to the operating system.
  await page.addInitScript(() => {
    const click = HTMLAnchorElement.prototype.click;
    (window as any).mails = [];
    HTMLAnchorElement.prototype.click = function () {
      if (this.href.startsWith('mailto:')) (window as any).mails.push(this.href);
      else click.call(this);
    };
  });
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    let body: unknown = [];
    if (url.pathname.endsWith('/legal/status')) body = { dpa: { required: false }, unreadNotices: 0 };
    else if (url.pathname.endsWith('/permissions/me')) body = { audits: 2 };
    else if (url.pathname.endsWith('/audits/a1')) body = AUDIT;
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
  await page.goto(path);
}

const mails = (page: Page): Promise<string[]> => page.evaluate(() => (window as any).mails);

test('asking for documents prepares an email and needs a recipient and a text', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/audits/a1');
  const dialog = page.getByRole('dialog', { name: 'Solicitar Documentação Adicional' });

  await page.getByRole('button', { name: 'Ações do Auditor' }).click();
  await page.getByRole('button', { name: 'Solicitar documentação adicional' }).click();
  await dialog.getByRole('button', { name: 'Preparar email' }).click();
  await expect(dialog).toBeVisible();
  expect(await mails(page)).toEqual([]);

  await dialog.locator('input[name="recipient"]').fill('owner@example.test');
  await dialog.locator('textarea[name="docs"]').fill('Access policy');
  await dialog.getByRole('button', { name: 'Preparar email' }).click();
  await expect(dialog).toBeHidden();

  const [mail] = await mails(page);
  expect(mail.startsWith('mailto:owner@example.test?subject=')).toBe(true);
  expect(decodeURIComponent(mail)).toContain('Pedido de documentação: Audit one');
  expect(decodeURIComponent(mail)).toContain('Access policy');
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
