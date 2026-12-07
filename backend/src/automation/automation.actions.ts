// Carries out one action of a rule on one record. Every answer says what really happened: done, nothing to do,
// or not possible. Anything unexpected is thrown, and the engine decides whether to try again.
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { emailChannel } from '../notifications/delivery';
import { TasksService } from '../tasks/tasks.service';
import { ApprovalsService } from '../approvals/approvals.service';
import { PermissionsService } from '../permissions/permissions.service';
import { Action, ActionType, CATALOG, Trigger } from './automation.rules';
import { DAY, SourceRecord, startOfDay } from './automation.sources';

export type ActionStatus = 'ok' | 'skipped' | 'failed';
export interface ActionResult {
  type: ActionType;
  status: ActionStatus;
  /** What happened, as a code the screen puts into words. */
  code: string;
  params?: Record<string, string | number>;
  createdId?: string;
}

export interface RunContext {
  organizationId: string;
  rule: { id: string; name: string; trigger: string };
  /** In whose name tasks and approvals are created. */
  actorId: string;
  /** The record was itself created by an automation (so it must not create the same again). */
  fromAutomation: boolean;
  now: Date;
}

const MAX_RECIPIENTS = 50;

const NOTIFICATION_TYPE: Record<Trigger, string> = {
  RISK_SCORE_HIGH: 'RISK_HIGH',
  AUDIT_DUE_SOON: 'AUDIT_SCHEDULED',
  CONTROL_EXPIRING: 'SYSTEM',
  CAPA_OVERDUE: 'CAPA_OVERDUE',
  TASK_OVERDUE: 'TASK_OVERDUE',
  FORM_SUBMITTED: 'SYSTEM',
  APPROVAL_RESOLVED: 'SYSTEM',
  MANUAL: 'SYSTEM',
};

const KIND: Record<string, { label: string; entity: string }> = {
  RISK: { label: 'Risco', entity: 'Risk' },
  AUDIT: { label: 'Auditoria', entity: 'Audit' },
  CONTROL: { label: 'Controlo', entity: 'UnifiedControl' },
  CAPA: { label: 'CAPA', entity: 'Capa' },
  CAPA_RECORD: { label: 'CAPA', entity: 'CapaRecord' },
  TASK: { label: 'Tarefa', entity: 'Task' },
  SUBMISSION: { label: 'Formulário', entity: 'IntakeSubmission' },
  APPROVAL: { label: 'Aprovação', entity: 'ApprovalRequest' },
};

const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

