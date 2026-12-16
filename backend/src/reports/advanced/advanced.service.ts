// The Advanced Reporting add-on: saved reports, the daily record of the indicators and the comparison between periods.
import { inForceWhere } from '../../licensing/addon-validity';
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ComplianceMetricsService } from '../../common/services/compliance-metrics.service';
import { LicensingService } from '../../licensing/licensing.service';
import { PermissionsService } from '../../permissions/permissions.service';
import { analyse, completedOn } from '../report-builders';
import { loadDataset } from '../report-data';
import { Tr, translator } from '../report-i18n';
import {
  AUDIT_STATUS_PT, AUDIT_TYPE_PT, CAPA_STATUS_PT, EVIDENCE_STATUS_PT, FINDING_STATUS_PT, percent, person, PRIORITY_PT,
  RISK_LEVEL_PT, RISK_STATUS_PT, riskLevel, SEVERITY_PT, TASK_STATUS_PT,
} from '../report-model';
import {
  change, compareDate, dayOf, parseConfig, parseName, pickBaseline, COMPARISONS, INDICATORS, INDICATOR_KEYS, MAX_ROWS,
  REPORTING_ADDON_KEY, configModules, SECTIONS, Comparison, IndicatorKey, ReportConfig, SectionConfig, Values,
} from './advanced-rules';

export interface IndicatorResult {
  key: IndicatorKey;
  label: string;
  unit: string;
  value: number;
  change: ReturnType<typeof change>;
}

export interface SectionResult {
  key: string;
  label: string;
  columns: string[];
  rows: string[][];
  total: number; // matching records, including the ones left out by the row limit
}

export interface Compared {
  compare: Comparison;
  comparedWith: string | null; // day of the record used for the comparison
  indicators: IndicatorResult[];
  history: Array<{ day: string; values: Values }>;
}

export interface CustomReport extends Compared {
  generatedAt: Date;
  sections: SectionResult[];
}

const MAX_DEFINITIONS = 50;
const HISTORY_DAYS = 400;
const NAME = { select: { firstName: true, lastName: true } } as const;
const iso = (d: Date) => d.toISOString().slice(0, 10);

@Injectable()
export class AdvancedReportingService {
  private readonly logger = new Logger(AdvancedReportingService.name);

  constructor(
    private prisma: PrismaService,
    private licensing: LicensingService,
    private metrics: ComplianceMetricsService,
    private permissions: PermissionsService,
  ) {}

  // ── Add-on ──────────────────────────────────────────────────

  hasAddon(organizationId: string) {
    return this.licensing.hasActiveAddon(organizationId, REPORTING_ADDON_KEY);
  }

  async assertAddon(organizationId: string) {
    if (!(await this.hasAddon(organizationId))) throw new ForbiddenException('Disponível com o add-on Advanced Reporting.');
  }

  /** What a person may put in a report: the lists and indicators of the modules they can read. */
  async assertSections(userId: string, config: ReportConfig) {
    const levels = await this.permissions.getUserPermissions(userId);
    if (configModules(config).some((m) => !(levels[m] >= 1))) {
      throw new ForbiddenException('Não tem acesso a um dos módulos deste relatório.');
    }
  }

