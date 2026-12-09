import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { isUpToDate, planMigration, presentControls } from './iso42001.migration';
import { boolStrict, date, intBetween, oneOf, required, text } from '../common/utils/input';
import { RISK_LEVELS as SYSTEM_RISK_LEVELS, SYSTEM_STATUSES, systemFields } from './ai-inventory.rules';
import { queryEnum } from '../common/utils/query';
import { listPaging } from '../common/utils/list-paging';

const RISK_CATEGORIES = [
  'BIAS_DISCRIMINATION', 'PRIVACY_VIOLATION', 'SECURITY_VULNERABILITY', 'TRANSPARENCY_LACK', 'ACCOUNTABILITY_GAP',
  'SAFETY_RISK', 'LEGAL_COMPLIANCE', 'REPUTATIONAL', 'OPERATIONAL', 'OTHER',
] as const;
const RISK_STATUSES = ['IDENTIFIED', 'MITIGATING', 'MITIGATED', 'ACCEPTED', 'CLOSED'] as const;
const ASSESSMENT_STATUSES = ['DRAFT', 'IN_REVIEW', 'COMPLETED'] as const;
const ASSESSMENT_LEVELS = ['MINIMAL', 'LIMITED', 'HIGH', 'UNACCEPTABLE', 'PROHIBITED'] as const;
const ASSESSMENT_OUTCOMES = ['LOW_RISK', 'MEDIUM_RISK', 'HIGH_RISK_PROCEED', 'DO_NOT_DEPLOY'] as const;
const ASSESSMENT_TEXTS = [
  'scope', 'purposeDescription', 'necessityTest', 'proportionalityTest', 'riskAssessment', 'mitigationMeasures',
  'humanOversightPlan', 'fundamentalRightsImpact', 'conformityAssessment',
] as const;

const CONTROL_STATUSES = ['NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IMPLEMENTED', 'NOT_APPLICABLE'] as const;

/** Only what a person fills in about a control; the code and the title come from the standard. */
const editable = (dto: any) => {
  const data: any = {};
  const has = (k: string) => dto?.[k] !== undefined;
  if (has('status')) data.status = oneOf(dto.status, CONTROL_STATUSES, 'Estado');
  if (has('applicable')) data.applicable = boolStrict(dto.applicable, 'Aplicável');
  for (const k of ['justification', 'implementationNotes', 'owner', 'evidence']) if (has(k)) data[k] = text(dto[k]);
  for (const k of ['targetDate', 'completedAt']) if (has(k)) data[k] = date(dto[k], 'Data');
  return data;
};

@Injectable()
export class AiGovernanceService {
  private readonly logger = new Logger(AiGovernanceService.name);

  constructor(private prisma: PrismaService) {}

  // ── Dashboard ────────────────────────────────────────────────

  async getDashboard(orgId: string) {
    const [systems, risks, assessments, controls] = await Promise.all([
      this.prisma.aiSystem.groupBy({
        by: ['aiActRiskLevel'],
        where: { organizationId: orgId, retiredAt: null },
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
        where: { organizationId: orgId, retiredAt: null, applicable: true },
        _count: { id: true },
      }),
    ]);

    const totalSystems   = systems.reduce((s, c) => s + c._count.id, 0);
    const highRiskSystems = systems.find(s => s.aiActRiskLevel === 'HIGH')?._count.id ?? 0;
    // A control that does not apply is not owed: it leaves the score instead of counting as undone.
    const totalControls  = controls.filter(c => c.status !== 'NOT_APPLICABLE').reduce((s, c) => s + c._count.id, 0);
    const doneControls   = controls.find(c => c.status === 'IMPLEMENTED')?._count.id ?? 0;
    const compliance     = totalControls > 0 ? Math.round((doneControls / totalControls) * 100) : 0;
    const openRisks      = risks.filter(r => ['IDENTIFIED', 'MITIGATING'].includes(r.status))
                               .reduce((s, c) => s + c._count.id, 0);

    return { totalSystems, highRiskSystems, openRisks, assessments, compliance, totalControls, doneControls };
  }

