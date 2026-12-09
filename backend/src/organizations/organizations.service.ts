import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { UserRole } from '../generated/prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { PLATFORM_ORG } from '../common/platform-admin';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { UpdateOrganizationDto } from './dto/update-organization.dto';
import { SOC2_DONE_STATUSES } from '../soc2/soc2.service';
import { DORA_OPEN_INCIDENT_STATUSES, doraComplianceScore } from '../dora/dora.service';
import { required, text, webUrl } from '../common/utils/input';

// Only these columns can be written from a request. slug, plan, maxUsers, isActive, isDemoMode,
// aiProvider/aiModel, parentId, id… are platform-controlled and never come from the body.
const ORG_EDITABLE_FIELDS = ['name', 'industry', 'size', 'country', 'vatNumber', 'address', 'website', 'billingEmail'] as const;

export interface OrgCaller { role?: string; organizationId?: string }

@Injectable()
export class OrganizationsService {
  constructor(private prisma: PrismaService) {}

  // Whatever is accepted is also read back by other screens and e-mails: trimmed, limited, and the address of the
  // website is a real http(s) one (it is shown as a link).
  private editable(dto: any) {
    const data: Record<string, any> = {};
    for (const k of ORG_EDITABLE_FIELDS) {
      if (dto?.[k] === undefined) continue;
      if (k === 'name') data.name = required(dto.name, 'Nome da organização', 200);
      else if (k === 'website') data.website = webUrl(dto.website, 'Website');
      else if (k === 'billingEmail') data.billingEmail = text(dto.billingEmail, 254);
      else if (k === 'country') data.country = text(dto.country, 100) ?? 'PT'; // not nullable: an emptied field is the default
      else data[k] = text(dto[k], k === 'address' ? 500 : 200);
    }
    return data;
  }

  // A tenant admin may only reach their own organisation; only SUPER_ADMIN can address another one by id.
  private assertCanAccess(id: string, caller?: OrgCaller) {
    if (!caller) return;
    if (caller.role === UserRole.SUPER_ADMIN) return;
    if (!caller.organizationId || caller.organizationId !== id) throw new NotFoundException('Organization not found');
  }

  async create(dto: CreateOrganizationDto) {
    const data = this.editable(dto);
    const slug = this.generateSlug(data.name ?? '');
    // The slug is the public address of the organisation (Trust Center, reporting channel): it cannot be empty.
    if (!slug) throw new BadRequestException('O nome da organização deve ter letras ou números');
    const exists = await this.prisma.organization.findUnique({ where: { slug } });
    if (exists) throw new ConflictException('Organization with this name already exists');

    try {
      return await this.prisma.organization.create({ data: { ...data, slug } as any });
    } catch (e) {
      // Two creations of the same name at once: the unique slug refuses the second.
      if ((e as any)?.code === 'P2002') throw new ConflictException('Organization with this name already exists');
      throw e;
    }
  }

  async findAll(pageParam: unknown = 1, limitParam: unknown = 20) {
    const limit = Math.min(Math.max(Math.trunc(Number(limitParam)) || 20, 1), 200);
    const page = Math.min(Math.max(Math.trunc(Number(pageParam)) || 1, 1), 100_000);
    const skip = (page - 1) * limit;
    const [data, total] = await Promise.all([
      this.prisma.organization.findMany({
        where: { isActive: true },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: { _count: { select: { users: true, projects: true } } },
      }),
      this.prisma.organization.count({ where: { isActive: true } }),
    ]);
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: string, caller?: OrgCaller) {
    this.assertCanAccess(id, caller);
    const org = await this.prisma.organization.findUnique({
      where: { id },
      include: {
        _count: { select: { users: true, projects: true, risks: true } },
      },
    });
    if (!org) throw new NotFoundException('Organization not found');
    return org;
  }

  async update(id: string, dto: UpdateOrganizationDto, caller?: OrgCaller) {
    const current = await this.findOne(id, caller);
    const data = this.editable(dto);
    // The name of the organisation that runs the platform carries rights of its own: nobody else may take it.
    const takesPlatformName = (name: unknown) => String(name ?? '').toLowerCase().includes(PLATFORM_ORG);
    if (takesPlatformName(data.name) && !takesPlatformName(current.name)) {
      throw new BadRequestException('Este nome de organização está reservado.');
    }
    return this.prisma.organization.update({ where: { id }, data });
  }

