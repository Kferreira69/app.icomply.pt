import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { intBetween, num, oneOf, required, text } from '../common/utils/input';
import { queryEnum, queryYear } from '../common/utils/query';

const ESG_PILLARS = ['ENVIRONMENTAL', 'SOCIAL', 'GOVERNANCE'] as const;
const ESG_METRIC_STATUSES = ['NOT_REPORTED', 'COLLECTING', 'REPORTED', 'VERIFIED'] as const;
const ESG_REPORT_STATUSES = ['DRAFT', 'IN_REVIEW', 'PUBLISHED'] as const;
const ESG_FRAMEWORKS = ['CSRD', 'GRI', 'ESRS', 'CUSTOM'] as const;
const MIN_YEAR = 2000;
const MAX_YEAR = 2100;

// ── CSRD seed metrics ────────────────────────────────────────────────────────

const CSRD_METRICS = [
  // Environmental — ESRS E1
  { standardCode: 'E1-1', title: 'Strategy relating to climate change',   pillar: 'ENVIRONMENTAL', framework: 'CSRD', unit: 'text'   },
  { standardCode: 'E1-4', title: 'Targets related to climate change',     pillar: 'ENVIRONMENTAL', framework: 'CSRD', unit: 'tCO2e'  },
  { standardCode: 'E1-5', title: 'Energy consumption and mix',            pillar: 'ENVIRONMENTAL', framework: 'CSRD', unit: 'MWh'    },
  { standardCode: 'E1-6', title: 'Scope 1 GHG emissions',                 pillar: 'ENVIRONMENTAL', framework: 'CSRD', unit: 'tCO2e'  },
  { standardCode: 'E1-7', title: 'Scope 2 GHG emissions',                 pillar: 'ENVIRONMENTAL', framework: 'CSRD', unit: 'tCO2e'  },
  { standardCode: 'E1-8', title: 'Scope 3 GHG emissions',                 pillar: 'ENVIRONMENTAL', framework: 'CSRD', unit: 'tCO2e'  },
  // Environmental — ESRS E2
  { standardCode: 'E2-1', title: 'Pollution of air',                      pillar: 'ENVIRONMENTAL', framework: 'CSRD', unit: 'kg'     },
  // Environmental — ESRS E3
  { standardCode: 'E3-1', title: 'Water consumption',                     pillar: 'ENVIRONMENTAL', framework: 'CSRD', unit: 'm³'     },
  // Environmental — ESRS E4
  { standardCode: 'E4-1', title: 'Biodiversity impacts',                  pillar: 'ENVIRONMENTAL', framework: 'CSRD', unit: 'ha'     },
  // Environmental — ESRS E5
  { standardCode: 'E5-1', title: 'Resource inflows',                      pillar: 'ENVIRONMENTAL', framework: 'CSRD', unit: 'tonnes' },
  { standardCode: 'E5-2', title: 'Resource outflows',                     pillar: 'ENVIRONMENTAL', framework: 'CSRD', unit: 'tonnes' },
  // Social — ESRS S1
  { standardCode: 'S1-1',  title: 'Policies related to own workforce',    pillar: 'SOCIAL', framework: 'CSRD', unit: 'text'          },
  { standardCode: 'S1-6',  title: 'Employment and working conditions',    pillar: 'SOCIAL', framework: 'CSRD', unit: 'FTE'           },
  { standardCode: 'S1-7',  title: 'Collective bargaining',                pillar: 'SOCIAL', framework: 'CSRD', unit: '%'             },
  { standardCode: 'S1-8',  title: 'Diversity and inclusion',              pillar: 'SOCIAL', framework: 'CSRD', unit: '%'             },
  { standardCode: 'S1-9',  title: 'Pay gap',                              pillar: 'SOCIAL', framework: 'CSRD', unit: '%'             },
  { standardCode: 'S1-10', title: 'Health and safety',                    pillar: 'SOCIAL', framework: 'CSRD', unit: 'TRIR'          },
  { standardCode: 'S1-11', title: 'Training and skills development',      pillar: 'SOCIAL', framework: 'CSRD', unit: 'hours'         },
  { standardCode: 'S1-13', title: 'Social protection',                    pillar: 'SOCIAL', framework: 'CSRD', unit: '%'             },
  // Social — ESRS S2 / S3 / S4
  { standardCode: 'S2-1',  title: 'Workers in value chain',               pillar: 'SOCIAL', framework: 'CSRD', unit: 'text'          },
  { standardCode: 'S3-1',  title: 'Affected communities',                 pillar: 'SOCIAL', framework: 'CSRD', unit: 'text'          },
  { standardCode: 'S4-1',  title: 'Consumer information policies',        pillar: 'SOCIAL', framework: 'CSRD', unit: 'text'          },
  // Governance — ESRS G1
  { standardCode: 'G1-1',  title: 'Business conduct policies',            pillar: 'GOVERNANCE', framework: 'CSRD', unit: 'text'      },
  { standardCode: 'G1-2',  title: 'Management of corruption/bribery',     pillar: 'GOVERNANCE', framework: 'CSRD', unit: 'text'      },
  { standardCode: 'G1-3',  title: 'Confirmed corruption incidents',       pillar: 'GOVERNANCE', framework: 'CSRD', unit: 'count'     },
  { standardCode: 'G1-4',  title: 'Fines for corruption',                 pillar: 'GOVERNANCE', framework: 'CSRD', unit: 'EUR'       },
  { standardCode: 'G1-5',  title: 'Political influence',                  pillar: 'GOVERNANCE', framework: 'CSRD', unit: 'EUR'       },
  { standardCode: 'G1-6',  title: 'Payment practices',                    pillar: 'GOVERNANCE', framework: 'CSRD', unit: 'days'      },
];

