import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, StreamableFile } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { Response } from 'express';
import { PrismaService } from '../common/prisma/prisma.service';
import { StorageService } from '../common/storage/storage.service';
import { MailService } from '../common/mail/mail.service';
import { ComplianceMetricsService } from '../common/services/compliance-metrics.service';
import { PermissionsService } from '../permissions/permissions.service';
import { LANGS, Lang, requestedLanguage } from '../common/i18n/language';
import { ReportFormat, ReportType } from '../generated/prisma/client';
import { boolStrict, oneOf, required, text } from '../common/utils/input';
import { ADDON_KINDS, ALL_KINDS, IGNORED_FILTERS, REPORT_TITLE, ReportDoc, ReportKind } from './report-model';
import { AREA_FEATURE, AREA_PT, comesWithAddon, keptAreas, partsOf, SUMMARY_AREAS } from './report-access';
import { EntitlementsService } from '../licensing/entitlements.service';
import { refuses } from '../licensing/entitlements';
import { loadDataset, ReportFilters } from './report-data';
import { register, translator } from './report-i18n';
import { context } from './report-context';
import { buildReport, isBasicKind, overview } from './report-builders';
import { buildAuditReport, consolidatedAudits, History, loadAudit } from './report-audit';
import { frameworkStatus, policyStatus, vendorRisk } from './report-governance';
import { gdprStatus, incidentReport } from './report-privacy-incidents';
import { scheduledReportEmail } from './report-email';
import { AdvancedReportingService } from './advanced/advanced.service';
import { ANY_CONFIG_MODULE, configModules, INDICATOR_KEYS, ReportConfig } from './advanced/advanced-rules';
import { comparisonText, customDocument, evolution, executiveDashboard } from './advanced/advanced-docs';
import { reportPdf } from './report-pdf';
import { reportWorkbook } from './report-excel';

const REPORT_FORMATS = ['PDF', 'EXCEL', 'JSON'] as const;
const REPORT_FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY'] as const;
const MAX_RECIPIENTS = 20;
const EMAIL_RE = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** A report still "in preparation" after this long was lost (the server restarted while writing it). */
const STALE_MS = 10 * 60 * 1000;
const HISTORY_LIMIT = 100;
/** Read before leaving out what the person cannot see, so that their history is not cut short by the others'. */
const HISTORY_READ = HISTORY_LIMIT * 5;
/** Above this the email carries only the link. */
const MAX_ATTACHMENT = 10 * 1024 * 1024;

const FILE: Record<string, { mime: string; ext: string }> = {
  PDF: { mime: 'application/pdf', ext: 'pdf' },
  EXCEL: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ext: 'xlsx' },
  JSON: { mime: 'application/json', ext: 'json' },
};

type ReportParameters = ReportFilters & { auditId?: string; definitionId?: string; language?: Lang };
/** What is stored with a report: what was asked, who may see it, and what the page shows about it. */
/** Why a report cannot be written for someone: their profile or the plan of the organisation. */
export interface Refusal { reason: 'profile' | 'plan'; areas: string[] }

const NO_MODULE = 'Não tem acesso a um dos módulos deste relatório.';
const NOT_IN_PLAN = 'Esta funcionalidade não está incluída no plano da organização. Fale com a iComply para a ativar.';

type StoredParameters = ReportParameters & { content?: ReportKind; modules?: string[]; labels?: unknown; error?: string };

export interface ScheduleRun {
  reportId: string | null;
  status: string;
  recipients: number;
  sent: number;
  emailConfigured: boolean;
}

