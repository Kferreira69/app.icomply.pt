/**
 * channel-team-changes.spec.ts
 *
 * Whistleblowing channel: the team and case forms after changes to the team or to accounts.
 *
 * The API is stubbed, so no backend or test account is needed:
 *   npm run build && npm run test:session
 */

import { test, expect, type Page } from '@playwright/test';
import pt from '../messages/pt.json';

test.use({ storageState: { cookies: [], origins: [] } });

const t = pt.denuncias;
const officer = { id: 'officer', name: 'Ana Costa', twoStep: true };
const handler = { id: 'handler', name: 'Carla Esteves', twoStep: true };
/** Someone who is not among who can be chosen. */
const gone = (id: string) => ({ id, name: `Pessoa ${id}` });

const report = (team: object) => ({
  id: 'r1', referenceCode: 'DEN-2026-ENSAIO', subject: 'Faturas duplicadas', description: 'Ensaio.', category: 'FRAUD',
  status: 'UNDER_INVESTIGATION', isAnonymous: true, createdAt: '2026-12-01T10:00:00Z',
  ackDeadline: '2026-12-08T10:00:00Z', resolutionDeadline: '2027-03-01T10:00:00Z', timeline: [], persons: [],
  assignedTo: null, team: { support: [], canAssign: true, available: [officer, handler], ...team },
});

const channel = (over: object = {}) => ({
  restricted: true, numbersOnly: false, adminsInTeam: [], canDesignate: true, myRole: 'OFFICER', needsTwoStep: false,
  officer, deputy: null, handlers: [handler], candidates: [officer, handler], ...over,
});

/** Opens the channel page; returns what the screen sent with PUT. */
async function open(page: Page, state: { channel?: object; team?: object }) {
  const sent: Array<{ path: string; body: any }> = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^.*\/api\/v1/, '');
    let body: unknown = [];
    if (request.method() === 'PUT') sent.push({ path, body: request.postDataJSON() });
    if (path === '/legal/status') body = { dpa: { required: false }, unreadNotices: 0 };
    else if (path === '/permissions/me') body = { denuncias: 2 };
    else if (path === '/feature-flags/public') body = {};
    else if (path === '/whistleblow/channel') body = channel(state.channel);
    else if (path === '/whistleblow/dashboard') body = null;
    else if (path === '/whistleblow/reports') body = { reports: [report(state.team ?? {})] };
    else if (path === '/whistleblow/reports/r1') body = report(state.team ?? {});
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
  await page.evaluate((auth) => {
    localStorage.setItem('icomply-auth', JSON.stringify({ state: auth, version: 0 }));
    document.cookie = 'icomply-auth-session=1; path=/; SameSite=Lax';
  }, {
    user: {
      id: 'officer', email: 'user@example.test', firstName: 'Ana', lastName: 'Costa', role: 'ADMIN', organizationId: 'o1',
      organization: { id: 'o1', name: 'Test', slug: 'test', plan: 'ENTERPRISE' },
    },
    accessToken: 'test-access-token', refreshToken: 'test-refresh-token',
    isAuthenticated: true, rememberMe: false, rememberMeStoredAt: null,
  });
  await page.goto('/denuncias');
  return sent;
}

async function openCase(page: Page) {
  await page.getByRole('button', { name: t.tabReports, exact: true }).click();
  await page.getByText('DEN-2026-ENSAIO').first().click();
  await expect(page.getByRole('heading', { name: t.channel.caseTeam })).toBeVisible();
}

const save = (page: Page) => page.getByRole('button', { name: t.channel.saveAssignment });

test('a case whose handler left the team can be given to someone else, with the reason', async ({ page }) => {
  test.slow();
  const sent = await open(page, { team: { handler: null, assigned: true } });
  await openCase(page);

  await expect(page.getByText(t.channel.handlerGone)).toBeVisible();
  await page.getByRole('combobox', { name: t.channel.handler }).selectOption('handler');
  await expect(save(page)).toBeDisabled();
  await page.getByPlaceholder(t.channel.reassignReason).fill('Saiu da equipa.');
  await save(page).click();

  await expect.poll(() => sent).toEqual([
    { path: '/whistleblow/reports/r1/team', body: { handlerId: 'handler', supportIds: [], reason: 'Saiu da equipa.' } },
  ]);
});

test('it can also be left unassigned', async ({ page }) => {
  test.slow();
  const sent = await open(page, { team: { handler: null, assigned: true } });
  await openCase(page);

  await page.getByPlaceholder(t.channel.reassignReason).fill('Saiu da equipa.');
  await save(page).click();

  await expect.poll(() => sent.map((s) => s.body)).toEqual([{ handlerId: null, supportIds: [], reason: 'Saiu da equipa.' }]);
});

test('only who can be chosen is saved, as handler and as support', async ({ page }) => {
  test.slow();
  const sent = await open(page, { team: { handler: gone('inactive'), assigned: true, support: [gone('inactive2')] } });
  await openCase(page);

  await page.getByRole('combobox', { name: t.channel.handler }).selectOption('handler');
  await page.getByPlaceholder(t.channel.reassignReason).fill('Conta desativada.');
  await save(page).click();

  await expect.poll(() => sent.map((s) => s.body)).toEqual([{ handlerId: 'handler', supportIds: [], reason: 'Conta desativada.' }]);
});

test('support can be saved after a change of team', async ({ page }) => {
  test.slow();
  const sent = await open(page, { team: { handler, assigned: true, support: [gone('inactive')] } });
  await openCase(page);

  await expect(page.getByText(t.channel.handlerGone)).toHaveCount(0);
  await expect(page.getByPlaceholder(t.channel.reassignReason)).toHaveCount(0);
  await save(page).click();

  await expect.poll(() => sent.map((s) => s.body)).toEqual([{ handlerId: 'handler', supportIds: [], reason: '' }]);
});

test('the team can be saved after a deputy or a handler was deactivated', async ({ page }) => {
  test.slow();
  const sent = await open(page, { channel: { deputy: gone('deputy'), handlers: [handler, gone('inactive')] } });
  await page.getByRole('button', { name: t.tabTeam }).click();
  await page.getByRole('button', { name: t.channel.save }).click();

  await expect.poll(() => sent).toEqual([
    { path: '/whistleblow/channel', body: { officerId: 'officer', deputyId: null, handlerIds: ['handler'] } },
  ]);
});

test('a deactivated officer has to be replaced before the team is saved', async ({ page }) => {
  test.slow();
  await open(page, { channel: { officer: gone('officer-old') } });
  await page.getByRole('button', { name: t.tabTeam }).click();

  const button = page.getByRole('button', { name: t.channel.save });
  await expect(button).toBeDisabled();
  await page.locator('select').first().selectOption('officer');
  await expect(button).toBeEnabled();
});
