import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { boolStrict, text } from '../common/utils/input';
import { ComplianceMetricsService } from '../common/services/compliance-metrics.service';
import { licenceAccess } from '../licensing/collection';
import { decide } from '../licensing/entitlements';
import { EntitlementsService } from '../licensing/entitlements.service';

// Sold on its own (29 €/month, 290 €/year); the Enterprise plan includes every module.
export const TRUST_CENTER_MODULE = 'trustCenter';
export const TRUST_CENTER_FEATURE = 'trust_center';
export const NO_TRUST_CENTER = 'Disponível com o add-on Trust Center.';

/** Totals by level (same bands as the risk register) and by state; both add up to the number of risks. */
function summariseRisks(risks: { inherentScore: number; status: string }[]) {
  const levels = { critical: 0, high: 0, medium: 0, low: 0 };
  const status = { open: 0, mitigated: 0, accepted: 0, closed: 0 };
  for (const risk of risks) {
    levels[risk.inherentScore >= 20 ? 'critical' : risk.inherentScore >= 12 ? 'high' : risk.inherentScore >= 6 ? 'medium' : 'low']++;
    status[risk.status === 'MITIGATED' ? 'mitigated' : risk.status === 'ACCEPTED' ? 'accepted' : risk.status === 'CLOSED' ? 'closed' : 'open']++;
  }
  return { levels, status };
}

@Injectable()
export class TrustCenterService {
  constructor(
    private prisma: PrismaService,
    private complianceMetrics: ComplianceMetricsService,
    private entitlements: EntitlementsService,
  ) {}

  /**
   * Whether the organisation may publish. The same rule that opens the settings screen (plan, module, exception given
   * in the backoffice, the minimum plan set there, the feature switched off), with two differences: demo and platform
   * organisations need it like any other, and a licence that no longer grants access closes the page.
   */
  async isLicensed(organizationId: string): Promise<boolean> {
    const license = await this.prisma.license.findUnique({
      where: { organizationId },
      select: { status: true, pastDueSince: true },
    });
    // Suspended, cancelled or expired (also 30 days of failed renewal): no longer paid for, so no longer public.
    if (license && licenceAccess(license).level === 'BLOCKED') return false;
    const [flags, facts] = await Promise.all([this.entitlements.flags(), this.entitlements.factsFor(organizationId)]);
    // A paid add-on never falls open because its flag row is missing.
    return decide(TRUST_CENTER_FEATURE, { [TRUST_CENTER_FEATURE]: 'ENTERPRISE', ...flags }, { ...facts, isDemo: false, isPlatform: false }).allowed;
  }

  // ── Public: get org profile by slug ──────────────────────────

