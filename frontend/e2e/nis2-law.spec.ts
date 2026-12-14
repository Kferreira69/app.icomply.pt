/**
 * nis2-law.spec.ts
 *
 * The NIS2 notification screens with the Portuguese deadlines (Decreto-Lei n.º 125/2025):
 * the four notifications, the dates they count from and what each button allows.
 *
 * The API is stubbed, so no backend or test account is needed:
 *   npm run build && npm run test:session
 */

import { test, expect, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

type Handler = (method: string, path: string, body: any) => unknown;

async function openSignedIn(page: Page, path: string, handler: Handler) {
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const method = request.method();
    const api = new URL(request.url()).pathname.replace(/^.*\/api\/v1/, '');
    let body: unknown = method === 'OPTIONS' ? undefined : handler(method, api, request.postDataJSON());
    if (body === undefined) {
      if (api === '/legal/status') body = { dpa: { required: false }, unreadNotices: 0 };
      else if (api === '/permissions/me') body = { nis2: 2 };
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

const HOUR = 3600_000;

/** An incident found two hours ago, nothing sent yet and the impact still going on. */
function incident(extra: Record<string, unknown> = {}) {
  const detected = new Date(Date.now() - 2 * HOUR);
  const due = (hours: number) => new Date(detected.getTime() + hours * HOUR).toISOString();
  return {
    id: 'i1', incidentRef: 'NIS2-INC-000001', title: 'Ransomware on the file server', description: 'Encrypted shares',
    severity: 'HIGH', status: 'DRAFT', detectionDate: detected.toISOString(), incidentDate: detected.toISOString(),
    affectedSystems: [], affectedServices: [], regime: 'PT', resolvedInTwoHours: false,
    significantAt: null, impactEndedAt: null, resolvedAt: null,
    stages: [
      { key: 'EARLY_WARNING', sentAt: null, due: due(24), required: true, canRegister: true },
      { key: 'INITIAL_REPORT', sentAt: null, due: due(72), required: false, canRegister: false },
      { key: 'IMPACT_END', sentAt: null, due: null, required: true, canRegister: false },
      { key: 'FINAL_REPORT', sentAt: null, due: null, required: true, canRegister: false },
    ],
    ...extra,
  };
}

test('the deadlines tab shows the four notifications and saves the date the impact ended', async ({ page }) => {
  test.slow();
  let saved: any;
  await openSignedIn(page, '/nis2', (method, api, body) => {
    if (method === 'PUT' || method === 'PATCH') { saved = body; return {}; }
    if (api === '/nis2-incidents') return [incident()];
    if (api === '/nis2/dashboard') return {};
    return undefined;
  });

  await page.getByRole('button', { name: 'Prazos / Notificações' }).click();
  for (const label of ['Notificação inicial (24h)', 'Atualização (72h)', 'Fim de impacto significativo (24h)', 'Relatório final (30 dias úteis)']) {
    await expect(page.locator('main').getByText(label, { exact: true })).toBeVisible();
  }
  await expect(page.getByText('Notificações Iniciais Pendentes')).toBeVisible();

  await page.getByLabel('Fim do impacto significativo').fill('2026-01-05T10:00');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect.poll(() => saved).toBeTruthy();
  // Only the date that was changed is sent.
  expect(Object.keys(saved)).toEqual(['impactEndedAt']);
});

test('the notifications screen follows the Portuguese stages', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/nis2/incidents', (_method, api) => {
    if (api === '/nis2-incidents/regime') return { regime: 'PT' };
    if (api === '/nis2-incidents/i1') return incident();
    if (api === '/nis2-incidents') return [incident()];
    return undefined;
  });

  await expect(page.getByText('DL 125/2025, arts. 40.º a 44.º')).toBeVisible();
  await page.getByRole('button', { name: /Ransomware on the file server/ }).click();

  await expect(page.getByRole('button', { name: 'Registar envio: Notificação inicial (24h)' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Registar envio: Fim de impacto significativo (24h)' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Registar envio: Relatório final (30 dias úteis)' })).toBeDisabled();
  await expect(page.getByText('À espera do fim do impacto')).toBeVisible();
  // The 72 h update is only made when needed: it is never shown as expired.
  await expect(page.getByText('Se necessária').first()).toBeVisible();
  await expect(page.getByText('EXPIRADO')).toHaveCount(0);
});

test('outside Portugal the three stages of the directive stay', async ({ page }) => {
  test.slow();
  const detected = new Date(Date.now() - HOUR).toISOString();
  const eu = incident({
    regime: 'EU',
    stages: ['EARLY_WARNING', 'INITIAL_REPORT', 'FINAL_REPORT'].map((key, i) => (
      { key, sentAt: null, due: detected, required: true, canRegister: i === 0 }
    )),
  });
  await openSignedIn(page, '/nis2/incidents', (_method, api) => {
    if (api === '/nis2-incidents/regime') return { regime: 'EU' };
    if (api === '/nis2-incidents/i1') return eu;
    if (api === '/nis2-incidents') return [eu];
    return undefined;
  });

  await page.getByRole('button', { name: /Ransomware on the file server/ }).click();
  await expect(page.getByText('DL 125/2025, arts. 40.º a 44.º')).toHaveCount(0);
  await expect(page.getByText('Datas que contam os prazos')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Fim de impacto/ })).toHaveCount(0);
});
