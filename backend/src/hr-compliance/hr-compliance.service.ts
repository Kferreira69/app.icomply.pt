import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { boolStrict, date, intBetween, num, oneOf, required, text, webUrl } from '../common/utils/input';
import { queryEnum, queryString } from '../common/utils/query';
import { listPaging } from '../common/utils/list-paging';

const SHST_SEVERITIES = ['NEAR_MISS', 'MINOR', 'MODERATE', 'SERIOUS', 'FATAL'] as const;
const SHST_STATUSES = ['REPORTED', 'INVESTIGATING', 'CORRECTIVE_ACTION', 'CLOSED'] as const;
const CONTRACT_TYPES = ['PERMANENT', 'FIXED_TERM', 'TEMPORARY', 'INTERNSHIP', 'SERVICE_AGREEMENT', 'PART_TIME', 'REMOTE'] as const;
const CONTRACT_STATUSES = ['DRAFT', 'ACTIVE', 'EXPIRED', 'TERMINATED', 'SUSPENDED'] as const;
const REMOTE_TYPES = ['FULL_REMOTE', 'HYBRID', 'OCCASIONAL'] as const;
const TRAINING_STATUSES = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'EXPIRED'] as const;

const MAX_MONEY = 9_999_999_999.99; // Decimal(12,2)

function addMonths(from: Date, months: number): Date {
  const d = new Date(from);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  // 31 Jan + 1 month is the last day of February, not early March
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return d;
}

@Injectable()
export class HrComplianceService {
  constructor(private prisma: PrismaService) {}

  // ── Dashboard ────────────────────────────────────────────────

  async getDashboard(orgId: string) {
    const [
      salaryBands,
      shstIncidents,
      contracts,
      remoteWorkers,
      trainings,
      enrollments,
      completedRecords,
    ] = await Promise.all([
      this.prisma.hrSalaryBand.count({ where: { organizationId: orgId, isActive: true } }),
      this.prisma.hrShstIncident.groupBy({
        by: ['status'],
        where: { organizationId: orgId },
        _count: { id: true },
      }),
      this.prisma.hrContract.groupBy({
        by: ['status'],
        where: { organizationId: orgId },
        _count: { id: true },
      }),
      this.prisma.hrRemoteWorker.count({ where: { organizationId: orgId } }),
      this.prisma.hrTraining.count({ where: { organizationId: orgId } }),
      this.prisma.hrTrainingEnrollment.count({
        where: { training: { organizationId: orgId }, status: 'COMPLETED' },
      }),
      // Individual records only: a course's completions are already counted by its enrolments.
      this.prisma.hrTraining.count({ where: { organizationId: orgId, status: 'COMPLETED', employeeName: { not: null } } }),
    ]);

    // open = not closed yet: an incident under investigation or waiting for its corrective action is still open
    const openIncidents = shstIncidents.filter(s => s.status !== 'CLOSED').reduce((sum, s) => sum + s._count.id, 0);
    const activeContracts = contracts.find(c => c.status === 'ACTIVE')?._count.id ?? 0;

    return {
      salaryBands,
      shstOpenIncidents: openIncidents,
      activeContracts,
      remoteWorkers,
      trainings,
      trainingCompletions: enrollments + completedRecords,
    };
  }

  // ── Input whitelisting ───────────────────────────────────────
  // Only the fields listed in each *Changes method can be set from a request. organizationId,
  // ids, reportedAt/closedAt and the rest of the body are ignored.

  private paging(query: any) {
    return listPaging(query, 20, 200);
  }

  private link(v: unknown, label: string): string | null {
    return webUrl(v, label);
  }

  private money(v: unknown, label: string): number | null {
    const n = num(v, label);
    if (n !== null && (n < 0 || n > MAX_MONEY)) throw new BadRequestException(`${label} fora do intervalo permitido`);
    return n;
  }