@Injectable()
export class AutomationActions {
  private readonly logger = new Logger(AutomationActions.name);

  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
    private tasks: TasksService,
    private approvals: ApprovalsService,
    private permissions: PermissionsService,
  ) {}

  execute(ctx: RunContext, action: Action, record: SourceRecord): Promise<ActionResult> {
    switch (action.type) {
      case 'CREATE_TASK': return this.createTask(ctx, action.params, record);
      case 'SEND_NOTIFICATION': return this.sendNotification(ctx, action.params, record);
      case 'UPDATE_RAG_STATUS': return this.updateRag(ctx, action.params, record);
      case 'ASSIGN_USER': return this.assignUser(ctx, action.params, record);
      case 'CREATE_APPROVAL': return this.createApproval(ctx, action.params, record);
      default: return Promise.resolve({ type: action.type, status: 'failed', code: 'UNKNOWN_ACTION' });
    }
  }

  /** Active people of this organisation among those asked for. */
  private activeUsers(organizationId: string, where: Record<string, unknown>) {
    return this.prisma.user.findMany({
      where: { ...where, organizationId, status: 'ACTIVE', role: { not: 'SUPPORT' } } as any,
      select: { id: true, firstName: true, lastName: true, email: true },
      take: MAX_RECIPIENTS,
      orderBy: { id: 'asc' },
    });
  }

  private context(record: SourceRecord): string {
    return record.id ? `${KIND[record.kind].label}: «${record.title}»` : '';
  }

  private async createTask(ctx: RunContext, p: any, record: SourceRecord): Promise<ActionResult> {
    const type = 'CREATE_TASK' as const;
    // A late task that an automation made does not get another one made for it, or it would never end.
    if (record.kind === 'TASK' && ctx.fromAutomation) return { type, status: 'skipped', code: 'CHAIN' };

    const wanted = p.assignee === 'owner' ? record.ownerId : p.assignee;
    const [assignee] = wanted ? await this.activeUsers(ctx.organizationId, { id: wanted }) : [];
    const title = cut(record.id ? `${p.title}: ${record.title}` : p.title, 300);
    const task: any = await this.tasks.create(
      {
        projectId: p.projectId,
        title,
        description: [p.description, `Criada pela automação «${ctx.rule.name}».`, this.context(record)].filter(Boolean).join('\n'),
        priority: p.priority,
        dueDate: new Date(startOfDay(ctx.now).getTime() + p.dueInDays * DAY).toISOString(),
        ...(assignee ? { assigneeId: assignee.id } : {}),
      } as any,
      ctx.actorId,
      ctx.organizationId,
    );
    await this.audit(ctx, 'CREATE', 'Task', task.id, { title });
    return {
      type,
      status: 'ok',
      code: p.assignee && !assignee ? 'TASK_CREATED_UNASSIGNED' : 'TASK_CREATED',
      params: { title },
      createdId: task.id,
    };
  }

  private async sendNotification(ctx: RunContext, p: any, record: SourceRecord): Promise<ActionResult> {
    const type = 'SEND_NOTIFICATION' as const;
    const or: Record<string, unknown>[] = [];
    if (p.userIds?.length) or.push({ id: { in: p.userIds } });
    if (p.roles?.length) or.push({ role: { in: p.roles } });
    if (p.recordOwner && record.ownerId) or.push({ id: record.ownerId });
    const people = or.length ? await this.activeUsers(ctx.organizationId, { OR: or }) : [];
    if (!people.length) return { type, status: 'failed', code: 'NO_RECIPIENTS' };

    const trigger = ctx.rule.trigger as Trigger;
    const module = CATALOG[trigger].module;
    const outcome = await this.deliver(ctx.organizationId, people, async (person) => {
      // The name of the record only goes to who may see that kind of record.
      const seesRecord = !module || ((await this.permissions.getUserPermissions(person.id))[module] ?? 0) >= 1;
      return {
        type: NOTIFICATION_TYPE[trigger],
        title: p.title || ctx.rule.name,
        message: [p.message, seesRecord ? this.context(record) : ''].filter(Boolean).join('\n'),
        entityType: seesRecord && record.id ? KIND[record.kind].entity : undefined,
        entityId: seesRecord && record.id ? record.id : undefined,
      };
    });

    const params = { sent: outcome.sent, muted: outcome.muted, errors: outcome.errors };
    if (outcome.errors) return { type, status: 'failed', code: 'NOTIFY_ERRORS', params };
    if (!outcome.sent) return { type, status: 'skipped', code: 'ALL_MUTED', params };
    return { type, status: 'ok', code: 'NOTIFIED', params };
  }

  /**
   * The notification service applies each person's choices (in the application, email now or in the summary).
   * Here only who has switched off both is left out, so that the history says so.
   */
  private async deliver(
    organizationId: string,
    people: Array<{ id: string; email: string }>,
    build: (person: { id: string }) => Promise<{ type: string; title: string; message: string; entityType?: string; entityId?: string }>,
  ) {
    let sent = 0;
    let muted = 0;
    let errors = 0;
    for (const person of people) {
      try {
        const note = await build(person);
        const [preferences, settings] = await Promise.all([
          this.notifications.getPreferences(person.id),
          this.notifications.getSettings(person.id),
        ]);
        const choice = preferences.find((x) => x.type === note.type);
        const wantsEmail = !!choice?.email;
        if (!(choice?.inApp ?? true) && !(wantsEmail && person.email && emailChannel(settings) !== 'off')) {
          muted++;
          continue;
        }
        await this.notifications.create({ ...note, organizationId, userId: person.id, type: note.type as any, sendEmail: wantsEmail });
        sent++;
      } catch (e: any) {
        errors++;
        this.logger.warn(`Automation notification failed: ${e?.message}`);
      }
    }
    return { sent, muted, errors };
  }

  private async updateRag(ctx: RunContext, p: any, record: SourceRecord): Promise<ActionResult> {
    const type = 'UPDATE_RAG_STATUS' as const;
    const projectId = p.projectId || record.projectId;
    if (!projectId) return { type, status: 'failed', code: 'NO_PROJECT' };
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, organizationId: ctx.organizationId },
      select: { id: true, name: true, ragStatus: true },
    });
    if (!project) return { type, status: 'failed', code: 'PROJECT_GONE' };
    const params = { project: project.name, rag: p.status };
    if (project.ragStatus === p.status) return { type, status: 'skipped', code: 'RAG_UNCHANGED', params };
    await this.prisma.project.updateMany({
      where: { id: project.id, organizationId: ctx.organizationId },
      data: { ragStatus: p.status },
    });
    await this.audit(ctx, 'UPDATE', 'Project', project.id, { ragStatus: p.status }, { ragStatus: project.ragStatus });
    return { type, status: 'ok', code: 'RAG_SET', params };
  }

  private async assignUser(ctx: RunContext, p: any, record: SourceRecord): Promise<ActionResult> {
    const type = 'ASSIGN_USER' as const;
    const org = ctx.organizationId;
    const [person] = await this.activeUsers(org, { id: p.userId });
    if (!person) return { type, status: 'failed', code: 'PERSON_INACTIVE' };
    const name = `${person.firstName} ${person.lastName}`.trim();

    // Where each kind of record keeps who is in charge. Audits and controls keep the name, the others the person.
    const targets: Record<string, { delegate: string; where: object; field: string; value: string; entity: string }> = {
      RISK: { delegate: 'risk', where: { organizationId: org }, field: 'ownerId', value: person.id, entity: 'Risk' },
      TASK: { delegate: 'task', where: { project: { organizationId: org } }, field: 'assigneeId', value: person.id, entity: 'Task' },
      CAPA: { delegate: 'capa', where: { createdBy: { organizationId: org } }, field: 'assigneeId', value: person.id, entity: 'Capa' },
      CAPA_RECORD: { delegate: 'capaRecord', where: { organizationId: org }, field: 'responsibleId', value: person.id, entity: 'CapaRecord' },
      AUDIT: { delegate: 'audit', where: { organizationId: org }, field: 'leadAuditor', value: name, entity: 'Audit' },
      CONTROL: { delegate: 'unifiedControl', where: { organizationId: org }, field: 'owner', value: name, entity: 'UnifiedControl' },
    };
    const target = targets[record.kind];
    if (!target) return { type, status: 'failed', code: 'NO_OWNER_FIELD' };
    const delegate = (this.prisma as any)[target.delegate];
    const current = await delegate.findFirst({ where: { ...target.where, id: record.id }, select: { id: true, [target.field]: true } });
    if (!current) return { type, status: 'failed', code: 'RECORD_GONE' };
    const before = current[target.field];
    if (before === target.value) return { type, status: 'skipped', code: 'ALREADY_ASSIGNED', params: { name } };
    if (before && !p.overwrite) return { type, status: 'skipped', code: 'HAS_OWNER' };

    await delegate.update({ where: { id: current.id }, data: { [target.field]: target.value } });
    await this.audit(ctx, 'UPDATE', target.entity, current.id, { [target.field]: target.value }, { [target.field]: before });
    await this.deliver(org, [person], async () => ({
      type: record.kind === 'TASK' ? 'TASK_ASSIGNED' : record.kind.startsWith('CAPA') ? 'CAPA_ASSIGNED' : 'SYSTEM',
      title: 'Foi-lhe atribuído um registo',
      message: `${this.context(record)}\nAtribuído pela automação «${ctx.rule.name}».`,
      entityType: KIND[record.kind].entity,
      entityId: record.id,
    }));
    return { type, status: 'ok', code: 'ASSIGNED', params: { name } };
  }

  private async createApproval(ctx: RunContext, p: any, record: SourceRecord): Promise<ActionResult> {
    const type = 'CREATE_APPROVAL' as const;
    // The approval of an approval that an automation asked for would go round for ever.
    if (record.kind === 'APPROVAL' && ctx.fromAutomation) return { type, status: 'skipped', code: 'CHAIN' };
    const entity: Record<string, string> = { RISK: 'RISK', AUDIT: 'AUDIT', CAPA: 'CAPA', CAPA_RECORD: 'CAPA', SUBMISSION: 'DOCUMENT' };
    const entityType = record.approval?.entityType ?? entity[record.kind];
    const entityId = record.approval?.entityId ?? record.id;
    if (!entityType || !entityId) return { type, status: 'failed', code: 'NOT_APPROVABLE' };

    const people = await this.activeUsers(ctx.organizationId, { id: { in: p.approverIds } });
    if (people.length < p.approverIds.length) return { type, status: 'failed', code: 'PERSON_INACTIVE' };

    const title = cut(`${p.title}: ${record.title}`, 400);
    const request: any = await this.approvals.create(ctx.organizationId, ctx.actorId, {
      entityType: entityType as any,
      entityId,
      title,
      description: [p.description, `Pedido pela automação «${ctx.rule.name}».`, this.context(record)].filter(Boolean).join('\n'),
      approverIds: p.approverIds,
      threshold: p.threshold,
      dueDate: p.dueInDays === null || p.dueInDays === undefined
        ? undefined
        : new Date(startOfDay(ctx.now).getTime() + p.dueInDays * DAY).toISOString(),
    });
    await this.audit(ctx, 'CREATE', 'ApprovalRequest', request.id, { title });
    // Nobody asked for it by hand, so the approvers are told that it is waiting for them.
    await this.deliver(ctx.organizationId, people, async () => ({
      type: 'SYSTEM',
      title: 'Pedido de aprovação à sua espera',
      message: title,
      entityType: 'ApprovalRequest',
      entityId: request.id,
    }));
    return { type, status: 'ok', code: 'APPROVAL_CREATED', params: { title }, createdId: request.id };
  }

  /** Changes made by an automation appear in the audit trail like any other. */
  private async audit(ctx: RunContext, action: string, entity: string, entityId: string, newValues: object, oldValues?: object) {
    try {
      await this.prisma.auditLog.create({
        data: {
          organizationId: ctx.organizationId,
          userId: ctx.actorId,
          action,
          entity,
          entityId,
          newValues: newValues as any,
          oldValues: oldValues as any,
          metadata: { automationRuleId: ctx.rule.id, automationRule: ctx.rule.name },
        },
      });
    } catch (e: any) {
      this.logger.warn(`Automation audit entry failed: ${e?.message}`);
    }
  }
}
