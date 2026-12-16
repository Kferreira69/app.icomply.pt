/**
 * access-errors.spec.ts
 *
 * Whenever access is refused (no permission, not in the plan, a page that does not exist, a session that ended),
 * the app says why in the customer's words, never with the code and never with a blank page.
 *
 * The API is stubbed, so no backend or test account is needed:
 *   npm run build && npm run test:session
 */

import { test, expect, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

const FLAGS = { audits: 'STARTER', aml: 'PROFESSIONAL', tasks: 'FREE' };

const MODULES = [
  'diagnostic', 'projects', 'tasks', 'risks', 'evidence', 'audits', 'capa', 'policies', 'reports', 'soa', 'nis2', 'dora',
  'gdpr', 'vendors', 'iguard', 'aiAssistant', 'trustCenter', 'excelImport', 'denuncias', 'hrCompliance', 'aiGovernance',
  'esg', 'bcp', 'itsm', 'aml', 'iso27701', 'soc2', 'cis', 'tisax', 'antiBribery', 'workforce', 'quality',
  'environment', 'regulatoryChange', 'governance', 'automation', 'approvals',
];
const everyModule = (level: number, changes: Record<string, number> = {}) =>
  ({ ...Object.fromEntries(MODULES.map((m) => [m, level])), ...changes });

/** Reads only risks, policies and the workforce. */
const READER = everyModule(0, { risks: 1, policies: 1, workforce: 1 });

type Answer = { status: number; body?: unknown };
/** What the stub answers for a request, when the test wants something other than an empty 200. */
type Override = (path: string, method: string) => Answer | undefined;

interface Opened { requests: string[] }

async function open(page: Page, path: string, role: string, permissions: Record<string, number>, override?: Override): Promise<Opened> {
  const opened: Opened = { requests: [] };
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const apiPath = url.pathname.replace(/^.*\/api\/v1/, '');
    if (request.method() !== 'OPTIONS') opened.requests.push(`${request.method()} ${apiPath}`);

    let answer: Answer = { status: 200, body: [] };
    if (apiPath === '/legal/status') answer = { status: 200, body: { dpa: { required: false }, unreadNotices: 0 } };
    else if (apiPath === '/permissions/me') answer = { status: 200, body: permissions };
    else if (apiPath === '/feature-flags/public') answer = { status: 200, body: FLAGS };
    else if (apiPath === '/licensing/my') answer = { status: 200, body: null };
    else {
      const custom = request.method() === 'OPTIONS' ? undefined : override?.(apiPath, request.method());
      if (custom) answer = custom;
    }
    await route.fulfill({
      status: request.method() === 'OPTIONS' ? 204 : answer.status,
      headers: {
        'access-control-allow-origin': request.headers().origin ?? '*',
        'access-control-allow-credentials': 'true',
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE',
      },
      contentType: 'application/json',
      body: JSON.stringify(answer.body ?? {}),
    });
  });

  await page.goto('/login');
  await page.evaluate(([state]) => {
    localStorage.setItem('icomply-auth', JSON.stringify({ state, version: 0 }));
    document.cookie = 'icomply-auth-session=1; path=/; SameSite=Lax';
  }, [{
    user: {
      id: 'u1', email: 'user@example.test', firstName: 'Test', lastName: 'User', role, organizationId: 'o1',
      organization: { id: 'o1', name: 'Test', slug: 'test', plan: 'ENTERPRISE' },
    },
    accessToken: 'test-access-token',
    refreshToken: 'test-refresh-token',
    isAuthenticated: true,
    rememberMe: false,
    rememberMeStoredAt: null,
  }] as const);
  await page.goto(path);
  return opened;
}

const denied = (page: Page) => page.locator('[data-access="denied"]');
const banner = (page: Page) => page.locator('[data-access="banner"]');

