import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { date } from '../common/utils/input';

// What the integration API shows: record fields only, no names, e-mails or files.
export const FIELDS = {
  risk: {
    id: true, title: true, description: true, category: true, status: true, likelihood: true, impact: true,
    inherentScore: true, residualScore: true, treatmentStatus: true, dueDate: true, projectId: true,
    createdAt: true, updatedAt: true,
  },
  project: { id: true, name: true, status: true, targetDate: true, createdAt: true, updatedAt: true },
  task: {
    id: true, title: true, description: true, status: true, priority: true, dueDate: true, completedAt: true,
    projectId: true, createdAt: true, updatedAt: true,
  },
  evidence: { id: true, title: true, status: true, fileName: true, expiresAt: true, reviewedAt: true, createdAt: true, updatedAt: true },
  incident: {
    id: true, incidentId: true, title: true, description: true, category: true, priority: true, severity: true,
    status: true, affectedSystem: true, resolvedAt: true, closedAt: true, createdAt: true, updatedAt: true,
  },
} as const;

/** Keep only the listed fields of a record returned by another service. */
export const only = (record: any, fields: Record<string, boolean>) =>
  Object.fromEntries(Object.keys(fields).map((name) => [name, record?.[name] ?? null]));

export interface PageQuery { limit?: string; offset?: string; updatedSince?: string }

@Injectable()
export class IntegrationService {
  constructor(private prisma: PrismaService) {}

  async organisation(organizationId: string) {
    return this.prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true, name: true } });
  }

  private async page(model: string, scope: Record<string, unknown>, select: Record<string, boolean>, query: PageQuery) {
    const limit = Math.min(200, Math.max(1, parseInt(String(query.limit ?? ''), 10) || 50));
    const offset = Math.max(0, parseInt(String(query.offset ?? ''), 10) || 0);
    const since = date(query.updatedSince, 'updatedSince');
    const where = { ...scope, ...(since && { updatedAt: { gte: since } }) };
    const db = (this.prisma as any)[model];
    const [data, total] = await Promise.all([
      db.findMany({ where, select, orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }], skip: offset, take: limit }),
      db.count({ where }),
    ]);
    return { data, total, limit, offset };
  }

  risks(organizationId: string, query: PageQuery) {
    return this.page('risk', { organizationId }, FIELDS.risk, query);
  }

  projects(organizationId: string, query: PageQuery) {
    return this.page('project', { organizationId }, FIELDS.project, query);
  }

  tasks(organizationId: string, query: PageQuery) {
    return this.page('task', { project: { organizationId } }, FIELDS.task, query);
  }

  evidences(organizationId: string, query: PageQuery) {
    return this.page('evidence', { uploadedBy: { organizationId } }, FIELDS.evidence, query);
  }

  incidents(organizationId: string, query: PageQuery) {
    return this.page('itsmIncident', { organizationId }, FIELDS.incident, query);
  }
}