const GRI_METRICS = [
  // Environmental
  { standardCode: 'GRI-302-1', title: 'Energy consumption within organization',        pillar: 'ENVIRONMENTAL', framework: 'GRI', unit: 'GJ'            },
  { standardCode: 'GRI-305-1', title: 'Direct (Scope 1) GHG emissions',               pillar: 'ENVIRONMENTAL', framework: 'GRI', unit: 'tCO2e'         },
  { standardCode: 'GRI-305-2', title: 'Energy indirect (Scope 2) GHG emissions',      pillar: 'ENVIRONMENTAL', framework: 'GRI', unit: 'tCO2e'         },
  { standardCode: 'GRI-305-3', title: 'Other indirect (Scope 3) GHG emissions',       pillar: 'ENVIRONMENTAL', framework: 'GRI', unit: 'tCO2e'         },
  { standardCode: 'GRI-303-1', title: 'Interactions with water',                       pillar: 'ENVIRONMENTAL', framework: 'GRI', unit: 'm³'            },
  // Social
  { standardCode: 'GRI-401-1', title: 'New employee hires',                            pillar: 'SOCIAL',        framework: 'GRI', unit: 'count'         },
  { standardCode: 'GRI-403-9', title: 'Work-related injuries',                         pillar: 'SOCIAL',        framework: 'GRI', unit: 'TRIR'          },
  { standardCode: 'GRI-404-1', title: 'Average hours of training',                     pillar: 'SOCIAL',        framework: 'GRI', unit: 'hours/employee' },
  // Governance
  { standardCode: 'GRI-405-1', title: 'Diversity of governance bodies',                pillar: 'GOVERNANCE',    framework: 'GRI', unit: '%'             },
  { standardCode: 'GRI-206-1', title: 'Anti-competitive behavior cases',               pillar: 'GOVERNANCE',    framework: 'GRI', unit: 'count'         },
];

const ALL_SEED_METRICS = [...CSRD_METRICS, ...GRI_METRICS];

@Injectable()
export class EsgService {
  constructor(private prisma: PrismaService) {}

  // ── Bootstrap: seed all CSRD + GRI metrics for an org/year ──────────────────

  async initOrganization(organizationId: string, year: number) {
    const existing = await (this.prisma as any).esgMetric.findMany({
      where: { organizationId, year },
      select: { standardCode: true, framework: true },
    });

    const existingKeys = new Set(
      existing.map((e: any) => `${e.framework}::${e.standardCode}`),
    );

    const toCreate = ALL_SEED_METRICS.filter(
      m => !existingKeys.has(`${m.framework}::${m.standardCode}`),
    );

    if (toCreate.length > 0) {
      await (this.prisma as any).esgMetric.createMany({
        // The seed lists carry a `title`, the table column is `indicator` (required): spreading the
        // seed straight in made Prisma reject the unknown field, so "Initialize CSRD metrics" always failed.
        data: toCreate.map(m => ({
          organizationId,
          year,
          framework: m.framework,
          standardCode: m.standardCode,
          pillar: m.pillar,
          indicator: m.title,
          unit: m.unit,
          status: 'NOT_REPORTED',
        })),
        skipDuplicates: true,
      });
    }

    return { seeded: toCreate.length, alreadyExisted: existing.length };
  }

