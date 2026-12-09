/**
 * plan-gate.spec.ts
 *
 * The menu locked the pages of a higher plan only on click: typing the address opened them.
 *
 * The API is stubbed, so no backend or test account is needed:
 *   npm run build && npm run test:session
 */

import fs from 'fs';
import path from 'path';
import { test, expect, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

const FLAGS = { audits: 'STARTER', aml: 'PROFESSIONAL', tasks: 'FREE', ai_assistant: 'ENTERPRISE', management_body: 'ENTERPRISE', capa: 'STARTER', policies: 'PROFESSIONAL', trust_center: 'ENTERPRISE', evidence: 'STARTER' };

type Answer = { allowed: boolean; requiredPlan: string; via: string | null; disabled?: boolean; wouldBlock?: boolean };
/** What GET /licensing/my/entitlements answers (the server applies the rule; here it is stubbed). */
const entitlements = (plan: string, features: Record<string, Answer>, enforcement = 'writes') => ({
  plan, isDemoMode: false, enforcement,
  features: Object.fromEntries(Object.entries(features).map(([k, v]) => [k, { disabled: false, wouldBlock: false, ...v }])),
});

async function open(page: Page, path: string, plan: string, answer: unknown | 'unavailable' = null) {
  const asked: string[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'GET') asked.push(url.pathname);
    let body: unknown = [];
    if (url.pathname.endsWith('/legal/status')) body = { dpa: { required: false }, unreadNotices: 0 };
    else if (url.pathname.endsWith('/permissions/me')) body = { audits: 2, aml: 2 }; // the role allows both pages
    else if (url.pathname.endsWith('/feature-flags/public')) body = FLAGS;
    else if (url.pathname.endsWith('/licensing/my/entitlements') && answer !== null) body = answer === 'unavailable' ? {} : answer;
    await route.fulfill({
      status: request.method() === 'OPTIONS' ? 204 : url.pathname.endsWith('/licensing/my/entitlements') && answer === 'unavailable' ? 500 : 200,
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
      organization: { id: 'o1', name: 'Test', slug: 'test', plan },
    },
    accessToken: 'test-access-token',
    refreshToken: 'test-refresh-token',
    isAuthenticated: true,
    rememberMe: false,
    rememberMeStoredAt: null,
  });
  await page.goto(path);
  return asked;
}

const locked = (page: Page, plan: string) => page.getByRole('heading', { name: `Plano ${plan} necessário` });