  async features(organizationId: string) {
    const [addon, projects] = await Promise.all([
      this.hasAddon(organizationId),
      this.prisma.project.findMany({ where: { organizationId }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    ]);
    return {
      addon,
      indicators: INDICATORS,
      sections: Object.entries(SECTIONS).map(([key, s]) => ({ key, ...s })),
      comparisons: COMPARISONS,
      maxRows: MAX_ROWS,
      projects,
    };
  }

  // ── Saved reports ───────────────────────────────────────────

  // Saved reports stay visible when the add-on ends; they just cannot be run or changed.
  list(organizationId: string) {
    return this.prisma.reportDefinition.findMany({ where: { organizationId }, orderBy: { name: 'asc' } });
  }

  async find(organizationId: string, id: string) {
    const found = await this.prisma.reportDefinition.findFirst({ where: { id, organizationId } });
    if (!found) throw new NotFoundException('Relatório não encontrado');
    return found;
  }

  // A project filter must point at a project of the same organisation.
  async cleanConfig(organizationId: string, input: unknown): Promise<ReportConfig> {
    const config = parseConfig(input);
    const wanted = [...new Set(config.sections.map((s) => s.projectId).filter((p): p is string => !!p))];
    if (wanted.length) {
      const found = await this.prisma.project.count({ where: { organizationId, id: { in: wanted } } });
      if (found !== wanted.length) throw new BadRequestException('Projeto inválido');
    }
    return config;
  }

  async create(organizationId: string, userId: string, dto: any) {
    await this.assertAddon(organizationId);
    if ((await this.prisma.reportDefinition.count({ where: { organizationId } })) >= MAX_DEFINITIONS) {
      throw new BadRequestException(`No máximo ${MAX_DEFINITIONS} relatórios guardados`);
    }
    const name = parseName(dto?.name);
    const config = await this.cleanConfig(organizationId, dto?.config);
    await this.assertSections(userId, config);
    return this.prisma.reportDefinition.create({ data: { organizationId, createdById: userId, name, config: config as any } });
  }

  async update(organizationId: string, userId: string, id: string, dto: any) {
    await this.assertAddon(organizationId);
    await this.find(organizationId, id);
    const data: any = {};
    if (dto?.name !== undefined) data.name = parseName(dto.name);
    if (dto?.config !== undefined) {
      const config = await this.cleanConfig(organizationId, dto.config);
      await this.assertSections(userId, config);
      data.config = config;
    }
    return this.prisma.reportDefinition.update({ where: { id }, data });
  }

  // Schedules that sent this report keep existing, switched off.
  async remove(organizationId: string, id: string, userId?: string) {
    const found = await this.find(organizationId, id);
    // Only who could have made it may take it away.
    if (userId) await this.assertSections(userId, found.config as unknown as ReportConfig);
    await this.prisma.reportSchedule.updateMany({ where: { organizationId, definitionId: id }, data: { isActive: false } });
    await this.prisma.reportDefinition.deleteMany({ where: { id, organizationId } });
    return found;
  }

  // ── Indicators and their history ────────────────────────────

  /** The same counting as the Reports page and the files, so the numbers never disagree. */
  async measure(organizationId: string, now = new Date()): Promise<Values> {
    const [data, nis2, dora, itsm] = await Promise.all([
      loadDataset(this.prisma, organizationId, {}, () => this.metrics.getComplianceScore(organizationId), now),
      this.prisma.nis2IncidentNotification.count({ where: { organizationId, status: { notIn: ['FINAL_REPORT_SENT', 'CLOSED'] as any } } }),
      this.prisma.doraIncident.count({ where: { organizationId, status: { notIn: ['RESOLVED', 'CLOSED'] as any } } }),
      this.prisma.itsmIncident.count({ where: { organizationId, status: { notIn: ['RESOLVED', 'CLOSED', 'CANCELLED'] as any } } }),
    ]);
    const f = analyse(data);
    const level = (name: string) => f.openRisks.filter((r) => riskLevel(r.inherentScore) === name).length;
    return {
      compliance_score: data.complianceScore,
      risks_open: f.openRisks.length,
      risks_critical: level('CRITICAL'),
      risks_high: level('HIGH'),
      tasks_open: f.openTasks.length,
      tasks_overdue: f.overdueTasks.length,
      evidence_coverage: percent(f.validEvidence.length, data.evidence.length),
      evidence_expiring: f.expiringEvidence.length,
      audits_completed: f.completedAudits.length,
      findings_open: f.openFindings.length,
      capas_open: f.openCapas.length,
      capas_overdue: f.overdueCapas.length,
      incidents_open: nis2 + dora + itsm,
    };
  }

  // One record per organisation and day; a later measurement of the same day replaces it.
  async snapshot(organizationId: string, now = new Date()): Promise<Values> {
    const values = await this.measure(organizationId, now);
    const day = dayOf(now);
    await this.prisma.metricSnapshot.upsert({
      where: { organizationId_day: { organizationId, day } },
      create: { organizationId, day, values: values as any },
      update: { values: values as any },
    });
    return values;
  }

  async compared(organizationId: string, keys: IndicatorKey[], compare: Comparison, tr: Tr, now = new Date()): Promise<Compared> {
    const values = await this.snapshot(organizationId, now);
    const records = await this.prisma.metricSnapshot.findMany({
      where: { organizationId, day: { gte: new Date(dayOf(now).getTime() - HISTORY_DAYS * 86_400_000) } },
      orderBy: { day: 'asc' },
    });
    const target = compareDate(now, compare);
    const baseline = target ? pickBaseline(records, target) : null;
    const before = (baseline?.values ?? {}) as Values;
    const indicators: IndicatorResult[] = keys.map((key) => {
      const spec = INDICATORS.find((i) => i.key === key)!;
      const value = values[key] ?? 0;
      return { key, label: tr(spec.label), unit: spec.unit, value, change: baseline ? change(key, value, before[key]) : null };
    });
    return {
      compare,
      indicators,
      comparedWith: baseline ? iso(baseline.day) : null,
      history: records.map((r) => ({ day: iso(r.day), values: r.values as Values })),
    };
  }

  async overview(organizationId: string, compare: unknown, tr: Tr = translator(), now = new Date()) {
    await this.assertAddon(organizationId);
    const wanted = (COMPARISONS as readonly string[]).includes(compare as string) ? (compare as Comparison) : 'month';
    return this.compared(organizationId, INDICATOR_KEYS, wanted, tr, now);
  }

  // ── Building a report ───────────────────────────────────────

  async build(organizationId: string, config: ReportConfig, tr: Tr = translator(), now = new Date()): Promise<CustomReport> {
    await this.assertAddon(organizationId);
    const compared = await this.compared(organizationId, config.indicators, config.compare, tr, now);
    const sections: SectionResult[] = [];
    for (const wanted of config.sections) {
      const spec = SECTIONS[wanted.key];
      const { rows, total } = await this.rows(organizationId, wanted, tr);
      sections.push({ key: wanted.key, label: tr(spec.label), columns: spec.columns.map((c) => tr(c)), rows, total });
    }
    return {
      ...compared,
      generatedAt: now,
      sections,
      // The evolution is only drawn for the indicators the report shows.
      history: compared.history.map((h) => ({ day: h.day, values: Object.fromEntries(config.indicators.map((k) => [k, h.values[k]])) as Values })),
    };
  }

  private async rows(organizationId: string, s: SectionConfig, tr: Tr): Promise<{ rows: string[][]; total: number }> {
    const dir = s.direction;
    const status = s.statuses.length ? { status: { in: s.statuses as any } } : {};
    const byDate = (field: string) => ({ [field]: { sort: dir, nulls: 'last' as const } });
    const order = (own: Record<string, any>) => own[s.sort] ?? { title: dir };
    const take = s.limit;

    switch (s.key) {
      case 'risks': {
        const where = { organizationId, ...status, ...(s.projectId && { projectId: s.projectId }) };
        const [list, total] = await Promise.all([
          this.prisma.risk.findMany({ where, take, orderBy: order({ score: { inherentScore: dir }, created: { createdAt: dir } }), include: { owner: NAME } }),
          this.prisma.risk.count({ where }),
        ]);
        return {
          total,
          rows: list.map((r) => [
            r.title, tr(RISK_LEVEL_PT[riskLevel(r.inherentScore)]), tr.label(RISK_STATUS_PT, r.status), String(r.inherentScore),
            r.residualScore == null ? '—' : String(r.residualScore), person(r.owner),
          ]),
        };
      }
      case 'tasks': {
        const where = { project: { organizationId }, ...status, ...(s.projectId && { projectId: s.projectId }) };
        const [list, total] = await Promise.all([
          this.prisma.task.findMany({ where, take, orderBy: order({ due: byDate('dueDate'), created: { createdAt: dir } }), include: { project: { select: { name: true } }, assignee: NAME } }),
          this.prisma.task.count({ where }),
        ]);
        return {
          total,
          rows: list.map((t) => [t.title, t.project?.name ?? '—', tr.label(TASK_STATUS_PT, t.status), tr.label(PRIORITY_PT, t.priority), tr.day(t.dueDate), person(t.assignee)]),
        };
      }
      case 'evidence': {
        // Evidence of the organisation's projects and the one with no project that its people uploaded.
        const where = {
          OR: [{ project: { organizationId } }, { projectId: null, uploadedBy: { organizationId } }],
          ...status,
          ...(s.projectId && { projectId: s.projectId }),
        };
        const [list, total] = await Promise.all([
          this.prisma.evidence.findMany({ where, take, orderBy: order({ expires: byDate('expiresAt'), created: { createdAt: dir } }), include: { project: { select: { name: true } }, uploadedBy: NAME } }),
          this.prisma.evidence.count({ where }),
        ]);
        return { total, rows: list.map((e) => [e.title, e.project?.name ?? '—', tr.label(EVIDENCE_STATUS_PT, e.status), tr.day(e.expiresAt), person(e.uploadedBy)]) };
      }
      case 'audits': {
        const where = { OR: [{ organizationId }, { project: { organizationId } }], ...status, ...(s.projectId && { projectId: s.projectId }) };
        const [list, total] = await Promise.all([
          this.prisma.audit.findMany({ where, take, orderBy: order({ start: byDate('startDate'), created: { createdAt: dir } }), include: { _count: { select: { findings: true } } } }),
          this.prisma.audit.count({ where }),
        ]);
        return {
          total,
          rows: list.map((a) => [
            a.title, tr.label(AUDIT_TYPE_PT, a.type), tr.label(AUDIT_STATUS_PT, a.status), tr.day(a.startDate), tr.day(completedOn(a) ?? a.endDate),
            a.leadAuditor || '—', String(a._count.findings),
          ]),
        };
      }
      case 'findings': {
        const where = {
          audit: { OR: [{ organizationId }, { project: { organizationId } }], ...(s.projectId && { projectId: s.projectId }) },
          ...status,
        };
        // Severity is ordered by how serious it is (the database keeps the values in that order).
        const [list, total] = await Promise.all([
          this.prisma.finding.findMany({ where, take, orderBy: order({ severity: { severity: dir }, due: byDate('dueDate'), created: { createdAt: dir } }), include: { audit: { select: { title: true } } } }),
          this.prisma.finding.count({ where }),
        ]);
        return {
          total,
          rows: list.map((f) => [f.title, f.audit?.title ?? '—', tr.label(SEVERITY_PT, f.severity), tr.label(FINDING_STATUS_PT, f.status), tr.day(f.dueDate)]),
        };
      }
      case 'capas': {
        const where = { createdBy: { organizationId }, ...status };
        const [list, total] = await Promise.all([
          this.prisma.capa.findMany({ where, take, orderBy: order({ due: byDate('dueDate'), created: { createdAt: dir } }), include: { assignee: NAME } }),
          this.prisma.capa.count({ where }),
        ]);
        return { total, rows: list.map((c) => [c.title, tr.label(CAPA_STATUS_PT, c.status), tr.day(c.dueDate), person(c.assignee)]) };
      }
    }
  }

  // ── Daily record for those who pay for the add-on ───────────

  @Cron('30 2 * * *')
  async recordDay() {
    const addons = await this.prisma.licenseAddon.findMany({
      where: { addonKey: REPORTING_ADDON_KEY, ...inForceWhere() },
      select: { license: { select: { organizationId: true } } },
    });
    for (const a of addons) {
      try {
        await this.snapshot(a.license.organizationId);
      } catch (err: any) {
        this.logger.error(`Daily indicators failed for ${a.license.organizationId}: ${err.message}`);
      }
    }
  }
}
