import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { ComplianceMetricsService } from '../common/services/compliance-metrics.service';
import { required, text, textList } from '../common/utils/input';

const MAX_SIGNERS = 50;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Injectable()
export class BoardReportsService {
  constructor(
    private prisma: PrismaService,
    private complianceMetrics: ComplianceMetricsService,
  ) {}

  async list(organizationId: string) {
    return (this.prisma as any).boardReport.findMany({
      where: { organizationId },
      include: { signoffs: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  // Only these fields can be set from a request. organizationId, createdById, status (workflow:
  // DRAFT -> PENDING_APPROVAL -> APPROVED via request-signoff / sign), approvedById/At, publishedAt
  // and pdfUrl are never taken from the body.
  private reportChanges(dto: any, creating: boolean) {
    const data: any = {};
    if (creating || dto?.title !== undefined) data.title = required(dto?.title, 'Título', 300);
    if (dto?.period !== undefined || creating) data.period = text(dto?.period, 100) ?? '';
    if (dto?.sections !== undefined && dto.sections !== null) data.sections = textList(dto.sections, 'Secções', 50, 100);
    return data;
  }

  async create(organizationId: string, userId: string, dto: any) {
    return (this.prisma as any).boardReport.create({
      data: { ...this.reportChanges(dto, true), organizationId, createdById: userId, status: 'DRAFT' },
    });
  }

  async get(id: string, organizationId: string) {
    const r = await (this.prisma as any).boardReport.findFirst({
      where: { id, organizationId },
      include: { signoffs: true },
    });
    if (!r) throw new NotFoundException();
    return r;
  }

  async update(id: string, organizationId: string, dto: any) {
    const r = await (this.prisma as any).boardReport.findFirst({ where: { id, organizationId } });
    if (!r) throw new NotFoundException();
    return (this.prisma as any).boardReport.update({ where: { id }, data: this.reportChanges(dto, false) });
  }

  async requestSignoff(id: string, organizationId: string, signers: Array<{ name: string; email: string; role?: string }>) {
    const r = await (this.prisma as any).boardReport.findFirst({ where: { id, organizationId } });
    if (!r) throw new NotFoundException();
    if (!Array.isArray(signers) || signers.length === 0) throw new BadRequestException('Indique pelo menos um signatário');
    if (signers.length > MAX_SIGNERS) throw new BadRequestException(`No máximo ${MAX_SIGNERS} signatários`);
    // Only name / email / role are taken from each signer (reportId, signedAt, memberId, ipAddress are ours).
    const prepared = signers.map(s => {
      const email = required(s?.email, 'Email do signatário', 200);
      if (!EMAIL_RE.test(email)) throw new BadRequestException('Email do signatário inválido');
      return { reportId: id, name: required(s?.name, 'Nome do signatário', 200), email, role: text(s?.role, 100) };
    });
    // Create signoff records
    const signoffs = await Promise.all(prepared.map(data =>
      (this.prisma as any).boardReportSignoff.create({ data })
    ));
    await (this.prisma as any).boardReport.update({ where: { id }, data: { status: 'PENDING_APPROVAL' } });
    return { signoffs };
  }

  async sign(id: string, organizationId: string, email: string) {
    if (!email) throw new NotFoundException('Signoff not found');
    const signoff = await (this.prisma as any).boardReportSignoff.findFirst({
      where: { reportId: id, email: { equals: email, mode: 'insensitive' }, report: { organizationId } },
    });
    if (!signoff) throw new NotFoundException('Signoff not found');
    const updated = await (this.prisma as any).boardReportSignoff.update({
      where: { id: signoff.id },
      data: { signedAt: new Date() },
    });
    // Check if all signed
    const all = await (this.prisma as any).boardReportSignoff.findMany({ where: { reportId: id } });
    const allSigned = all.every((s: any) => s.signedAt);
    if (allSigned) await (this.prisma as any).boardReport.update({ where: { id }, data: { status: 'APPROVED', approvedAt: new Date() } });
    return updated;
  }

  async generatePackData(id: string, organizationId: string) {
    const report = await this.get(id, organizationId);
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
          expiresAt: { lte: new Date(Date.now() + 30 * 86400000) },
          status: { notIn: ['EXPIRED'] },
        },
      }),
      this.prisma.audit.count({ where: { OR: [{ organizationId }, { project: { organizationId } }], status: 'COMPLETED' } }),
    ]);

    // Fetch the actual high/critical risks for board narrative
    const highCriticalRisks = await this.prisma.risk.findMany({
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
