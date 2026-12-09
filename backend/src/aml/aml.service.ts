import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { AML_RESULT_OF_STATUS, IdentityVerificationService } from '../identity-verification/identity-verification.service';
import { boolStrict, date, intBetween, oneOf, required, text, webUrl } from '../common/utils/input';
import { queryEnum } from '../common/utils/query';
import { createWithReference } from '../common/utils/reference';

const SUBJECT_TYPES = ['INDIVIDUAL', 'ENTITY', 'BUSINESS'] as const;
const CASE_TYPES = ['KYC', 'SAR', 'SANCTIONS', 'TRANSACTION', 'PEP'] as const;
const RISK_LEVELS = ['LOW', 'MEDIUM', 'HIGH', 'VERY_HIGH'] as const;
const CASE_STATUSES = ['OPEN', 'UNDER_REVIEW', 'ESCALATED', 'CLOSED', 'REPORTED'] as const;
const SCREENING_TYPES = ['KYC', 'SANCTIONS', 'PEP', 'ADVERSE_MEDIA'] as const;
// what the AML screening list can show (see SCREENING_RESULT in the AML page)
const SCREENING_RESULTS = ['CLEAR', 'HIT', 'POTENTIAL_MATCH', 'FALSE_POSITIVE', 'PENDING'] as const;
const POLICY_CATEGORIES = ['AML', 'KYC', 'SANCTIONS', 'BRIBERY', 'FRAUD'] as const;
const POLICY_STATUSES = ['DRAFT', 'ACTIVE', 'UNDER_REVIEW', 'ARCHIVED'] as const;
const ENTITY_TYPES = ['CUSTOMER', 'SUPPLIER', 'PARTNER', 'EMPLOYEE', 'COUNTERPARTY'] as const;
const ASSESSMENT_STATUSES = ['ACTIVE', 'DRAFT', 'ARCHIVED'] as const;
const TRAINING_TYPES = ['AML_BASIC', 'AML_ADVANCED', 'KYC_DDC', 'SANCTIONS', 'FRAUD_PREVENTION', 'PEP'] as const;
const TRAINING_STATUSES = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'EXPIRED'] as const;
const REG_CATEGORIES = ['GUIDANCE', 'DIRECTIVE', 'REGULATION', 'CONSULTATION', 'ENFORCEMENT'] as const;
const REG_STATUSES = ['NEW', 'REVIEWED', 'ACTION_REQUIRED', 'CLOSED'] as const;
const AUDIT_CATEGORIES = ['GOVERNANCE', 'POLICIES', 'KYC_DDC', 'TRAINING', 'REPORTING', 'SYSTEMS', 'SANCTIONS', 'RECORDS'] as const;
const AUDIT_STATUSES = ['PENDING', 'COMPLIANT', 'PARTIAL', 'NON_COMPLIANT', 'NOT_APPLICABLE'] as const;

@Injectable()
export class AmlService {
  constructor(
    private prisma: PrismaService,
    private identityVerification: IdentityVerificationService,
  ) {}

  async getDashboard(orgId: string) {
    const db = this.prisma as any;

    const [
      totalCases, openCases, highRiskCases, reportedToFiu, recentCases, screeningStats,
      highRiskEntities, pendingTraining, newRegulatoryUpdates, nonCompliantAuditItems,
    ] = await Promise.all([
      db.amlCase.count({ where: { organizationId: orgId } }),
      // open = still being worked: a case under review or escalated is as open as a new one
      db.amlCase.count({ where: { organizationId: orgId, status: { in: ['OPEN', 'UNDER_REVIEW', 'ESCALATED'] } } }),
      // the same two levels that the risk assessments count as high
      db.amlCase.count({ where: { organizationId: orgId, riskLevel: { in: ['HIGH', 'VERY_HIGH'] } } }),
      db.amlCase.count({ where: { organizationId: orgId, reportedToFIU: true } }),
      db.amlCase.findMany({
        where: { organizationId: orgId },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
      db.amlScreening.groupBy({
        by: ['result'],
        where: { organizationId: orgId },
        _count: { result: true },
      }),
      db.amlRiskAssessment.count({ where: { organizationId: orgId, overallRisk: { in: ['HIGH', 'VERY_HIGH'] } } }),
      db.amlTrainingRecord.count({ where: { organizationId: orgId, status: 'PENDING' } }),
      db.amlRegulatoryUpdate.count({ where: { organizationId: orgId, status: 'NEW' } }),
      db.amlAuditItem.count({ where: { organizationId: orgId, status: { in: ['NON_COMPLIANT', 'PARTIAL'] } } }),
    ]);

    return {
      totalCases,
      openCases,
      highRiskCases,
      reportedToFiu,
      recentCases,
      screeningStats,
      highRiskEntities,
      pendingTraining,
      newRegulatoryUpdates,
      nonCompliantAuditItems,
    };
  }

  async listCases(
    orgId: string,
    status?: string,
    caseType?: string,
    riskLevel?: string,
  ) {
    const where: any = { organizationId: orgId };
    const wanted = {
      status: queryEnum(status, CASE_STATUSES, 'Estado'),
      caseType: queryEnum(caseType, CASE_TYPES, 'Tipo de caso'),
      riskLevel: queryEnum(riskLevel, RISK_LEVELS, 'Nível de risco'),
    };
    for (const [k, v] of Object.entries(wanted)) if (v) where[k] = v;

    return (this.prisma as any).amlCase.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });
  }

