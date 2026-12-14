/**
 * tasks.spec.ts
 *
 * Tests the /tasks page: list view, kanban view, new task modal,
 * status filter, and status change interaction.
 *
 * Runs authenticated via the 'chromium' project.
 */

import { test, expect } from '@playwright/test';
import pt from '../messages/pt.json';
import { apiPath, fulfillJson, mockApi } from './fixtures/api';

// ── Mock helpers ───────────────────────────────────────────────

const MOCK_TASKS = [
  {
    id: 'task-1',
    title: 'Rever política de privacidade',
    description: 'Rever e aprovar',
    status: 'TODO',
    priority: 'HIGH',
    dueDate: null,
    assignee: { firstName: 'Ana', lastName: 'Silva' },
    project: { name: 'GDPR 2025', id: 'proj-1' },
    _count: { comments: 2, subtasks: 0 },
  },
  {
    id: 'task-2',
    title: 'Implementar controlo de acesso',
    description: '',
    status: 'IN_PROGRESS',
    priority: 'CRITICAL',
    dueDate: null,
    assignee: null,
    project: { name: 'ISO 27001', id: 'proj-2' },
    _count: { comments: 0, subtasks: 3 },
  },
  {
    id: 'task-3',
    title: 'Auditoria interna Q2',
    description: '',
    status: 'DONE',
    priority: 'MEDIUM',
    dueDate: null,
    assignee: null,
    project: { name: 'Audits', id: 'proj-3' },
    _count: { comments: 0, subtasks: 0 },
  },
];

const MOCK_PROJECTS = [
  { id: 'proj-1', name: 'GDPR 2025' },
  { id: 'proj-2', name: 'ISO 27001' },
];

async function mockTasksAPI(page: import('@playwright/test').Page, tasks = MOCK_TASKS) {
  await mockApi(page, 'GET', '/tasks', () => ({ data: tasks, total: tasks.length }));
  await mockApi(page, 'GET', '/projects', () => ({ data: MOCK_PROJECTS, total: MOCK_PROJECTS.length }));
}

async function openTasksPage(page: import('@playwright/test').Page) {
  await page.goto('/tasks');
  await expect(page.locator('main table')).toBeVisible({ timeout: 10_000 });
}

const newTaskModal = (page: import('@playwright/test').Page) =>
  page.locator('.fixed.inset-0').filter({ has: page.getByRole('heading', { name: pt.tasks.newTask }) });

async function openNewTaskModal(page: import('@playwright/test').Page) {
  await page.locator('main').getByRole('button', { name: pt.tasks.newTask }).first().click();
  await expect(newTaskModal(page)).toBeVisible({ timeout: 5_000 });
  return newTaskModal(page);
}

// ── Tests ──────────────────────────────────────────────────────

test.describe('/tasks page — list view', () => {
  test.beforeEach(async ({ page }) => {
    await mockTasksAPI(page);
    await openTasksPage(page);
  });

  test('renders the tasks table with correct columns', async ({ page }) => {
    const headers = page.locator('main table thead th');
    await expect(headers).toContainText(['', pt.tasks.colTask, pt.tasks.colStatus, pt.tasks.colPriority, pt.tasks.colAssignee, pt.tasks.colDueDate]);
    await expect(page.locator('table tbody tr')).toHaveCount(3);
  });

  test('displays task title, status, and priority', async ({ page }) => {
    const firstRow = page.locator('table tbody tr').first();
    await expect(firstRow).toContainText('Rever política de privacidade');
    await expect(firstRow.locator('select')).toHaveValue('TODO');
    await expect(firstRow).toContainText(pt.tasks.priorities.HIGH);
  });

  test('shows assignee name when task has an assignee', async ({ page }) => {
    await expect(page.locator('table tbody tr').first()).toContainText('Ana Silva');
  });

  test('search filters tasks by title', async ({ page }) => {
    await page.getByPlaceholder(pt.tasks.searchPlaceholder).fill('auditoria');

    // Only the third task should remain
    const rows = page.locator('table tbody tr');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Auditoria interna');
  });

  test('clears search to show all tasks again', async ({ page }) => {
    const searchInput = page.getByPlaceholder(pt.tasks.searchPlaceholder);
    await searchInput.fill('noresults');
    await expect(page.locator('table tbody tr')).toHaveCount(0);

    await searchInput.clear();
    await expect(page.locator('table tbody tr')).toHaveCount(3);
  });

  test('status filter select is visible in list view', async ({ page }) => {
    // The status filter select appears only in list view
    const statusSelect = page.locator('main select').first();
    await expect(statusSelect).toBeVisible();
    await expect(statusSelect.locator('option')).toHaveCount(6); // '' + 5 statuses
  });

  test('stat bar shows task counts per status', async ({ page }) => {
    // 5 stat cards for TODO / IN_PROGRESS / IN_REVIEW / DONE / CANCELLED
    const cards = page.locator('main .grid.grid-cols-5 button');
    await expect(cards).toHaveCount(5);
    await expect(cards.locator('p:first-child')).toHaveText(['1', '1', '0', '1', '0']);
  });

  test('shows empty state when no tasks match', async ({ page }) => {
    await mockTasksAPI(page, []); // the last mock wins
    await page.reload();
    await expect(page.getByRole('heading', { name: pt.tasks.emptyTitle })).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('main table')).toHaveCount(0);
  });
});