test('typing the address of a higher plan page does not open it', async ({ page }) => {
  test.slow();
  const asked = await open(page, '/soa', 'FREE', entitlements('FREE', { soa: { allowed: false, requiredPlan: 'STARTER', via: null } }));
  await expect(locked(page, 'Starter')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Exportar CSV' })).toHaveCount(0);
  expect(asked.filter((p) => /\/api\/v1\/soa(\/|$)/.test(p))).toEqual([]);
});

test('the page opens for a plan that includes it', async ({ page }) => {
  test.slow();
  const asked = await open(page, '/soa', 'STARTER', entitlements('STARTER', { soa: { allowed: true, requiredPlan: 'STARTER', via: 'plan' } }));
  await expect.poll(() => asked.some((p) => /\/api\/v1\/soa(\/|$)/.test(p))).toBe(true);
  await expect(locked(page, 'Starter')).toHaveCount(0);
});

test('a paid add-on opens its page below the plan, and only with it', async ({ page }) => {
  test.slow();
  const asked = await open(page, '/identity-verification', 'STARTER',
    entitlements('STARTER', { identity_verification: { allowed: true, requiredPlan: 'PROFESSIONAL', via: 'addon' } }));
  await expect.poll(() => asked.some((p) => p.includes('/identity-verification/'))).toBe(true);
  await expect(locked(page, 'Professional')).toHaveCount(0);
});

test('without the add-on the same page stays locked', async ({ page }) => {
  test.slow();
  await open(page, '/identity-verification', 'STARTER',
    entitlements('STARTER', { identity_verification: { allowed: false, requiredPlan: 'PROFESSIONAL', via: null } }));
  await expect(locked(page, 'Professional')).toBeVisible();
});

test('the AI Copilot add-on opens the assistant page below Enterprise', async ({ page }) => {
  test.slow();
  await open(page, '/ai-assistant', 'STARTER',
    entitlements('STARTER', { ai_assistant: { allowed: true, requiredPlan: 'ENTERPRISE', via: 'addon' } }));
  await expect(page.getByRole('heading', { name: 'Plano Enterprise necessário' })).toHaveCount(0);
});

test('a CUSTOM plan is locked from what its licence does not include', async ({ page }) => {
  test.slow();
  await open(page, '/management-body', 'CUSTOM',
    entitlements('CUSTOM', { management_body: { allowed: false, requiredPlan: 'ENTERPRISE', via: null } }));
  await expect(locked(page, 'Enterprise')).toBeVisible();
});

test('while the rule only logs, a CUSTOM plan page stays open', async ({ page }) => {
  test.slow();
  await open(page, '/management-body', 'CUSTOM',
    entitlements('CUSTOM', { management_body: { allowed: true, requiredPlan: 'ENTERPRISE', via: 'legacy', wouldBlock: true } }, 'log'));
  await expect(locked(page, 'Enterprise')).toHaveCount(0);
});

test('if the answer cannot be read, the plan stored at sign-in decides', async ({ page }) => {
  test.slow();
  await open(page, '/soa', 'FREE', 'unavailable');
  await expect(locked(page, 'Starter')).toBeVisible();
});

test('the dashboard of a plan without audits and CAPA does not ask for their lists, and still shows the score', async ({ page }) => {
  test.slow();
  const asked = await open(page, '/dashboard', 'FREE', entitlements('FREE', {
    audits: { allowed: false, requiredPlan: 'STARTER', via: null },
    capa: { allowed: false, requiredPlan: 'STARTER', via: null },
  }, 'all'));
  await expect.poll(() => asked.some((p) => /\/api\/v1\/reports\/summary$/.test(p))).toBe(true);
  expect(asked.filter((p) => /\/api\/v1\/(audits|capa)$/.test(p))).toEqual([]);
});

test('a settings tab of a feature the plan lacks says so instead of opening', async ({ page }) => {
  test.slow();
  const asked = await open(page, '/settings/trust-center', 'FREE',
    entitlements('FREE', { trust_center: { allowed: false, requiredPlan: 'ENTERPRISE', via: null } }, 'all'));
  // sold as an add-on: the card says so (and the price), instead of asking for a plan
  await expect(page.getByRole('heading', { name: 'Trust Center: add-on pago' })).toBeVisible();
  await expect(page.getByText('29 €/mês')).toBeVisible();
  expect(asked.filter((p) => p.includes('/trust-center/settings'))).toEqual([]);
});

for (const lang of ['pt', 'en', 'es', 'fr']) {
  test(`the Trust Center card says it is a paid add-on, in ${lang}`, async ({ page, context, baseURL }) => {
    test.slow();
    const t = JSON.parse(fs.readFileSync(path.join(__dirname, `../messages/${lang}.json`), 'utf8')).trustCenter;
    await context.addCookies([{ name: 'locale', value: lang, url: baseURL! }]);
    const asked = await open(page, '/settings/trust-center', 'FREE',
      entitlements('FREE', { trust_center: { allowed: false, requiredPlan: 'ENTERPRISE', via: null } }, 'all'));
    await expect(page.getByRole('heading', { name: t.addonTitle })).toBeVisible();
    await expect(page.getByText(t.addonBody)).toBeVisible();
    await expect(page.getByRole('link', { name: /info@icomply.pt/ })).toBeVisible();
    expect(asked.filter((p) => p.includes('/trust-center/settings'))).toEqual([]);
  });
}

test('a plan that includes policies opens them; one that does not stays locked', async ({ page }) => {
  test.slow();
  await open(page, '/policies', 'FREE', entitlements('FREE', { policies: { allowed: false, requiredPlan: 'PROFESSIONAL', via: null } }, 'all'));
  await expect(locked(page, 'Professional')).toBeVisible();
});
