// The records each trigger is about, read from the database and always within one organisation.
// `key` names the occurrence: a rule acts once per key. Date triggers put the date in the key, so that a record
// whose date was moved counts again when the new date comes.
import { Condition, conditionValue, Trigger } from './automation.rules';

export type SourceKind = 'RISK' | 'AUDIT' | 'CONTROL' | 'CAPA' | 'CAPA_RECORD' | 'TASK' | 'SUBMISSION' | 'APPROVAL' | 'MANUAL';

export interface SourceRecord {
  key: string;
  kind: SourceKind;
  id: string | null;
  title: string;
  ownerId?: string | null;
  projectId?: string | null;
  approval?: { entityType: string; entityId: string } | null;
}

export const PAGE = 500;
export const DAY = 24 * 60 * 60 * 1000;

export const startOfDay = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
const day = (d: Date) => d.toISOString().slice(0, 10);

async function* pages(delegate: any, args: any, map: (row: any) => SourceRecord[]): AsyncGenerator<SourceRecord[]> {
  let cursor: string | null = null;
  for (;;) {
    const rows: any[] = await delegate.findMany({
      ...args,
      orderBy: { id: 'asc' },
      take: PAGE,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    if (!rows.length) return;
    yield rows.flatMap(map);
    if (rows.length < PAGE) return;
    cursor = rows[rows.length - 1].id;
  }
}

/**
 * The records that meet the rule now. For event triggers, `since` is the moment the rule was switched on and only
 * what happened from then on is returned.
 */
export async function* matchingRecords(
  prisma: any,
  organizationId: string,
  trigger: Trigger,
  conditions: Condition[],
  { now, since }: { now: Date; since: Date | null },
): AsyncGenerator<SourceRecord[]> {
  const value = (field: string) => conditionValue(trigger, conditions, field);
  const today = startOfDay(now);
  // A record is late when its day has passed (by at least `daysOverdue` further days).
  const lateBefore = () => new Date(today.getTime() - Number(value('daysOverdue') ?? 0) * DAY);
  // From today up to `daysBefore` days ahead, the whole of that last day included.
  const window = () => ({ gte: today, lt: new Date(today.getTime() + (Number(value('daysBefore')) + 1) * DAY) });

  switch (trigger) {
    case 'RISK_SCORE_HIGH': {
      const category = value('category');
      yield* pages(prisma.risk, {
        where: {
          organizationId,
          status: { notIn: ['CLOSED', 'ACCEPTED'] },
          inherentScore: { gte: value('score') },
          ...(category ? { category: { equals: category, mode: 'insensitive' } } : {}),
        },
        select: { id: true, title: true, ownerId: true, projectId: true },
      }, (r) => [{ key: `risk:${r.id}`, kind: 'RISK', id: r.id, title: r.title, ownerId: r.ownerId, projectId: r.projectId }]);
      return;
    }

    case 'AUDIT_DUE_SOON': {
      const type = value('auditType');
      const w = window();
      yield* pages(prisma.audit, {
        where: {
          organizationId,
          ...(type ? { type } : {}),
          // about to start, or under way and about to end
          OR: [{ status: 'PLANNED', startDate: w }, { status: 'IN_PROGRESS', endDate: w }],
        },
        select: { id: true, title: true, status: true, startDate: true, endDate: true, projectId: true },
      }, (a) => {
        const phase = a.status === 'PLANNED' ? 'start' : 'end';
        const date: Date = phase === 'start' ? a.startDate : a.endDate;
        return [{ key: `audit:${a.id}:${phase}:${day(date)}`, kind: 'AUDIT', id: a.id, title: a.title, projectId: a.projectId }];
      });
      return;
    }

    case 'CONTROL_EXPIRING': {
      const domain = value('domain');
      const w = window();
      const inWindow = (d: Date | null) => !!d && d >= w.gte && d < w.lt;
      yield* pages(prisma.unifiedControl, {
        where: {
          organizationId,
          applicable: true,
          status: { not: 'NOT_APPLICABLE' },
          ...(domain ? { domain } : {}),
          OR: [{ nextReviewAt: w }, { targetDate: w, status: { notIn: ['IMPLEMENTED', 'VERIFIED', 'NOT_APPLICABLE'] } }],
        },
        select: { id: true, controlId: true, title: true, status: true, nextReviewAt: true, targetDate: true },
      }, (c) => {
        const base = { kind: 'CONTROL' as const, id: c.id, title: `${c.controlId} ${c.title}` };
        const out: SourceRecord[] = [];
        if (inWindow(c.nextReviewAt)) out.push({ ...base, key: `control:${c.id}:review:${day(c.nextReviewAt)}` });
        if (inWindow(c.targetDate) && !['IMPLEMENTED', 'VERIFIED'].includes(c.status)) {
          out.push({ ...base, key: `control:${c.id}:target:${day(c.targetDate)}` });
        }
        return out;
      });
      return;
    }

    case 'CAPA_OVERDUE': {
      const open = { status: { notIn: ['CLOSED', 'CANCELLED'] }, dueDate: { lt: lateBefore() } };
      // Two registers hold CAPAs: the CAPA screen and the quality one.
      yield* pages(prisma.capa, {
        where: { ...open, createdBy: { organizationId } },
        select: { id: true, title: true, dueDate: true, assigneeId: true },
      }, (c) => [{ key: `capa:${c.id}:${day(c.dueDate)}`, kind: 'CAPA', id: c.id, title: c.title, ownerId: c.assigneeId }]);
      yield* pages(prisma.capaRecord, {
        where: { ...open, organizationId },
        select: { id: true, title: true, dueDate: true, responsibleId: true },
      }, (c) => [{ key: `caparec:${c.id}:${day(c.dueDate)}`, kind: 'CAPA_RECORD', id: c.id, title: c.title, ownerId: c.responsibleId }]);
      return;
    }

    case 'TASK_OVERDUE': {
      const priority = value('priority');
      const projectId = value('projectId');
      yield* pages(prisma.task, {
        where: {
          project: { organizationId, status: { not: 'ARCHIVED' } },
          ...(projectId ? { projectId } : {}),
          ...(priority ? { priority: { in: priority } } : {}),
          status: { notIn: ['DONE', 'CANCELLED'] },
          dueDate: { lt: lateBefore() },
        },
        select: { id: true, title: true, dueDate: true, assigneeId: true, projectId: true },
      }, (t) => [{ key: `task:${t.id}:${day(t.dueDate)}`, kind: 'TASK', id: t.id, title: t.title, ownerId: t.assigneeId, projectId: t.projectId }]);
      return;
    }

    case 'FORM_SUBMITTED': {
      if (!since) return;
      const formId = value('formId');
      yield* pages(prisma.intakeSubmission, {
        where: { form: { organizationId }, ...(formId ? { intakeFormId: formId } : {}), createdAt: { gte: since } },
        select: { id: true, submitterName: true, form: { select: { title: true } } },
      }, (s) => [{
        key: `form:${s.id}`, kind: 'SUBMISSION', id: s.id,
        title: s.submitterName ? `${s.form.title} (${s.submitterName})` : s.form.title,
      }]);
      return;
    }

    case 'APPROVAL_RESOLVED': {
      if (!since) return;
      const status = value('status');
      const entityType = value('entityType');
      yield* pages(prisma.approvalRequest, {
        where: {
          organizationId,
          status: status ? status : { in: ['APPROVED', 'REJECTED'] },
          ...(entityType ? { entityType } : {}),
          resolvedAt: { gte: since },
        },
        select: { id: true, title: true, requestedById: true, entityType: true, entityId: true },
      }, (a) => [{
        key: `approval:${a.id}`, kind: 'APPROVAL', id: a.id, title: a.title, ownerId: a.requestedById,
        approval: { entityType: a.entityType, entityId: a.entityId },
      }]);
      return;
    }

    default:
      return; // MANUAL has no records
  }
}