/** No code of the server in the words of the screen. */
async function noRawCodes(page: Page) {
  const text = await page.locator('main, body').first().innerText();
  expect(text).not.toMatch(/\b(401|403|404)\b/);
  expect(text).not.toMatch(/Forbidden|Unauthorized|Not Found|Access denied/);
}

test('an address typed by hand that the role cannot open says why and to whom to turn', async ({ page }) => {
  await open(page, '/integrations', 'CISO', everyModule(2));
  await expect(denied(page)).toBeVisible();
  await expect(denied(page)).toHaveAttribute('data-why', 'adminsOnly');
  await expect(denied(page).getByRole('heading')).toContainText('Sem acesso');
  await expect(denied(page)).toContainText('administradores da organização');
  await expect(denied(page)).toContainText('CISO');
  await expect(denied(page)).toContainText('peça a um administrador da sua organização');
  await expect(denied(page).getByRole('link', { name: 'Ir para o painel' })).toBeVisible();
  await noRawCodes(page);
});

test('the page of a module the role does not have says so, with the name of the page', async ({ page }) => {
  const opened = await open(page, '/dora', 'VIEWER', READER);
  await expect(denied(page)).toHaveAttribute('data-why', 'noModule');
  await expect(denied(page).getByRole('heading')).toContainText('DORA');
  await expect(denied(page)).toContainText('Visualizador');
  // the page was never opened: nothing was asked of the server on its behalf
  expect(opened.requests.filter((r) => r.includes('/dora'))).toEqual([]);
  await noRawCodes(page);
});

test('a role that may read but not write is told that the page needs permission to edit', async ({ page }) => {
  await open(page, '/ai-assistant', 'TECNICO_IT', everyModule(1));
  await expect(denied(page)).toHaveAttribute('data-why', 'readOnly');
  await expect(denied(page)).toContainText('só pode consultar');
});

test('administrators open the stored integrations; the screen does not get in their way', async ({ page }) => {
  await open(page, '/integrations', 'ADMIN', everyModule(2));
  await expect(page.locator('main')).toBeVisible();
  await expect(denied(page)).toHaveCount(0);
});

test('an address that does not exist is explained inside the app, with the menu around it and where to go', async ({ page }) => {
  await open(page, '/isto-nao-existe', 'VIEWER', READER);
  const card = page.locator('[data-access="not-found"]');
  await expect(card).toBeVisible();
  await expect(card.getByRole('heading')).toHaveText('Esta página não existe');
  await expect(card.getByRole('link', { name: 'Painel' })).toHaveAttribute('href', '/dashboard');
  await expect(card.getByRole('link', { name: 'Pesquisar na aplicação' })).toBeVisible();
  await expect(card.getByRole('link', { name: 'Centro de ajuda' })).toBeVisible();
  // the shell is still there
  await expect(page.getByRole('navigation', { name: 'Áreas' })).toBeVisible();
  await noRawCodes(page);
});

test('a request of the page that is refused is said at the top of the page, not left as an empty block', async ({ page }) => {
  await open(page, '/risks', 'VIEWER', READER, (path) =>
    path.startsWith('/risks') ? { status: 403, body: { statusCode: 403, message: 'Forbidden resource' } } : undefined);
  await expect(banner(page)).toBeVisible();
  await expect(banner(page)).toHaveAttribute('data-kinds', 'forbidden');
  await expect(banner(page)).toContainText('não está disponível para o seu perfil');
  await noRawCodes(page);
  await banner(page).getByRole('button', { name: 'Fechar' }).click();
  await expect(banner(page)).toHaveCount(0);
});

test('a refusal because of the plan says so in those words', async ({ page }) => {
  await open(page, '/risks', 'ADMIN', everyModule(2), (path) =>
    path.startsWith('/risks')
      ? { status: 403, body: { statusCode: 403, message: 'Esta funcionalidade não está incluída no plano da organização. Fale com a iComply para a ativar.' } }
      : undefined);
  await expect(banner(page)).toHaveAttribute('data-kinds', 'plan');
  await expect(banner(page)).toContainText('não faz parte do seu plano');
});

