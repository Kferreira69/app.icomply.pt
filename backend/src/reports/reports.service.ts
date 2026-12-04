import { BadRequestException, Injectable, Logger, NotFoundException, StreamableFile } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { Response } from 'express';
import { PrismaService } from '../common/prisma/prisma.service';
import { StorageService } from '../common/storage/storage.service';
import { MailService } from '../common/mail/mail.service';
import { ComplianceMetricsService } from '../common/services/compliance-metrics.service';
import { ReportFormat, ReportType } from '../generated/prisma/client';
import { boolStrict, oneOf, required, text } from '../common/utils/input';
import { ALL_KINDS, REPORT_TITLE, ReportDoc, ReportKind } from './report-model';
import { loadDataset, ReportFilters } from './report-data';
import { buildReport, overview } from './report-builders';
import { buildAuditReport, loadAudit } from './report-audit';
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

const FILE: Record<string, { mime: string; ext: string }> = {
  PDF: { mime: 'application/pdf', ext: 'pdf' },
  EXCEL: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ext: 'xlsx' },
  JSON: { mime: 'application/json', ext: 'json' },
};

type ReportParameters = ReportFilters & { auditId?: string };

export interface ScheduleRun {
  reportId: string;
  status: string;
  recipients: number;
  sent: number;
  emailConfigured: boolean;
}

/** Everything the API accepts. EXECUTIVE_DASHBOARD has no screen of its own. */
const ACCEPTED_TYPES = [...ALL_KINDS, 'EXECUTIVE_DASHBOARD'] as const;

/** What is written for a type: without content of its own, a type gets the compliance summary. */
const contentKind = (type: string, params: ReportParameters): ReportKind =>
  type === 'EXECUTIVE_DASHBOARD' || (type === 'AUDIT_REPORT' && !params.auditId) ? 'COMPLIANCE_SUMMARY' : (type as ReportKind);