  // Only the fields below can be set from a request; organizationId, ids, caseId and the
  // server-managed timestamps (closedAt, reportedAt, screenedAt…) in the body are ignored.
  private async userInOrg(orgId: string, userId: unknown, label: string): Promise<string | null> {
    const id = text(userId, 100);
    if (!id) return null;
    const user = await (this.prisma as any).user.findFirst({ where: { id, organizationId: orgId }, select: { id: true } });
    if (!user) throw new BadRequestException(`${label} não pertence a esta organização`);
    return id;
  }

  private async caseChanges(orgId: string, dto: any, creating: boolean) {
    const data: any = {};
    if (creating || dto?.subjectName !== undefined) data.subjectName = required(dto?.subjectName, 'Nome do sujeito', 300);
    if (dto?.subjectType !== undefined) data.subjectType = oneOf(dto.subjectType, SUBJECT_TYPES, 'Tipo de sujeito');
    if (dto?.caseType !== undefined) data.caseType = oneOf(dto.caseType, CASE_TYPES, 'Tipo de caso');
    if (dto?.riskLevel !== undefined) data.riskLevel = oneOf(dto.riskLevel, RISK_LEVELS, 'Nível de risco');
    if (dto?.status !== undefined) data.status = oneOf(dto.status, CASE_STATUSES, 'Estado');
    if (dto?.description !== undefined) data.description = text(dto.description);
    if (dto?.findings !== undefined) data.findings = text(dto.findings);
    if (dto?.resolution !== undefined) data.resolution = text(dto.resolution);
    if (dto?.referenceNumber !== undefined) data.referenceNumber = text(dto.referenceNumber, 200);
    if (dto?.reportedToFIU !== undefined) data.reportedToFIU = boolStrict(dto.reportedToFIU, 'Reportado à UIF');
    if (dto?.assigneeId !== undefined) data.assigneeId = await this.userInOrg(orgId, dto.assigneeId, 'Responsável');
    return data;
  }

  async createCase(orgId: string, dto: any) {
    const data = await this.caseChanges(orgId, dto, true);
    if (data.status === 'CLOSED') data.closedAt = new Date();
    if (data.reportedToFIU === true) data.reportedAt = new Date();

    return createWithReference<any>(
      'AML',
      async (ref) => !!(await (this.prisma as any).amlCase.findFirst({ where: { organizationId: orgId, caseId: ref }, select: { id: true } })),
      (caseId) => (this.prisma as any).amlCase.create({
        data: { ...data, caseId, organizationId: orgId },
      }),
    );
  }

  async updateCase(id: string, orgId: string, dto: any) {
    const existing = await (this.prisma as any).amlCase.findFirst({
      where: { id, organizationId: orgId },
    });

    if (!existing) {
      throw new NotFoundException(`AML case ${id} not found for this organization`);
    }

    const updateData = await this.caseChanges(orgId, dto, false);

    // The screen sends the status and the FIU flag on every save: the dates are of the moment they were entered,
    // and a case that is reopened, or no longer marked as reported, does not keep them.
    if (updateData.status === 'CLOSED') {
      if (existing.status !== 'CLOSED' || !existing.closedAt) updateData.closedAt = new Date();
    } else if (updateData.status && existing.closedAt) {
      updateData.closedAt = null;
    }

    if (updateData.reportedToFIU === true) {
      if (!existing.reportedToFIU || !existing.reportedAt) updateData.reportedAt = new Date();
    } else if (updateData.reportedToFIU === false && existing.reportedAt) {
      updateData.reportedAt = null;
    }

    return (this.prisma as any).amlCase.update({
      where: { id },
      data: updateData,
    });
  }