  async getDashboardStats(organizationId: string) {
    const now = new Date();
    const in30 = new Date(now.getTime() + 30 * 86400000);
    const in7  = new Date(now.getTime() + 7  * 86400000);

    const [
      projects, overdueTasks, riskGroups, pendingEvidence,
      highRisks, noTreatmentRisks, openCapas, overdueCapas,
      expiringEvidence, overdueCapaRecords,
      totalPolicies, reviewPolicies,
      openDsar, overdueDsar,
      activeAudits, openFindings,
      upcomingBcpTests, pendingVendorAssessments,
    ] = await Promise.all([
      this.prisma.project.groupBy({ by: ['status'], where: { organizationId }, _count: true }),
      this.prisma.task.count({ where: { project: { organizationId }, status: { notIn: ['DONE','CANCELLED'] }, dueDate: { lt: now } } }),
      this.prisma.risk.groupBy({ by: ['status'], where: { organizationId }, _count: true }),
      this.prisma.evidence.count({ where: { project: { organizationId }, status: 'PENDING' } }),
      this.prisma.risk.count({ where: { organizationId, inherentScore: { gte: 15 }, status: { notIn: ['CLOSED','ACCEPTED'] } } }),
      this.prisma.risk.count({ where: { organizationId, treatmentPlan: null, inherentScore: { gte: 12 }, status: { notIn: ['CLOSED','ACCEPTED'] } } }),
      this.prisma.capa.count({ where: { createdBy: { organizationId }, status: { notIn: ['CLOSED','CANCELLED'] } } }),
      this.prisma.capa.count({ where: { createdBy: { organizationId }, status: { notIn: ['CLOSED','CANCELLED'] }, dueDate: { lt: now } } }),
      this.prisma.evidence.count({ where: { project: { organizationId }, expiresAt: { lte: in30, gte: now } } }),
      (this.prisma as any).capaRecord?.count?.({ where: { organizationId, status: { notIn: ['CLOSED','CANCELLED'] }, dueDate: { lt: now } } }).catch(() => 0) ?? Promise.resolve(0),
      this.prisma.policy.count({ where: { organizationId, status: { notIn: ['ARCHIVED'] } } }),
      this.prisma.policy.count({ where: { organizationId, status: 'APPROVED', reviewDate: { lte: in30 } } }),
      (this.prisma as any).dataSubjectRequest?.count?.({ where: { organizationId, status: { notIn: ['COMPLETED','REJECTED'] } } }).catch(() => 0) ?? Promise.resolve(0),
      (this.prisma as any).dataSubjectRequest?.count?.({ where: { organizationId, status: { notIn: ['COMPLETED','REJECTED'] }, dueAt: { lt: now } } }).catch(() => 0) ?? Promise.resolve(0),
      this.prisma.audit.count({ where: { project: { organizationId }, status: { notIn: ['COMPLETED','CANCELLED'] } } }),
      (this.prisma as any).finding?.count?.({ where: { audit: { project: { organizationId } }, status: { notIn: ['CLOSED','ACCEPTED'] } } }).catch(() => 0) ?? Promise.resolve(0),
      (this.prisma as any).bcpTest?.count?.({ where: { plan: { organizationId }, testedAt: { gte: now, lte: in30 } } }).catch(() => 0) ?? Promise.resolve(0),
      this.prisma.vendor.count({ where: { organizationId, riskScore: { gte: 70 }, updatedAt: { lt: new Date(now.getTime() - 90 * 86400000) } } }),
    ]);

    const activeProjects = projects.find(p => p.status === 'ACTIVE')?._count || 0;
    const totalProjects   = projects.reduce((s, p) => s + p._count, 0);
    const openRisks       = riskGroups.filter(r => r.status !== 'CLOSED').reduce((s, r) => s + r._count, 0);

    // ── Open incidents of the highest severity, in every register that has them ──
    // (DORA has no CRITICAL level: its highest is MAJOR. The ITSM form sets only the
    // priority, and P1 is its "critical"; severity arrives through the API only.)
    const [gdprIncidents, nis2Incidents, doraIncidents, itsmIncidents] = await Promise.all([
      this.prisma.breachNotification.count({ where: { organizationId, severity: 'CRITICAL', status: { not: 'CLOSED' } } }),
      this.prisma.nis2IncidentNotification.count({ where: { organizationId, severity: 'CRITICAL', status: { notIn: ['CLOSED', 'FINAL_REPORT_SENT'] } } }),
      this.prisma.doraIncident.count({ where: { organizationId, severity: 'MAJOR', status: { in: DORA_OPEN_INCIDENT_STATUSES } } }),
      this.prisma.itsmIncident.count({ where: { organizationId, OR: [{ priority: 'P1' }, { severity: 'CRITICAL' }], status: { notIn: ['RESOLVED', 'CLOSED', 'CANCELLED'] } } }),
    ]);

    // ── Compliance scores per domain (approximate from control implementation) ──
    const [
      soaScore, nis2Score, cisScore, soc2Score, iso27701Score,
      antiBriberyScore, workforceScore, qualityScore, environmentScore, doraScore,
    ] = await Promise.all([
      Promise.all([
        this.prisma.soaControl.count({ where: { organizationId } }),
        this.prisma.soaControl.count({ where: { organizationId, status: 'IMPLEMENTED' as any } }),
      ]).then(([total, implemented]) => ({ total, implemented })).catch(() => ({ total: 0, implemented: 0 })),
      Promise.all([
        this.prisma.nis2Assessment.count({ where: { organizationId } }),
        this.prisma.nis2Assessment.count({ where: { organizationId, status: 'COMPLIANT' as any } }),
      ]).then(([total, implemented]) => ({ total, implemented })).catch(() => ({ total: 0, implemented: 0 })),
      (this.prisma as any).cisControl.aggregate({ where: { organizationId }, _count: { _all: true } }).then((r: any) => (this.prisma as any).cisControl.count({ where: { organizationId, status: 'IMPLEMENTED' } }).then((impl: number) => ({ total: r._count._all, implemented: impl }))).catch(() => ({ total: 0, implemented: 0 })),
      (this.prisma as any).soc2Criterion.aggregate({ where: { organizationId }, _count: { _all: true } }).then((r: any) => (this.prisma as any).soc2Criterion.count({ where: { organizationId, status: { in: SOC2_DONE_STATUSES } } }).then((impl: number) => ({ total: r._count._all, implemented: impl }))).catch(() => ({ total: 0, implemented: 0 })),
      (this.prisma as any).iso27701Control.aggregate({ where: { organizationId }, _count: { _all: true } }).then((r: any) => (this.prisma as any).iso27701Control.count({ where: { organizationId, status: 'IMPLEMENTED' } }).then((impl: number) => ({ total: r._count._all, implemented: impl }))).catch(() => ({ total: 0, implemented: 0 })),
      (this.prisma as any).antiBriberyControl.aggregate({ where: { organizationId }, _count: { _all: true } }).then((r: any) => (this.prisma as any).antiBriberyControl.count({ where: { organizationId, status: 'IMPLEMENTED' } }).then((impl: number) => ({ total: r._count._all, implemented: impl }))).catch(() => ({ total: 0, implemented: 0 })),
      (this.prisma as any).workforceCompliance.aggregate({ where: { organizationId }, _count: { _all: true } }).then((r: any) => (this.prisma as any).workforceCompliance.count({ where: { organizationId, status: 'IMPLEMENTED' } }).then((impl: number) => ({ total: r._count._all, implemented: impl }))).catch(() => ({ total: 0, implemented: 0 })),
      (this.prisma as any).qualityControl.aggregate({ where: { organizationId }, _count: { _all: true } }).then((r: any) => (this.prisma as any).qualityControl.count({ where: { organizationId, status: 'IMPLEMENTED' } }).then((impl: number) => ({ total: r._count._all, implemented: impl }))).catch(() => ({ total: 0, implemented: 0 })),
      Promise.all([
        this.prisma.environmentalRequirement.count({ where: { organizationId } }),
        this.prisma.environmentalRequirement.count({ where: { organizationId, status: 'IMPLEMENTED' } }),
      ]).then(([total, implemented]) => ({ total, implemented })).catch(() => ({ total: 0, implemented: 0 })),
      // doraIncidents above are the open major ones, which the score penalises
      this.prisma.doraTest.groupBy({ by: ['status'], where: { organizationId }, _count: true })
        .then(tests => doraComplianceScore(tests, doraIncidents)),
    ]);

    const pct = (v: { total: number; implemented: number }) =>
      v.total > 0 ? Math.round((v.implemented / v.total) * 100) : 0;

    const domainScores: Array<{ domain: string; score: number; color: string; measured?: boolean }> = [
      { domain: 'ISO 27001', score: pct(soaScore),        color: '#3B82F6' },
      { domain: 'NIS2',      score: pct(nis2Score),        color: '#8B5CF6' },
      { domain: 'CIS v8',    score: pct(cisScore),         color: '#06B6D4' },
      { domain: 'SOC 2',     score: pct(soc2Score),        color: '#10B981' },
      { domain: 'ISO 27701', score: pct(iso27701Score),    color: '#F59E0B' },
      { domain: 'Anti-Bribery', score: pct(antiBriberyScore), color: '#EF4444' },
      { domain: 'ISO 45001', score: pct(workforceScore),   color: '#EC4899' },
      { domain: 'ISO 9001',  score: pct(qualityScore),     color: '#14B8A6' },
      { domain: 'ISO 14001', score: pct(environmentScore), color: '#65A30D' },
    ].filter(d => d.score > 0 || d.domain === 'ISO 27001');
    // DORA has a score of its own, not a share of controls: listed whenever there is one,
    // a real zero included ("measured" tells the screen not to read that zero as no data).
    if (doraScore !== null) domainScores.push({ domain: 'DORA', score: doraScore, color: '#7C3AED', measured: true });

    // ── Smart alerts ─────────────────────────────────────────────
    const alerts: Array<{ type: string; severity: 'critical' | 'high' | 'medium'; message: string; count: number; href: string }> = [];

    if (overdueCapas > 0)            alerts.push({ type: 'capa',     severity: 'critical', message: `${overdueCapas} CAPA(s) em atraso`,                         count: overdueCapas,            href: '/capa' });
    if (highRisks > 0)               alerts.push({ type: 'risk',     severity: 'critical', message: `${highRisks} risco(s) crítico/alto sem plano de tratamento`, count: highRisks,               href: '/risks' });
    if (overdueTasks > 5)            alerts.push({ type: 'task',     severity: 'high',     message: `${overdueTasks} tarefa(s) em atraso`,                        count: overdueTasks,            href: '/tasks' });
    if (noTreatmentRisks > 0)        alerts.push({ type: 'risk',     severity: 'high',     message: `${noTreatmentRisks} risco(s) alto(s) sem plano de tratamento`, count: noTreatmentRisks,      href: '/risks' });
    if (expiringEvidence > 0)        alerts.push({ type: 'evidence', severity: 'high',     message: `${expiringEvidence} evidência(s) a expirar em 30 dias`,       count: expiringEvidence,        href: '/evidence' });
    if (overdueDsar > 0)             alerts.push({ type: 'gdpr',     severity: 'critical', message: `${overdueDsar} pedido(s) DSAR fora de prazo (30 dias)`,       count: overdueDsar,             href: '/gdpr' });
    if (reviewPolicies > 0)          alerts.push({ type: 'policy',   severity: 'medium',   message: `${reviewPolicies} política(s) a necessitar de revisão`,       count: reviewPolicies,          href: '/policies' });
    if (openFindings > 0)            alerts.push({ type: 'audit',    severity: 'medium',   message: `${openFindings} finding(s) de auditoria por resolver`,        count: openFindings,            href: '/audits' });
    if (pendingVendorAssessments > 0) alerts.push({ type: 'vendor',  severity: 'medium',   message: `${pendingVendorAssessments} fornecedor(es) de alto risco sem avaliação recente`, count: pendingVendorAssessments, href: '/vendors' });

    // ── Compliance maturity scores (0-5 per domain) ──────────────
    // 0=Not Started, 1=Initial, 2=Developing, 3=Defined, 4=Managed, 5=Optimising
    const toMaturity = (pctVal: number): number => {
      if (pctVal === 0)   return 0;
      if (pctVal < 20)    return 1;
      if (pctVal < 40)    return 2;
      if (pctVal < 60)    return 3;
      if (pctVal < 80)    return 4;
      return 5;
    };
    const maturityScores = domainScores.map(d => ({ ...d, maturity: toMaturity(d.score) }));

    return {
      projects: { active: activeProjects, total: totalProjects, byStatus: projects },
      tasks: { overdue: overdueTasks },
      risks: { open: openRisks, high: highRisks, noTreatment: noTreatmentRisks, byStatus: riskGroups },
      evidence: { pending: pendingEvidence, expiringSoon: expiringEvidence },
      capa: { open: openCapas, overdue: overdueCapas },
      incidents: {
        critical: gdprIncidents + nis2Incidents + doraIncidents + itsmIncidents,
        bySource: { gdpr: gdprIncidents, nis2: nis2Incidents, dora: doraIncidents, itsm: itsmIncidents },
      },
      policies: { total: totalPolicies, needsReview: reviewPolicies },
      gdpr: { openDsar, overdueDsar },
      audits: { active: activeAudits, openFindings },
      vendors: { highRiskNoAssessment: pendingVendorAssessments },
      domainScores,
      maturityScores,
      overallMaturity: maturityScores.length > 0
        ? Math.round(maturityScores.reduce((s, d) => s + d.maturity, 0) / maturityScores.length * 10) / 10
        : 0,
      alerts: alerts.sort((a, b) => {
        const order = { critical: 0, high: 1, medium: 2 };
        return order[a.severity] - order[b.severity];
      }),
    };
  }

  private generateSlug(name: string): string {
    return name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  }
}
