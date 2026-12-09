import { emitDomainEvent } from '../common/events/domain-events';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { DoraIncidentCategory, DoraIncidentSeverity } from '../generated/prisma/client';
import { date, intBetween, oneOf, required, text } from '../common/utils/input';
import { queryEnum } from '../common/utils/query';
import { createWithReference } from '../common/utils/reference';

export const CHANGE_TYPES = ['STANDARD', 'NORMAL', 'EMERGENCY', 'MAJOR'] as const;
export const CHANGE_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export const CHANGE_STATUSES = ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'CAB_APPROVED', 'IMPLEMENTING', 'COMPLETED', 'REJECTED', 'CANCELLED'] as const;
export const RISK_LEVELS = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export const INCIDENT_CATEGORIES = ['HARDWARE', 'SOFTWARE', 'NETWORK', 'SECURITY', 'SERVICE', 'OTHER'] as const;
export const INCIDENT_PRIORITIES = ['P1', 'P2', 'P3', 'P4'] as const;
export const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export const INCIDENT_STATUSES = ['NEW', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED', 'CANCELLED'] as const;
export const PROBLEM_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export const PROBLEM_STATUSES = ['NEW', 'UNDER_INVESTIGATION', 'ROOT_CAUSE_IDENTIFIED', 'KNOWN_ERROR', 'RESOLVED', 'CLOSED'] as const;
export const PROBLEM_CATEGORIES = ['HARDWARE', 'SOFTWARE', 'NETWORK', 'PROCESS', 'OTHER'] as const;
const MAX_LIST = 50;
/** DORA has three severities for four priorities; P1 and P2 both count as major. The DORA screen lets them be changed. */
const DORA_SEVERITY: Record<(typeof INCIDENT_PRIORITIES)[number], DoraIncidentSeverity> = {
  P1: DoraIncidentSeverity.MAJOR,
  P2: DoraIncidentSeverity.MAJOR,
  P3: DoraIncidentSeverity.SIGNIFICANT,
  P4: DoraIncidentSeverity.MINOR,
};
/** "Open" on the dashboard is every status that is not one of these. */
const CHANGE_FINISHED: (typeof CHANGE_STATUSES)[number][] = ['COMPLETED', 'REJECTED', 'CANCELLED'];
const INCIDENT_FINISHED: (typeof INCIDENT_STATUSES)[number][] = ['RESOLVED', 'CLOSED', 'CANCELLED'];
const PROBLEM_FINISHED: (typeof PROBLEM_STATUSES)[number][] = ['RESOLVED', 'CLOSED'];

/** The controllers type bodies as `any`, so the ValidationPipe cannot whitelist them. */
const asBody = (dto: unknown): Record<string, any> => {
  if (dto === null || typeof dto !== 'object' || Array.isArray(dto)) throw new BadRequestException('Corpo do pedido inválido');
  return dto as Record<string, any>;
};
const has = (body: Record<string, any>, key: string) => body[key] !== undefined;
/** The status the record moves to. The screens send it on every save, so a repeated one is not a transition. */
const enteredStatus = (data: { status?: string }, existing: { status?: string }) =>
  data.status !== existing.status ? data.status : undefined;
const stringList = (v: unknown, label: string): string[] => {
  if (v === null || v === '') return [];
  if (!Array.isArray(v) || v.length > MAX_LIST) throw new BadRequestException(`${label} deve ser uma lista com no máximo ${MAX_LIST} itens`);
  return v.map(x => text(x, 200)).filter((x): x is string => !!x);
};

@Injectable()
export class ItsmService {
  constructor(private prisma: PrismaService) {}

  // ---------------------------------------------------------------------------
  // Dashboard
  // ---------------------------------------------------------------------------

  async getDashboard(organizationId: string) {
    const prisma = this.prisma as any;

    const [
      totalChanges,
      openChanges,
      approvedChanges,
      implementingChanges,
      closedChanges,
      totalIncidents,
      openIncidents,
      p1Incidents,
      p2Incidents,
      slaBreachedIncidents,
      totalProblems,
      openProblems,
      knownErrors,
      resolvedProblems,
      recentIncidents,
      recentChanges,
    ] = await Promise.all([
      prisma.itsmChangeRequest.count({ where: { organizationId } }),
      prisma.itsmChangeRequest.count({ where: { organizationId, status: { notIn: CHANGE_FINISHED } } }),
      prisma.itsmChangeRequest.count({ where: { organizationId, status: 'CAB_APPROVED' } }),
      prisma.itsmChangeRequest.count({ where: { organizationId, status: 'IMPLEMENTING' } }),
      prisma.itsmChangeRequest.count({ where: { organizationId, status: 'COMPLETED' } }),

      prisma.itsmIncident.count({ where: { organizationId } }),
      prisma.itsmIncident.count({ where: { organizationId, status: { notIn: INCIDENT_FINISHED } } }),
      prisma.itsmIncident.count({ where: { organizationId, priority: 'P1' } }),
      prisma.itsmIncident.count({ where: { organizationId, priority: 'P2' } }),
      prisma.itsmIncident.count({ where: { organizationId, slaBreached: true } }),

      prisma.itsmProblem.count({ where: { organizationId } }),
      prisma.itsmProblem.count({ where: { organizationId, status: { notIn: PROBLEM_FINISHED } } }),
      prisma.itsmProblem.count({ where: { organizationId, status: 'KNOWN_ERROR' } }),
      prisma.itsmProblem.count({ where: { organizationId, status: 'RESOLVED' } }),

      prisma.itsmIncident.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
      prisma.itsmChangeRequest.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
    ]);

    return {
      changes: {
        total: totalChanges,
        open: openChanges,
        approved: approvedChanges,
        implementing: implementingChanges,
        closed: closedChanges,
      },
      incidents: {
        total: totalIncidents,
        open: openIncidents,
        p1: p1Incidents,
        p2: p2Incidents,
        slaBreached: slaBreachedIncidents,
      },
      problems: {
        total: totalProblems,
        open: openProblems,
        knownErrors,
        resolved: resolvedProblems,
      },
      recentIncidents,
      recentChanges,
    };
  }

  // ---------------------------------------------------------------------------
  // Change Management
  // ---------------------------------------------------------------------------

  async listChanges(organizationId: string, status?: string, changeType?: string) {
    const wantedStatus = queryEnum(status, CHANGE_STATUSES, 'Estado');
    const wantedType = queryEnum(changeType, CHANGE_TYPES, 'Tipo');
    return (this.prisma as any).itsmChangeRequest.findMany({
      where: {
        organizationId,
        ...(wantedStatus && { status: wantedStatus }),
        ...(wantedType && { changeType: wantedType }),
      },
      include: {
        requester: { select: { id: true, firstName: true, lastName: true } },
        approver:  { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createChange(organizationId: string, dto: any, requesterId: string) {
    const data = this.changeFields(dto, true);
    return createWithReference<any>(
      'CHG',
      async (ref) => !!(await (this.prisma as any).itsmChangeRequest.findFirst({ where: { organizationId, changeId: ref }, select: { id: true } })),
      (changeId) => (this.prisma as any).itsmChangeRequest.create({
        data: { ...data, changeId, requesterId, organizationId },
      }),
    );
  }

  async updateChange(id: string, organizationId: string, dto: any, actorId?: string) {
    const existing = await (this.prisma as any).itsmChangeRequest.findFirst({
      where: { id, organizationId },
    });
    if (!existing) {
      throw new NotFoundException(`Change request ${id} not found`);
    }

    const data = this.changeFields(dto, false);
    const entered = enteredStatus(data, existing);
    if (entered === 'CAB_APPROVED') {
      data.approvedAt = new Date();
      // whoever moves it to "approved" is its approver
      if (actorId) data.approverId = actorId;
    } else if (entered === 'COMPLETED') {
      data.implementedAt = new Date();
    } else if (entered === 'CANCELLED' || entered === 'REJECTED') {
      data.closedAt = new Date();
    }
    // sent back for review or reopened: the dates of the stages it is no longer in go away
    if (entered && ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW'].includes(entered)) {
      if (existing.approvedAt) data.approvedAt = null;
      if (existing.approverId) data.approverId = null;
    }
    if (entered && !['COMPLETED', 'CANCELLED', 'REJECTED'].includes(entered)) {
      if (existing.implementedAt) data.implementedAt = null;
      if (existing.closedAt) data.closedAt = null;
    }

    return (this.prisma as any).itsmChangeRequest.update({
      where: { id },
      data,
    });
  }

  /** Only these columns are client-editable; ids, requester, approver and workflow timestamps are server-controlled. */
  private changeFields(dto: any, creating: boolean) {
    const body = asBody(dto);
    const data: any = {};
    if (creating || has(body, 'title')) data.title = required(body.title, 'Título', 300);
    if (creating || has(body, 'description')) data.description = required(body.description, 'Descrição', 10000);
    if (has(body, 'changeType')) data.changeType = oneOf(body.changeType, CHANGE_TYPES, 'Tipo');
    if (has(body, 'priority')) data.priority = oneOf(body.priority, CHANGE_PRIORITIES, 'Prioridade');
    if (has(body, 'status')) data.status = oneOf(body.status, CHANGE_STATUSES, 'Estado');
    if (has(body, 'riskLevel')) data.riskLevel = oneOf(body.riskLevel, RISK_LEVELS, 'Risco');
    if (has(body, 'impactArea')) data.impactArea = stringList(body.impactArea, 'Área de impacto');
    if (has(body, 'rollbackPlan')) data.rollbackPlan = text(body.rollbackPlan, 10000);
    if (has(body, 'testPlan')) data.testPlan = text(body.testPlan, 10000);
    if (has(body, 'notes')) data.notes = text(body.notes, 10000);
    if (has(body, 'scheduledAt')) data.scheduledAt = date(body.scheduledAt, 'Data agendada');
    return data;
  }

  // ---------------------------------------------------------------------------
  // Incident Management
  // ---------------------------------------------------------------------------

  async listIncidents(organizationId: string, status?: string, priority?: string) {
    const wantedStatus = queryEnum(status, INCIDENT_STATUSES, 'Estado');
    const wantedPriority = queryEnum(priority, INCIDENT_PRIORITIES, 'Prioridade');
    return (this.prisma as any).itsmIncident.findMany({
      where: {
        organizationId,
        ...(wantedStatus && { status: wantedStatus }),
        ...(wantedPriority && { priority: wantedPriority }),
      },
      include: {
        reporter: { select: { id: true, firstName: true, lastName: true } },
        assignee: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createIncident(organizationId: string, dto: any, reporterId: string) {
    const data = await this.incidentFields(organizationId, dto, true);
    let incidentId = '';
    const incident: any = await createWithReference<any>(
      'INC',
      async (ref) => !!(await (this.prisma as any).itsmIncident.findFirst({ where: { organizationId, incidentId: ref }, select: { id: true } })),
      (ref) => (this.prisma as any).itsmIncident.create({
        data: { ...data, incidentId: (incidentId = ref), reporterId, organizationId },
      }),
    );
    emitDomainEvent(organizationId, 'incident.created', {
      id: incident?.id, incidentId, title: incident?.title, priority: incident?.priority, status: incident?.status,
    });
    return incident;
  }

  async updateIncident(id: string, organizationId: string, dto: any) {
    const existing = await (this.prisma as any).itsmIncident.findFirst({
      where: { id, organizationId },
    });
    if (!existing) {
      throw new NotFoundException(`Incident ${id} not found`);
    }

    const data = await this.incidentFields(organizationId, dto, false);
    const entered = enteredStatus(data, existing);
    if (entered === 'RESOLVED') {
      data.resolvedAt = new Date();
    } else if (entered === 'CLOSED') {
      data.closedAt = new Date();
    } else if (entered && ['NEW', 'ASSIGNED', 'IN_PROGRESS'].includes(entered)) {
      // reopened
      if (existing.resolvedAt) data.resolvedAt = null;
      if (existing.closedAt) data.closedAt = null;
    }

    const updated = await (this.prisma as any).itsmIncident.update({
      where: { id },
      data,
    });
    const done = ['RESOLVED', 'CLOSED'];
    // Once, when it stops being open (closing an already resolved one is not a second resolution).
    if (done.includes(data.status) && !done.includes(existing.status)) {
      emitDomainEvent(organizationId, 'incident.resolved', {
        id, incidentId: updated?.incidentId, title: updated?.title, priority: updated?.priority, status: data.status,
      });
    }
    return updated;
  }

  private async incidentFields(organizationId: string, dto: any, creating: boolean) {
    const body = asBody(dto);
    const data: any = {};
    if (creating || has(body, 'title')) data.title = required(body.title, 'Título', 300);
    if (creating || has(body, 'description')) data.description = required(body.description, 'Descrição', 10000);
    if (has(body, 'category')) data.category = oneOf(body.category, INCIDENT_CATEGORIES, 'Categoria');
    if (has(body, 'priority')) data.priority = oneOf(body.priority, INCIDENT_PRIORITIES, 'Prioridade');
    if (has(body, 'severity')) data.severity = oneOf(body.severity, SEVERITIES, 'Severidade');
    if (has(body, 'status')) data.status = oneOf(body.status, INCIDENT_STATUSES, 'Estado');
    if (has(body, 'affectedSystem')) data.affectedSystem = text(body.affectedSystem, 500);
    if (has(body, 'affectedUsers')) {
      data.affectedUsers = body.affectedUsers === null || body.affectedUsers === ''
        ? null
        : intBetween(body.affectedUsers, 0, 100000000, 'Utilizadores afetados');
    }
    if (has(body, 'resolution')) data.resolution = text(body.resolution, 10000);
    if (has(body, 'rootCause')) data.rootCause = text(body.rootCause, 10000);
    if (has(body, 'assigneeId')) data.assigneeId = await this.assertUser(organizationId, body.assigneeId, 'Responsável');
    return data;
  }

  // ---------------------------------------------------------------------------
  // Problem Management
  // ---------------------------------------------------------------------------

  async listProblems(organizationId: string, status?: string) {
    const wantedStatus = queryEnum(status, PROBLEM_STATUSES, 'Estado');
    return (this.prisma as any).itsmProblem.findMany({
      where: {
        organizationId,
        ...(wantedStatus && { status: wantedStatus }),
      },
      include: {
        owner: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createProblem(organizationId: string, dto: any, ownerId: string) {
    const data = await this.problemFields(organizationId, dto, true);
    // The creator owns the problem unless the (validated) body names another user of the organisation.
    return createWithReference<any>(
      'PRB',
      async (ref) => !!(await (this.prisma as any).itsmProblem.findFirst({ where: { organizationId, problemId: ref }, select: { id: true } })),
      (problemId) => (this.prisma as any).itsmProblem.create({
        data: { ownerId, ...data, problemId, organizationId },
      }),
    );
  }

  async updateProblem(id: string, organizationId: string, dto: any) {
    const existing = await (this.prisma as any).itsmProblem.findFirst({
      where: { id, organizationId },
    });
    if (!existing) {
      throw new NotFoundException(`Problem ${id} not found`);
    }

    const data = await this.problemFields(organizationId, dto, false);
    const entered = enteredStatus(data, existing);
    if (entered === 'RESOLVED') {
      data.resolvedAt = new Date();
    } else if (entered === 'CLOSED') {
      data.closedAt = new Date();
    } else if (entered && ['NEW', 'UNDER_INVESTIGATION', 'ROOT_CAUSE_IDENTIFIED', 'KNOWN_ERROR'].includes(entered)) {
      // reopened
      if (existing.resolvedAt) data.resolvedAt = null;
      if (existing.closedAt) data.closedAt = null;
    }

    return (this.prisma as any).itsmProblem.update({
      where: { id },
      data,
    });
  }

  private async problemFields(organizationId: string, dto: any, creating: boolean) {
    const body = asBody(dto);
    const data: any = {};
    if (creating || has(body, 'title')) data.title = required(body.title, 'Título', 300);
    if (creating || has(body, 'description')) data.description = required(body.description, 'Descrição', 10000);
    if (has(body, 'priority')) data.priority = oneOf(body.priority, PROBLEM_PRIORITIES, 'Prioridade');
    if (has(body, 'status')) data.status = oneOf(body.status, PROBLEM_STATUSES, 'Estado');
    if (has(body, 'rootCause')) data.rootCause = text(body.rootCause, 10000);
    if (has(body, 'workaround')) data.workaround = text(body.workaround, 10000);
    if (has(body, 'category')) {
      data.category = text(body.category, 50) === null ? null : oneOf(body.category, PROBLEM_CATEGORIES, 'Categoria');
    }
    // The page labels these "Solução Definitiva" / "Serviços Afetados"; the columns are
    // `resolution` / `affectedSystem`.
    if (has(body, 'resolution') || has(body, 'solution')) {
      data.resolution = text(has(body, 'resolution') ? body.resolution : body.solution, 10000);
    }
    if (has(body, 'affectedSystem') || has(body, 'affectedServices')) {
      data.affectedSystem = text(has(body, 'affectedSystem') ? body.affectedSystem : body.affectedServices, 500);
    }
    if (has(body, 'ownerId')) {
      const owner = await this.assertUser(organizationId, body.ownerId, 'Responsável');
      if (!owner) throw new BadRequestException('Responsável é obrigatório');
      data.ownerId = owner;
    }
    return data;
  }

  private async assertUser(organizationId: string, userId: unknown, label: string): Promise<string | null> {
    const id = text(userId, 100);
    if (!id) return null;
    const user = await this.prisma.user.findFirst({ where: { id, organizationId }, select: { id: true } });
    if (!user) throw new BadRequestException(`${label} inválido (não pertence à organização)`);
    return user.id;
  }

  // ── DORA Integration ──────────────────────────────────────────

  async escalateToDora(incidentId: string, organizationId: string, userId: string) {
    const incident = await (this.prisma as any).itsmIncident.findFirst({ where: { id: incidentId, organizationId } });
    if (!incident) throw new NotFoundException('ITSM Incident not found');
    const alreadyEscalated = () => new ConflictException('Este incidente já foi escalado para o DORA');
    if (incident.doraIncidentId) throw alreadyEscalated();

    const doraIncident = await this.prisma.$transaction(async (tx) => {
      const created = await tx.doraIncident.create({
        data: {
          organizationId,
          reportedById: userId,
          title: `[ITSM→DORA] ${incident.title}`,
          description: `Escalado de incidente ITSM ${incident.incidentId}:\n\n${incident.description || ''}`,
          severity: DORA_SEVERITY[incident.priority as keyof typeof DORA_SEVERITY] ?? DoraIncidentSeverity.SIGNIFICANT,
          // Required by the model and not recorded by ITSM: a first guess, to be confirmed in DORA.
          category: incident.category === 'SECURITY' ? DoraIncidentCategory.CONFIDENTIALITY : DoraIncidentCategory.AVAILABILITY,
          affectedSystems: incident.affectedSystem ? [incident.affectedSystem] : [],
          detectedAt: incident.createdAt,
        },
      });
      // Only if still not escalated: two simultaneous requests wait on the row and the second one is rolled back.
      const { count } = await tx.itsmIncident.updateMany({
        where: { id: incidentId, organizationId, doraIncidentId: null },
        data: { doraIncidentId: created.id },
      });
      if (!count) throw alreadyEscalated();
      return created;
    });

    return { doraIncident };
  }
}