  private requiredMoney(v: unknown, label: string): number {
    const n = this.money(v, label);
    if (n === null) throw new BadRequestException(`${label} é obrigatório`);
    return n;
  }

  private requiredDate(v: unknown, label: string): Date {
    const d = date(v, label);
    if (!d) throw new BadRequestException(`${label} é obrigatória`);
    return d;
  }

  private async userInOrg(orgId: string, userId: unknown, label: string): Promise<string | null> {
    const id = text(userId, 100);
    if (!id) return null;
    const user = await this.prisma.user.findFirst({ where: { id, organizationId: orgId }, select: { id: true } });
    if (!user) throw new BadRequestException(`${label} não pertence a esta organização`);
    return id;
  }

  // ── Salary Bands ─────────────────────────────────────────────

  async listSalaryBands(orgId: string) {
    return this.prisma.hrSalaryBand.findMany({
      where: { organizationId: orgId },
      include: { payGapAnalyses: { orderBy: { year: 'desc' }, take: 1 } },
      orderBy: [{ jobFamily: 'asc' }, { jobLevel: 'asc' }],
    });
  }

  private salaryBandChanges(dto: any, creating: boolean) {
    const data: any = {};
    if (creating || dto?.jobFamily !== undefined) data.jobFamily = required(dto?.jobFamily, 'Família profissional', 200);
    if (creating || dto?.jobLevel !== undefined) data.jobLevel = text(dto?.jobLevel, 200) ?? '';
    if (creating || dto?.minSalary !== undefined) data.minSalary = this.requiredMoney(dto?.minSalary, 'Salário mínimo');
    if (creating || dto?.maxSalary !== undefined) data.maxSalary = this.requiredMoney(dto?.maxSalary, 'Salário máximo');
    this.assertBandRange(data.minSalary, data.maxSalary);
    if (dto?.midSalary !== undefined) data.midSalary = this.money(dto.midSalary, 'Salário intermédio');
    if (dto?.currency !== undefined) data.currency = (text(dto.currency, 10) ?? 'EUR').toUpperCase();
    if (dto?.country !== undefined) data.country = text(dto.country, 10) ?? 'PT';
    if (dto?.effectiveFrom !== undefined) data.effectiveFrom = this.requiredDate(dto.effectiveFrom, 'Início de vigência');
    if (dto?.effectiveTo !== undefined) data.effectiveTo = date(dto.effectiveTo, 'Fim de vigência');
    if (dto?.isActive !== undefined) data.isActive = boolStrict(dto.isActive, 'Ativa');
    if (dto?.notes !== undefined) data.notes = text(dto.notes);
    return data;
  }

  private assertBandRange(min?: number, max?: number) {
    if (min !== undefined && max !== undefined && min > max) {
      throw new BadRequestException('Salário mínimo não pode ser superior ao máximo');
    }
  }

  async createSalaryBand(orgId: string, dto: any) {
    return this.prisma.hrSalaryBand.create({
      data: { ...this.salaryBandChanges(dto, true), organizationId: orgId },
    });
  }

  async updateSalaryBand(orgId: string, id: string, dto: any) {
    const current = await this.prisma.hrSalaryBand.findFirst({ where: { id, organizationId: orgId }, select: { minSalary: true, maxSalary: true } });
    if (!current) throw new NotFoundException();
    const data = this.salaryBandChanges(dto, false);
    // Changing only one end must not turn the band upside down against the other, stored end.
    this.assertBandRange(data.minSalary ?? Number(current.minSalary), data.maxSalary ?? Number(current.maxSalary));
    return this.prisma.hrSalaryBand.update({ where: { id }, data });
  }

  async deleteSalaryBand(orgId: string, id: string) {
    await this.assertBelongsToOrg(orgId, 'hrSalaryBand', id);
    return this.prisma.hrSalaryBand.delete({ where: { id } });
  }