  async listScreenings(orgId: string, screeningType?: string) {
    const where: any = { organizationId: orgId };
    const wanted = queryEnum(screeningType, SCREENING_TYPES, 'Tipo de screening');
    if (wanted) where.screeningType = wanted;

    return (this.prisma as any).amlScreening.findMany({
      where,
      orderBy: { screenedAt: 'desc' },
    });
  }

  /**
   * A screening is recorded by hand (the person states the result) or, with `automated`, run through the
   * identity-verification module (needs the `identity_verification` add-on). Only the fields below are accepted:
   * the body used to be spread into the database call, so any extra field (e.g. the country sent by the automated
   * form) made it fail AFTER a paid check had been created.
   *
   *  - company / entity            → KYB (registry, beneficial owners, AML)
   *  - person, type KYC            → document + selfie verification
   *  - person, SANCTIONS/PEP/MEDIA → sanctions / PEP screening
   *
   * The screening then follows the verification: when the provider (or a person) decides it, the result shown in the
   * AML list is updated.
   */
  async createScreening(orgId: string, dto: any, screenedBy: string) {
    const db = this.prisma as any;
    const subjectName = required(dto?.subjectName, 'Nome', 200);
    const subjectType = oneOf(dto?.subjectType ?? 'INDIVIDUAL', SUBJECT_TYPES, 'Tipo');
    const screeningType = oneOf(dto?.screeningType ?? 'KYC', SCREENING_TYPES, 'Tipo de screening');
    const notes = text(dto?.notes, 1500);

    let caseId: string | null = null;
    if (dto?.caseId) {
      const c = await db.amlCase.findFirst({ where: { id: String(dto.caseId), organizationId: orgId }, select: { id: true } });
      if (!c) throw new BadRequestException('Caso inválido');
      caseId = c.id;
    }

    // 'false' typed as text is not an automated check
    const automated = dto?.automated === undefined || dto?.automated === null ? false : boolStrict(dto.automated, 'Verificação automática');
    if (!automated) {
      return db.amlScreening.create({
        data: {
          organizationId: orgId, screenedBy, screenedAt: new Date(), subjectName, subjectType, screeningType, notes, caseId,
          result: oneOf(dto?.result ?? 'CLEAR', SCREENING_RESULTS, 'Resultado'),
        },
      });
    }

    const country = String(dto?.country ?? '').trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(country)) throw new BadRequestException('Indique o país (2 letras, ex.: PT).');

    let verification: any;
    if (subjectType !== 'INDIVIDUAL') {
      verification = await this.identityVerification.verifyBusiness(orgId, screenedBy, {
        legalName: subjectName, country, vatNumber: text(dto?.vatNumber, 40) ?? undefined, purpose: 'AML',
      });
    } else if (screeningType === 'KYC') {
      verification = await this.identityVerification.verifyIndividual(orgId, screenedBy, {
        fullName: subjectName, country, documentNumber: text(dto?.documentNumber, 60) ?? undefined, purpose: 'AML',
      });
    } else {
      const dob = date(dto?.dateOfBirth, 'Data de nascimento');
      verification = await this.identityVerification.screenSanctions(orgId, screenedBy, {
        name: subjectName, country, dateOfBirth: dob ? dob.toISOString().slice(0, 10) : undefined, purpose: 'AML',
      });
    }