/** AAAAMMDD_Nome, the date first. Characters a file system refuses are left out. */
export const reportName = (title: string, now = new Date()) => {
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(now).replace(/-/g, '');
  const clean = title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim().replace(/\s+/g, '_').slice(0, 100);
  return `${date}_${clean || 'Relatorio'}`;
};

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private mail: MailService,
    private config: ConfigService,
    private complianceMetrics: ComplianceMetricsService,
    private advanced: AdvancedReportingService,
    private permissions: PermissionsService,
    private entitlements: EntitlementsService,
  ) {}

  private get frontendUrl(): string {
    return this.config.get<string>('FRONTEND_URL', 'https://app.icomply.pt');
  }

  // ── Who may see what ──────────────────────────────────────────

  /** Levels of a person by module. Without a person (the daily job) nothing is restricted. */
  private async levels(userId?: string): Promise<Record<string, number> | null> {
    return userId ? this.permissions.getUserPermissions(userId) : null;
  }

  private allowed(levels: Record<string, number> | null, modules: string[] = []) {
    return !levels || modules.every((m) => (levels[m] ?? 0) >= 1);
  }

  private async assertModules(userId: string | undefined, modules: string[]) {
    if (!this.allowed(await this.levels(userId), modules)) throw new ForbiddenException(NO_MODULE);
  }

  /** The areas the plan of the organisation does not open, while the plan rule is refusing. */
  private async closedByPlan(organizationId: string, areas: string[]): Promise<string[]> {
    if (!refuses(this.entitlements.mode(), 'POST')) return [];
    const closed = await Promise.all(areas.map(async (area) => {
      const feature = AREA_FEATURE[area];
      return feature && !(await this.entitlements.decide(organizationId, [feature])).allowed ? area : null;
    }));
    return closed.filter((area): area is string => !!area);
  }

  /**
   * What a person gets of a report: the areas that go into it, the ones left out and, when it cannot be written for
   * them at all, why. Without a person only the plan of the organisation counts.
   */
  private async access(organizationId: string, levels: Record<string, number> | null, content: ReportKind, saved?: string[]) {
    const { required, optional } = partsOf(content, saved);
    const closed = comesWithAddon(content) ? [] : await this.closedByPlan(organizationId, [...required, ...optional]);
    const may = (area: string) => this.allowed(levels, [area]);
    const included = optional.filter((a) => may(a) && !closed.includes(a));

    const noPlan = required.filter((a) => closed.includes(a));
    const noProfile = required.filter((a) => !may(a));
    let refused: Refusal | undefined;
    if (noPlan.length) refused = { reason: 'plan', areas: noPlan };
    else if (noProfile.length) refused = { reason: 'profile', areas: noProfile };
    else if (!required.length && optional.length && !included.length) {
      refused = { reason: optional.every((a) => closed.includes(a)) ? 'plan' : 'profile', areas: optional };
    }
    return { modules: [...required, ...included], omitted: optional.filter((a) => !included.includes(a)), refused };
  }

  private assertOpen(refused?: Refusal) {
    if (refused) throw new ForbiddenException(refused.reason === 'plan' ? NOT_IN_PLAN : NO_MODULE);
  }

  // ── Generation ────────────────────────────────────────────────

  /**
   * What is actually written for a type. The executive dashboard and the consolidated audit report come with the
   * Advanced Reporting add-on; without it those two carry the compliance summary, as they always have.
   */
  private async contentOf(organizationId: string, type: ReportKind, params: ReportParameters): Promise<ReportKind> {
    const addonContent = (ADDON_KINDS as readonly string[]).includes(type) && !(type === 'AUDIT_REPORT' && params.auditId);
    if (!addonContent) return type;
    return (await this.advanced.hasAddon(organizationId)) ? type : 'COMPLIANCE_SUMMARY';
  }

  /** Content, areas and name of a report of this type, before anything is written. */
  private async plan(organizationId: string, type: ReportKind, params: ReportParameters, userId?: string) {
    const tr = translator(params.language);
    const content = await this.contentOf(organizationId, type, params);
    let title = tr(REPORT_TITLE[content]);
    let saved: string[] | undefined;

    if (content === 'AUDIT_REPORT' && !params.auditId) title = tr('Relatório Consolidado de Auditorias');
    if (content === 'CUSTOM_REPORT') {
      if (!params.definitionId) throw new BadRequestException('Escolha o relatório guardado');
      await this.advanced.assertAddon(organizationId);
      const definition = await this.advanced.find(organizationId, params.definitionId);
      saved = configModules(definition.config as unknown as ReportConfig);
      title = definition.name;
    }
    const { modules, omitted, refused } = await this.access(organizationId, await this.levels(userId), content, saved);
    this.assertOpen(refused);
    return { content, modules, omitted, title };
  }

  async generate(
    organizationId: string,
    userId: string | undefined,
    type: ReportType,
    format: ReportFormat,
    parameters: Record<string, any> = {},
    acceptLanguage?: string,
  ) {
    const created = await this.createReport(organizationId, userId, type, format, parameters, acceptLanguage);
    this.processReport(created).catch((err) => this.logger.error(`Report ${created.report.id}: ${err.message}`));
    return { ...this.publicReport(created.report), message: 'Relatório em preparação.' };
  }

  private async createReport(
    organizationId: string,
    userId: string | undefined,
    type: unknown,
    format: unknown,
    parameters: unknown,
    acceptLanguage?: string,
  ) {
    const kind = oneOf(type, ALL_KINDS, 'Tipo de relatório') as ReportKind;
    const fileFormat = (format === undefined || format === null ? 'PDF' : oneOf(format, REPORT_FORMATS, 'Formato')) as ReportFormat;
    const params: ReportParameters = (await this.cleanParameters(organizationId, parameters)) ?? {};
    params.language ??= requestedLanguage(acceptLanguage) ?? 'pt';

    const { content, modules, omitted, title } = await this.plan(organizationId, kind, params, userId);

    const ignored = content === 'AUDIT_REPORT' && params.auditId
      ? (['projectId', 'frameworkId', 'from', 'to'] as const)
      : IGNORED_FILTERS[content] ?? [];
    const dropped = ignored.filter((key) => params[key]);
    for (const key of dropped) delete params[key];

    const org = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { name: true } });
    const report = await this.prisma.report.create({
      data: {
        organizationId,
        type: kind as ReportType,
        format: fileFormat,
        name: reportName(title),
        parameters: { ...params, content, modules } as any,
        status: 'PENDING',
        projectId: params.projectId || null,
      },
    });
    return { report, organization: org?.name ?? translator(params.language)('Organização'), params, content, modules, omitted, dropped: dropped.length > 0 };
  }

  private async buildDocument(organizationId: string, organization: string, content: ReportKind, params: ReportParameters, modules: string[]): Promise<ReportDoc> {
    const lang = params.language ?? 'pt';
    const tr = translator(lang);
    const ctx = () => context(this.prisma, organizationId, params, tr);

    if (isBasicKind(content)) return buildReport(content, await this.dataset(organizationId, params), lang, modules);
    switch (content) {
      case 'FRAMEWORK_STATUS': return frameworkStatus(await ctx());
      case 'VENDOR_RISK': return vendorRisk(await ctx());
      case 'POLICY_STATUS': return policyStatus(await ctx());
      case 'GDPR_STATUS': return gdprStatus(await ctx());
      case 'INCIDENT_REPORT': return incidentReport(await ctx(), modules);
      case 'AUDIT_REPORT': {
        if (params.auditId) {
          const audit = await loadAudit(this.prisma, organizationId, params.auditId);
          if (!audit) throw new NotFoundException('Auditoria não encontrada');
          return buildAuditReport(audit, organization, new Date(), tr);
        }
        return consolidatedAudits(await ctx(), await this.auditHistory(organizationId, params));
      }
      case 'EXECUTIVE_DASHBOARD': {
        // The dashboard is about the whole organisation: its comparison has no record by project or standard.
        const compared = await this.advanced.compared(organizationId, INDICATOR_KEYS, 'month', tr);
        const c = await context(this.prisma, organizationId, {}, tr);
        const doc = await executiveDashboard(c, await this.dataset(organizationId, {}), compared);
        doc.notes.push(tr('O painel executivo refere-se sempre a toda a organização.'));
        return doc;
      }
      case 'CUSTOM_REPORT': {
        const definition = await this.advanced.find(organizationId, params.definitionId!);
        const report = await this.advanced.build(organizationId, definition.config as unknown as ReportConfig, tr);
        return customDocument(await ctx(), definition.name, report);
      }
      default:
        throw new BadRequestException('Tipo de relatório inválido');
    }
  }

  private async auditHistory(organizationId: string, params: ReportParameters): Promise<History> {
    const tr = translator(params.language);
    const keys = ['findings_open', 'capas_open', 'capas_overdue'] as const;
    const compared = await this.advanced.compared(organizationId, [...keys], 'quarter', tr);
    const trend = evolution(compared, [...keys], tr);
    const note = comparisonText(compared, tr);
    return {
      sections: trend ? [trend] : [],
      notes: [
        ...(note ? [note] : []),
        ...(trend && (params.projectId || params.frameworkId) ? [tr('A evolução refere-se a toda a organização.')] : []),
      ],
    };
  }

  private dataset(organizationId: string, filters: ReportFilters) {
    return loadDataset(this.prisma, organizationId, filters, () => this.complianceMetrics.getComplianceScore(organizationId));
  }

  private async processReport(created: Awaited<ReturnType<ReportsService['createReport']>>) {
    const { report, organization, params, content, modules, omitted, dropped } = created;
    const stored: StoredParameters = { ...params, content, modules };
    try {
      const doc = await this.buildDocument(report.organizationId, organization, content, params, modules);
      if (dropped) doc.notes.push(translator(params.language)('Os filtros que não se aplicam a este relatório foram ignorados.'));
      // the incident report says by itself which registers it covers
      const left = omitted.filter((area) => SUMMARY_AREAS.includes(area));
      if (left.length) {
        const tr = translator(params.language);
        doc.notes.push(tr('Este relatório não inclui, por falta de acesso: {areas}.', { areas: left.map((a) => tr(AREA_PT[a])).join(', ') }));
      }
      const buffer = report.format === 'JSON'
        ? Buffer.from(JSON.stringify(doc, null, 2))
        : report.format === 'EXCEL' ? await reportWorkbook(doc) : await reportPdf(doc);
      const { mime, ext } = FILE[report.format];
      const { key } = await this.storage.uploadFile(buffer, `${report.name}.${ext}`, mime, `reports/${report.organizationId}`);

      await this.prisma.report.update({
        where: { id: report.id },
        data: { s3Key: key, status: 'READY', generatedAt: new Date(), parameters: { ...stored, labels: doc.filters } as any },
      });
      return buffer;
    } catch (err: any) {
      this.logger.error(`Report generation failed (${report.id}): ${err.message}`);
      const error = translator(params.language)('Não foi possível criar o ficheiro. Tente de novo; se voltar a falhar, contacte o suporte.');
      await this.prisma.report.update({
        where: { id: report.id },
        data: { status: 'FAILED', parameters: { ...stored, error } as any },
      });
      return null;
    }
  }

  // ── History and download ──────────────────────────────────────

  /** Storage keys and addresses stay on the server: the file is only reached through the download route. */
  private publicReport(report: any) {
    const { s3Url: _url, s3Key: _key, parameters, ...rest } = report;
    const { error, labels, modules: _modules, content, ...filters } = (parameters ?? {}) as StoredParameters;
    return {
      ...rest,
      parameters: filters,
      content: content ?? rest.type,
      filters: (labels ?? []) as { label: string; value: string }[],
      error: error ?? null,
      downloadUrl: report.status === 'READY' ? `/api/v1/reports/${report.id}/download` : null,
    };
  }

  private reportModules(report: { type: string; parameters: unknown }): string[] {
    const parameters = report.parameters as StoredParameters | null;
    return parameters?.modules?.length ? parameters.modules : keptAreas(report.type, parameters);
  }

  /** A report of this organisation that this person may read. */
  private async ownReport(id: string, organizationId: string, userId?: string) {
    const report = await this.prisma.report.findFirst({ where: { id, organizationId } });
    if (!report) throw new NotFoundException('Relatório não encontrado');
    await this.assertModules(userId, this.reportModules(report));
    return report;
  }

  async findAll(organizationId: string, userId?: string) {
    await this.prisma.report.updateMany({
      where: { organizationId, status: 'PENDING', createdAt: { lt: new Date(Date.now() - STALE_MS) } },
      data: { status: 'FAILED' },
    });
    const reports = await this.prisma.report.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      take: HISTORY_READ,
    });
    const levels = await this.levels(userId);
    return reports.filter((r) => this.allowed(levels, this.reportModules(r))).slice(0, HISTORY_LIMIT).map((r) => this.publicReport(r));
  }

  async findOne(id: string, organizationId: string, userId?: string) {
    return this.publicReport(await this.ownReport(id, organizationId, userId));
  }

  /**
   * The file always goes through the backend. Redirecting to a storage address does not work: the storage service
   * is only reachable inside the server's network, so the browser reported "Network Error".
   */
  async downloadReport(id: string, organizationId: string, res: Response, userId?: string): Promise<StreamableFile> {
    const report = await this.ownReport(id, organizationId, userId);
    if (report.status !== 'READY' || !report.s3Key) throw new NotFoundException('O relatório ainda não está pronto');

    const buffer = await this.readFile(report.s3Key);
    if (!buffer) throw new NotFoundException('O ficheiro deste relatório já não está disponível. Gere-o de novo.');

    const { mime, ext } = FILE[report.format] ?? { mime: 'application/octet-stream', ext: 'bin' };
    const fileName = `${report.name}.${ext}`;
    const ascii = fileName.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]/g, '_');
    res.set('Content-Type', mime);
    res.set('Content-Disposition', `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`);
    res.set('Content-Length', String(buffer.length));
    return new StreamableFile(buffer);
  }

  private async readFile(key: string) {
    return this.storage.readLocalFile(key) ?? (await this.storage.readS3Buffer(key));
  }

  async remove(id: string, organizationId: string, userId?: string) {
    const report = await this.ownReport(id, organizationId, userId);
    if (report.s3Key) {
      await this.storage.deleteFile(report.s3Key)
        .catch((err) => this.logger.warn(`Report file not deleted (${id}): ${err.message}`));
    }
    await this.prisma.report.deleteMany({ where: { id, organizationId } });
    return { id };
  }

  // ── Page data ─────────────────────────────────────────────────

  async getComplianceSummary(organizationId: string, query: Record<string, any> = {}) {
    const filters = (await this.cleanParameters(organizationId, query)) ?? {};
    return overview(await this.dataset(organizationId, filters));
  }

  /** What the filter lists, the report cards and the schedule form need. */
  async getOptions(organizationId: string, userId?: string) {
    const [projects, frameworks, levels, addon] = await Promise.all([
      this.prisma.project.findMany({
        where: { organizationId },
        select: { id: true, name: true, frameworkId: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.framework.findMany({
        where: { OR: [{ projects: { some: { organizationId } } }, { riskLinks: { some: { risk: { organizationId } } } }] },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
      this.levels(userId),
      this.advanced.hasAddon(organizationId),
    ]);
    // The kinds of report this person may ask for, why not the others, and what some of them leave out.
    const kinds: ReportKind[] = [];
    const unavailable: Partial<Record<ReportKind, Refusal>> = {};
    const partial: Partial<Record<ReportKind, string[]>> = {};
    const schedulable: ReportKind[] = [];
    for (const kind of ALL_KINDS) {
      if (kind === 'CUSTOM_REPORT') continue;
      const content = !addon && (ADDON_KINDS as readonly string[]).includes(kind) ? 'COMPLIANCE_SUMMARY' : kind;
      const { omitted, refused } = await this.access(organizationId, levels, content);
      if (refused) unavailable[kind] = refused;
      else {
        kinds.push(kind);
        if (omitted.length) partial[kind] = omitted;
      }
      // a schedule writes the whole report, so it is only offered to who may see all of it
      const whole = await this.access(organizationId, null, content);
      if (!whole.refused && this.allowed(levels, whole.modules)) schedulable.push(kind);
    }
    const consolidated = addon && !unavailable.AUDIT_REPORT;
    // whether the history may be hiding reports from this person
    const limited = !this.allowed(levels, Object.keys(AREA_FEATURE));
    return { projects, frameworks, emailConfigured: this.mail.getMode() !== 'stub', addon, kinds, unavailable, partial, schedulable, limited, consolidated };
  }

  // Only the filters, the language and, for some types, the audit or saved report are read; every reference
  // must belong to the organisation.
  private async cleanParameters(organizationId: string, v: unknown): Promise<ReportParameters | null> {
    if (v === undefined || v === null) return null;
    if (typeof v !== 'object' || Array.isArray(v)) throw new BadRequestException('parameters inválido');
    const raw = v as Record<string, unknown>;
    const params: ReportParameters = {};

    const language = text(raw.language, 10);
    if (language) params.language = oneOf(language, LANGS, 'Idioma') as Lang;

    const projectId = text(raw.projectId, 100);
    if (projectId) {
      const project = await this.prisma.project.findFirst({ where: { id: projectId, organizationId }, select: { id: true } });
      if (!project) throw new BadRequestException('Projeto inválido');
      params.projectId = projectId;
    }
    const frameworkId = text(raw.frameworkId, 100);
    if (frameworkId) {
      const framework = await this.prisma.framework.findUnique({ where: { id: frameworkId }, select: { id: true } });
      if (!framework) throw new BadRequestException('Norma inválida');
      params.frameworkId = frameworkId;
    }
    const auditId = text(raw.auditId, 100);
    if (auditId) {
      const audit = await this.prisma.audit.findFirst({
        where: { id: auditId, OR: [{ organizationId }, { project: { organizationId } }] },
        select: { id: true },
      });
      if (!audit) throw new BadRequestException('Auditoria inválida');
      params.auditId = auditId;
    }
    const definitionId = text(raw.definitionId, 100);
    if (definitionId) {
      await this.advanced.find(organizationId, definitionId);
      params.definitionId = definitionId;
    }
    for (const key of ['from', 'to'] as const) {
      const value = text(raw[key], 10);
      if (!value) continue;
      const parsed = new Date(`${value}T00:00:00Z`);
      if (!DATE_RE.test(value) || Number.isNaN(parsed.getTime()) || !parsed.toISOString().startsWith(value)) {
        throw new BadRequestException('Data inválida (use AAAA-MM-DD)');
      }
      params[key] = value;
    }
    if (params.from && params.to && params.from > params.to) {
      throw new BadRequestException('O início do período é posterior ao fim');
    }
    return params;
  }

  /** The file of a saved report of the add-on. */
  async generateCustom(organizationId: string, userId: string | undefined, definitionId: string, format: unknown, language: unknown, acceptLanguage?: string) {
    await this.advanced.find(organizationId, definitionId);
    return this.generate(
      organizationId, userId, 'CUSTOM_REPORT' as ReportType, format as ReportFormat,
      { definitionId, ...(language ? { language } : {}) }, acceptLanguage,
    );
  }

  // ── Scheduled Reports ─────────────────────────────────────────

  /** What the file of a schedule shows: all of it is asked of who sees or changes the schedule. */
  private async scheduleModules(organizationId: string, schedule: { type: string; definitionId?: string | null }): Promise<string[]> {
    if (!schedule.definitionId) return (await this.scheduleAccess(organizationId, schedule.type)).modules;
    const definition = await this.prisma.reportDefinition.findFirst({ where: { id: schedule.definitionId, organizationId } });
    return definition ? configModules(definition.config as unknown as ReportConfig) : ANY_CONFIG_MODULE;
  }

  /** What the daily job writes for a type, which it does without a person. */
  private async scheduleAccess(organizationId: string, type: string) {
    const content = await this.contentOf(organizationId, type as ReportKind, {});
    return this.access(organizationId, null, content);
  }

  async listSchedules(organizationId: string, userId?: string) {
    const schedules = await this.prisma.reportSchedule.findMany({ where: { organizationId }, orderBy: { createdAt: 'desc' } });
    const levels = await this.levels(userId);
    if (!levels) return schedules;
    const visible = await Promise.all(schedules.map(async (s) => this.allowed(levels, await this.scheduleModules(organizationId, s))));
    return schedules.filter((_, i) => visible[i]);
  }

  private cleanRecipients(v: unknown): string[] {
    const raw = typeof v === 'string' ? v.split(',') : v;
    if (!Array.isArray(raw)) throw new BadRequestException('recipients deve ser uma lista de emails');
    const emails = raw.map(e => text(e, 254)).filter((e): e is string => !!e);
    if (emails.length > MAX_RECIPIENTS) throw new BadRequestException(`No máximo ${MAX_RECIPIENTS} destinatários`);
    const bad = emails.filter(e => !EMAIL_RE.test(e));
    if (bad.length) throw new BadRequestException(`Email(s) inválido(s): ${bad.join(', ')}`);
    return [...new Set(emails.map(e => e.toLowerCase()))];
  }

  // Only these fields can be written from a request; organizationId, createdById, lastRunAt/nextRunAt and the
  // rest of the body are ignored (nextRunAt is recalculated from the frequency).
  private async scheduleChanges(organizationId: string, dto: any, creating: boolean) {
    const data: any = {};
    if (creating || dto?.name !== undefined) data.name = required(dto?.name, 'Nome', 200);
    if (dto?.type !== undefined || creating) data.type = dto?.type === undefined ? 'COMPLIANCE_SUMMARY' : oneOf(dto.type, ALL_KINDS, 'Tipo de relatório');
    if (dto?.format !== undefined || creating) data.format = dto?.format === undefined ? 'PDF' : oneOf(dto.format, REPORT_FORMATS, 'Formato');
    if (dto?.frequency !== undefined || creating) data.frequency = dto?.frequency === undefined ? 'MONTHLY' : oneOf(dto.frequency, REPORT_FREQUENCIES, 'Frequência');
    if (dto?.recipients !== undefined) data.recipients = this.cleanRecipients(dto.recipients);
    else if (creating) data.recipients = [];
    if (dto?.parameters !== undefined) {
      const params = await this.cleanParameters(organizationId, dto.parameters);
      // A schedule keeps what to report on, not a period: each run reports the situation of that day.
      if (params) {
        data.parameters = {
          ...(params.projectId && { projectId: params.projectId }),
          ...(params.frameworkId && { frameworkId: params.frameworkId }),
          ...(params.language && { language: params.language }),
        };
      }
    }
    if (dto?.isActive !== undefined) data.isActive = boolStrict(dto.isActive, 'isActive');

    // Add-on: a saved report as the content, and the file attached to the email.
    if (dto?.definitionId !== undefined) {
      const definitionId = text(dto.definitionId, 100);
      if (definitionId) {
        await this.advanced.assertAddon(organizationId);
        await this.advanced.find(organizationId, definitionId);
        data.type = 'CUSTOM_REPORT';
      }
      data.definitionId = definitionId;
    }
    if (dto?.attachFile !== undefined) {
      data.attachFile = boolStrict(dto.attachFile, 'attachFile');
      if (data.attachFile) await this.advanced.assertAddon(organizationId);
    }
    return data;
  }

  async createSchedule(organizationId: string, userId: string, dto: any, acceptLanguage?: string) {
    const data = await this.scheduleChanges(organizationId, dto, true);
    if (data.type === 'CUSTOM_REPORT' && !data.definitionId) throw new BadRequestException('Escolha o relatório guardado');
    await this.assertModules(userId, await this.scheduleModules(organizationId, data));
    if (!data.definitionId) this.assertOpen((await this.scheduleAccess(organizationId, data.type)).refused);
    const language = data.parameters?.language ?? requestedLanguage(acceptLanguage) ?? 'pt';
    return this.prisma.reportSchedule.create({
      data: {
        ...data,
        parameters: { ...data.parameters, language },
        organizationId,
        createdById: userId,
        isActive: data.isActive ?? true,
        nextRunAt: this.calcNextRun(data.frequency),
      },
    });
  }

  private async ownSchedule(id: string, organizationId: string, userId?: string) {
    const schedule = await this.prisma.reportSchedule.findFirst({ where: { id, organizationId } });
    if (!schedule) throw new NotFoundException('Agendamento não encontrado');
    await this.assertModules(userId, await this.scheduleModules(organizationId, schedule));
    return schedule;
  }

  async updateSchedule(id: string, organizationId: string, dto: any, userId?: string) {
    const schedule = await this.ownSchedule(id, organizationId, userId);
    const data = await this.scheduleChanges(organizationId, dto, false);
    // Choosing an ordinary type again drops the saved report the schedule had.
    if (data.type && data.type !== 'CUSTOM_REPORT' && data.definitionId === undefined) data.definitionId = null;
    const next = { type: data.type ?? schedule.type, definitionId: data.definitionId === undefined ? schedule.definitionId : data.definitionId };
    if (next.type === 'CUSTOM_REPORT' && !next.definitionId) throw new BadRequestException('Escolha o relatório guardado');
    await this.assertModules(userId, await this.scheduleModules(organizationId, next));
    // switching a schedule off stays possible whatever the plan
    if (!next.definitionId && (data.type || data.isActive === true)) this.assertOpen((await this.scheduleAccess(organizationId, next.type)).refused);
    // A schedule whose saved report was deleted cannot be switched on again: it would have nothing to send.
    if (data.isActive === true && next.definitionId) await this.advanced.find(organizationId, next.definitionId);
    // A change of filters keeps the language, and the other way round.
    if (data.parameters) {
      const language = data.parameters.language ?? (schedule.parameters as StoredParameters | null)?.language;
      if (language) data.parameters.language = language;
    }
    return this.prisma.reportSchedule.update({
      where: { id },
      data: {
        ...data,
        nextRunAt: data.frequency ? this.calcNextRun(data.frequency) : undefined,
      },
    });
  }

  async removeSchedule(id: string, organizationId: string, userId?: string) {
    const schedule = await this.ownSchedule(id, organizationId, userId);
    await this.prisma.reportSchedule.deleteMany({ where: { id, organizationId } });
    return schedule;
  }

  /** Runs one schedule now, without moving its next date. */
  async runScheduleNow(id: string, organizationId: string, userId?: string): Promise<ScheduleRun> {
    const schedule = await this.ownSchedule(id, organizationId, userId);
    if (schedule.definitionId) await this.advanced.assertAddon(organizationId);
    else this.assertOpen((await this.scheduleAccess(organizationId, schedule.type)).refused);
    const run = await this.execute(schedule);
    await this.prisma.reportSchedule.update({ where: { id }, data: { lastRunAt: new Date() } });
    return run;
  }

  /** The report of a schedule, and the notice to its recipients. */
  private async execute(schedule: any): Promise<ScheduleRun> {
    const emailConfigured = this.mail.getMode() !== 'stub';
    const recipients: string[] = schedule.recipients ?? [];
    const addon = await this.advanced.hasAddon(schedule.organizationId);
    // A saved report only runs while the add-on is active, and the others while the plan includes what they show.
    const closed = schedule.definitionId ? !addon : !!(await this.scheduleAccess(schedule.organizationId, schedule.type)).refused;
    if (closed) {
      return { reportId: null, status: 'SKIPPED', recipients: recipients.length, sent: 0, emailConfigured };
    }

    const created = await this.createReport(schedule.organizationId, undefined, schedule.type, schedule.format, {
      ...(schedule.parameters || {}),
      ...(schedule.definitionId && { definitionId: schedule.definitionId }),
    });
    const buffer = await this.processReport(created);
    const { report, organization, params } = created;
    const status = (await this.prisma.report.findUnique({ where: { id: report.id } }))?.status ?? 'FAILED';

    let sent = 0;
    if (status === 'READY' && emailConfigured && recipients.length) {
      let stats: any;
      try { stats = overview(await this.dataset(schedule.organizationId, params)); } catch { /* the notice goes without numbers */ }
      const attach = addon && schedule.attachFile && buffer && buffer.length <= MAX_ATTACHMENT;
      const attachment = attach ? { filename: `${report.name}.${FILE[report.format].ext}`, content: buffer } : undefined;
      // The storage address is internal to the server: the notice carries the link to the Reports page.
      const email = scheduledReportEmail({
        lang: params.language ?? 'pt',
        schedule: schedule.name,
        // the title without the date the file name starts with
        report: report.name.replace(/^\d{8}_/, '').replace(/_/g, ' '),
        organization,
        frequency: schedule.frequency,
        link: `${this.frontendUrl}/reports`,
        attached: !!attachment,
        stats,
      });
      for (const to of recipients) {
        try {
          await this.mail.sendDocument(to, email.subject, email.html, attachment);
          sent++;
        } catch (err: any) {
          this.logger.warn(`Scheduled report ${schedule.id}: email not sent (${err.message})`);
        }
      }
    }
    return { reportId: report.id, status, recipients: recipients.length, sent, emailConfigured };
  }

  /**
   * The start of the day it is due, so that the 06:00 job of that day picks it up. With the time of day kept,
   * a daily schedule was due a few seconds after the job and only ran every other day.
   */
  private calcNextRun(frequency: string, now = new Date()): Date {
    const next = new Date(now);
    next.setUTCHours(0, 0, 0, 0);
    if (frequency === 'DAILY') next.setUTCDate(next.getUTCDate() + 1);
    else if (frequency === 'WEEKLY') next.setUTCDate(next.getUTCDate() + 7);
    else {
      const day = next.getUTCDate();
      next.setUTCMonth(next.getUTCMonth() + (frequency === 'QUARTERLY' ? 3 : 1));
      // 31 January + 1 month is the last day of February, not 3 March
      if (next.getUTCDate() !== day) next.setUTCDate(0);
    }
    return next;
  }

  @Cron(CronExpression.EVERY_DAY_AT_6AM)
  async runScheduledReports() {
    this.logger.log('Running scheduled reports cron...');
    const now = new Date();
    const due = await this.prisma.reportSchedule.findMany({ where: { isActive: true, nextRunAt: { lte: now } } });

    for (const schedule of due) {
      try {
        await this.execute(schedule);
      } catch (err: any) {
        this.logger.error(`Scheduled report ${schedule.id} failed: ${err.message}`);
      }
      await this.prisma.reportSchedule
        .update({ where: { id: schedule.id }, data: { lastRunAt: now, nextRunAt: this.calcNextRun(schedule.frequency) } })
        .catch((err) => this.logger.error(`Scheduled report ${schedule.id} not rescheduled: ${err.message}`));
    }
    this.logger.log(`Scheduled reports cron done — processed ${due.length}`);
  }
}

register({
  'Os filtros que não se aplicam a este relatório foram ignorados.': ['The filters that do not apply to this report were ignored.', 'Los filtros que no se aplican a este informe se han ignorado.', 'Les filtres qui ne s’appliquent pas à ce rapport ont été ignorés.'],
  'O painel executivo refere-se sempre a toda a organização.': ['The executive dashboard always covers the whole organisation.', 'El panel ejecutivo se refiere siempre a toda la organización.', 'Le tableau de bord exécutif porte toujours sur toute l’organisation.'],
  'A evolução refere-se a toda a organização.': ['The trend covers the whole organisation.', 'La evolución se refiere a toda la organización.', 'L’évolution porte sur toute l’organisation.'],
  'Não foi possível criar o ficheiro. Tente de novo; se voltar a falhar, contacte o suporte.': ['The file could not be created. Try again; if it fails again, contact support.', 'No se pudo crear el archivo. Inténtelo de nuevo; si vuelve a fallar, contacte con soporte.', 'Le fichier n’a pas pu être créé. Réessayez ; si l’échec persiste, contactez l’assistance.'],
});