  // Decimal(5,2)
  private gap(v: unknown): number | null {
    const n = num(v, 'Gap salarial');
    if (n === null) return null;
    if (Math.abs(n) > 999.99) throw new BadRequestException('Gap salarial deve estar entre -999,99 e 999,99');
    return Math.round(n * 100) / 100;
  }

  async upsertPayGap(orgId: string, bandId: string, dto: any) {
    await this.assertBelongsToOrg(orgId, 'hrSalaryBand', bandId);
    const year = intBetween(dto?.year, 1900, 2200, 'Ano');
    const fields: any = {};
    for (const [key, label] of [['maleCount', 'Nº de homens'], ['femaleCount', 'Nº de mulheres'], ['otherCount', 'Nº de outros']] as const) {
      if (dto?.[key] !== undefined) fields[key] = intBetween(dto[key], 0, 10_000_000, label);
    }
    if (dto?.maleAvgSalary !== undefined) fields.maleAvgSalary = this.money(dto.maleAvgSalary, 'Salário médio (homens)');
    if (dto?.femaleAvgSalary !== undefined) fields.femaleAvgSalary = this.money(dto.femaleAvgSalary, 'Salário médio (mulheres)');
    if (dto?.gapCause !== undefined) fields.gapCause = text(dto.gapCause);
    if (dto?.actionPlan !== undefined) fields.actionPlan = text(dto.actionPlan);

    const { maleAvgSalary, femaleAvgSalary } = fields;
    // The gap computed from both averages wins; otherwise a percentage typed by the user is kept.
    const typed = dto?.gapPercentage !== undefined ? this.gap(dto.gapPercentage) : undefined;
    const salariesSent = 'maleAvgSalary' in fields || 'femaleAvgSalary' in fields;
    const gapPercentage = maleAvgSalary && femaleAvgSalary
      ? Math.max(-999.99, Math.min(999.99, Math.round(((maleAvgSalary - femaleAvgSalary) / maleAvgSalary) * 10000) / 100))
      : typed !== undefined ? typed : salariesSent ? null : undefined;
    return this.prisma.hrPayGapAnalysis.upsert({
      where: { salaryBandId_year: { salaryBandId: bandId, year } },
      create: { ...fields, salaryBandId: bandId, year, gapPercentage: gapPercentage ?? null },
      // Keep the stored gap unless the salaries or a percentage were part of this request.
      update: { ...fields, ...(gapPercentage !== undefined ? { gapPercentage } : {}) },
    });
  }

  // ── SHST Incidents ───────────────────────────────────────────

  async listShstIncidents(orgId: string, query: any = {}) {
    const status = queryEnum(query?.status, SHST_STATUSES, 'Estado');
    const severity = queryEnum(query?.severity, SHST_SEVERITIES, 'Gravidade');
    return this.prisma.hrShstIncident.findMany({
      where: {
        organizationId: orgId,
        ...(status ? { status } : {}),
        ...(severity ? { severity } : {}),
      },
      orderBy: { incidentDate: 'desc' },
      ...this.paging(query),
    });
  }

  private shstChanges(dto: any, creating: boolean) {
    const data: any = {};
    if (creating || dto?.title !== undefined) data.title = required(dto?.title, 'Título', 300);
    if (creating || dto?.description !== undefined) {
      // Column is NOT NULL but the form lets it be blank, so an empty description is stored as ''.
      if (dto?.description === undefined || dto?.description === null) throw new BadRequestException('Descrição é obrigatória');
      data.description = text(dto.description) ?? '';
    }
    if (creating || dto?.incidentDate !== undefined) data.incidentDate = this.requiredDate(dto?.incidentDate, 'Data do incidente');
    if (dto?.location !== undefined) data.location = text(dto.location, 300);
    if (dto?.severity !== undefined) data.severity = oneOf(dto.severity, SHST_SEVERITIES, 'Gravidade');
    if (dto?.status !== undefined) {
      data.status = oneOf(dto.status, SHST_STATUSES, 'Estado');
      data.closedAt = data.status === 'CLOSED' ? new Date() : null;
    }
    if (dto?.injuredWorkers !== undefined) data.injuredWorkers = intBetween(dto.injuredWorkers, 0, 100000, 'Nº de lesionados');
    if (dto?.lostDays !== undefined) data.lostDays = intBetween(dto.lostDays, 0, 1000000, 'Dias perdidos');
    if (dto?.rootCause !== undefined) data.rootCause = text(dto.rootCause);
    if (dto?.correctiveAction !== undefined) data.correctiveAction = text(dto.correctiveAction);
    if (dto?.reportedToACT !== undefined) data.reportedToACT = boolStrict(dto.reportedToACT, 'Reportado à ACT');
    if (dto?.actReportRef !== undefined) data.actReportRef = text(dto.actReportRef, 200);
    return data;
  }