    const screening = await db.amlScreening.create({
      data: {
        organizationId: orgId, screenedBy, screenedAt: new Date(), subjectName, subjectType, screeningType, caseId,
        result: AML_RESULT_OF_STATUS[verification.status as keyof typeof AML_RESULT_OF_STATUS] ?? 'PENDING',
        notes: [notes, `Verificação ${verification.automated ? 'automática' : 'manual'} (${verification.provider}), ref: ${verification.providerRefId ?? verification.id}`]
          .filter(Boolean).join('\n'),
      },
    });
    await this.identityVerification.linkAmlScreening(orgId, verification.id, screening.id);
    return {
      ...screening,
      verification: { id: verification.id, status: verification.status, provider: verification.provider, automated: verification.automated, actionUrl: verification.actionUrl ?? null },
    };
  }

  async listPolicies(orgId: string) {
    return (this.prisma as any).amlPolicy.findMany({
      where: { organizationId: orgId },
      orderBy: [{ category: 'asc' }, { title: 'asc' }],
    });
  }

  private async policyChanges(orgId: string, dto: any, creating: boolean) {
    const data: any = {};
    if (creating || dto?.title !== undefined) data.title = required(dto?.title, 'Título', 300);
    if (dto?.category !== undefined) data.category = oneOf(dto.category, POLICY_CATEGORIES, 'Categoria');
    if (dto?.content !== undefined) data.content = text(dto.content, 100000);
    if (dto?.version !== undefined) data.version = text(dto.version, 50) ?? '1.0';
    if (dto?.status !== undefined) data.status = oneOf(dto.status, POLICY_STATUSES, 'Estado');
    if (dto?.effectiveDate !== undefined) data.effectiveDate = date(dto.effectiveDate, 'Data de entrada em vigor');
    if (dto?.reviewDate !== undefined) data.reviewDate = date(dto.reviewDate, 'Data de revisão');
    if (dto?.ownerId !== undefined) data.ownerId = await this.userInOrg(orgId, dto.ownerId, 'Responsável');
    return data;
  }

  async createPolicy(orgId: string, dto: any) {
    return (this.prisma as any).amlPolicy.create({
      data: {
        ...(await this.policyChanges(orgId, dto, true)),
        organizationId: orgId,
      },
    });
  }

  async updatePolicy(id: string, orgId: string, dto: any) {
    const existing = await (this.prisma as any).amlPolicy.findFirst({
      where: { id, organizationId: orgId },
    });

    if (!existing) {
      throw new NotFoundException(`AML policy ${id} not found for this organization`);
    }

    return (this.prisma as any).amlPolicy.update({
      where: { id },
      data: await this.policyChanges(orgId, dto, false),
    });
  }

  // ── Risk Assessments ──────────────────────────────────────────

  async listRiskAssessments(orgId: string, entityType?: string) {
    const where: any = { organizationId: orgId };
    const wanted = queryEnum(entityType, ENTITY_TYPES, 'Tipo de entidade');
    if (wanted) where.entityType = wanted;
    return (this.prisma as any).amlRiskAssessment.findMany({
      where,
      orderBy: { assessedAt: 'desc' },
    });
  }

  private riskChanges(dto: any, creating: boolean) {
    const data: any = {};
    if (creating || dto?.entityName !== undefined) data.entityName = required(dto?.entityName, 'Nome da entidade', 300);
    if (dto?.entityType !== undefined) data.entityType = oneOf(dto.entityType, ENTITY_TYPES, 'Tipo de entidade');
    if (dto?.overallRisk !== undefined) data.overallRisk = oneOf(dto.overallRisk, RISK_LEVELS, 'Risco global');
    if (dto?.score !== undefined) data.score = intBetween(dto.score, 0, 100, 'Score');
    if (dto?.factors !== undefined) data.factors = text(dto.factors);
    if (dto?.notes !== undefined) data.notes = text(dto.notes);
    if (dto?.status !== undefined) data.status = oneOf(dto.status, ASSESSMENT_STATUSES, 'Estado');
    if (dto?.nextReviewAt !== undefined) data.nextReviewAt = date(dto.nextReviewAt, 'Próxima revisão');
    return data;
  }

  async createRiskAssessment(orgId: string, dto: any) {
    return (this.prisma as any).amlRiskAssessment.create({
      data: { ...this.riskChanges(dto, true), organizationId: orgId },
    });
  }

  async updateRiskAssessment(id: string, orgId: string, dto: any) {
    const existing = await (this.prisma as any).amlRiskAssessment.findFirst({ where: { id, organizationId: orgId } });
    if (!existing) throw new NotFoundException(`Risk assessment ${id} not found`);
    return (this.prisma as any).amlRiskAssessment.update({ where: { id }, data: this.riskChanges(dto, false) });
  }

  // ── Training Records ──────────────────────────────────────────

  async listTraining(orgId: string, status?: string) {
    const where: any = { organizationId: orgId };
    const wanted = queryEnum(status, TRAINING_STATUSES, 'Estado');
    if (wanted) where.status = wanted;
    return (this.prisma as any).amlTrainingRecord.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });
  }

  private trainingChanges(dto: any, creating: boolean) {
    const data: any = {};
    if (creating || dto?.employeeName !== undefined) data.employeeName = required(dto?.employeeName, 'Colaborador', 300);
    if (creating || dto?.trainingTitle !== undefined) data.trainingTitle = required(dto?.trainingTitle, 'Título da formação', 300);
    if (dto?.trainingType !== undefined) data.trainingType = oneOf(dto.trainingType, TRAINING_TYPES, 'Tipo de formação');
    if (dto?.status !== undefined) data.status = oneOf(dto.status, TRAINING_STATUSES, 'Estado');
    if (dto?.completedAt !== undefined) data.completedAt = date(dto.completedAt, 'Data de conclusão');
    if (dto?.expiresAt !== undefined) data.expiresAt = date(dto.expiresAt, 'Data de expiração');
    if (dto?.notes !== undefined) data.notes = text(dto.notes);
    return data;
  }

  async createTraining(orgId: string, dto: any) {
    return (this.prisma as any).amlTrainingRecord.create({
      data: { ...this.trainingChanges(dto, true), organizationId: orgId },
    });
  }

  async updateTraining(id: string, orgId: string, dto: any) {
    const existing = await (this.prisma as any).amlTrainingRecord.findFirst({ where: { id, organizationId: orgId } });
    if (!existing) throw new NotFoundException(`Training record ${id} not found`);
    return (this.prisma as any).amlTrainingRecord.update({ where: { id }, data: this.trainingChanges(dto, false) });
  }

  // ── Regulatory Updates ────────────────────────────────────────

  async listRegulatoryUpdates(orgId: string, status?: string) {
    const where: any = { organizationId: orgId };
    const wanted = queryEnum(status, REG_STATUSES, 'Estado');
    if (wanted) where.status = wanted;
    return (this.prisma as any).amlRegulatoryUpdate.findMany({
      where,
      orderBy: { publishedAt: 'desc' },
    });
  }

  private regulatoryChanges(dto: any, creating: boolean) {
    const data: any = {};
    if (creating || dto?.title !== undefined) data.title = required(dto?.title, 'Título', 500);
    if (dto?.source !== undefined) data.source = text(dto.source, 100) ?? 'FATF';
    if (dto?.summary !== undefined) data.summary = text(dto.summary);
    if (dto?.url !== undefined) data.url = webUrl(dto.url, 'URL');
    if (creating || dto?.publishedAt !== undefined) {
      const published = date(dto?.publishedAt, 'Data de publicação');
      if (!published) throw new BadRequestException('Data de publicação é obrigatória');
      data.publishedAt = published;
    }
    if (dto?.impactLevel !== undefined) data.impactLevel = oneOf(dto.impactLevel, RISK_LEVELS, 'Impacto');
    if (dto?.category !== undefined) data.category = oneOf(dto.category, REG_CATEGORIES, 'Categoria');
    if (dto?.status !== undefined) data.status = oneOf(dto.status, REG_STATUSES, 'Estado');
    if (dto?.actionNotes !== undefined) data.actionNotes = text(dto.actionNotes);
    return data;
  }

  async createRegulatoryUpdate(orgId: string, dto: any) {
    return (this.prisma as any).amlRegulatoryUpdate.create({
      data: { ...this.regulatoryChanges(dto, true), organizationId: orgId },
    });
  }

  async updateRegulatoryUpdate(id: string, orgId: string, dto: any) {
    const existing = await (this.prisma as any).amlRegulatoryUpdate.findFirst({ where: { id, organizationId: orgId } });
    if (!existing) throw new NotFoundException(`Regulatory update ${id} not found`);
    return (this.prisma as any).amlRegulatoryUpdate.update({ where: { id }, data: this.regulatoryChanges(dto, false) });
  }

  // ── Audit Items ───────────────────────────────────────────────

  async listAuditItems(orgId: string, category?: string) {
    const where: any = { organizationId: orgId };
    const wanted = queryEnum(category, AUDIT_CATEGORIES, 'Categoria');
    if (wanted) where.category = wanted;
    return (this.prisma as any).amlAuditItem.findMany({
      where,
      orderBy: [{ category: 'asc' }, { createdAt: 'desc' }],
    });
  }

  private auditChanges(dto: any, creating: boolean) {
    const data: any = {};
    if (creating || dto?.requirement !== undefined) data.requirement = required(dto?.requirement, 'Requisito', 1000);
    if (dto?.category !== undefined) data.category = oneOf(dto.category, AUDIT_CATEGORIES, 'Categoria');
    if (dto?.reference !== undefined) data.reference = text(dto.reference, 500);
    if (dto?.status !== undefined) data.status = oneOf(dto.status, AUDIT_STATUSES, 'Estado');
    if (dto?.evidence !== undefined) data.evidence = text(dto.evidence, 2000);
    if (dto?.notes !== undefined) data.notes = text(dto.notes);
    if (dto?.dueDate !== undefined) data.dueDate = date(dto.dueDate, 'Data limite');
    return data;
  }

  async createAuditItem(orgId: string, dto: any) {
    return (this.prisma as any).amlAuditItem.create({
      data: { ...this.auditChanges(dto, true), organizationId: orgId },
    });
  }

  async updateAuditItem(id: string, orgId: string, dto: any) {
    const existing = await (this.prisma as any).amlAuditItem.findFirst({ where: { id, organizationId: orgId } });
    if (!existing) throw new NotFoundException(`Audit item ${id} not found`);
    return (this.prisma as any).amlAuditItem.update({ where: { id }, data: this.auditChanges(dto, false) });
  }
}
