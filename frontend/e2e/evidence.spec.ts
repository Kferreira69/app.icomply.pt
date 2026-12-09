/**
 * evidence.spec.ts
 *
 * Tests the /evidence page: list, empty state, upload modal, status filter,
 * and bulk actions.
 *
 * Runs authenticated via the 'chromium' project.
 */

import { test, expect } from '@playwright/test';
import pt from '../messages/pt.json';
import { apiPath, fulfillJson, mockApi } from './fixtures/api';

// ── Mock helpers ───────────────────────────────────────────────

const MOCK_EVIDENCE = [
  {
    id: 'ev-1',
    title: 'Política de Segurança v2.1',
    fileName: 'security-policy-v2.1.pdf',
    fileSize: 204800,
    status: 'APPROVED',
    uploadedBy: { firstName: 'Ana', lastName: 'Silva' },
    createdAt: new Date().toISOString(),
    project: { name: 'ISO 27001' },
  },
  {
    id: 'ev-2',
    title: 'Relatório de Auditoria Q1',
    fileName: 'audit-q1.pdf',
    fileSize: 512000,
    status: 'PENDING',
    uploadedBy: { firstName: 'João', lastName: 'Costa' },
    createdAt: new Date().toISOString(),
    project: null,
  },
];

/** The list answers the status filter and the counters like the API does. */
async function mockEvidenceAPI(
  page: import('@playwright/test').Page,
  evidences = MOCK_EVIDENCE,
) {
  await mockApi(page, 'GET', '/evidence', (url) => {
    const status = url.searchParams.get('status');
    const data = status ? evidences.filter((e) => e.status === status) : evidences;
    return { data, total: data.length };
  });
}

async function openEvidencePage(page: import('@playwright/test').Page) {
  await page.goto('/evidence');
  await expect(page.locator('main table')).toBeVisible({ timeout: 10_000 });
}

const uploadButton = (page: import('@playwright/test').Page) =>
  page.locator('main').getByRole('button', { name: pt.evidence.uploadEvidence }).first();

const uploadModal = (page: import('@playwright/test').Page) =>
  page.locator('.fixed.inset-0').filter({ has: page.getByRole('heading', { name: pt.evidence.uploadEvidence }) });

// ── Tests ──────────────────────────────────────────────────────

test.describe('/evidence page', () => {
  test.beforeEach(async ({ page }) => {
    await mockEvidenceAPI(page);
    await openEvidencePage(page);
  });

  test('renders the evidence table', async ({ page }) => {
    await expect(page.locator('main table')).toBeVisible();
  });

  test('shows evidence items with titles', async ({ page }) => {
    await expect(page.locator('table tbody tr')).toHaveCount(2);
    await expect(page.locator('table tbody tr').first()).toContainText('Política de Segurança');
  });

  test('shows status badges for each evidence item', async ({ page }) => {
    await expect(page.locator('table tbody tr').first()).toContainText(pt.evidence.status.APPROVED);
    await expect(page.locator('table tbody tr').nth(1)).toContainText(pt.evidence.status.PENDING);
  });

  test('stat cards show counts per status', async ({ page }) => {
    // two columns on a small screen, four from `sm` up
    const statCards = page.locator('main .grid.sm\\:grid-cols-4 > div');
    await expect(statCards).toHaveCount(4);
    // order of the cards: PENDING, APPROVED, REJECTED, EXPIRED
    await expect(statCards.locator('p:first-child')).toHaveText(['1', '1', '0', '0']);
  });

  test('"upload evidence" button is visible', async ({ page }) => {
    await expect(uploadButton(page)).toBeVisible();
  });

  test('status filter dropdown is visible', async ({ page }) => {
    const filterSelect = page.locator('main select').first();
    await expect(filterSelect).toBeVisible();
    // Should have options for all statuses
    await expect(filterSelect.locator('option')).toHaveCount(5); // '' + 4 statuses
  });

  test('filtering by status makes a new API request', async ({ page }) => {
    // the counters also ask by status (limit=1): the list asks for 50
    const request = page.waitForRequest((req) => {
      const url = new URL(req.url());
      return apiPath('/evidence')(url)
        && url.searchParams.get('status') === 'APPROVED'
        && url.searchParams.get('limit') === '50';
    });

    await page.locator('main select').first().selectOption('APPROVED');

    await request;
    await expect(page.locator('table tbody tr')).toHaveCount(1);
  });
});

test.describe('Evidence empty state', () => {
  test('shows empty state when API returns no items', async ({ page }) => {
    await mockEvidenceAPI(page, []);
    await page.goto('/evidence');

    await expect(page.getByRole('heading', { name: pt.evidence.emptyTitle })).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('main table')).toHaveCount(0);
  });
});

test.describe('Upload modal', () => {
  test.beforeEach(async ({ page }) => {
    await mockEvidenceAPI(page);
    await openEvidencePage(page);

    await uploadButton(page).click();
    await expect(uploadModal(page)).toBeVisible({ timeout: 5_000 });
  });

  test('modal contains file drop zone and title input', async ({ page }) => {
    await expect(uploadModal(page).locator('.border-dashed')).toContainText(pt.evidence.clickToSelect);
    await expect(uploadModal(page).getByPlaceholder(pt.evidence.titlePlaceholder)).toBeVisible();
  });

  test('upload button is disabled when no file is selected', async ({ page }) => {
    // The upload button is disabled until file + title are set
    await expect(uploadModal(page).getByRole('button', { name: pt.evidence.upload, exact: true })).toBeDisabled();
  });

  test('can be closed with the X button', async ({ page }) => {
    await uploadModal(page).getByRole('button', { name: pt.common.close }).click();
    await expect(uploadModal(page)).toHaveCount(0);
  });

  test('can be closed with the cancel button', async ({ page }) => {
    await uploadModal(page).getByRole('button', { name: pt.common.cancel }).click();
    await expect(uploadModal(page)).toHaveCount(0);
  });

  test('uploads a file and closes modal on success', async ({ page }) => {
    let uploads = 0;
    await page.route(apiPath('/evidence/upload'), async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      uploads += 1;
      await fulfillJson(route, { id: 'new-ev-1', title: 'Test Evidence', fileName: 'test.pdf', status: 'PENDING' }, 201);
    });

    await uploadModal(page).locator('input[type="file"]').setInputFiles({
      name: 'test-policy.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('PDF content'),
    });

    // the title is filled in from the file name
    const titleInput = uploadModal(page).getByPlaceholder(pt.evidence.titlePlaceholder);
    await expect(titleInput).toHaveValue('test-policy.pdf');
    await titleInput.fill('Test Evidence');

    await uploadModal(page).getByRole('button', { name: pt.evidence.upload, exact: true }).click();

    await expect(uploadModal(page)).toHaveCount(0, { timeout: 8_000 });
    expect(uploads).toBe(1);
  });
});

test.describe('Bulk actions', () => {
  test.beforeEach(async ({ page }) => {
    await mockEvidenceAPI(page);
    await openEvidencePage(page);
  });

  test('select all button appears in the bulk toolbar', async ({ page }) => {
    await expect(page.getByRole('button', { name: pt.evidence.selectAll })).toBeVisible();
  });

  test('clicking a row checkbox selects that item and shows approve/reject buttons', async ({ page }) => {
    await page.locator('table tbody tr').first().locator('td').first().locator('button').click();

    await expect(page.getByRole('button', { name: pt.evidence.approve, exact: true })).toBeVisible({ timeout: 3_000 });
    await expect(page.getByRole('button', { name: pt.evidence.reject, exact: true })).toBeVisible({ timeout: 3_000 });
  });
});
