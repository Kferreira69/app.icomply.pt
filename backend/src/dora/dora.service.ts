import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { boolStrict, date, intBetween, num, oneOf, required, text, textList } from '../common/utils/input';
import {
  DoraIncidentSeverity,
  DoraIncidentStatus,
  DoraIncidentCategory,
  DoraTestType,
  DoraTestStatus,
} from '../generated/prisma/client';

/** A filter of the query string: absent or empty means "all", anything else must be one of the values. */
function wanted<T extends string>(value: unknown, values: Record<string, T>, label: string): T | undefined {
  return value === undefined || value === null || value === '' ? undefined : oneOf(value, Object.values(values), label);
}

// ── DTOs (inline) ─────────────────────────────────────────────

export interface CreateDoraIncidentDto {
  title: string;
  description: string;
  severity: DoraIncidentSeverity;
  category: DoraIncidentCategory;
  affectedSystems?: string[];
  detectedAt: string;
  impact?: string;
  estimatedLoss?: number;
  status?: DoraIncidentStatus;
  resolvedAt?: string | null;
  rootCause?: string;
  reportedToRegulator?: boolean;
  initialReportAt?: string | null;
  intermediaryReportAt?: string | null;
  finalReportAt?: string | null;
  regulatoryRef?: string;
}

export interface UpdateDoraIncidentDto {
  title?: string;
  description?: string;
  severity?: DoraIncidentSeverity;
  category?: DoraIncidentCategory;
  status?: DoraIncidentStatus;
  affectedSystems?: string[];
  detectedAt?: string;
  resolvedAt?: string;
  rootCause?: string;
  impact?: string;
  estimatedLoss?: number;
  reportedToRegulator?: boolean;
  initialReportAt?: string;
  intermediaryReportAt?: string;
  finalReportAt?: string;
  regulatoryRef?: string;
}

export interface CreateDoraTestDto {
  title: string;
  testType: DoraTestType;
  scope?: string;
  provider?: string;
  plannedDate: string;
  findings?: string;
  status?: DoraTestStatus;
  executedDate?: string | null;
  nextTestDate?: string | null;
  criticalFindings?: number;
  highFindings?: number;
  remediationDeadline?: string | null;
  remediationStatus?: string;
}

export interface UpdateDoraTestDto {
  title?: string;
  testType?: DoraTestType;
  status?: DoraTestStatus;
  scope?: string;
  provider?: string;
  plannedDate?: string;
  executedDate?: string;
  nextTestDate?: string;
  findings?: string;
  criticalFindings?: number;
  highFindings?: number;
  remediationDeadline?: string;
  remediationStatus?: string;
  conductedById?: string;
}

// The interfaces above only describe the request: the data written is built here, field by field.
// Creating and editing go through the same checks. An optional date sent as an empty string leaves
// the stored one as it is; null clears it.

const sent = (v: unknown) => v !== undefined && v !== '';

function requiredDate(v: unknown, label: string): Date {
  const value = date(v, label);
  if (!value) throw new BadRequestException(`${label} é obrigatória`);
  return value;
}

// A date and time field on screen goes down to the minute: seconds the user never saw are not a change.
const minuteOf = (d: Date) => Math.floor(d.getTime() / 60_000);

// The entry of the audit trail that records who corrected the detection date of an incident.
const DETECTION_CORRECTED = 'UPDATE_DETECTED_AT';

const RESOLVED_BEFORE_DETECTED = 'Data de resolução não pode ser anterior à data de deteção';

// Only a resolution date being set or changed is checked: a record that already holds the two out
// of order can still be edited in its other fields.
function checkResolution(next: Date | null | undefined, stored: Date | null, detectedAt: Date): void {
  if (!next) return;
  if (stored && minuteOf(stored) === minuteOf(next)) return;
  if (minuteOf(next) < minuteOf(detectedAt)) throw new BadRequestException(RESOLVED_BEFORE_DETECTED);
}

