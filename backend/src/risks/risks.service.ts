import { emitDomainEvent } from '../common/events/domain-events';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateRiskDto } from './dto/create-risk.dto';
import { UpdateRiskDto } from './dto/update-risk.dto';
import { RiskStatus, RiskLikelihood, RiskImpact, NotificationType } from '../generated/prisma/client';
import { date, intBetween, oneOf, required, text } from '../common/utils/input';

const RISK_LIKELIHOODS = Object.values(RiskLikelihood) as readonly RiskLikelihood[];
const RISK_IMPACTS = Object.values(RiskImpact) as readonly RiskImpact[];
const RISK_STATUSES = Object.values(RiskStatus) as readonly RiskStatus[];
const TREATMENT_TYPES = ['MITIGATE', 'ACCEPT', 'TRANSFER', 'AVOID'] as const;
const TREATMENT_STATUSES = ['PLANNED', 'IN_PROGRESS', 'COMPLETED'] as const;
const RISK_APPETITES = ['ABOVE', 'AT', 'BELOW'] as const;
const RESIDUAL_LEVELS = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'NEGLIGIBLE'] as const;
const MAX_FRAMEWORKS_PER_RISK = 50;
const MAX_PAGE_SIZE = 200;

// ACCEPTED carries who accepted, when and why, so it is only reached through the "accept" action.
// CLOSED means the work is over: it needs a treatment that was recorded and completed.
const ACCEPT_VIA_ACTION = 'O estado «Aceite» só se define com a ação «Aceitar risco», que regista a justificação';
const CLOSE_NEEDS_TREATMENT = 'Para fechar o risco, conclua primeiro o tratamento (estado do tratamento «Concluído»)';

// '' / null mean "not provided" for the optional treatment fields (the forms send empty strings).
const present = (v: unknown) => v !== undefined && v !== null && v !== '';

// Likelihood and impact map 1-5
// Includes aliases for extended enum values that may appear in DTOs or imports
const LIKELIHOOD_VALUES: Record<string, number> = {
  RARE: 1, UNLIKELY: 2, POSSIBLE: 3, LIKELY: 4, ALMOST_CERTAIN: 5,
  VERY_LIKELY: 5, // alias
};
const IMPACT_VALUES: Record<string, number> = {
  NEGLIGIBLE: 1, MINOR: 2, MODERATE: 3, MAJOR: 4, CATASTROPHIC: 5,
  SIGNIFICANT: 4, // alias for MAJOR
  CRITICAL: 5,    // alias for CATASTROPHIC
};

function calcRiskLevel(likelihood: string, impact: string): string {
  const score = (LIKELIHOOD_VALUES[likelihood] ?? 1) * (IMPACT_VALUES[impact] ?? 1);
  if (score >= 20) return 'CRITICAL';
  if (score >= 12) return 'HIGH';
  if (score >= 6) return 'MEDIUM';
  return 'LOW';
}

function getRiskLevel(score: number): string {
  if (score >= 20) return 'CRITICAL';
  if (score >= 12) return 'HIGH';
  if (score >= 6) return 'MEDIUM';
  return 'LOW';
}