  async createShstIncident(orgId: string, dto: any) {
    return this.prisma.hrShstIncident.create({
      data: { ...this.shstChanges(dto, true), organizationId: orgId },
    });
  }

  async updateShstIncident(orgId: string, id: string, dto: any) {
    await this.assertBelongsToOrg(orgId, 'hrShstIncident', id);
    const data = this.shstChanges(dto, false);
    if (data.closedAt) {
      // The page resends the status on every save: keep the original closing date.
      const current = await this.prisma.hrShstIncident.findFirst({ where: { id, organizationId: orgId }, select: { closedAt: true } });
      if (current?.closedAt) delete data.closedAt;
    }
    return this.prisma.hrShstIncident.update({ where: { id }, data });
  }

  // ── HR Training ──────────────────────────────────────────────

  async listTrainings(orgId: string, query: any = {}) {
    const category = queryString(query?.category, 'Categoria', 100);
    return this.prisma.hrTraining.findMany({
      where: {
        organizationId: orgId,
        ...(category ? { category } : {}),
      },
      include: {
        _count: { select: { enrollments: true } },
        // Every enrolment with the person's name: participants, "my courses" and the report use them.
        enrollments: {
          select: {
            id: true,
            userId: true,
            status: true,
            completedAt: true,
            expiresAt: true,
            user: { select: { firstName: true, lastName: true } },
          },
          orderBy: { user: { firstName: 'asc' } },
        },
      },
      orderBy: { trainingDate: 'desc' },
      ...this.paging(query),
    });
  }

  private trainingChanges(dto: any, creating: boolean) {
    const data: any = {};
    if (creating || dto?.title !== undefined) data.title = required(dto?.title, 'Título', 300);
    if (dto?.description !== undefined) data.description = text(dto.description);
    if (dto?.category !== undefined) data.category = text(dto.category, 100) ?? 'GENERAL';
    // Invalid dates are a 400.
    if (creating || dto?.trainingDate !== undefined) data.trainingDate = this.requiredDate(dto?.trainingDate, 'Data da formação');
    if (dto?.durationHours !== undefined) {
      const hours = num(dto.durationHours, 'Duração');
      if (hours === null || hours < 0 || hours > 999) throw new BadRequestException('Duração deve estar entre 0 e 999 horas');
      data.durationHours = hours;
    }
    if (dto?.instructor !== undefined) data.instructor = text(dto.instructor, 300);
    if (dto?.employeeName !== undefined) data.employeeName = text(dto.employeeName, 300);
    if (dto?.status !== undefined) {
      data.status = dto.status === null || dto.status === '' ? null : oneOf(dto.status, TRAINING_STATUSES, 'Estado');
    }
    if (dto?.completedAt !== undefined) data.completedAt = date(dto.completedAt, 'Data de conclusão');
    if (dto?.expiresAt !== undefined) data.expiresAt = date(dto.expiresAt, 'Data de validade');
    if (dto?.certificateNumber !== undefined) data.certificateNumber = text(dto.certificateNumber, 100);
    if (dto?.location !== undefined) data.location = text(dto.location, 300);
    if (dto?.mandatory !== undefined) data.mandatory = boolStrict(dto.mandatory, 'Obrigatória');
    if (dto?.certificationRequired !== undefined) data.certificationRequired = boolStrict(dto.certificationRequired, 'Certificação obrigatória');
    if (dto?.expiresAfterMonths !== undefined) {
      data.expiresAfterMonths = dto.expiresAfterMonths === null || dto.expiresAfterMonths === ''
        ? null : intBetween(dto.expiresAfterMonths, 1, 600, 'Validade (meses)');
    }
    if (dto?.materialUrl !== undefined) data.materialUrl = this.link(dto.materialUrl, 'URL do material');
    if (dto?.maxAttendees !== undefined) {
      data.maxAttendees = dto.maxAttendees === null || dto.maxAttendees === ''
        ? null : intBetween(dto.maxAttendees, 1, 100000, 'Máximo de participantes');
    }
    return data;
  }

