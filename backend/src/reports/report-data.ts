// The one place that reads the data of the reports, so that the page and every file apply the same filters.
import type { PrismaService } from '../common/prisma/prisma.service';

export interface ReportFilters {
  projectId?: string;
  frameworkId?: string;
  /** YYYY-MM-DD */
  from?: string;
  /** YYYY-MM-DD */
  to?: string;
}

export interface ReportDataset {
  organization: string;
  filters: ReportFilters;
  projectName?: string;
  frameworkName?: string;
  /** Start of the first day and end of the last day of the period, when one was asked for. */
  from?: Date;
  to?: Date;
  now: Date;
  complianceScore: number;
  /** With a project or standard filter the index is the average progress of those projects. */
  scoreIsOfProjects: boolean;
  projects: any[];
  tasks: any[];
  risks: any[];
  evidence: any[];
  audits: any[];
  capas: any[];
}

const NAME = { select: { firstName: true, lastName: true } } as const;

/**
 * The period keeps the records that existed during it (created before its end, and not closed before its start).
 * A closing date only counts while the record is closed: a reopened one keeps the date it was closed before.
 * The states shown are the current ones: the application keeps no history of past states.
 */
const alive = (closed: { field: string; status: string } | null, from?: Date, to?: Date) => ({
  ...(to && { createdAt: { lte: to } }),
  ...(from && closed && {
    AND: [{ OR: [{ status: { not: closed.status as any } }, { [closed.field]: null }, { [closed.field]: { gte: from } }] }],
  }),
});

const ENDED_AUDIT = ['COMPLETED', 'CANCELLED'];

/** An audit belongs to a period by its own dates; the dates of its record only stand in for the ones not filled. */
export function auditPeriod(from?: Date, to?: Date): any[] {
  return [
    ...(to ? [{ OR: [{ startDate: { lte: to } }, { startDate: null, createdAt: { lte: to } }] }] : []),
    ...(from
      ? [{
          OR: [
            { status: { notIn: ENDED_AUDIT } },
            { endDate: { gte: from } },
            { endDate: null, completedAt: { gte: from } },
            { endDate: null, completedAt: null, startDate: { gte: from } },
            { endDate: null, completedAt: null, startDate: null, createdAt: { gte: from } },
          ],
        }]
      : []),
  ];
}

export async function loadDataset(
  prisma: PrismaService,
  organizationId: string,
  filters: ReportFilters,
  orgScore: () => Promise<number>,
  now = new Date(),
): Promise<ReportDataset> {
  const { projectId, frameworkId } = filters;
  const from = filters.from ? new Date(`${filters.from}T00:00:00.000Z`) : undefined;
  const to = filters.to ? new Date(`${filters.to}T23:59:59.999Z`) : undefined;
  const scoped = !!(projectId || frameworkId);

  const [org, framework, projects] = await Promise.all([
    prisma.organization.findUnique({ where: { id: organizationId }, select: { name: true } }),
    frameworkId ? prisma.framework.findUnique({ where: { id: frameworkId }, select: { name: true } }) : null,
    prisma.project.findMany({
      where: { organizationId, ...(projectId && { id: projectId }), ...(frameworkId && { frameworkId }) },
      select: {
        id: true, name: true, status: true, complianceScore: true, targetDate: true,
        framework: { select: { name: true } },
      },
      orderBy: { name: 'asc' },
    }),
  ]);

  const inScope = { in: projects.map((p) => p.id) };

  // Records with no project (an organisation-wide risk or evidence) only appear when nothing narrows the report.
  // A standard filter also keeps the risks linked to that standard directly.
  const riskScope: any = !scoped
    ? {}
    : frameworkId && !projectId
      ? { OR: [{ projectId: inScope }, { frameworks: { some: { frameworkId } } }] }
      : { projectId: inScope };

  const evidenceScope: any = scoped
    ? { projectId: inScope, project: { organizationId } }
    : { OR: [{ project: { organizationId } }, { projectId: null, uploadedBy: { organizationId } }] };

  const [tasks, risks, evidence, audits, capas] = await Promise.all([
    prisma.task.findMany({
      where: { project: { organizationId }, ...(scoped && { projectId: inScope }), ...alive({ field: 'completedAt', status: 'DONE' }, from, to) },
      select: {
        id: true, title: true, status: true, priority: true, dueDate: true, completedAt: true, createdAt: true,
        projectId: true, project: { select: { name: true } }, assignee: NAME, _count: { select: { evidences: true } },
      },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
    }),
    prisma.risk.findMany({
      where: { organizationId, AND: [riskScope, alive({ field: 'closedAt', status: 'CLOSED' }, from, to)] },
      include: { owner: NAME, project: { select: { name: true } } },
      orderBy: [{ inherentScore: 'desc' }, { title: 'asc' }],
    }),
    prisma.evidence.findMany({
      where: { AND: [evidenceScope, to ? { createdAt: { lte: to } } : {}] },
      select: {
        id: true, title: true, status: true, expiresAt: true, createdAt: true, projectId: true,
        project: { select: { name: true } }, uploadedBy: NAME,
      },
      orderBy: [{ expiresAt: 'asc' }, { createdAt: 'desc' }],
    }),
    prisma.audit.findMany({
      where: {
        AND: [
          { OR: [{ organizationId }, { project: { organizationId } }] },
          scoped ? { projectId: inScope } : {},
          ...auditPeriod(from, to),
        ],
      },
      include: { findings: { select: { severity: true, status: true, capas: { select: { status: true } } } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.capa.findMany({
      where: {
        createdBy: { organizationId },
        ...(scoped && { finding: { audit: { projectId: inScope } } }),
        ...alive({ field: 'closedAt', status: 'CLOSED' }, from, to),
      },
      include: { assignee: NAME },
      orderBy: [{ dueDate: 'asc' }],
    }),
  ]);

  const complianceScore = scoped
    ? projects.length
      ? Math.round(projects.reduce((sum, p) => sum + (p.complianceScore ?? 0), 0) / projects.length)
      : 0
    : await orgScore();

  return {
    organization: org?.name ?? 'Organização',
    filters,
    projectName: projectId ? projects.find((p) => p.id === projectId)?.name : undefined,
    frameworkName: framework?.name,
    from,
    to,
    now,
    complianceScore,
    scoreIsOfProjects: scoped,
    projects,
    tasks,
    risks,
    evidence,
    audits,
    capas,
  };
}
