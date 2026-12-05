/**
 * dashboard.spec.ts
 *
 * The main dashboard shows only what the organisation recorded, and its shortcuts open the
 * creation form of each page.
 *
 * The API is stubbed, so no backend or test account is needed:
 *   npm run build && npm run test:session
 */

import { test, expect, type Page } from '@playwright/test';
import pt from '../messages/pt.json';

test.use({ storageState: { cookies: [], origins: [] } });

const T = pt.dashboard.exec;

const WRITER = { risks: 2, audits: 2, capa: 2, evidence: 2 };
const READER = { risks: 1, audits: 1, capa: 1, evidence: 1 };

const NO_INCIDENTS = { critical: 0, bySource: { gdpr: 0, nis2: 0, dora: 0, itsm: 0 } };

interface Stub {
  permissions?: Record<string, number>;
  risks?: object[];
  incidents?: object;
  domainScores?: object[];
  scoreTrend?: object[];
  /** answer the reports summary with 403, as for a role without access to reports */
  noReports?: boolean;
}

async function openSignedIn(page: Page, path: string, stub: Stub = {}) {
  const risks = stub.risks ?? [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const is = (end: string) => url.pathname.endsWith(end);
    let body: unknown = [];
    if (is('/legal/status')) body = { dpa: { required: false }, unreadNotices: 0 };
    else if (is('/permissions/me')) body = stub.permissions ?? WRITER;
    else if (is('/organizations/my/dashboard')) {
      body = {
        risks: { open: risks.filter((r: any) => r.status !== 'CLOSED').length },
        capa: { open: 0 },
        incidents: stub.incidents ?? NO_INCIDENTS,
        domainScores: stub.domainScores ?? [],
        scoreTrend: stub.scoreTrend,
      };
    }
    else if (is('/reports/summary')) body = { complianceScore: 64 };
    else if (is('/api/v1/risks')) body = { data: risks, total: risks.length };
    else if (is('/api/v1/tasks') || is('/api/v1/audit-logs') || is('/api/v1/evidence')) body = { data: [], total: 0 };
    const forbidden = stub.noReports && is('/reports/summary');
    await route.fulfill({
      status: request.method() === 'OPTIONS' ? 204 : forbidden ? 403 : 200,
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

const risk = (id: string, riskLevel: string, status: string) => ({
  id, title: `Risk ${id}`, riskLevel, status, category: 'OPERATIONAL', likelihood: 3, impact: 3, inherentScore: 9,
});

test('an organisation with nothing recorded sees no example values', async ({ page }) => {
  test.slow();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openSignedIn(page, '/dashboard');

  const main = page.locator('main');
  await expect(main.getByText('Ainda sem histórico')).toBeVisible();
  await expect(main.getByText('Nenhum risco registado')).toBeVisible();
  await expect(main.getByText('Sem atividade recente')).toBeVisible();
  await expect(main.getByText('Sem prazos nos próximos 14 dias')).toBeVisible();
  await expect(main.getByRole('link', { name: /Incidentes Críticos/ })).toContainText('0');
  expect(errors).toEqual([]);
});

test('closed risks are not counted as critical', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/dashboard', {
    risks: [risk('1', 'CRITICAL', 'IDENTIFIED'), risk('2', 'CRITICAL', 'CLOSED'), risk('3', 'LOW', 'IDENTIFIED')],
  });

  const card = page.locator('main').getByRole('link', { name: /Riscos Abertos/ });
  await expect(card).toContainText('2');
  await expect(card).toContainText('1 crítico');
  await expect(card).not.toContainText('2 críticos');
});

test('the incidents card opens the register that has the incidents', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/dashboard', {
    incidents: { critical: 2, bySource: { gdpr: 0, nis2: 2, dora: 0, itsm: 0 } },
  });

  const card = page.locator('main').getByRole('link', { name: /Incidentes Críticos/ });
  await expect(card).toContainText('2');
  await expect(card).toHaveAttribute('href', '/nis2/incidents');
});