  async createTraining(orgId: string, dto: any) {
    return this.prisma.hrTraining.create({
      data: { ...this.trainingChanges(dto, true), organizationId: orgId },
    });
  }

  async updateTraining(orgId: string, id: string, dto: any) {
    await this.assertBelongsToOrg(orgId, 'hrTraining', id);
    return this.prisma.hrTraining.update({ where: { id }, data: this.trainingChanges(dto, false) });
  }

  // People who can be enrolled. Names only: the full user list belongs to user administration.
  async listEnrollableUsers(orgId: string) {
    return this.prisma.user.findMany({
      where: { organizationId: orgId, status: { in: ['ACTIVE', 'INVITED'] } },
      select: { id: true, firstName: true, lastName: true },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });
  }

  async enrollUser(orgId: string, trainingId: string, userId: string) {
    await this.assertBelongsToOrg(orgId, 'hrTraining', trainingId);
    const enrolled = await this.userInOrg(orgId, userId, 'Utilizador');
    if (!enrolled) throw new BadRequestException('Utilizador é obrigatório');
    const existing = await this.prisma.hrTrainingEnrollment.findUnique({ where: { trainingId_userId: { trainingId, userId: enrolled } } });
    // Enrolling someone again must not wipe a completion that is still valid; one that has expired may be taken again.
    if (existing?.status === 'COMPLETED' && (!existing.expiresAt || existing.expiresAt.getTime() > Date.now())) return existing;
    return this.prisma.hrTrainingEnrollment.upsert({
      where: { trainingId_userId: { trainingId, userId: enrolled } },
      create: { trainingId, userId: enrolled, status: 'ENROLLED' },
      update: { status: 'ENROLLED' },
    });
  }

  async completeEnrollment(orgId: string, enrollmentId: string, dto: any) {
    // Enrollments have no organizationId of their own: scope through the training.
    const enrollment = await this.prisma.hrTrainingEnrollment.findFirst({
      where: { id: enrollmentId, training: { organizationId: orgId } },
      select: { id: true, training: { select: { expiresAfterMonths: true } } },
    });
    if (!enrollment) throw new NotFoundException();

    const score = dto?.score === undefined || dto?.score === null || dto?.score === ''
      ? undefined : intBetween(dto.score, 0, 100, 'Pontuação');
    const sent = dto?.expiresAfterMonths === undefined || dto?.expiresAfterMonths === null || dto?.expiresAfterMonths === ''
      ? undefined : intBetween(dto.expiresAfterMonths, 1, 600, 'Validade (meses)');
    // Without a validity in the request, the course's own validity applies.
    const months = sent ?? enrollment.training?.expiresAfterMonths ?? undefined;
    const completedAt = new Date();
    return this.prisma.hrTrainingEnrollment.update({
      where: { id: enrollmentId },
      data: {
        status: 'COMPLETED',
        completedAt,
        score,
        certificateUrl: dto?.certificateUrl !== undefined ? this.link(dto.certificateUrl, 'URL do certificado') ?? undefined : undefined,
        notes: dto?.notes !== undefined ? text(dto.notes) ?? undefined : undefined,
        // calendar months: 24 months from 5 Dec 2026 is 5 Dec 2028, not 720 days later
        expiresAt: months ? addMonths(completedAt, months) : undefined,
      },
    });
  }