/** AAAAMMDD_Nome, the date first. */
export const reportName = (type: ReportKind, now = new Date()) => {
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(now).replace(/-/g, '');
  return `${date}_${REPORT_TITLE[type].replace(/\s+/g, '_')}`;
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
  ) {}

  private get frontendUrl(): string {
    return this.config.get<string>('FRONTEND_URL', 'https://app.icomply.pt');
  }

  // ── Generation ────────────────────────────────────────────────

  async generate(organizationId: string, type: ReportType, format: ReportFormat, parameters: Record<string, any> = {}) {
    const { report, orgName, params } = await this.createReport(organizationId, type, format, parameters);
    this.processReport(report.id, organizationId, orgName, report.type, report.format, params)
      .catch((err) => this.logger.error(`Report ${report.id}: ${err.message}`));
    return { ...this.publicReport(report), message: 'Relatório em preparação.' };
  }

  private async createReport(organizationId: string, type: unknown, format: unknown, parameters: unknown) {
    const kind = oneOf(type, ACCEPTED_TYPES, 'Tipo de relatório') as ReportType;
    const fileFormat = (format === undefined || format === null ? 'PDF' : oneOf(format, REPORT_FORMATS, 'Formato')) as ReportFormat;
    const params: ReportParameters = (await this.cleanParameters(organizationId, parameters)) ?? {};

    const org = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { name: true } });
    const report = await this.prisma.report.create({
      data: {
        organizationId,
        type: kind,
        format: fileFormat,
        name: reportName(contentKind(kind, params)),
        parameters: params as any,
        status: 'PENDING',
        projectId: params.projectId || null,
      },
    });
    return { report, orgName: org?.name ?? 'Organização', params };
  }

  private async buildDocument(organizationId: string, orgName: string, type: ReportType, params: ReportParameters): Promise<ReportDoc> {
    const kind = contentKind(type, params);
    if (kind === 'AUDIT_REPORT') {
      const audit = await loadAudit(this.prisma, organizationId, params.auditId!);
      if (!audit) throw new NotFoundException('Auditoria não encontrada');
      return buildAuditReport(audit, orgName);
    }
    return buildReport(kind, await this.dataset(organizationId, params));
  }

  private dataset(organizationId: string, filters: ReportFilters) {
    return loadDataset(this.prisma, organizationId, filters, () => this.complianceMetrics.getComplianceScore(organizationId));
  }

  private async processReport(
    reportId: string,
    organizationId: string,
    orgName: string,
    type: ReportType,
    format: ReportFormat,
    params: ReportParameters,
  ) {
    try {
      const doc = await this.buildDocument(organizationId, orgName, type, params);
      const buffer = format === 'JSON'
        ? Buffer.from(JSON.stringify(doc, null, 2))
        : format === 'EXCEL' ? await reportWorkbook(doc) : await reportPdf(doc);
      const { mime, ext } = FILE[format];
      const { key } = await this.storage.uploadFile(buffer, `${reportName(contentKind(type, params))}.${ext}`, mime, `reports/${organizationId}`);

      await this.prisma.report.update({
        where: { id: reportId },
        data: { s3Key: key, status: 'READY', generatedAt: new Date(), parameters: { ...params, labels: doc.filters } as any },
      });
    } catch (err: any) {
      this.logger.error(`Report generation failed (${reportId}): ${err.message}`);
      await this.prisma.report.update({
        where: { id: reportId },
        data: {
          status: 'FAILED',
          parameters: { ...params, error: 'Não foi possível criar o ficheiro. Tente de novo; se voltar a falhar, contacte o suporte.' } as any,
        },
      });
    }
  }

  // ── History and download ──────────────────────────────────────

  /** Storage keys and addresses stay on the server: the file is only reached through the download route. */
  private publicReport(report: any) {
    const { s3Url: _url, s3Key: _key, parameters, ...rest } = report;
    const { error, labels, ...filters } = (parameters ?? {}) as Record<string, any>;
    return {
      ...rest,
      parameters: filters,
      filters: (labels ?? []) as { label: string; value: string }[],
      error: (error as string | undefined) ?? null,
      downloadUrl: report.status === 'READY' ? `/api/v1/reports/${report.id}/download` : null,
    };
  }

  async findAll(organizationId: string) {
    await this.prisma.report.updateMany({
      where: { organizationId, status: 'PENDING', createdAt: { lt: new Date(Date.now() - STALE_MS) } },
      data: { status: 'FAILED' },
    });
    const reports = await this.prisma.report.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      take: HISTORY_LIMIT,
    });
    return reports.map((r) => this.publicReport(r));
  }

  async findOne(id: string, organizationId: string) {
    const report = await this.prisma.report.findFirst({ where: { id, organizationId } });
    if (!report) throw new NotFoundException('Relatório não encontrado');
    return this.publicReport(report);
  }

  /**
   * The file always goes through the backend. Redirecting to a storage address does not work: the storage service
   * is only reachable inside the server's network, so the browser reported "Network Error".
   */
  async downloadReport(id: string, organizationId: string, res: Response): Promise<StreamableFile> {
    const report = await this.prisma.report.findFirst({ where: { id, organizationId } });
    if (!report) throw new NotFoundException('Relatório não encontrado');
    if (report.status !== 'READY' || !report.s3Key) throw new NotFoundException('O relatório ainda não está pronto');

    const buffer = this.storage.readLocalFile(report.s3Key) ?? (await this.storage.readS3Buffer(report.s3Key));
    if (!buffer) throw new NotFoundException('O ficheiro deste relatório já não está disponível. Gere-o de novo.');

    const { mime, ext } = FILE[report.format] ?? { mime: 'application/octet-stream', ext: 'bin' };
    const fileName = `${report.name}.${ext}`;
    const ascii = fileName.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]/g, '_');
    res.set('Content-Type', mime);
    res.set('Content-Disposition', `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`);
    res.set('Content-Length', String(buffer.length));
    return new StreamableFile(buffer);
  }

  async remove(id: string, organizationId: string) {
    const report = await this.prisma.report.findFirst({ where: { id, organizationId } });
    if (!report) throw new NotFoundException('Relatório não encontrado');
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

  /** What the filter lists and the schedule form need. */
  async getOptions(organizationId: string) {
    const [projects, frameworks] = await Promise.all([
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
    ]);
    return { projects, frameworks, emailConfigured: this.mail.getMode() !== 'stub' };
  }

  // Only the filters and, for an audit report, the audit are read; every reference must belong to the organisation.
  private async cleanParameters(organizationId: string, v: unknown): Promise<ReportParameters | null> {
    if (v === undefined || v === null) return null;
    if (typeof v !== 'object' || Array.isArray(v)) throw new BadRequestException('parameters inválido');
    const raw = v as Record<string, unknown>;
    const params: ReportParameters = {};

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

  // ── Scheduled Reports ─────────────────────────────────────────

  async listSchedules(organizationId: string) {
    return this.prisma.reportSchedule.findMany({ where: { organizationId }, orderBy: { createdAt: 'desc' } });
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
    if (dto?.type !== undefined || creating) data.type = dto?.type === undefined ? 'COMPLIANCE_SUMMARY' : oneOf(dto.type, ACCEPTED_TYPES, 'Tipo de relatório');
    if (dto?.format !== undefined || creating) data.format = dto?.format === undefined ? 'PDF' : oneOf(dto.format, REPORT_FORMATS, 'Formato');
    if (dto?.frequency !== undefined || creating) data.frequency = dto?.frequency === undefined ? 'MONTHLY' : oneOf(dto.frequency, REPORT_FREQUENCIES, 'Frequência');
    if (dto?.recipients !== undefined) data.recipients = this.cleanRecipients(dto.recipients);
    else if (creating) data.recipients = [];
    if (dto?.parameters !== undefined) {
      const params = await this.cleanParameters(organizationId, dto.parameters);
      // A schedule keeps what to report on, not a period: each run reports the situation of that day.
      if (params) data.parameters = { ...(params.projectId && { projectId: params.projectId }), ...(params.frameworkId && { frameworkId: params.frameworkId }) };
    }
    if (dto?.isActive !== undefined) data.isActive = boolStrict(dto.isActive, 'isActive');
    return data;
  }

  async createSchedule(organizationId: string, userId: string, dto: any) {
    const data = await this.scheduleChanges(organizationId, dto, true);
    return this.prisma.reportSchedule.create({
      data: {
        ...data,
        organizationId,
        createdById: userId,
        isActive: data.isActive ?? true,
        nextRunAt: this.calcNextRun(data.frequency),
      },
    });
  }

  private async ownSchedule(id: string, organizationId: string) {
    const schedule = await this.prisma.reportSchedule.findFirst({ where: { id, organizationId } });
    if (!schedule) throw new NotFoundException('Agendamento não encontrado');
    return schedule;
  }

  async updateSchedule(id: string, organizationId: string, dto: any) {
    await this.ownSchedule(id, organizationId);
    const data = await this.scheduleChanges(organizationId, dto, false);
    return this.prisma.reportSchedule.update({
      where: { id },
      data: {
        ...data,
        nextRunAt: data.frequency ? this.calcNextRun(data.frequency) : undefined,
      },
    });
  }

  async removeSchedule(id: string, organizationId: string) {
    const schedule = await this.ownSchedule(id, organizationId);
    await this.prisma.reportSchedule.deleteMany({ where: { id, organizationId } });
    return schedule;
  }

  /** Runs one schedule now, without moving its next date. */
  async runScheduleNow(id: string, organizationId: string): Promise<ScheduleRun> {
    const schedule = await this.ownSchedule(id, organizationId);
    const run = await this.execute(schedule);
    await this.prisma.reportSchedule.update({ where: { id }, data: { lastRunAt: new Date() } });
    return run;
  }

  /** The report of a schedule, and the notice with the link to its recipients. */
  private async execute(schedule: any): Promise<ScheduleRun> {
    const { report, orgName, params } = await this.createReport(
      schedule.organizationId, schedule.type, schedule.format, schedule.parameters || {},
    );
    await this.processReport(report.id, schedule.organizationId, orgName, report.type, report.format, params);
    const status = (await this.prisma.report.findUnique({ where: { id: report.id } }))?.status ?? 'FAILED';

    const emailConfigured = this.mail.getMode() !== 'stub';
    const recipients: string[] = schedule.recipients ?? [];
    let sent = 0;
    if (status === 'READY' && emailConfigured && recipients.length) {
      let stats: any;
      try { stats = overview(await this.dataset(schedule.organizationId, params)); } catch { /* the notice goes without numbers */ }
      for (const email of recipients) {
        try {
          // The storage address is internal to the server: the notice carries the link to the Reports page.
          await this.mail.sendScheduledReport(email, schedule.name, orgName, `${this.frontendUrl}/reports`, schedule.frequency, schedule.type, stats);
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