  async getPublicProfile(slug: string) {
    const org = await this.prisma.organization.findUnique({
      where: { slug },
      include: {
        trustCenter: true,
        projects: {
          where: { status: { not: 'ARCHIVED' } },
          include: { framework: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    // One answer for all three (unknown, switched off, not licensed), so that an anonymous visitor cannot find out
    // which organisations exist or what they pay for.
    if (!org?.trustCenter?.isPublic || !(await this.isLicensed(org.id))) {
      throw new NotFoundException('Trust Center not enabled');
    }

    const tc = org.trustCenter;

    // Gather stats. These numbers are published: each one has to be what its label on the page says.
    const [evidenceCount, auditCount, policyCount, vendorCount, lastAudit, controlsImplemented, risks] = await Promise.all([
      this.prisma.evidence.count({
        where: {
          uploadedBy: { organizationId: org.id },
          status: 'APPROVED',
        },
      }),
      this.prisma.audit.count({ where: { organizationId: org.id, status: 'COMPLETED' } }),
      this.prisma.policy.count({
        where: { organizationId: org.id, status: 'APPROVED' },
      }),
      this.prisma.vendor.count({ where: { organizationId: org.id, lastAssessedAt: { not: null } } }),
      this.prisma.audit.findFirst({
        where: { organizationId: org.id, status: 'COMPLETED', completedAt: { not: null } },
        orderBy: { completedAt: 'desc' },
        select: { completedAt: true, title: true },
      }),
      this.complianceMetrics.getImplementedControlsCount(org.id),
      // Only what totals need: no title, description or owner of a risk is ever read for this page.
      this.prisma.risk.findMany({ where: { organizationId: org.id }, select: { inherentScore: true, status: true } }),
    ]);

    // Compute per-project compliance: task DONE ratio per project
    // (project-level score; org-level score comes from ComplianceMetricsService)
    const projectStats = await Promise.all(
      org.projects.map(async (p) => {
        const [total, done] = await Promise.all([
          this.prisma.task.count({ where: { projectId: p.id } }),
          this.prisma.task.count({ where: { projectId: p.id, status: 'DONE' } }),
        ]);
        const pct = total > 0 ? Math.round((done / total) * 100) : 0;

        return {
          id: p.id,
          name: p.name,
          framework: p.framework ? {
            id: p.framework.id,
            name: p.framework.name,
            code: p.framework.code,
            description: p.framework.description,
          } : null,
          complianceScore: pct,
          status: p.status,
          targetDate: p.targetDate,
        };
      }),
    );

    // Use the org-level ComplianceMetricsService score as the single source of truth
    const overallScore = await this.complianceMetrics.getComplianceScore(org.id);

    return {
      organization: {
        name: org.name,
        slug: org.slug,
        industry: org.industry,
        country: org.country,
        website: org.website,
        logoUrl: tc.logoUrl || org.logoUrl,
      },
      settings: {
        customTitle: tc.customTitle,
        customMessage: tc.customMessage,
        contactEmail: tc.contactEmail,
        accentColor: tc.accentColor,
        showFrameworks: tc.showFrameworks,
        showEvidence: tc.showEvidence,
        showAudits: tc.showAudits,
        showPolicies: tc.showPolicies,
        showVendors: tc.showVendors,
        showRisks: tc.showRisks,
      },
      // A section the organisation hid is not sent at all (null), not merely left out of the page.
      stats: {
        overallScore,
        controlsImplemented,
        evidence: tc.showEvidence ? evidenceCount : null,
        audits: tc.showAudits ? auditCount : null,
        policies: tc.showPolicies ? policyCount : null,
        vendors: tc.showVendors ? vendorCount : null,
        risks: tc.showRisks ? risks.length : null,
        riskSummary: tc.showRisks ? summariseRisks(risks) : null,
        lastAudit: tc.showAudits ? lastAudit : null,
      },
      projects: tc.showFrameworks ? projectStats : [],
      updatedAt: tc.updatedAt,
    };
  }

  // ── Protected: get settings ───────────────────────────────────

  async getSettings(organizationId: string) {
    const [settings, licensed] = await Promise.all([
      this.prisma.trustCenterSettings.findUnique({ where: { organizationId } }),
      this.isLicensed(organizationId),
    ]);

    if (!settings) {
      // Return defaults (not yet created)
      return {
        licensed,
        isPublic: false,
        showFrameworks: true,
        showEvidence: true,
        showAudits: true,
        showPolicies: true,
        showVendors: false,
        showRisks: false,
        customMessage: null,
        contactEmail: null,
        customTitle: null,
        logoUrl: null,
        accentColor: '#2563eb',
      };
    }

    return { ...settings, licensed };
  }

  // ── Protected: update settings ────────────────────────────────

  // Only these fields can be written from the request; organizationId, id and anything else are ignored.
  // The values are rendered on a public page, so colour / e-mail / logo are validated, not just trimmed.
  private settingsChanges(dto: any) {
    const data: any = {};
    for (const k of ['isPublic', 'showFrameworks', 'showEvidence', 'showAudits', 'showPolicies', 'showVendors', 'showRisks'] as const) {
      if (dto?.[k] !== undefined) data[k] = boolStrict(dto[k], k);
    }
    if (dto?.customMessage !== undefined) data.customMessage = text(dto.customMessage, 2000);
    if (dto?.customTitle !== undefined) data.customTitle = text(dto.customTitle, 200);
    if (dto?.contactEmail !== undefined) {
      const email = text(dto.contactEmail, 254);
      if (email && !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(email)) throw new BadRequestException('Email de contacto inválido');
      data.contactEmail = email;
    }
    if (dto?.logoUrl !== undefined) {
      const url = text(dto.logoUrl, 2000);
      if (url && !/^(https?:\/\/|\/)[^\s"'<>]+$/i.test(url)) throw new BadRequestException('URL do logótipo inválido');
      data.logoUrl = url;
    }
    if (dto?.accentColor !== undefined) {
      const color = text(dto.accentColor, 9);
      if (color && !/^#[0-9a-fA-F]{3,8}$/.test(color)) throw new BadRequestException('Cor de destaque inválida (use #RRGGBB)');
      // accentColor is a non-null column with a default: clearing it falls back to the default.
      data.accentColor = color || '#2563eb';
    }
    return data;
  }

  async updateSettings(organizationId: string, dto: any) {
    const changes = this.settingsChanges(dto);
    // Without the add-on the page can be prepared or switched off, never published.
    if (changes.isPublic === true && !(await this.isLicensed(organizationId))) {
      throw new ForbiddenException(NO_TRUST_CENTER);
    }
    return this.prisma.trustCenterSettings.upsert({
      where: { organizationId },
      create: { ...changes, organizationId },
      update: changes,
    });
  }
}
