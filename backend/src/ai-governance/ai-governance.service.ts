import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { isUpToDate, planMigration, presentControls } from './iso42001.migration';

const CONTROL_FIELDS = ['status', 'applicable', 'justification', 'implementationNotes', 'owner', 'evidence', 'targetDate', 'completedAt'] as const;
/** Only what a person fills in: never the organisation, the code or the history marks. */
const editable = (dto: any) => Object.fromEntries(CONTROL_FIELDS.filter(f => dto?.[f] !== undefined).map(f => [f, dto[f]]));

@Injectable()
export class AiGovernanceService {
  private readonly logger = new Logger(AiGovernanceService.name);

  constructor(private prisma: PrismaService) {}

  // ── Dashboard ────────────────────────────────────────────────

  async getDashboard(orgId: string) {
    const [systems, risks, assessments, controls] = await Promise.all([
      this.prisma.aiSystem.groupBy({
        by: ['aiActRiskLevel'],
        where: { organizationId: orgId },
        _count: { id: true },
      }),
      this.prisma.aiRisk.groupBy({
        by: ['status'],
        where: { organizationId: orgId },
        _count: { id: true },
      }),
      this.prisma.aiImpactAssessment.count({ where: { organizationId: orgId } }),
      this.prisma.ai42001Control.groupBy({
        by: ['status'],
        where: { organizationId: orgId, retiredAt: null },
        _count: { id: true },
      }),
    ]);

    const totalSystems   = systems.reduce((s, c) => s + c._count.id, 0);
    const highRiskSystems = systems.find(s => s.aiActRiskLevel === 'HIGH')?._count.id ?? 0;
    const totalControls  = controls.reduce((s, c) => s + c._count.id, 0);
    const doneControls   = controls.find(c => c.status === 'IMPLEMENTED')?._count.id ?? 0;
    const compliance     = totalControls > 0 ? Math.round((doneControls / totalControls) * 100) : 0;
    const openRisks      = risks.filter(r => ['IDENTIFIED', 'MITIGATING'].includes(r.status))
                               .reduce((s, c) => s + c._count.id, 0);

    return { totalSystems, highRiskSystems, openRisks, assessments, compliance, totalControls, doneControls };
  }

  // ── AI System Inventory ──────────────────────────────────────

  async listSystems(orgId: string, query: any = {}) {
    const { status, aiActRiskLevel, page = 1, limit = 20 } = query;
    return this.prisma.aiSystem.findMany({
      where: {
        organizationId: orgId,
        ...(status ? { status } : {}),
        ...(aiActRiskLevel ? { aiActRiskLevel } : {}),
      },
      include: {
        _count: { select: { risks: true, impactAssessments: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: Number(limit),
    });
  }

  async createSystem(orgId: string, dto: any) {
    return this.prisma.aiSystem.create({ data: { organizationId: orgId, ...dto } });
  }

  async updateSystem(orgId: string, id: string, dto: any) {
    await this.assertOwnership(orgId, 'aiSystem', id);
    return this.prisma.aiSystem.update({ where: { id }, data: dto });
  }

  async deleteSystem(orgId: string, id: string) {
    await this.assertOwnership(orgId, 'aiSystem', id);
    return this.prisma.aiSystem.delete({ where: { id } });
  }

  // ── AI Risks ────────────────────────────────────────────────

  async listRisks(orgId: string, query: any = {}) {
    const { status, category, page = 1, limit = 20 } = query;
    return this.prisma.aiRisk.findMany({
      where: {
        organizationId: orgId,
        ...(status ? { status } : {}),
        ...(category ? { category } : {}),
      },
      include: { aiSystem: { select: { name: true } } },
      orderBy: [{ riskScore: 'desc' }, { createdAt: 'desc' }],
      skip: (page - 1) * limit,
      take: Number(limit),
    });
  }

  async createRisk(orgId: string, dto: any) {
    const riskScore = (dto.likelihood || 3) * (dto.impact || 3);
    return this.prisma.aiRisk.create({
      data: { organizationId: orgId, ...dto, riskScore },
    });
  }

  async updateRisk(orgId: string, id: string, dto: any) {
    await this.assertOwnership(orgId, 'aiRisk', id);
    const riskScore = dto.likelihood && dto.impact ? dto.likelihood * dto.impact : undefined;
    return this.prisma.aiRisk.update({
      where: { id },
      data: { ...dto, ...(riskScore ? { riskScore } : {}) },
    });
  }

  // ── AI Impact Assessments ────────────────────────────────────

  async listAssessments(orgId: string) {
    return this.prisma.aiImpactAssessment.findMany({
      where: { organizationId: orgId },
      include: {
        aiSystem: { select: { name: true } },
        owner: { select: { firstName: true, lastName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createAssessment(orgId: string, dto: any, userId: string) {
    return this.prisma.aiImpactAssessment.create({
      data: { organizationId: orgId, ...dto, ownerId: dto.ownerId || userId },
    });
  }

  async updateAssessment(orgId: string, id: string, dto: any) {
    await this.assertOwnership(orgId, 'aiImpactAssessment', id);
    return this.prisma.aiImpactAssessment.update({ where: { id }, data: dto });
  }

  // ── ISO 42001 Controls ───────────────────────────────────────

  async getControls(orgId: string) {
    const db = this.prisma as any;
    let rows = await db.ai42001Control.findMany({ where: { organizationId: orgId } });
    if (!isUpToDate(planMigration(rows))) {
      try {
        await db.$transaction(async (tx: any) => {
          const plan = planMigration(await tx.ai42001Control.findMany({ where: { organizationId: orgId } }));
          // retire first: it frees the codes that the standard uses for something else
          for (const step of plan.retire) await tx.ai42001Control.update({ where: { id: step.id }, data: step.data });
          for (const step of plan.update) await tx.ai42001Control.update({ where: { id: step.id }, data: step.data });
          if (plan.create.length) await tx.ai42001Control.createMany({ data: plan.create.map((c) => ({ ...c, organizationId: orgId })) });
        });
      } catch (err) {
        // two people opening the page at once: the other request did it
        this.logger.warn(`ISO 42001 catalogue update for ${orgId}: ${(err as Error).message.split('\n').pop()}`);
      }
      rows = await db.ai42001Control.findMany({ where: { organizationId: orgId } });
    }
    return presentControls(rows);
  }

  async updateControl(orgId: string, id: string, dto: any) {
    await this.assertCurrentControl(orgId, id);
    return this.prisma.ai42001Control.update({ where: { id }, data: editable(dto) });
  }

  async bulkUpdateControls(orgId: string, updates: Array<{ id: string; [k: string]: any }>) {
    if (!Array.isArray(updates) || updates.length > 200) throw new BadRequestException('Lista de alterações inválida.');
    for (const u of updates) await this.assertCurrentControl(orgId, u.id);
    return Promise.all(updates.map((u) => this.prisma.ai42001Control.update({ where: { id: u.id }, data: editable(u) })));
  }

  /** The control must belong to the organisation and not be a retired item (kept read-only). */
  private async assertCurrentControl(orgId: string, id: string) {
    const rec = await (this.prisma as any).ai42001Control.findUnique({ where: { id } });
    if (!rec || rec.organizationId !== orgId) throw new NotFoundException();
    if (rec.retiredAt) throw new BadRequestException('Este item é da lista anterior e fica só para consulta.');
  }

  // ── Helper ───────────────────────────────────────────────────

  private async assertOwnership(orgId: string, model: string, id: string) {
    const rec = await (this.prisma as any)[model].findUnique({ where: { id } });
    if (!rec || rec.organizationId !== orgId) throw new NotFoundException();
  }
}