  // ── AI System Inventory ──────────────────────────────────────

  async listSystems(orgId: string, query: any = {}) {
    const status = queryEnum(query?.status, SYSTEM_STATUSES, 'Estado');
    const aiActRiskLevel = queryEnum(query?.aiActRiskLevel, SYSTEM_RISK_LEVELS, 'Nível de risco');
    const { skip, take } = this.paging(query);
    return this.prisma.aiSystem.findMany({
      where: {
        organizationId: orgId,
        ...(status ? { status } : {}),
        ...(aiActRiskLevel ? { aiActRiskLevel } : {}),
      },
      include: {
        _count: { select: { risks: true, impactAssessments: true } },
        // titles go into the printable inventory
        impactAssessments: { select: { id: true, title: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    });
  }

  /** Registering a system is open to everyone; editing it is part of the add-on (AiInventoryService). */
  async createSystem(orgId: string, dto: any) {
    const data = systemFields(dto, true) as any;
    return this.prisma.aiSystem.create({ data: { ...data, organizationId: orgId } });
  }

  // ── AI Risks ────────────────────────────────────────────────

  async listRisks(orgId: string, query: any = {}) {
    const status = queryEnum(query?.status, RISK_STATUSES, 'Estado');
    const category = queryEnum(query?.category, RISK_CATEGORIES, 'Categoria');
    const { skip, take } = this.paging(query);
    return this.prisma.aiRisk.findMany({
      where: {
        organizationId: orgId,
        ...(status ? { status } : {}),
        ...(category ? { category } : {}),
      },
      include: { aiSystem: { select: { name: true } } },
      orderBy: [{ riskScore: 'desc' }, { createdAt: 'desc' }],
      skip,
      take,
    });
  }

  private async riskFields(orgId: string, dto: any, creating: boolean) {
    const data: any = {};
    const has = (k: string) => dto?.[k] !== undefined;
    if (creating || has('title')) data.title = required(dto?.title, 'Título', 300);
    if (creating || has('description')) data.description = required(dto?.description, 'Descrição', 4000);
    if (has('aiSystemId')) data.aiSystemId = await this.systemOf(orgId, dto.aiSystemId);
    if (has('category')) data.category = oneOf(dto.category, RISK_CATEGORIES, 'Categoria');
    if (has('likelihood')) data.likelihood = intBetween(dto.likelihood, 1, 5, 'Probabilidade');
    if (has('impact')) data.impact = intBetween(dto.impact, 1, 5, 'Impacto');
    if (has('residualScore')) {
      data.residualScore = dto.residualScore === null || dto.residualScore === '' ? null : intBetween(dto.residualScore, 0, 25, 'Risco residual');
    }
    if (has('status')) {
      data.status = oneOf(dto.status, RISK_STATUSES, 'Estado');
      data.closedAt = data.status === 'CLOSED' ? new Date() : null;
    }
    if (has('mitigationPlan')) data.mitigationPlan = text(dto.mitigationPlan);
    if (has('owner')) data.owner = text(dto.owner, 300);
    if (has('dueDate')) data.dueDate = date(dto.dueDate, 'Data limite');
    if (has('reviewDate')) data.reviewDate = date(dto.reviewDate, 'Data de revisão');
    return data;
  }

  async createRisk(orgId: string, dto: any) {
    const data = await this.riskFields(orgId, dto, true);
    const riskScore = (data.likelihood ?? 3) * (data.impact ?? 3);
    return this.prisma.aiRisk.create({ data: { ...data, riskScore, organizationId: orgId } });
  }

  async updateRisk(orgId: string, id: string, dto: any) {
    const existing = await this.assertOwnership(orgId, 'aiRisk', id);
    const data = await this.riskFields(orgId, dto, false);
    if (data.likelihood !== undefined || data.impact !== undefined) {
      data.riskScore = (data.likelihood ?? existing.likelihood) * (data.impact ?? existing.impact);
    }
    return this.prisma.aiRisk.update({ where: { id }, data });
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

  private async assessmentFields(orgId: string, dto: any, creating: boolean) {
    const data: any = {};
    const has = (k: string) => dto?.[k] !== undefined;
    const optional = <T extends string>(v: unknown, allowed: readonly T[], label: string) =>
      v === null || v === '' ? null : oneOf(v, allowed, label);
    if (creating || has('title')) data.title = required(dto?.title, 'Título', 300);
    if (has('aiSystemId')) data.aiSystemId = await this.systemOf(orgId, dto.aiSystemId);
    if (has('status')) data.status = oneOf(dto.status, ASSESSMENT_STATUSES, 'Estado');
    for (const k of ASSESSMENT_TEXTS) if (has(k)) data[k] = text(dto[k]);
    if (has('aiActClassification')) data.aiActClassification = optional(dto.aiActClassification, ASSESSMENT_LEVELS, 'Classificação');
    if (has('outcome')) data.outcome = optional(dto.outcome, ASSESSMENT_OUTCOMES, 'Resultado');
    if (has('euDeclaration')) data.euDeclaration = boolStrict(dto.euDeclaration, 'Declaração UE');
    if (has('reviewDate')) data.reviewDate = date(dto.reviewDate, 'Data de revisão');
    const ownerId = text(dto?.ownerId, 100);
    if (ownerId) {
      const owner = await this.prisma.user.findFirst({ where: { id: ownerId, organizationId: orgId }, select: { id: true } });
      if (!owner) throw new BadRequestException('Responsável desconhecido.');
      data.ownerId = ownerId;
    }
    return data;
  }

  async createAssessment(orgId: string, dto: any, userId: string) {
    const data = await this.assessmentFields(orgId, dto, true);
    return this.prisma.aiImpactAssessment.create({
      data: { ...data, organizationId: orgId, ownerId: data.ownerId ?? userId },
    });
  }

  async updateAssessment(orgId: string, id: string, dto: any) {
    await this.assertOwnership(orgId, 'aiImpactAssessment', id);
    return this.prisma.aiImpactAssessment.update({ where: { id }, data: await this.assessmentFields(orgId, dto, false) });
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
    // Everything is checked before anything is written, and the changes go in together or not at all.
    const checked = updates.map((u) => {
      if (u === null || typeof u !== 'object' || typeof u.id !== 'string' || !u.id) {
        throw new BadRequestException('Lista de alterações inválida.');
      }
      return { id: u.id, data: editable(u) };
    });
    for (const { id } of checked) await this.assertCurrentControl(orgId, id);
    return this.prisma.$transaction(checked.map(({ id, data }) => this.prisma.ai42001Control.update({ where: { id }, data })));
  }

  /** The control must belong to the organisation and not be a retired item (kept read-only). */
  private async assertCurrentControl(orgId: string, id: string) {
    const rec = await (this.prisma as any).ai42001Control.findFirst({ where: { id, organizationId: orgId } });
    if (!rec) throw new NotFoundException();
    if (rec.retiredAt) throw new BadRequestException('Este item é da lista anterior e fica só para consulta.');
  }

  // ── Helper ───────────────────────────────────────────────────

  private async assertOwnership(orgId: string, model: string, id: string) {
    const rec = await (this.prisma as any)[model].findUnique({ where: { id } });
    if (!rec || rec.organizationId !== orgId) throw new NotFoundException();
    return rec;
  }

  /** The system chosen in the form, or none. */
  private async systemOf(orgId: string, systemId: unknown): Promise<string | null> {
    const id = text(systemId, 100);
    if (!id) return null;
    const system = await this.prisma.aiSystem.findFirst({ where: { id, organizationId: orgId }, select: { id: true } });
    if (!system) throw new BadRequestException('Sistema de IA desconhecido.');
    return id;
  }

  private paging(query: any) {
    return listPaging(query, 20, 500);
  }
}
