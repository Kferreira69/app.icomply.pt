import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import { Prisma } from '../generated/prisma/client';
import { Lang, LANGS } from '../common/i18n/language';
import { MailService } from '../common/mail/mail.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { ComplianceMetricsService } from '../common/services/compliance-metrics.service';
import { required, text, textList } from '../common/utils/input';
import { PermissionsService } from '../permissions/permissions.service';
import { boardDocuments, boardModules, withApprovals } from '../reports/report-board-pack';
import { approvalDoneEmail, approvalRequestEmail } from '../reports/report-email';
import { ReportDoc } from '../reports/report-model';
import { reportPdf } from '../reports/report-pdf';

const MAX_SIGNERS = 50;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** The shortest wait between two request emails to the same person. */
const RESEND_AFTER_MS = 5 * 60_000;

export interface NotifyResult {
  /** False when no email provider is configured: nothing leaves, whatever the lists say. */
  emailConfigured: boolean;
  notified: string[];
  /** Signatories with no active account: they cannot sign yet, so they are not written to. */
  withoutAccount: string[];
  failed: string[];
}

// The frozen documents are only read through the PDF, which checks who is asking.
const listed = ({ snapshot, ...report }: any) => ({ ...report, frozen: !!snapshot });

/** Addresses are compared as written, apart from capitals. */
const sameEmail = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// Signatories are shown in the order they were given.
const SIGNOFFS = { orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }] };

// The database keeps the keys of a document in its own order, so the reference is taken from a fixed one.
const stable = (value: unknown): string =>
  JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);

@Injectable()
export class BoardReportsService {
  private readonly logger = new Logger(BoardReportsService.name);

  constructor(
    private prisma: PrismaService,
    private complianceMetrics: ComplianceMetricsService,
    private mail: MailService,
    private config: ConfigService,
    private permissions: PermissionsService,
  ) {}

