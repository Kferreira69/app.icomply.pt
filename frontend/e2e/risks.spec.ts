/**
 * risks.spec.ts
 *
 * Tests the /risks page: list view, heatmap view, new-risk modal,
 * form validation, and mocked risk creation.
 *
 * Runs authenticated via the 'chromium' project (storageState from global-setup).
 */

import { test, expect } from '@playwright/test';
import pt from '../messages/pt.json';
import { apiPath, fulfillJson, mockApi } from './fixtures/api';

// ── Helpers ────────────────────────────────────────────────────

/** Intercept the risks list and heatmap APIs with an empty payload */
async function mockEmptyRisksList(page: import('@playwright/test').Page) {
  await mockApi(page, 'GET', '/risks', () => ({ data: [], total: 0 }));
  await mockHeatmap(page, {});
}

async function mockHeatmap(page: import('@playwright/test').Page, summary: Record<string, number>) {
  await mockApi(page, 'GET', '/risks/heatmap', () => ({ summary, matrix: {} }));
}

/** Intercept the risks list API with sample risks */
async function mockRisksList(page: import('@playwright/test').Page) {
  await mockHeatmap(page, { critical: 0, high: 1, medium: 1, low: 0 });
  await mockApi(page, 'GET', '/risks', () => ({
    data: [
      {
        id: 'risk-1',
        title: 'Acesso não autorizado a dados',
        category: 'Segurança de Informação',
        description: 'Risco de acesso não autorizado',
        likelihood: 'LIKELY',
        impact: 'MAJOR',
        status: 'IDENTIFIED',
        inherentScore: 16,
        riskLevel: 'HIGH',
        dueDate: null,
      },
      {
        id: 'risk-2',
        title: 'Falha no sistema de backup',
        category: 'Operacional',
        description: 'Risco operacional',
        likelihood: 'POSSIBLE',
        impact: 'MODERATE',
        status: 'ASSESSED',
        inherentScore: 9,
        riskLevel: 'MEDIUM',
        dueDate: null,
      },
    ],
    total: 2,
  }));
}

const modal = (page: import('@playwright/test').Page, title: string) =>
  page.locator('.fixed.inset-0').filter({ has: page.getByRole('heading', { name: title }) });

async function openNewRiskModal(page: import('@playwright/test').Page) {
  await page.locator('main').getByRole('button', { name: pt.risks.registerRisk }).click();
  await expect(modal(page, pt.risks.registerRisk)).toBeVisible({ timeout: 5_000 });
  return modal(page, pt.risks.registerRisk);
}

// ── Tests ──────────────────────────────────────────────────────

test.describe('/risks page', () => {
  test('loads and shows the list view by default', async ({ page }) => {
    await mockRisksList(page);
    await page.goto('/risks');

    await expect(page.locator('main table')).toBeVisible({ timeout: 10_000 });
  });

  test('shows empty state when there are no risks', async ({ page }) => {
    await mockEmptyRisksList(page);
    await page.goto('/risks');

    await expect(page.locator('main td').filter({ hasText: pt.risks.noRisks })).toBeVisible({ timeout: 10_000 });
  });

  test('displays risk rows when API returns data', async ({ page }) => {
    await mockRisksList(page);
    await page.goto('/risks');

    const rows = page.locator('table tbody tr');
    await expect(rows).toHaveCount(2, { timeout: 10_000 });
    // highest score first
    await expect(rows.first()).toContainText('Acesso não autorizado');
  });

  test('switches to heatmap view', async ({ page }) => {
    await mockRisksList(page);
    await page.goto('/risks');

    await page.locator('main').getByRole('button', { name: pt.risks.viewHeatmap, exact: true }).click();

    await expect(page.locator('main').getByText(pt.risks.heatmapAxisShort)).toBeVisible({ timeout: 5_000 });
    await expect(page.locator('main').getByText(pt.risks.legendLow)).toBeVisible();
    await expect(page.locator('main table')).toHaveCount(0);
  });

  test('summary KPI cards render (Critical/High/Medium/Low)', async ({ page }) => {
    await mockRisksList(page);
    await mockHeatmap(page, { critical: 1, high: 2, medium: 3, low: 4 }); // the last mock wins
    await page.goto('/risks');

    const cards = page.locator('main .grid button.rounded-xl.border-2');
    await expect(cards).toHaveCount(4, { timeout: 8_000 });
    await expect(cards.locator('p:first-child')).toHaveText(['1', '2', '3', '4']);
  });
});

test.describe('New risk modal', () => {
  test.beforeEach(async ({ page }) => {
    await mockRisksList(page);
    await page.goto('/risks');
  });

  test('opens when the register risk button is clicked', async ({ page }) => {
    await openNewRiskModal(page);
  });

  test('has title, likelihood, and impact fields', async ({ page }) => {
    const dialog = await openNewRiskModal(page);

    await expect(dialog.getByPlaceholder(pt.risks.titlePlaceholder)).toBeVisible();
    await expect(dialog.locator('select[name="likelihood"]')).toBeVisible();
    await expect(dialog.locator('select[name="impact"]')).toBeVisible();
  });

  test('can be closed with the cancel button', async ({ page }) => {
    const dialog = await openNewRiskModal(page);

    await dialog.getByRole('button', { name: pt.common.cancel }).click();

    await expect(dialog).toHaveCount(0);
  });

  test('creates a risk with valid data and closes modal on success', async ({ page }) => {
    let sent: Record<string, unknown> | null = null;
    await page.route(apiPath('/risks'), async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      sent = route.request().postDataJSON();
      await fulfillJson(route, { id: 'new-risk-1', ...sent, status: 'IDENTIFIED', inherentScore: 9 }, 201);
    });

    const dialog = await openNewRiskModal(page);

    await dialog.getByPlaceholder(pt.risks.titlePlaceholder).fill('Risco de Teste');
    await dialog.locator('select[name="likelihood"]').selectOption('POSSIBLE');
    await dialog.locator('select[name="impact"]').selectOption('MODERATE');
    await dialog.locator('button[type="submit"]').click();

    // Modal should close after success (mutation onSuccess calls onClose)
    await expect(dialog).toHaveCount(0, { timeout: 8_000 });
    expect(sent).toMatchObject({ title: 'Risco de Teste', likelihood: 'POSSIBLE', impact: 'MODERATE' });
  });
});

test.describe('Edit risk modal', () => {
  test('opens when clicking the edit pencil icon on a row', async ({ page }) => {
    await mockRisksList(page);
    await page.goto('/risks');

    const firstRow = page.locator('table tbody tr').first();
    await firstRow.getByRole('button', { name: pt.common.edit, exact: true }).click({ timeout: 10_000 });

    const dialog = modal(page, pt.risks.editRisk);
    await expect(dialog).toBeVisible({ timeout: 5_000 });
    await expect(dialog.locator('input[name="title"]')).toHaveValue('Acesso não autorizado a dados');
  });
});