/** The corrected detection date, or null when the one sent is the one already stored. */
function detectionCorrection(sentValue: unknown, current: Date, resolvedAt: Date | null): Date | null {
  if (!sent(sentValue)) return null;
  const next = requiredDate(sentValue, 'Data de deteção');
  if (minuteOf(next) === minuteOf(current)) return null;
  if (next.getTime() > Date.now() + 5 * 60_000) throw new BadRequestException('Data de deteção não pode ser no futuro');
  if (resolvedAt && minuteOf(resolvedAt) < minuteOf(next)) {
    throw new BadRequestException(RESOLVED_BEFORE_DETECTED);
  }
  return next;
}

function incidentChanges(dto: any) {
  const data: any = {};
  if (dto?.title !== undefined) data.title = required(dto.title, 'Título');
  if (dto?.description !== undefined) data.description = text(dto.description) ?? '';
  if (dto?.severity !== undefined) data.severity = oneOf(dto.severity, Object.values(DoraIncidentSeverity), 'Gravidade');
  if (dto?.category !== undefined) data.category = oneOf(dto.category, Object.values(DoraIncidentCategory), 'Categoria');
  if (dto?.status !== undefined) data.status = oneOf(dto.status, Object.values(DoraIncidentStatus), 'Estado');
  if (dto?.affectedSystems !== undefined) data.affectedSystems = textList(dto.affectedSystems, 'Sistemas afetados', 100, 500);
  if (dto?.rootCause !== undefined) data.rootCause = text(dto.rootCause);
  if (dto?.impact !== undefined) data.impact = text(dto.impact);
  if (dto?.estimatedLoss !== undefined) data.estimatedLoss = num(dto.estimatedLoss, 'Perda estimada');
  if (dto?.reportedToRegulator !== undefined) data.reportedToRegulator = boolStrict(dto.reportedToRegulator, 'Comunicado ao regulador');
  if (dto?.regulatoryRef !== undefined) data.regulatoryRef = text(dto.regulatoryRef, 500);
  if (sent(dto?.resolvedAt)) data.resolvedAt = date(dto.resolvedAt, 'Data de resolução');
  if (sent(dto?.initialReportAt)) data.initialReportAt = date(dto.initialReportAt, 'Data do relatório inicial');
  if (sent(dto?.intermediaryReportAt)) data.intermediaryReportAt = date(dto.intermediaryReportAt, 'Data do relatório intermédio');
  if (sent(dto?.finalReportAt)) data.finalReportAt = date(dto.finalReportAt, 'Data do relatório final');
  return data;
}

function testChanges(dto: any) {
  const data: any = {};
  if (dto?.title !== undefined) data.title = required(dto.title, 'Título');
  if (dto?.testType !== undefined) data.testType = oneOf(dto.testType, Object.values(DoraTestType), 'Tipo de teste');
  if (dto?.status !== undefined) data.status = oneOf(dto.status, Object.values(DoraTestStatus), 'Estado');
  if (dto?.scope !== undefined) data.scope = text(dto.scope);
  if (dto?.provider !== undefined) data.provider = text(dto.provider, 500);
  if (dto?.findings !== undefined) data.findings = text(dto.findings);
  if (dto?.criticalFindings !== undefined) data.criticalFindings = intBetween(dto.criticalFindings, 0, 1_000_000, 'Constatações críticas');
  if (dto?.highFindings !== undefined) data.highFindings = intBetween(dto.highFindings, 0, 1_000_000, 'Constatações altas');
  if (dto?.remediationStatus !== undefined) data.remediationStatus = text(dto.remediationStatus, 500);
  if (dto?.plannedDate) data.plannedDate = date(dto.plannedDate, 'Data planeada');
  if (sent(dto?.executedDate)) data.executedDate = date(dto.executedDate, 'Data de execução');
  if (sent(dto?.nextTestDate)) data.nextTestDate = date(dto.nextTestDate, 'Data do próximo teste');
  if (sent(dto?.remediationDeadline)) data.remediationDeadline = date(dto.remediationDeadline, 'Prazo de correção');
  return data;
}