  // ── Dashboard ────────────────────────────────────────────────────────────────

  async getDashboard(organizationId: string, year: number) {
    await this.initOrganization(organizationId, year);

    const metrics = await (this.prisma as any).esgMetric.findMany({
      where: { organizationId, year },
      orderBy: [{ framework: 'asc' }, { standardCode: 'asc' }],
    });

    const pillars = ['ENVIRONMENTAL', 'SOCIAL', 'GOVERNANCE'];
    const byPillar: Record<string, { total: number; reported: number; score: number }> = {};

    for (const pillar of pillars) {
      const group = metrics.filter((m: any) => m.pillar === pillar);
      const reported = group.filter((m: any) =>
        m.status === 'REPORTED' || m.status === 'VERIFIED',
      ).length;
      byPillar[pillar] = {
        total: group.length,
        reported,
        score: group.length > 0 ? Math.round((reported / group.length) * 100) : 0,
      };
    }

    const statusCounts: Record<string, number> = {
      NOT_REPORTED: 0,
      COLLECTING: 0,
      REPORTED: 0,
      VERIFIED: 0,
    };
    for (const m of metrics as any[]) {
      if (statusCounts[m.status] !== undefined) statusCounts[m.status]++;
    }

    const totalReported = (statusCounts['REPORTED'] ?? 0) + (statusCounts['VERIFIED'] ?? 0);
    const overallScore =
      metrics.length > 0 ? Math.round((totalReported / metrics.length) * 100) : 0;

    const csrdMetrics = metrics.filter((m: any) => m.framework === 'CSRD');
    const griMetrics  = metrics.filter((m: any) => m.framework === 'GRI');

    return {
      year,
      totalMetrics: metrics.length,
      byPillar,
      byStatus: statusCounts,
      overallScore,
      csrdMetrics,
      griMetrics,
    };
  }

  // ── Reports ──────────────────────────────────────────────────────────────────