test.describe('/tasks page — kanban view', () => {
  test.beforeEach(async ({ page }) => {
    await mockTasksAPI(page);
    await openTasksPage(page);
    await page.getByRole('button', { name: pt.tasks.viewKanban }).click();
  });

  test('kanban board renders columns', async ({ page }) => {
    await expect(page.locator('main table')).toHaveCount(0);
    for (const label of Object.values(pt.tasks.status)) {
      // the stat bar above the board repeats the labels, as paragraphs
      await expect(page.locator('main span').getByText(label, { exact: true })).toBeVisible();
    }
    await expect(page.locator('main').getByText('Implementar controlo de acesso')).toBeVisible();
  });
});

test.describe('New task modal', () => {
  test.beforeEach(async ({ page }) => {
    await mockTasksAPI(page);
    await openTasksPage(page);
  });

  test('opens when "Nova Tarefa" button is clicked', async ({ page }) => {
    await openNewTaskModal(page);
  });

  test('has project selector, title, description, priority and date fields', async ({ page }) => {
    const dialog = await openNewTaskModal(page);

    for (const field of ['select[name="projectId"]', 'input[name="title"]', 'textarea[name="description"]',
      'select[name="priority"]', 'input[name="startDate"]', 'input[name="dueDate"]']) {
      await expect(dialog.locator(field)).toBeVisible();
    }
  });

  test('can be dismissed with cancel button', async ({ page }) => {
    const dialog = await openNewTaskModal(page);

    await dialog.getByRole('button', { name: pt.common.cancel }).click();

    await expect(dialog).toHaveCount(0);
  });

  test('creates a task with valid data and closes modal', async ({ page }) => {
    let sent: Record<string, unknown> | null = null;
    await page.route(apiPath('/tasks'), async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      sent = route.request().postDataJSON();
      await fulfillJson(route, { id: 'new-task-1', ...sent, status: 'TODO' }, 201);
    });

    const dialog = await openNewTaskModal(page);

    await dialog.locator('select[name="projectId"]').selectOption('proj-1');
    await dialog.locator('input[name="title"]').fill('Nova Tarefa Teste');
    await dialog.locator('button[type="submit"]').click();

    await expect(dialog).toHaveCount(0, { timeout: 8_000 });
    expect(sent).toMatchObject({ projectId: 'proj-1', title: 'Nova Tarefa Teste' });
  });
});

test.describe('Status change', () => {
  test('changing status select in a row calls update API', async ({ page }) => {
    await mockTasksAPI(page);

    await page.route(apiPath('/tasks/task-1'), async (route) => {
      if (route.request().method() !== 'PATCH') return route.fallback();
      await fulfillJson(route, { id: 'task-1', status: 'IN_PROGRESS' });
    });

    await openTasksPage(page);

    const update = page.waitForRequest(
      (req) => req.method() === 'PATCH' && apiPath('/tasks/task-1')(new URL(req.url())),
    );
    await page.locator('table tbody tr').first().locator('select').selectOption('IN_PROGRESS');

    expect((await update).postDataJSON()).toEqual({ status: 'IN_PROGRESS' });
  });
});