// ── Score ─────────────────────────────────────────────────────

/** An incident still being dealt with: open or under investigation. */
export const DORA_OPEN_INCIDENT_STATUSES = [DoraIncidentStatus.OPEN, DoraIncidentStatus.INVESTIGATING];
const PENALTY_PER_OPEN_MAJOR = 10;

/**
 * The DORA score, the same on the DORA page and on the main dashboard: the share of resilience
 * tests completed, minus a penalty for each major incident still open (a resolved or closed one
 * no longer counts). Null without tests: there is nothing to base it on.
 */
export function doraComplianceScore(
  testsByStatus: Array<{ status: string; _count: number }>,
  openMajorIncidents: number,
): number | null {
  const completed = testsByStatus.find(s => s.status === 'COMPLETED')?._count ?? 0;
  const total = testsByStatus.reduce((sum, s) => sum + s._count, 0);
  if (total === 0) return null;
  return Math.max(0, Math.min(100,
    Math.round((completed / total) * 100 - openMajorIncidents * PENALTY_PER_OPEN_MAJOR),
  ));
}

@Injectable()
export class DoraService {
  constructor(private prisma: PrismaService) {}

  // ── Dashboard ─────────────────────────────────────────────────

  async getDashboard(organizationId: string) {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const thirtyDaysAhead = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const stillOpen = { in: DORA_OPEN_INCIDENT_STATUSES };
    const upcoming = {
      organizationId,
      status: { in: [DoraTestStatus.PLANNED, DoraTestStatus.IN_PROGRESS] },
      plannedDate: { lte: thirtyDaysAhead },
    };

    const [
      incidentsBySeverity,
      incidentsByStatus,
      testsByStatus,
      recentIncidents,
      upcomingTests,
      overdueTests,
      totalIncidents,
      openIncidents,
      majorIncidents,
      openMajorIncidents,
      upcomingTestsCount,
    ] = await Promise.all([
      this.prisma.doraIncident.groupBy({
        by: ['severity'],
        where: { organizationId },
        _count: true,
      }),
      this.prisma.doraIncident.groupBy({
        by: ['status'],
        where: { organizationId },
        _count: true,
      }),
      this.prisma.doraTest.groupBy({
        by: ['status'],
        where: { organizationId },
        _count: true,
      }),
      this.prisma.doraIncident.findMany({
        where: { organizationId, detectedAt: { gte: thirtyDaysAgo } },
        orderBy: { detectedAt: 'desc' },
        take: 5,
        include: { reportedBy: { select: { firstName: true, lastName: true } } },
      }),
      this.prisma.doraTest.findMany({
        where: upcoming,
        orderBy: { plannedDate: 'asc' },
        take: 5,
      }),
      this.prisma.doraTest.count({
        where: {
          organizationId,
          status: { in: [DoraTestStatus.PLANNED, DoraTestStatus.IN_PROGRESS] },
          plannedDate: { lt: now },
        },
      }),
      this.prisma.doraIncident.count({ where: { organizationId } }),
      this.prisma.doraIncident.count({
        where: { organizationId, status: stillOpen },
      }),
      this.prisma.doraIncident.count({
        where: { organizationId, severity: DoraIncidentSeverity.MAJOR },
      }),
      this.prisma.doraIncident.count({
        where: { organizationId, severity: DoraIncidentSeverity.MAJOR, status: stillOpen },
      }),
      // The list above shows five; the card counts them all.
      this.prisma.doraTest.count({ where: upcoming }),
    ]);

    // Both indicators are null when the organisation has nothing to base them on:
    // the page then says "no data" instead of showing a number that is not theirs.
    const totalTests = testsByStatus.reduce((sum, s) => sum + s._count, 0);
    const complianceScore = doraComplianceScore(testsByStatus, openMajorIncidents);
    // ICT risk index: higher is worse.
    const ictRiskScore = totalIncidents === 0 && totalTests === 0 ? null : Math.min(100,
      (majorIncidents * 20) + (openIncidents * 5) + (overdueTests * 10),
    );

    return {
      complianceScore,
      ictRiskScore,
      totalTests,
      totalIncidents,
      openIncidents,
      majorIncidents,
      upcomingTestsCount,
      overdueTests,
      incidentsBySeverity: incidentsBySeverity.reduce((a, i) => ({ ...a, [i.severity]: i._count }), {}),
      incidentsByStatus: incidentsByStatus.reduce((a, i) => ({ ...a, [i.status]: i._count }), {}),
      testsByStatus: testsByStatus.reduce((a, t) => ({ ...a, [t.status]: t._count }), {}),
      recentIncidents,
      upcomingTests,
    };
  }