  async listReports(organizationId: string) {
    return (this.prisma as any).esgReport.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
    });
  }

  // Only these fields can be set from a request; organizationId, ownerId, publishedAt and the rest are ignored.
  private reportChanges(dto: any, creating: boolean) {
    const data: any = {};
    if (creating || dto?.title !== undefined) data.title = required(dto?.title, 'Título', 300);
    if (creating || dto?.year !== undefined) data.year = intBetween(dto?.year, MIN_YEAR, MAX_YEAR, 'Ano');
    if (dto?.framework !== undefined) data.framework = oneOf(dto.framework, ESG_FRAMEWORKS, 'Framework');
    if (dto?.description !== undefined) data.description = text(dto.description);
    // publishedAt is stamped by updateReport, which knows the previous status.
    if (!creating && dto?.status !== undefined) data.status = oneOf(dto.status, ESG_REPORT_STATUSES, 'Estado');
    return data;
  }

  async createReport(organizationId: string, dto: any, ownerId: string) {
    return (this.prisma as any).esgReport.create({
      data: {
        ...this.reportChanges(dto, true),
        organizationId,
        ownerId,
      },
    });
  }

  async updateReport(id: string, organizationId: string, data: any) {
    const changes = this.reportChanges(data, false);
    const report = await (this.prisma as any).esgReport.findFirst({ where: { id, organizationId } });
    if (!report) throw new NotFoundException('Report not found');
    // The publication date: stamped when the report becomes published (saving it again keeps it), cleared if it is reopened.
    if (changes.status === 'PUBLISHED') changes.publishedAt = report.status === 'PUBLISHED' && report.publishedAt ? report.publishedAt : new Date();
    else if (changes.status !== undefined) changes.publishedAt = null;
    return (this.prisma as any).esgReport.update({ where: { id }, data: changes });
  }

  // ── Metrics ──────────────────────────────────────────────────────────────────

  async listMetrics(
    organizationId: string,
    year: number,
    pillar?: unknown,
    framework?: unknown,
  ) {
    const where: any = { organizationId, year };
    // from the query string: a plain, known value or a 400 (never an operator, never a 500)
    const wantedPillar = queryEnum(pillar, ESG_PILLARS, 'Pilar');
    const wantedFramework = queryEnum(framework, ESG_FRAMEWORKS, 'Framework');
    if (wantedPillar)    where.pillar    = wantedPillar;
    if (wantedFramework) where.framework = wantedFramework;

    return (this.prisma as any).esgMetric.findMany({
      where,
      orderBy: [{ framework: 'asc' }, { standardCode: 'asc' }],
    });
  }

  // Editable fields of a metric. The identity (organizationId, standardCode, year, framework), reportId and the
  // verification stamp (verifiedBy / verifiedAt) are never changed from the body.
  private metricChanges(dto: any) {
    const data: any = {};
    if (dto?.actualValue !== undefined) data.actualValue = num(dto.actualValue, 'Valor atual');
    if (dto?.targetValue !== undefined) data.targetValue = num(dto.targetValue, 'Valor-alvo');
    if (dto?.status !== undefined) data.status = oneOf(dto.status, ESG_METRIC_STATUSES, 'Estado');
    if (dto?.dataSource !== undefined) data.dataSource = text(dto.dataSource, 500);
    if (dto?.methodology !== undefined) data.methodology = text(dto.methodology);
    if (dto?.notes !== undefined) data.notes = text(dto.notes);
    if (dto?.period !== undefined) data.period = text(dto.period, 100);
    if (dto?.description !== undefined) data.description = text(dto.description);
    if (dto?.unit !== undefined) data.unit = text(dto.unit, 50);
    return data;
  }

  /** Who verified a metric and when: stamped when it becomes VERIFIED (saving it again keeps it), cleared when it stops being. */
  private verification(before: { status?: string; verifiedAt?: Date | null; verifiedBy?: string | null } | null, status: string | undefined, userId?: string) {
    if (status === undefined) return {};
    if (status !== 'VERIFIED') return before?.verifiedAt || before?.verifiedBy ? { verifiedAt: null, verifiedBy: null } : {};
    if (before?.status === 'VERIFIED' && before.verifiedAt) return {};
    return { verifiedAt: new Date(), verifiedBy: userId ?? null };
  }

  async upsertMetric(organizationId: string, dto: any, userId?: string) {
    const standardCode = required(dto?.standardCode, 'Código da norma', 100);
    const framework = oneOf(dto?.framework ?? 'CSRD', ESG_FRAMEWORKS, 'Framework');
    const year = intBetween(dto?.year, MIN_YEAR, MAX_YEAR, 'Ano');
    const changes = this.metricChanges(dto);
    // Creating a metric that is not in the seeded catalogue needs a pillar and a label.
    const pillar = dto?.pillar !== undefined ? oneOf(dto.pillar, ESG_PILLARS, 'Pilar') : undefined;
    const indicator = dto?.indicator !== undefined ? required(dto.indicator, 'Indicador', 500) : undefined;

    const where = {
      organizationId_standardCode_year_framework: { organizationId, standardCode, framework, year },
    };
    const existing = await (this.prisma as any).esgMetric.findUnique({ where });
    if (!existing && (!pillar || !indicator)) {
      throw new BadRequestException('Pilar e indicador são obrigatórios para criar uma métrica');
    }

    return (this.prisma as any).esgMetric.upsert({
      where,
      create: {
        ...changes,
        pillar,
        indicator,
        organizationId,
        standardCode,
        framework,
        year,
        status: changes.status ?? 'NOT_REPORTED',
        ...this.verification(null, changes.status, userId),
      },
      update: {
        ...changes,
        ...this.verification(existing, changes.status, userId),
        ...(pillar && { pillar }),
        ...(indicator && { indicator }),
      },
    });
  }

  async updateMetric(id: string, organizationId: string, data: any, userId?: string) {
    const changes = this.metricChanges(data);
    const metric = await (this.prisma as any).esgMetric.findFirst({ where: { id, organizationId } });
    if (!metric) throw new NotFoundException('Metric not found');
    return (this.prisma as any).esgMetric.update({
      where: { id },
      data: { ...changes, ...this.verification(metric, changes.status, userId) },
    });
  }
}