  // ── Employment Contracts ──────────────────────────────────────

  async listContracts(orgId: string, query: any = {}) {
    const status = queryEnum(query?.status, CONTRACT_STATUSES, 'Estado');
    const contractType = queryEnum(query?.contractType, CONTRACT_TYPES, 'Tipo de contrato');
    return this.prisma.hrContract.findMany({
      where: {
        organizationId: orgId,
        ...(status ? { status } : {}),
        ...(contractType ? { contractType } : {}),
      },
      include: { user: { select: { firstName: true, lastName: true, email: true } } },
      orderBy: { startDate: 'desc' },
      ...this.paging(query),
    });
  }

  private async contractChanges(orgId: string, dto: any, creating: boolean) {
    const data: any = {};
    if (dto?.userId !== undefined) data.userId = await this.userInOrg(orgId, dto.userId, 'Utilizador');
    if (creating || dto?.employeeName !== undefined) data.employeeName = required(dto?.employeeName, 'Nome do colaborador', 300);
    if (dto?.employeeEmail !== undefined) data.employeeEmail = text(dto.employeeEmail, 320);
    if (dto?.contractType !== undefined) data.contractType = oneOf(dto.contractType, CONTRACT_TYPES, 'Tipo de contrato');
    if (dto?.status !== undefined) data.status = oneOf(dto.status, CONTRACT_STATUSES, 'Estado');
    if (dto?.department !== undefined) data.department = text(dto.department, 300);
    if (creating || dto?.jobTitle !== undefined) data.jobTitle = required(dto?.jobTitle, 'Função', 300);
    if (creating || dto?.startDate !== undefined) data.startDate = this.requiredDate(dto?.startDate, 'Data de início');
    if (dto?.endDate !== undefined) data.endDate = date(dto.endDate, 'Data de fim');
    if (dto?.probationEndDate !== undefined) data.probationEndDate = date(dto.probationEndDate, 'Fim do período experimental');
    if (dto?.salary !== undefined) data.salary = this.money(dto.salary, 'Salário');
    if (dto?.currency !== undefined) data.currency = (text(dto.currency, 10) ?? 'EUR').toUpperCase();
    if (dto?.weeklyHours !== undefined) {
      const hours = num(dto.weeklyHours, 'Horas semanais');
      if (hours === null || hours < 0 || hours > 168) throw new BadRequestException('Horas semanais devem estar entre 0 e 168');
      data.weeklyHours = hours;
    }
    if (dto?.noticePeriodDays !== undefined) data.noticePeriodDays = intBetween(dto.noticePeriodDays, 0, 3650, 'Pré-aviso (dias)');
    if (dto?.collectiveAgreement !== undefined) data.collectiveAgreement = text(dto.collectiveAgreement, 300);
    if (dto?.fileUrl !== undefined) data.fileUrl = this.link(dto.fileUrl, 'URL do ficheiro');
    if (dto?.notes !== undefined) data.notes = text(dto.notes);
    if (dto?.signedAt !== undefined) data.signedAt = date(dto.signedAt, 'Data de assinatura');
    if (dto?.terminatedAt !== undefined) data.terminatedAt = date(dto.terminatedAt, 'Data de cessação');
    if (dto?.terminationReason !== undefined) data.terminationReason = text(dto.terminationReason);
    return data;
  }

  async createContract(orgId: string, dto: any) {
    return this.prisma.hrContract.create({
      data: { ...(await this.contractChanges(orgId, dto, true)), organizationId: orgId },
    });
  }