test('a suspended licence is not described as read-only', async ({ page }) => {
  await open(page, '/risks', 'ADMIN', everyModule(2), (path) =>
    path.startsWith('/risks')
      ? { status: 403, body: { statusCode: 403, message: 'O acesso está suspenso. Veja Definições → Faturação ou contacte o suporte.' } }
      : undefined);
  await expect(banner(page)).toHaveAttribute('data-kinds', 'suspended');
  await expect(banner(page)).toContainText('O acesso está suspenso');
  await expect(banner(page)).toContainText('não é possível consultar nem alterar');
  await expect(banner(page)).not.toContainText('só permite consultar');
  await expect(banner(page).getByRole('link', { name: 'Ir para o painel' })).toHaveCount(0);
});

test('a record that is gone says so', async ({ page }) => {
  await open(page, '/risks', 'ADMIN', everyModule(2), (path) =>
    path.startsWith('/risks') ? { status: 404, body: { statusCode: 404, message: 'Not Found' } } : undefined);
  await expect(banner(page)).toHaveAttribute('data-kinds', 'notFound');
  await expect(banner(page)).toContainText('já não existe');
  await noRawCodes(page);
});

test('a change that is refused is explained in the words of the app, not with the sentence of the server', async ({ page }) => {
  await open(page, '/dashboard', 'VIEWER', READER);
  await expect(page.getByRole('navigation', { name: 'Áreas' })).toBeVisible();
  const toast = page.getByRole('alert').filter({ hasText: 'permissão' });
  // the toaster listens once the page is hydrated: send the same event until it is heard
  await expect(async () => {
    await page.evaluate(() => {
      window.dispatchEvent(new CustomEvent('icomply:error', { detail: { message: '', kind: 'forbidden' } }));
    });
    await expect(toast).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await expect(toast).not.toContainText('Forbidden');
});

test('the people list of the tasks is not asked of a profile that cannot assign tasks', async ({ page }) => {
  const opened = await open(page, '/tasks', 'VIEWER', everyModule(1));
  await expect(page.locator('main')).toBeVisible();
  expect(opened.requests.filter((r) => r.endsWith('/tasks/assignees'))).toEqual([]);
  await expect(banner(page)).toHaveCount(0);
});

test('the board reports ask only for the numbers of the modules the profile has, and say which are left out', async ({ page }) => {
  const opened = await open(page, '/board-reports', 'VIEWER', READER);
  await expect(page.locator('[data-access="board-missing"]')).toBeVisible();
  await expect(page.locator('[data-access="board-missing"]')).toContainText('Os números que dependem desses módulos ficam de fora');
  const asked = opened.requests.join('\n');
  expect(asked).not.toMatch(/\/reports\/summary|\/capa\b|\/audits\b/);
  await expect(banner(page)).toHaveCount(0);
});

for (const path of ['/denuncias/estadoo', '/denuncias/submetr?org=exemplo', '/dsar']) {
  test(`without a session, a mistyped public address is not found and does not ask to sign in: ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('[data-access="not-found"]')).toBeVisible();
    // the redirect to the sign-in screen used to happen right after the page took over: give it the time to
    await page.waitForTimeout(1500);
    expect(new URL(page.url()).pathname).toBe(path.split('?')[0]);
  });
}

test('without a session, a page of the app still asks to sign in', async ({ page }) => {
  await page.goto('/risks');
  await page.waitForURL(/\/login/);
});

test('the sign-in screen says that the session ended, when that is why the person is back', async ({ page }) => {
  await page.goto('/login?reason=expired');
  await expect(page.locator('[data-access="expired"]')).toContainText('A sua sessão expirou');
  await page.goto('/login');
  await expect(page.locator('[data-access="expired"]')).toHaveCount(0);
});
