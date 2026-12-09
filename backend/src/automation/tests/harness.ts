// The engine and service wired to the real task, approval, notification and permission services, over the fake
// database: what the tests see is what a customer would get.
import { AutomationService } from '../automation.service';
import { AutomationEngine } from '../automation.engine';
import { AutomationActions } from '../automation.actions';
import { NotificationsService } from '../../notifications/notifications.service';
import { TasksService } from '../../tasks/tasks.service';
import { ApprovalsService } from '../../approvals/approvals.service';
import { PermissionsService } from '../../permissions/permissions.service';
import { EntitlementsService } from '../../licensing/entitlements.service';
import { fakePrisma } from './fake-prisma';

export const ORG = 'org-1';
export const OTHER = 'org-2';
export const ADMIN = 'admin-1';
export const DAY = 24 * 60 * 60 * 1000;

/** A day relative to today, at midnight as the date fields of the screens store it. */
export const dayFromNow = (n: number) => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + n * DAY);
};

export function setup() {
  const db = fakePrisma();
  db.organization.add(
    { id: ORG, name: 'Cliente', plan: 'ENTERPRISE', isActive: true, isDemoMode: false },
    { id: OTHER, name: 'Outro', plan: 'ENTERPRISE', isActive: true, isDemoMode: false },
  );
  db.planFeatureFlag.add({ key: 'automation', isActive: true, requiredPlan: 'ENTERPRISE' });
  db.user.add(
    { id: ADMIN, organizationId: ORG, firstName: 'Ana', lastName: 'Admin', email: 'ana@x.pt' },
    { id: 'rui', organizationId: ORG, firstName: 'Rui', lastName: 'Silva', email: 'rui@x.pt', role: 'COMPLIANCE_MANAGER' },
    { id: 'eva', organizationId: ORG, firstName: 'Eva', lastName: 'Costa', email: 'eva@x.pt', role: 'VIEWER' },
    { id: 'gone', organizationId: ORG, firstName: 'Saiu', lastName: 'Já', email: 'g@x.pt', status: 'SUSPENDED' },
    { id: 'foreign', organizationId: OTHER, firstName: 'De', lastName: 'Fora', email: 'f@y.pt' },
  );
  db.project.add({ id: 'p1', organizationId: ORG, name: 'ISO' }, { id: 'p2', organizationId: OTHER, name: 'Alheio' });

  const mail = { sendNotification: jest.fn().mockResolvedValue(undefined) };
  const licence = { enforced: jest.fn().mockReturnValue(false), accessFor: jest.fn() };
  const prisma = db as any;
  const permissions = new PermissionsService(prisma);
  const notifications = new NotificationsService(prisma, mail as any, null);
  const tasks = new TasksService(prisma, notifications);
  const approvals = new ApprovalsService(prisma);
  const actions = new AutomationActions(prisma, notifications, tasks, approvals, permissions);
  // the real access rule; its short caches are emptied so a test can change a plan between two cycles
  const config = { get: jest.fn().mockReturnValue('all') };
  const entitlements = new EntitlementsService(prisma, config as any);
  const decide = entitlements.decide.bind(entitlements);
  entitlements.decide = (organizationId, features) => {
    entitlements.invalidate(organizationId);
    (entitlements as any).flagCache = undefined;
    return decide(organizationId, features);
  };
  const engine = new AutomationEngine(prisma, permissions, licence as any, actions, entitlements);
  const service = new AutomationService(prisma, engine);

  const rows = (name: keyof typeof db) => db[name].rows;
  return { db, rows, service, engine, actions, tasks, notifications, mail, licence, permissions, config, entitlements };
}

export const notifyAdmin = { type: 'SEND_NOTIFICATION', params: { message: 'Atenção', userIds: [ADMIN] } };
export const followUp = { type: 'CREATE_TASK', params: { projectId: 'p1', title: 'Seguimento' } };

/** An overdue task of the organisation (or of another one). */
export const lateTask = (db: ReturnType<typeof fakePrisma>, extra: Record<string, unknown> = {}, organizationId = ORG): any =>
  db.task.add({
    title: 'Rever acessos',
    projectId: organizationId === ORG ? 'p1' : 'p2',
    project: { organizationId, status: 'ACTIVE' },
    dueDate: dayFromNow(-2),
    ...extra,
  })[0];