  async updateContract(orgId: string, id: string, dto: any) {
    await this.assertBelongsToOrg(orgId, 'hrContract', id);
    return this.prisma.hrContract.update({ where: { id }, data: await this.contractChanges(orgId, dto, false) });
  }

  // ── Remote Workers ───────────────────────────────────────────

  async listRemoteWorkers(orgId: string) {
    return this.prisma.hrRemoteWorker.findMany({
      where: { organizationId: orgId },
      include: { user: { select: { firstName: true, lastName: true, email: true } } },
      orderBy: { startDate: 'desc' },
    });
  }

  private async remoteWorkerChanges(orgId: string, dto: any, creating: boolean) {
    const data: any = {};
    if (dto?.userId !== undefined) data.userId = await this.userInOrg(orgId, dto.userId, 'Utilizador');
    if (creating || dto?.employeeName !== undefined) data.employeeName = required(dto?.employeeName, 'Nome do colaborador', 300);
    if (dto?.jobTitle !== undefined) data.jobTitle = text(dto.jobTitle, 300);
    if (dto?.remoteType !== undefined) data.remoteType = oneOf(dto.remoteType, REMOTE_TYPES, 'Tipo de teletrabalho');
    if (dto?.country !== undefined) data.country = text(dto.country, 100) ?? 'PT';
    if (dto?.city !== undefined) data.city = text(dto.city, 200);
    if (dto?.workspaceAssessed !== undefined) data.workspaceAssessed = boolStrict(dto.workspaceAssessed, 'Espaço avaliado');
    if (dto?.dseSelfAssessmentAt !== undefined) data.dseSelfAssessmentAt = date(dto.dseSelfAssessmentAt, 'Data da autoavaliação');
    if (dto?.equipmentProvided !== undefined) data.equipmentProvided = boolStrict(dto.equipmentProvided, 'Equipamento fornecido');
    if (dto?.equipmentList !== undefined) data.equipmentList = text(dto.equipmentList);
    if (dto?.internetAllowance !== undefined) {
      const allowance = num(dto.internetAllowance, 'Subsídio de internet');
      if (allowance !== null && (allowance < 0 || allowance > 999999.99)) throw new BadRequestException('Subsídio de internet fora do intervalo permitido');
      data.internetAllowance = allowance;
    }
    if (dto?.taxCompliant !== undefined) data.taxCompliant = boolStrict(dto.taxCompliant, 'Conformidade fiscal');
    if (dto?.socialSecurityCompliant !== undefined) data.socialSecurityCompliant = boolStrict(dto.socialSecurityCompliant, 'Conformidade Segurança Social');
    if (creating || dto?.startDate !== undefined) data.startDate = this.requiredDate(dto?.startDate, 'Data de início');
    if (dto?.endDate !== undefined) data.endDate = date(dto.endDate, 'Data de fim');
    if (dto?.agreementFileUrl !== undefined) data.agreementFileUrl = this.link(dto.agreementFileUrl, 'URL do acordo');
    if (dto?.notes !== undefined) data.notes = text(dto.notes);
    return data;
  }

  async createRemoteWorker(orgId: string, dto: any) {
    return this.prisma.hrRemoteWorker.create({
      data: { ...(await this.remoteWorkerChanges(orgId, dto, true)), organizationId: orgId },
    });
  }

  async updateRemoteWorker(orgId: string, id: string, dto: any) {
    await this.assertBelongsToOrg(orgId, 'hrRemoteWorker', id);
    return this.prisma.hrRemoteWorker.update({ where: { id }, data: await this.remoteWorkerChanges(orgId, dto, false) });
  }

  // ── Guard helper ─────────────────────────────────────────────

  private async assertBelongsToOrg(orgId: string, model: string, id: string) {
    const record = await (this.prisma as any)[model].findFirst({ where: { id, organizationId: orgId }, select: { id: true } });
    if (!record) throw new NotFoundException();
  }
}