@Injectable()
export class RisksService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
  ) {}

  // The DTO classes are whitelisted by the ValidationPipe, but what reaches Prisma is built field by field:
  // organizationId / ownerId / scores / accepted* / closedAt never come from the body, and every reference
  // (project, frameworks) must exist in the caller's organisation.
  private async riskChanges(dto: any, organizationId: string, creating: boolean, existing?: any) {
    const data: any = {};
    if (creating || dto?.title !== undefined) data.title = required(dto?.title, 'Título', 300);
    if (dto?.description !== undefined) data.description = text(dto.description);
    if (dto?.category !== undefined) data.category = text(dto.category, 200);
    if (creating || dto?.likelihood !== undefined) data.likelihood = oneOf(dto?.likelihood, RISK_LIKELIHOODS, 'Probabilidade');
    if (creating || dto?.impact !== undefined) data.impact = oneOf(dto?.impact, RISK_IMPACTS, 'Impacto');
    if (dto?.status !== undefined) {
      const wanted = oneOf(dto.status, RISK_STATUSES, 'Estado');
      // The form sends the current state back with every save: that changes nothing.
      if (creating || wanted !== existing?.status) {
        if (wanted === 'ACCEPTED') throw new BadRequestException(ACCEPT_VIA_ACTION);
        if (wanted === 'CLOSED' && (creating || existing?.treatmentStatus !== 'COMPLETED')) {
          throw new BadRequestException(CLOSE_NEEDS_TREATMENT);
        }
        data.status = wanted;
        if (!creating) {
          data.closedAt = wanted === 'CLOSED' ? new Date() : null;
          // Leaving "accepted" withdraws the acceptance, with the decision it recorded.
          if (existing?.status === 'ACCEPTED') {
            data.acceptedAt = null;
            data.acceptedById = null;
            data.acceptanceRationale = null;
            if (existing.treatmentType === 'ACCEPT') {
              data.treatmentType = null;
              data.treatmentStatus = null;
              data.treatmentCompletedAt = null;
            }
          }
        }
      }
    }
    if (dto?.mitigationPlan !== undefined) data.mitigationPlan = text(dto.mitigationPlan);
    if (dto?.dueDate !== undefined) data.dueDate = date(dto.dueDate, 'Prazo');
    if (dto?.reviewDate !== undefined) data.reviewDate = date(dto.reviewDate, 'Data de revisão');
    if (dto?.acceptancePlan !== undefined) data.acceptancePlan = text(dto.acceptancePlan);
    if (!creating && dto?.residualScore !== undefined && dto.residualScore !== null) {
      data.residualScore = intBetween(dto.residualScore, 0, 25, 'Score residual');
    }
    if (dto?.projectId !== undefined) {
      const projectId = text(dto.projectId, 100);
      if (projectId) {
        const project = await this.prisma.project.findFirst({ where: { id: projectId, organizationId }, select: { id: true } });
        if (!project) throw new BadRequestException('Projeto inválido');
      }
      data.projectId = projectId;
    }
    return data;
  }

  private async frameworkIdsOf(raw: unknown): Promise<string[] | undefined> {
    if (raw === undefined || raw === null) return undefined;
    if (!Array.isArray(raw)) throw new BadRequestException('Frameworks deve ser uma lista');
    if (raw.length > MAX_FRAMEWORKS_PER_RISK) throw new BadRequestException(`No máximo ${MAX_FRAMEWORKS_PER_RISK} frameworks`);
    const ids = [...new Set(raw.map(x => required(x, 'Framework', 100)))];
    if (ids.length) {
      const count = await this.prisma.framework.count({ where: { id: { in: ids } } });
      if (count !== ids.length) throw new BadRequestException('Framework inválida');
    }
    return ids;
  }

  async create(dto: CreateRiskDto, organizationId: string, ownerId: string) {
    const riskData = await this.riskChanges(dto, organizationId, true);
    const frameworkIds = await this.frameworkIdsOf(dto.frameworkIds);
    const inherentScore =
      (LIKELIHOOD_VALUES[riskData.likelihood] ?? 1) * (IMPACT_VALUES[riskData.impact] ?? 1);
    const riskLevel = calcRiskLevel(riskData.likelihood, riskData.impact);

    const risk = await this.prisma.risk.create({
      data: {
        ...riskData,
        organizationId,
        ownerId,
        inherentScore,
        ...(frameworkIds && frameworkIds.length > 0 && {
          frameworks: {
            create: frameworkIds.map(frameworkId => ({ frameworkId })),
          },
        }),
      },
      include: {
        owner: { select: { id: true, firstName: true, lastName: true } },
        frameworks: { include: { framework: true } },
      },
    });

    const summary = { id: risk.id, title: risk.title, category: risk.category, status: risk.status, inherentScore, riskLevel };
    emitDomainEvent(organizationId, 'risk.created', summary);
    if (inherentScore >= 12) emitDomainEvent(organizationId, 'risk.high', summary);

    // Alert owner when risk is HIGH or CRITICAL
    if (inherentScore >= 12) {
      const level = inherentScore >= 20 ? 'CRÍTICO' : 'ALTO';
      await this.notifications.create({
        organizationId,
        userId: ownerId,
        type: NotificationType.RISK_HIGH,
        title: `Risco ${level} registado`,
        message: `O risco "${risk.title}" foi classificado como ${level} (score ${inherentScore}). Defina um plano de mitigação.`,
        entityType: 'Risk',
        entityId: risk.id,
        sendEmail: inherentScore >= 20,
      });
    }

    return { ...risk, riskLevel };
  }

  async findAll(
    organizationId: string,
    projectId?: string,
    status?: unknown,
    pageRaw: unknown = 1,
    limitRaw: unknown = 50,
    searchRaw?: unknown,
  ) {
    // Simple strings, real states and a bounded page: anything else is a 400, never a database error.
    const wantedStatus = present(status) ? oneOf(status, RISK_STATUSES, 'Estado') : undefined;
    const wantedProject = present(projectId) && typeof projectId === 'string' ? text(projectId, 100) : undefined;
    if (present(projectId) && typeof projectId !== 'string') throw new BadRequestException('Projeto inválido');
    if (present(searchRaw) && typeof searchRaw !== 'string') throw new BadRequestException('Pesquisa inválida');
    const search = present(searchRaw) ? text(searchRaw, 200) : undefined;
    const page = intBetween(present(pageRaw) ? pageRaw : 1, 1, 100_000, 'Página');
    const limit = intBetween(present(limitRaw) ? limitRaw : 50, 1, MAX_PAGE_SIZE, 'Limite');
    const skip = (page - 1) * limit;
    const where: any = {
      organizationId,
      ...(wantedProject && { projectId: wantedProject }),
      ...(wantedStatus && { status: wantedStatus }),
      ...(search && {
        title: { contains: search, mode: 'insensitive' },
      }),
    };

    const [data, total] = await Promise.all([
      this.prisma.risk.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ inherentScore: 'desc' }, { createdAt: 'desc' }],
        include: {
          owner: { select: { id: true, firstName: true, lastName: true } },
          project: { select: { id: true, name: true } },
          frameworks: { include: { framework: true } },
          _count: { select: { evidences: true } },
        },
      }),
      this.prisma.risk.count({ where }),
    ]);

    // Enrich with risk level
    const enriched = data.map(r => ({
      ...r,
      riskLevel: getRiskLevel(r.inherentScore),
      residualLevel: r.residualScore ? getRiskLevel(r.residualScore) : null,
    }));

    return { data: enriched, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: string, organizationId: string) {
    const risk = await this.prisma.risk.findFirst({
      where: { id, organizationId },
      include: {
        owner: { select: { id: true, firstName: true, lastName: true } },
        project: { select: { id: true, name: true } },
        evidences: { select: { id: true, title: true, status: true } },
        frameworks: { include: { framework: true } },
      },
    });
    if (!risk) throw new NotFoundException('Risk not found');
    return { ...risk, riskLevel: getRiskLevel(risk.inherentScore) };
  }

  async update(id: string, organizationId: string, dto: UpdateRiskDto, userId?: string) {
    const existing = await this.findOne(id, organizationId);

    // Take snapshot before updating (for history chart)
    await (this.prisma as any).riskSnapshot.create({
      data: {
        riskId:         id,
        inherentScore:  existing.inherentScore,
        residualScore:  existing.residualScore,
        status:         existing.status,
        likelihood:     existing.likelihood,
        impact:         existing.impact,
        capturedById:   userId,
      },
    }).catch(() => {}); // non-blocking

    const updateData: any = await this.riskChanges(dto, organizationId, false, existing);
    const frameworkIds = await this.frameworkIdsOf(dto.frameworkIds);
    const effectiveLikelihood = updateData.likelihood ?? existing.likelihood;
    const effectiveImpact = updateData.impact ?? existing.impact;

    if (updateData.likelihood || updateData.impact) {
      const l = LIKELIHOOD_VALUES[effectiveLikelihood] ?? 1;
      const i = IMPACT_VALUES[effectiveImpact] ?? 1;
      updateData.inherentScore = l * i;
    }

    // Sync RiskFramework join rows when frameworkIds is provided (delete-all-then-recreate;
    // join table is small so a full diff isn't necessary)
    if (frameworkIds !== undefined) {
      updateData.frameworks = {
        deleteMany: {},
        create: frameworkIds.map(frameworkId => ({ frameworkId })),
      };
    }

    const updatedRisk = await this.prisma.risk.update({
      where: { id },
      data: updateData,
      include: {
        owner: { select: { id: true, firstName: true, lastName: true } },
        frameworks: { include: { framework: true } },
      },
    });

    const riskLevel = calcRiskLevel(effectiveLikelihood, effectiveImpact);
    // Only when it becomes high, not on every later edit.
    if (updatedRisk.inherentScore >= 12 && existing.inherentScore < 12) {
      emitDomainEvent(organizationId, 'risk.high', {
        id, title: updatedRisk.title, category: updatedRisk.category, status: updatedRisk.status,
        inherentScore: updatedRisk.inherentScore, riskLevel,
      });
    }

    return { ...updatedRisk, riskLevel };
  }

  async getHistory(id: string, organizationId: string) {
    await this.findOne(id, organizationId);
    return (this.prisma as any).riskSnapshot.findMany({
      where: { riskId: id },
      orderBy: { capturedAt: 'asc' },
      select: { inherentScore: true, residualScore: true, status: true, capturedAt: true },
    });
  }

  async updateTreatmentPlan(id: string, organizationId: string, dto: any) {
    await this.findOne(id, organizationId);

    // Only the keys below are read; anything else in the body is ignored.
    const treatmentType = present(dto?.treatmentType) ? oneOf(dto.treatmentType, TREATMENT_TYPES, 'Tipo de tratamento') : undefined;
    const treatmentStatus = present(dto?.treatmentStatus) ? oneOf(dto.treatmentStatus, TREATMENT_STATUSES, 'Estado do tratamento') : undefined;
    // '' clears these two; a missing key leaves them as they are.
    const riskAppetite = dto?.riskAppetite === ''
      ? null
      : present(dto?.riskAppetite) ? oneOf(dto.riskAppetite, RISK_APPETITES, 'Apetite de risco') : undefined;
    const treatmentOwnerName = dto?.treatmentOwnerName !== undefined ? text(dto.treatmentOwnerName, 200) : undefined;
    const targetResidualLevel = dto?.targetResidualLevel === ''
      ? null
      : present(dto?.targetResidualLevel) ? oneOf(dto.targetResidualLevel, RESIDUAL_LEVELS, 'Nível residual esperado') : undefined;
    const treatmentPlan = dto?.treatmentPlan !== undefined ? text(dto.treatmentPlan) : undefined;
    const treatmentDueDate = present(dto?.treatmentDueDate) ? date(dto.treatmentDueDate, 'Prazo de tratamento') ?? undefined : undefined;
    const residualScore = present(dto?.residualScore) && Number(dto.residualScore) !== 0
      ? intBetween(dto.residualScore, 1, 25, 'Score residual')
      : undefined;
    const treatmentOwnerId = present(dto?.treatmentOwnerId) ? String(dto.treatmentOwnerId) : undefined;
    if (treatmentOwnerId) {
      const owner = await this.prisma.user.findFirst({ where: { id: treatmentOwnerId, organizationId }, select: { id: true } });
      if (!owner) throw new BadRequestException('Responsável inválido');
    }

    const treated = await this.prisma.risk.update({
      where: { id },
      data: {
        treatmentType,
        treatmentPlan,
        treatmentStatus,
        treatmentOwnerId,
        treatmentOwnerName,
        treatmentDueDate,
        targetResidualLevel,
        treatmentCompletedAt: treatmentStatus === 'COMPLETED' ? new Date() : undefined,
        residualScore,
        riskAppetite,
      },
      include: { owner: { select: { id: true, firstName: true, lastName: true } } },
    });
    emitDomainEvent(organizationId, 'risk.treatment_updated', {
      id, title: treated?.title, treatmentType: treated?.treatmentType, treatmentStatus: treated?.treatmentStatus,
      residualScore: treated?.residualScore,
    });
    return treated;
  }

  async acceptRisk(id: string, organizationId: string, userId: string, dto: any) {
    const existing = await this.findOne(id, organizationId);
    // Accepting a risk is a decision that has to be justified.
    const rationale = required(dto?.rationale, 'Motivo da aceitação', 5000);
    if (existing.status === 'CLOSED') throw new BadRequestException('Reabra o risco antes de o aceitar');
    const accepted = await this.prisma.risk.update({
      where: { id },
      data: {
        treatmentType:        'ACCEPT',
        acceptedAt:           new Date(),
        acceptedById:         userId,
        acceptanceRationale:  rationale,
        treatmentStatus:      'COMPLETED',
        status:               'ACCEPTED' as any,
        closedAt:             null,
      },
    });
    emitDomainEvent(organizationId, 'risk.treatment_updated', {
      id, title: accepted?.title, treatmentType: accepted?.treatmentType, treatmentStatus: accepted?.treatmentStatus,
      residualScore: accepted?.residualScore,
    });
    return accepted;
  }

  async getHeatmapData(organizationId: string) {
    const risks = await this.prisma.risk.findMany({
      where: { organizationId, status: { not: 'CLOSED' } },
      select: {
        id: true, title: true, likelihood: true, impact: true,
        inherentScore: true, residualScore: true, status: true, category: true,
      },
    });

    // Build 5x5 heatmap matrix
    const matrix: Record<string, Record<string, number>> = {};
    for (let l = 1; l <= 5; l++) {
      matrix[l] = {};
      for (let i = 1; i <= 5; i++) matrix[l][i] = 0;
    }

    risks.forEach(r => {
      const l = LIKELIHOOD_VALUES[r.likelihood];
      const i = IMPACT_VALUES[r.impact];
      matrix[l][i]++;
    });

    return {
      risks: risks.map(r => ({
        ...r,
        riskLevel: getRiskLevel(r.inherentScore),
        x: IMPACT_VALUES[r.impact],
        y: LIKELIHOOD_VALUES[r.likelihood],
      })),
      matrix,
      summary: {
        critical: risks.filter(r => r.inherentScore >= 20).length,
        high: risks.filter(r => r.inherentScore >= 12 && r.inherentScore < 20).length,
        medium: risks.filter(r => r.inherentScore >= 6 && r.inherentScore < 12).length,
        low: risks.filter(r => r.inherentScore < 6).length,
      },
    };
  }
}