  /** With access to Reports, all of them; without it, only those the person is asked to sign. */
  async list(organizationId: string, user: { id: string; email?: string }) {
    const [levels, reports] = await Promise.all([
      this.permissions.getUserPermissions(user.id),
      (this.prisma as any).boardReport.findMany({
        where: { organizationId },
        include: { signoffs: SIGNOFFS },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    if ((levels?.reports ?? 0) >= 1) return reports.map(listed);
    const mine = reports.filter((r: any) => this.isSignatory(r, user.email));
    if (!mine.length) throw new ForbiddenException('Não tem acesso a um dos módulos deste relatório.');
    return mine.map(listed);
  }

  private isSignatory(report: any, email?: string) {
    return !!email && (report.signoffs ?? []).some((s: any) => sameEmail(s.email, email));
  }

  // Only these fields can be set from a request. organizationId, createdById, status (workflow:
  // DRAFT -> PENDING_APPROVAL -> APPROVED via request-signoff / sign), approvedById/At, publishedAt,
  // pdfUrl and the frozen document are never taken from the body.
  private reportChanges(dto: any, creating: boolean) {
    const data: any = {};
    if (creating || dto?.title !== undefined) data.title = required(dto?.title, 'Título', 300);
    if (dto?.period !== undefined || creating) data.period = text(dto?.period, 100) ?? '';
    if (dto?.sections !== undefined && dto.sections !== null) data.sections = textList(dto.sections, 'Secções', 50, 100);
    return data;
  }

  async create(organizationId: string, userId: string, dto: any) {
    return listed(await (this.prisma as any).boardReport.create({
      data: { ...this.reportChanges(dto, true), organizationId, createdById: userId, status: 'DRAFT' },
    }));
  }

  private async own(id: string, organizationId: string) {
    const r = await (this.prisma as any).boardReport.findFirst({
      where: { id, organizationId },
      include: { signoffs: SIGNOFFS },
    });
    if (!r) throw new NotFoundException();
    return r;
  }

  async get(id: string, organizationId: string, user: { id: string; email?: string }) {
    const r = await this.own(id, organizationId);
    if (!this.isSignatory(r, user.email)) await this.assertAccess(user.id, []);
    return listed(r);
  }

  async update(id: string, organizationId: string, dto: any) {
    const r = await this.own(id, organizationId);
    if (r.status && r.status !== 'DRAFT') throw new BadRequestException('Só é possível alterar um relatório em rascunho');
    // Still a draft at the moment of writing: approval may have been requested in the meantime.
    const changed = await (this.prisma as any).boardReport.updateMany({
      where: { id, organizationId, status: 'DRAFT' },
      data: this.reportChanges(dto, false),
    });
    if (!changed.count) throw new BadRequestException('Só é possível alterar um relatório em rascunho');
    return listed(await this.own(id, organizationId));
  }

  // ── The document ──────────────────────────────────────────────

  private async assertAccess(userId: string, sections: unknown) {
    const levels = await this.permissions.getUserPermissions(userId);
    if (!['reports', ...boardModules(sections)].every((m) => (levels?.[m] ?? 0) >= 1)) {
      throw new ForbiddenException('Não tem acesso a um dos módulos deste relatório.');
    }
  }

  private documents<L extends Lang>(report: any, languages: readonly L[]) {
    return boardDocuments({
      prisma: this.prisma,
      metrics: this.complianceMetrics,
      organizationId: report.organizationId,
      title: report.title,
      period: report.period,
      sections: report.sections,
    }, languages);
  }

  /**
   * The PDF with the approvals as they are now. Once approval was requested everybody gets the content fixed at that
   * moment; a signatory can always read it, others need the modules the document shows.
   */
  async pdf(id: string, organizationId: string, user: { id: string; email?: string }, language: Lang) {
    const r = await this.own(id, organizationId);
    const frozen = r.snapshot as Record<string, ReportDoc> | null | undefined;
    if (!frozen || !this.isSignatory(r, user.email)) await this.assertAccess(user.id, r.sections);

    const doc: ReportDoc = frozen?.[language] ?? frozen?.pt ?? (await this.documents(r, [language]))[language];
    const fixed = frozen && r.snapshotHash ? { at: r.snapshotAt, reference: r.snapshotHash.slice(0, 16) } : undefined;
    const buffer = await reportPdf(withApprovals(doc, r.signoffs, fixed));
    const day = new Date(r.snapshotAt ?? Date.now()).toISOString().slice(0, 10).replace(/-/g, '');
    const name = String(r.title).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
    return { filename: `${day}_BoardPack_${name.replace(/ /g, '_')}.pdf`, buffer };
  }

  // ── Approval ──────────────────────────────────────────────────

  async requestSignoff(
    id: string,
    organizationId: string,
    userId: string,
    signers: Array<{ name: string; email: string; role?: string }>,
    language: Lang = 'pt',
  ) {
    const r = await this.own(id, organizationId);
    if (r.status && r.status !== 'DRAFT') throw new BadRequestException('A aprovação deste relatório já foi pedida');
    if (!Array.isArray(signers) || signers.length === 0) throw new BadRequestException('Indique pelo menos um signatário');
    if (signers.length > MAX_SIGNERS) throw new BadRequestException(`No máximo ${MAX_SIGNERS} signatários`);
    // Only name / email / role are taken from each signer (reportId, signedAt, memberId, ipAddress are ours).
    const prepared = signers.map((s) => {
      const email = required(s?.email, 'Email do signatário', 200);
      if (!EMAIL_RE.test(email)) throw new BadRequestException('Email do signatário inválido');
      return { reportId: id, name: required(s?.name, 'Nome do signatário', 200), email, role: text(s?.role, 100) };
    });
    if (new Set(prepared.map((s) => s.email.toLowerCase())).size !== prepared.length) {
      throw new BadRequestException('Há signatários com o mesmo email');
    }
    await this.assertAccess(userId, r.sections);

    // The draft is taken first, so that nothing changes it while its content is being fixed.
    const claimed = await (this.prisma as any).boardReport.updateMany({
      where: { id, organizationId, status: 'DRAFT' },
      data: { status: 'PENDING_APPROVAL' },
    });
    if (!claimed.count) throw new BadRequestException('A aprovação deste relatório já foi pedida');

    let report: any;
    let signoffs: any[];
    try {
      report = await this.own(id, organizationId);
      await this.assertAccess(userId, report.sections);
      // What is approved is fixed now, in every language, so that all signatories approve the same content.
      const snapshot = await this.documents(report, LANGS);
      const snapshotHash = createHash('sha256').update(stable(snapshot.pt)).digest('hex');
      const first = Date.now();
      const [, ...created] = await (this.prisma as any).$transaction([
        (this.prisma as any).boardReport.update({ where: { id }, data: { snapshot, snapshotAt: new Date(first), snapshotHash } }),
        ...prepared.map((data, i) => (this.prisma as any).boardReportSignoff.create({ data: { ...data, createdAt: new Date(first + i) } })),
      ]);
      signoffs = created;
    } catch (error) {
      await this.backToDraft(this.prisma, id, organizationId);
      throw error;
    }
    const delivery = await this.askToSign(report, organizationId, userId, signoffs, language);
    return { signoffs, ...delivery };
  }

  private backToDraft(db: any, id: string, organizationId: string) {
    return db.boardReport.updateMany({
      where: { id, organizationId, status: 'PENDING_APPROVAL' },
      data: { status: 'DRAFT', snapshot: Prisma.DbNull, snapshotAt: null, snapshotHash: null },
    });
  }

  /**
   * Takes back a request that is still waiting, so the pack or its signatories can be corrected. Signatures already
   * given are removed with it: they were given for a request that no longer stands.
   */
  async withdraw(id: string, organizationId: string) {
    const r = await this.own(id, organizationId);
    if (r.status !== 'PENDING_APPROVAL') throw new BadRequestException('Este relatório não está a aguardar assinaturas');
    await (this.prisma as any).$transaction(async (tx: any) => {
      const claimed = await this.backToDraft(tx, id, organizationId);
      if (!claimed.count) throw new BadRequestException('Este relatório não está a aguardar assinaturas');
      await tx.boardReportSignoff.deleteMany({ where: { reportId: id } });
    });
    return { signers: r.signoffs.map((s: any) => ({ name: s.name, email: s.email, role: s.role ?? '' })) };
  }

  /** Sends the request again to whoever has not signed. */
  async resend(id: string, organizationId: string, userId: string, language: Lang = 'pt') {
    const r = await this.own(id, organizationId);
    if (r.status !== 'PENDING_APPROVAL') throw new BadRequestException('Este relatório não está a aguardar assinaturas');
    const pending = r.signoffs.filter((s: any) => !s.signedAt);
    const due = pending.filter((s: any) => !s.notifiedAt || Date.now() - new Date(s.notifiedAt).getTime() >= RESEND_AFTER_MS);
    if (pending.length && !due.length) {
      throw new BadRequestException('O pedido acabou de ser enviado. Aguarde uns minutos antes de reenviar.');
    }
    return this.askToSign(r, organizationId, userId, due, language);
  }

  private async accounts(organizationId: string, emails: string[]): Promise<Set<string>> {
    if (!emails.length) return new Set();
    const users = await this.prisma.user.findMany({
      where: { organizationId, status: 'ACTIVE', OR: emails.map((email) => ({ email: { equals: email, mode: 'insensitive' as const } })) },
      select: { email: true },
    });
    const asked = new Set(emails.map((email) => email.toLowerCase()));
    return new Set(users.map((u) => u.email.toLowerCase()).filter((email) => asked.has(email)));
  }

  private async notice(report: any, organizationId: string, language: Lang) {
    const org = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { name: true } });
    const base = this.config.get<string>('FRONTEND_URL', 'https://app.icomply.pt');
    return {
      lang: language,
      title: report.title as string,
      period: (report.period ?? '') as string,
      organization: org?.name ?? '',
      link: `${base}/board-reports?pack=${report.id}`,
    };
  }

  // Only people with an account here are written to: they are the ones who can sign.
  private async askToSign(report: any, organizationId: string, userId: string, signoffs: any[], language: Lang): Promise<NotifyResult> {
    const result: NotifyResult = { emailConfigured: this.mail.getMode() !== 'stub', notified: [], withoutAccount: [], failed: [] };
    const accounts = await this.accounts(organizationId, signoffs.map((s) => s.email));
    const requester = await this.prisma.user.findFirst({ where: { id: userId, organizationId }, select: { firstName: true, lastName: true } });
    const message = approvalRequestEmail({
      ...(await this.notice(report, organizationId, language)),
      requester: `${requester?.firstName ?? ''} ${requester?.lastName ?? ''}`.trim() || 'iComply',
    });
    for (const signoff of signoffs) {
      if (!accounts.has(signoff.email.toLowerCase())) {
        result.withoutAccount.push(signoff.email);
        continue;
      }
      if (!result.emailConfigured) continue;
      try {
        await this.mail.sendDocument(signoff.email, message.subject, message.html);
        await (this.prisma as any).boardReportSignoff.update({ where: { id: signoff.id }, data: { notifiedAt: new Date() } });
        result.notified.push(signoff.email);
      } catch (error: any) {
        this.logger.error(`Approval request not sent (report ${report.id}, signature ${signoff.id}): ${error.message}`);
        result.failed.push(signoff.email);
      }
    }
    return result;
  }

  private async announceApproval(report: any, organizationId: string, signoffs: any[], language: Lang) {
    if (this.mail.getMode() === 'stub') return;
    try {
      const author = report.createdById
        ? await this.prisma.user.findFirst({ where: { id: report.createdById, organizationId, status: 'ACTIVE' }, select: { email: true } })
        : null;
      const accounts = await this.accounts(organizationId, signoffs.map((s) => s.email));
      if (author) accounts.add(author.email.toLowerCase());
      const message = approvalDoneEmail(await this.notice(report, organizationId, language));
      for (const email of accounts) {
        await this.mail.sendDocument(email, message.subject, message.html)
          .catch((error) => this.logger.error(`Approval notice not sent (report ${report.id}): ${error.message}`));
      }
    } catch (error: any) {
      // The signature is recorded; a notice that fails must not undo it.
      this.logger.error(`Approval notice failed (report ${report.id}): ${error.message}`);
    }
  }

  async sign(id: string, organizationId: string, email: string, language: Lang = 'pt') {
    if (!email) throw new NotFoundException('Signoff not found');
    const asked = await (this.prisma as any).boardReportSignoff.findMany({
      where: { reportId: id, report: { organizationId } },
      include: { report: true },
    });
    const mine = asked.filter((s: any) => sameEmail(s.email, email));
    if (!mine.length) throw new NotFoundException('Signoff not found');
    const pending = mine.filter((s: any) => !s.signedAt);
    // The first signature stands: signing again changes nothing.
    if (!pending.length) return { id: mine[0].id, signedAt: mine[0].signedAt };

    const signoff = pending[0];
    const signedAt = new Date();
    await (this.prisma as any).boardReportSignoff.updateMany({
      where: { id: { in: pending.map((s: any) => s.id) }, signedAt: null },
      data: { signedAt },
    });
    const all = await (this.prisma as any).boardReportSignoff.findMany({ where: { reportId: id } });
    if (all.length && all.every((s: any) => s.signedAt)) {
      const approved = await (this.prisma as any).boardReport.updateMany({
        where: { id, organizationId, status: 'PENDING_APPROVAL' },
        data: { status: 'APPROVED', approvedAt: signedAt },
      });
      if (approved.count) await this.announceApproval(signoff.report, organizationId, all, language);
    }
    return { id: signoff.id, signedAt };
  }

  async generatePackData(id: string, organizationId: string, user: { id: string; email?: string }) {
    const own = await this.own(id, organizationId);
    // The same rule as the PDF: a signatory of the request, or someone with the modules the pack shows.
    if (!own.snapshot || !this.isSignatory(own, user.email)) await this.assertAccess(user.id, own.sections);
    const report = listed(own);
    const levels = await this.permissions.getUserPermissions(user.id);
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { name: true, industry: true },
    });

    // Use ComplianceMetricsService to get consistent, accurate risk counts and score
    const [riskCounts, complianceScore, openCapas, evidenceExpiring, completedAudits] = await Promise.all([
      this.complianceMetrics.getRiskCounts(organizationId),
      this.complianceMetrics.getComplianceScore(organizationId),
      this.prisma.capa.count({ where: { createdBy: { organizationId }, status: { notIn: ['CLOSED', 'CANCELLED'] } } }),
      this.prisma.evidence.count({
        where: {
          uploadedBy: { organizationId },
          expiresAt: { gte: new Date(), lte: new Date(Date.now() + 30 * 86400000) },
          status: { notIn: ['EXPIRED'] },
        },
      }),
      this.prisma.audit.count({ where: { OR: [{ organizationId }, { project: { organizationId } }], status: 'COMPLETED' } }),
    ]);

    // Fetch the actual high/critical risks for board narrative
    const highCriticalRisks = (levels?.risks ?? 0) < 1 ? [] : await this.prisma.risk.findMany({
      where: {
        organizationId,
        inherentScore: { gte: 12 },
        status: { notIn: ['CLOSED', 'ACCEPTED'] },
      },
      select: { id: true, title: true, inherentScore: true, status: true, category: true },
      orderBy: { inherentScore: 'desc' },
      take: 20,
    });

    const enrichedRisks = highCriticalRisks.map(r => ({
      ...r,
      level: r.inherentScore >= 20 ? 'CRITICAL' : 'HIGH',
    }));

    const hasHighRisks = riskCounts.high > 0 || riskCounts.critical > 0;
    const riskNarrative = hasHighRisks
      ? `${riskCounts.critical > 0 ? `${riskCounts.critical} risco(s) CRÍTICO(S)` : ''}${riskCounts.critical > 0 && riskCounts.high > 0 ? ' e ' : ''}${riskCounts.high > 0 ? `${riskCounts.high} risco(s) ALTO(S)` : ''} requerem atenção imediata.`
      : 'Nenhum risco crítico ou alto activo.';

    return {
      report,
      org,
      stats: {
        complianceScore,
        riskCounts,
        highCriticalRisks: enrichedRisks,
        riskNarrative,
        openCapas,
        evidenceExpiring,
        completedAudits,
      },
    };
  }
}