const SHORTCUTS = [
  { label: '+ Novo Risco', path: '/risks', form: 'Registar Risco' },
  { label: '+ Nova Auditoria', path: '/audits', form: 'Nova Auditoria' },
  { label: '+ Nova CAPA', path: '/capa', form: 'Nova Ação Corretiva (CAPA)' },
  { label: '+ Nova Evidência', path: '/evidence', form: 'Carregar Evidência' },
];

for (const { label, path, form } of SHORTCUTS) {
  test(`the shortcut "${label}" opens the creation form`, async ({ page }) => {
    test.slow();
    await openSignedIn(page, '/dashboard');

    await page.locator('main').getByRole('link', { name: label }).click();

    await expect(page.getByRole('heading', { name: form, exact: true })).toBeVisible();
    // used up: reloading the page does not open the form again
    await expect(page).toHaveURL(new RegExp(`${path}$`));
  });
}

test('who can only read gets no shortcuts and no form from the address', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/dashboard', { permissions: READER });
  await expect(page.locator('main').getByText('Ainda sem histórico')).toBeVisible();
  await expect(page.locator('main a[href$="?new=1"]')).toHaveCount(0);

  const permissions = page.waitForResponse((r) => r.url().endsWith('/permissions/me') && r.request().method() === 'GET');
  await page.goto('/capa?new=1');
  await permissions;
  // the page is there, with nothing to create from
  await expect(page.locator('main').getByText('Nenhuma CAPA registada')).toBeVisible();
  await expect(page.locator('main').getByRole('button', { name: 'Nova CAPA' })).toHaveCount(0);
  await page.waitForTimeout(1000); // time for a form to open, if it wrongly did
  await expect(page.getByRole('heading', { name: 'Nova Ação Corretiva (CAPA)' })).toHaveCount(0);
});

test('the cards, the frameworks and the shortcuts show what the API answered', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/dashboard', { domainScores: [{ domain: 'GDPR', score: 85 }] });

  const main = page.locator('main');
  const score = main.locator('a[href="/reports"]').filter({ hasText: T.complianceScore });
  await expect(score.getByText('64%', { exact: true })).toBeVisible();
  for (const title of [T.complianceScore, pt.dashboard.kpi.openRisks, T.activeAudits, T.pendingCapas, T.upcoming30, T.criticalIncidents]) {
    await expect(main.getByTitle(title, { exact: true })).toBeVisible();
  }
  await expect(main.getByRole('heading', { name: T.frameworkCoverage })).toBeVisible();
  await expect(main.getByText('85%', { exact: true })).toBeVisible();
  await expect(main.getByText('ISO 27001', { exact: true })).toBeVisible();

  for (const label of [T.newRisk, T.newAudit, T.newCapa, T.newEvidence]) {
    const link = main.getByRole('link', { name: label });
    await expect(link).toHaveText(label);
    // the label already starts with "+": a plus icon as well would show it twice
    await expect(link.locator('svg.lucide-plus')).toHaveCount(0);
  }
});

test('the trend chart draws the history when there is one', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/dashboard', { scoreTrend: [{ month: 'Out', score: 60 }, { month: 'Nov', score: 78 }] });

  await expect(page.locator('main .recharts-line-curve')).toBeVisible();
});

test('without access to reports the compliance score is not shown as 0%', async ({ page }) => {
  test.slow();
  await openSignedIn(page, '/dashboard', { noReports: true });

  const card = page.locator('main a[href="/reports"]').filter({ hasText: T.complianceScore });
  await expect(card).toContainText('—');
  await expect(card).toContainText(T.noData);
  await expect(card).not.toContainText('%');
});

test('the dashboard renders on a phone-sized screen', async ({ page }) => {
  test.slow();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 375, height: 812 });
  await openSignedIn(page, '/dashboard');

  await expect(page.locator('main').getByTitle(T.complianceScore, { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