  // ── Incidents CRUD ────────────────────────────────────────────

  async listIncidents(
    organizationId: string,
    filters: { severity?: DoraIncidentSeverity; status?: DoraIncidentStatus; category?: DoraIncidentCategory },
  ) {
    // the query string is not validated by the pipe: ?severity[not]=x would be read as a filter
    const severity = wanted(filters.severity, DoraIncidentSeverity, 'Gravidade');
    const status = wanted(filters.status, DoraIncidentStatus, 'Estado');
    const category = wanted(filters.category, DoraIncidentCategory, 'Categoria');
    return this.prisma.doraIncident.findMany({
      where: {
        organizationId,
        ...(severity && { severity }),
        ...(status && { status }),
        ...(category && { category }),
      },
      orderBy: { detectedAt: 'desc' },
      include: { reportedBy: { select: { id: true, firstName: true, lastName: true } } },
    });
  }

  async getIncident(organizationId: string, id: string) {
    const incident = await this.findIncident(organizationId, id);
    const entries = await this.prisma.auditLog.findMany({
      where: { organizationId, entity: 'dora', entityId: id, action: DETECTION_CORRECTED },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true, metadata: true, user: { select: { firstName: true, lastName: true } } },
    });
    const detectionCorrections = entries.map((e) => {
      const values = e.metadata as { detectedAtBefore: string; detectedAtAfter: string };
      return {
        at: e.createdAt,
        from: values.detectedAtBefore,
        to: values.detectedAtAfter,
        // null when the account of whoever corrected it has since been removed
        by: e.user ? `${e.user.firstName} ${e.user.lastName}`.trim() : null,
      };
    });
    return { ...incident, detectionCorrections };
  }

  private async findIncident(organizationId: string, id: string) {
    const incident = await this.prisma.doraIncident.findFirst({
      where: { id, organizationId },
      include: { reportedBy: { select: { id: true, firstName: true, lastName: true } } },
    });
    if (!incident) throw new NotFoundException('DORA incident not found');
    return incident;
  }

  async createIncident(organizationId: string, userId: string, data: CreateDoraIncidentDto) {
    const fields = incidentChanges(data);
    const detected = requiredDate(data?.detectedAt, 'Data de deteção');
    checkResolution(fields.resolvedAt, null, detected);
    return this.prisma.doraIncident.create({
      data: {
        ...fields,
        organizationId,
        reportedById: userId,
        title: required(data?.title, 'Título'),
        description: fields.description ?? '',
        severity: oneOf(data?.severity, Object.values(DoraIncidentSeverity), 'Gravidade'),
        category: oneOf(data?.category, Object.values(DoraIncidentCategory), 'Categoria'),
        detectedAt: detected,
      },
      include: { reportedBy: { select: { id: true, firstName: true, lastName: true } } },
    });
  }

  async updateIncident(organizationId: string, userId: string, id: string, data: UpdateDoraIncidentDto) {
    const current = await this.findIncident(organizationId, id);
    const changes = incidentChanges(data);
    const resolvedAt = changes.resolvedAt !== undefined ? changes.resolvedAt : current.resolvedAt;
    const detectedAt = detectionCorrection(data?.detectedAt, current.detectedAt, resolvedAt);
    checkResolution(changes.resolvedAt, current.resolvedAt, detectedAt ?? current.detectedAt);
    const include = { reportedBy: { select: { id: true, firstName: true, lastName: true } } };

    if (!detectedAt) return this.prisma.doraIncident.update({ where: { id }, data: changes, include });

    // The new date and the record of who changed it are saved together, or not at all.
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.doraIncident.update({ where: { id }, data: { ...changes, detectedAt }, include });
      await tx.auditLog.create({
        data: {
          organizationId,
          userId,
          action: DETECTION_CORRECTED,
          entity: 'dora',
          entityId: id,
          metadata: {
            title: updated.title,
            detectedAtBefore: current.detectedAt.toISOString(),
            detectedAtAfter: detectedAt.toISOString(),
          },
        },
      });
      return updated;
    });
  }

  async deleteIncident(organizationId: string, id: string) {
    await this.findIncident(organizationId, id);
    return this.prisma.doraIncident.delete({ where: { id } });
  }

  // ── Tests CRUD ────────────────────────────────────────────────

  async listTests(
    organizationId: string,
    filters: { testType?: DoraTestType; status?: DoraTestStatus },
  ) {
    const testType = wanted(filters.testType, DoraTestType, 'Tipo de teste');
    const status = wanted(filters.status, DoraTestStatus, 'Estado');
    return this.prisma.doraTest.findMany({
      where: {
        organizationId,
        ...(testType && { testType }),
        ...(status && { status }),
      },
      orderBy: { plannedDate: 'asc' },
      include: { conductedBy: { select: { id: true, firstName: true, lastName: true } } },
    });
  }

  async getTest(organizationId: string, id: string) {
    const test = await this.prisma.doraTest.findFirst({
      where: { id, organizationId },
      include: { conductedBy: { select: { id: true, firstName: true, lastName: true } } },
    });
    if (!test) throw new NotFoundException('DORA test not found');
    return test;
  }

  async createTest(organizationId: string, userId: string, data: CreateDoraTestDto) {
    return this.prisma.doraTest.create({
      data: {
        ...testChanges(data),
        organizationId,
        conductedById: userId,
        title: required(data?.title, 'Título'),
        testType: oneOf(data?.testType, Object.values(DoraTestType), 'Tipo de teste'),
        plannedDate: requiredDate(data?.plannedDate, 'Data planeada'),
      },
      include: { conductedBy: { select: { id: true, firstName: true, lastName: true } } },
    });
  }

  async updateTest(organizationId: string, id: string, data: UpdateDoraTestDto) {
    await this.getTest(organizationId, id);
    const changes = testChanges(data);
    if (data?.conductedById !== undefined) {
      changes.conductedById = await this.userOfOrg(organizationId, data.conductedById);
    }
    return this.prisma.doraTest.update({
      where: { id },
      data: changes,
      include: { conductedBy: { select: { id: true, firstName: true, lastName: true } } },
    });
  }

  /** Empty clears the field; anything else has to be a user of the organisation. */
  private async userOfOrg(organizationId: string, value: unknown): Promise<string | null> {
    const id = text(value, 100);
    if (!id) return null;
    const user = await this.prisma.user.findFirst({ where: { id, organizationId }, select: { id: true } });
    if (!user) throw new BadRequestException('Utilizador inválido (não pertence à organização)');
    return id;
  }

  async deleteTest(organizationId: string, id: string) {
    await this.getTest(organizationId, id);
    return this.prisma.doraTest.delete({ where: { id } });
  }
}
