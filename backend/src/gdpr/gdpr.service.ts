import { emitDomainEvent } from '../common/events/domain-events';
import type { Lang } from '../common/i18n/language';
import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { MailService } from '../common/mail/mail.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { CreateProcessingActivityDto } from './dto/create-processing-activity.dto';
import { LicensingService } from '../licensing/licensing.service';
import { date, intBetween, oneOf, required, text } from '../common/utils/input';
import {
  Actor, CLOSED_STATUSES, DSAR_STATUSES, DSAR_TYPES, EMAIL_RE, assertDsarAddon, dsarDefaultDue, endOfDay, recordDsarEvent,
} from './dsar-common';
import { alertDsarReceived } from './dsar-alerts';
import {
  Prisma, ProcessingActivityStatus, DpiaStatus, DpiaOutcome, BreachStatus, BreachSeverity, LegalBasis,
} from '../generated/prisma/client';
import {
  DPIA_ADDON_FIELDS, DPO_ADVICE, assertDpiaAddon, changes, hasDpiaAddon, parseRisks, parseScreening,
} from './dpia-common';

const LEGAL_BASES = Object.values(LegalBasis);
const ACTIVITY_STATUSES = Object.values(ProcessingActivityStatus);
const DPIA_STATUSES = Object.values(DpiaStatus);
const DPIA_OUTCOMES = Object.values(DpiaOutcome);
const BREACH_STATUSES = Object.values(BreachStatus);
const BREACH_SEVERITIES = Object.values(BreachSeverity);
// Names that older screens used for a status: map them instead of failing.
const DPIA_STATUS_ALIASES: Record<string, DpiaStatus> = { IN_PROGRESS: 'IN_REVIEW', APPROVED: 'COMPLETED' };
const BREACH_STATUS_ALIASES: Record<string, BreachStatus> = { NOTIFIED: 'NOTIFYING' };
const CONSENT_STATUSES = ['ACTIVE', 'WITHDRAWN', 'EXPIRED'] as const;
const MAX_LIST = 100;

const assertReceived = (receivedAt: Date) => {
  if (receivedAt > endOfDay(new Date())) throw new BadRequestException('Data de receção não pode ser no futuro');
};

/** Each field of the body is picked and checked here. */
const asBody = (dto: unknown): Record<string, any> => {
  if (dto === null || typeof dto !== 'object' || Array.isArray(dto)) throw new BadRequestException('Corpo do pedido inválido');
  return dto as Record<string, any>;
};
const has = (body: Record<string, any>, key: string) => body[key] !== undefined;
const bool = (v: unknown, label: string): boolean => {
  if (typeof v === 'boolean') return v;
  throw new BadRequestException(`${label} deve ser verdadeiro ou falso`);
};
const stringList = (v: unknown, label: string): string[] => {
  if (v === null || v === '') return [];
  if (!Array.isArray(v) || v.length > MAX_LIST) throw new BadRequestException(`${label} deve ser uma lista com no máximo ${MAX_LIST} itens`);
  return v.map((x) => text(x, 200)).filter((x): x is string => !!x);
};
const requiredDate = (v: unknown, label: string): Date => {
  const d = date(v, label);
  if (!d) throw new BadRequestException(`${label} é obrigatória`);
  return d;
};
const optionalOneOf = <T extends string>(v: unknown, allowed: readonly T[], label: string): T | null =>
  v === null || v === '' ? null : oneOf(v, allowed, label);
const withAlias = <T extends string>(v: unknown, allowed: readonly T[], aliases: Record<string, T>, label: string): T =>
  oneOf(typeof v === 'string' && Object.prototype.hasOwnProperty.call(aliases, v) ? aliases[v] : v, allowed, label);
/** A status in a query string: absent or empty means "all"; anything else must be a valid value (400 otherwise). */
const statusFilter = <T extends string>(v: unknown, allowed: readonly T[], label: string, aliases: Record<string, T> = {}): T | undefined =>
  v === undefined || v === null || v === '' ? undefined : withAlias(v, allowed, aliases, label);

@Injectable()
export class GdprService {
  constructor(
    private prisma: PrismaService,
    private mail: MailService,
    private licensing: LicensingService,
  ) {}

  /** A person named in the body must belong to the organisation of the session. */
  private async assertUser(organizationId: string, userId: unknown, label: string): Promise<string> {
    const id = required(userId, label, 100);
    const user = await (this.prisma as any).user.findFirst({ where: { id, organizationId }, select: { id: true } });
    if (!user) throw new BadRequestException(`${label} não pertence à organização`);
    return user.id;
  }

  /** The same for a processing activity linked from an assessment or a consent record. */
  private async assertActivity(organizationId: string, id: string) {
    const activity = await this.prisma.dataProcessingActivity.findFirst({ where: { id, organizationId }, select: { id: true } });
    if (!activity) throw new BadRequestException('Atividade de tratamento não pertence à organização');
  }

  // ── Dashboard stats ───────────────────────────────────────────

  async getDashboard(organizationId: string) {
    const [activities, dpias, breaches, dsars] = await Promise.all([
      this.prisma.dataProcessingActivity.groupBy({
        by: ['status'],
        where: { organizationId },
        _count: true,
      }),
      this.prisma.dpia.groupBy({
        by: ['status'],
        where: { organizationId },
        _count: true,
      }),
      this.prisma.breachNotification.groupBy({
        by: ['status'],
        where: { organizationId },
        _count: true,
      }),
      this.prisma.dataSubjectRequest.groupBy({
        by: ['status'],
        where: { organizationId },
        _count: true,
      }),
    ]);

    const totalActivities = activities.reduce((s, a) => s + a._count, 0);
    const activeActivities = activities.find(a => a.status === 'ACTIVE')?._count ?? 0;

    return {
      activities: {
        total: totalActivities,
        active: activeActivities,
        byStatus: activities.reduce((acc, a) => ({ ...acc, [a.status]: a._count }), {}),
      },
      dpias: {
        total: dpias.reduce((s, d) => s + d._count, 0),
        byStatus: dpias.reduce((acc, d) => ({ ...acc, [d.status]: d._count }), {}),
      },
      breaches: {
        total: breaches.reduce((s, b) => s + b._count, 0),
        open: breaches.filter(b => b.status !== 'CLOSED').reduce((s, b) => s + b._count, 0),
        byStatus: breaches.reduce((acc, b) => ({ ...acc, [b.status]: b._count }), {}),
      },
      // the card of the screen counts the requests still open: those not yet closed
      dsar: {
        total: dsars.reduce((s, d) => s + d._count, 0),
        open: dsars.filter(d => !CLOSED_STATUSES.includes(d.status as any)).reduce((s, d) => s + d._count, 0),
      },
    };
  }

  // ── Processing Activities (ROPA — Article 30) ─────────────────

  private activityFields(dto: unknown, creating: boolean) {
    const body = asBody(dto);
    const data: any = {};
    if (creating || has(body, 'name')) data.name = required(body.name, 'Nome', 300);
    if (creating || has(body, 'purpose')) data.purpose = required(body.purpose, 'Finalidade', 4000);
    if (creating || has(body, 'legalBasis')) data.legalBasis = oneOf(body.legalBasis, LEGAL_BASES, 'Base legal');
    if (creating || has(body, 'retentionPeriod')) data.retentionPeriod = required(body.retentionPeriod, 'Período de retenção', 500);
    const lists: Array<[string, string]> = [
      ['dataCategories', 'Categorias de dados'], ['dataSubjects', 'Titulares de dados'], ['recipients', 'Destinatários'],
      ['transferCountries', 'Países de transferência'], ['technicalMeasures', 'Medidas técnicas'],
      ['organizationalMeasures', 'Medidas organizacionais'],
    ];
    for (const [key, label] of lists) if (has(body, key)) data[key] = stringList(body[key], label);
    if (has(body, 'internationalTransfers')) data.internationalTransfers = bool(body.internationalTransfers, 'Transferências internacionais');
    if (has(body, 'dpoConsulted')) data.dpoConsulted = bool(body.dpoConsulted, 'DPO consultado');
    if (has(body, 'transferSafeguards')) data.transferSafeguards = text(body.transferSafeguards, 2000);
    if (has(body, 'retentionJustification')) data.retentionJustification = text(body.retentionJustification, 2000);
    if (has(body, 'processorName')) data.processorName = text(body.processorName, 300);
    if (has(body, 'processorCountry')) data.processorCountry = text(body.processorCountry, 100);
    if (has(body, 'reviewDate')) data.reviewDate = date(body.reviewDate, 'Data de revisão');
    if (has(body, 'status')) data.status = oneOf(body.status, ACTIVITY_STATUSES, 'Estado');
    return data;
  }

  async createActivity(dto: CreateProcessingActivityDto, controllerId: string, organizationId: string) {
    const data = this.activityFields(dto, true);
    return this.prisma.dataProcessingActivity.create({
      data: { ...data, controllerId, organizationId },
      include: {
        controller: { select: { id: true, firstName: true, lastName: true } },
        _count: { select: { dpias: true } },
      },
    });
  }

  async findAllActivities(organizationId: string, status?: unknown) {
    const wanted = statusFilter(status, ACTIVITY_STATUSES, 'Estado');
    return this.prisma.dataProcessingActivity.findMany({
      where: { organizationId, ...(wanted && { status: wanted }) },
      orderBy: { updatedAt: 'desc' },
      include: {
        controller: { select: { id: true, firstName: true, lastName: true } },
        _count: { select: { dpias: true } },
      },
    });
  }

  async findOneActivity(id: string, organizationId: string) {
    const activity = await this.prisma.dataProcessingActivity.findFirst({
      where: { id, organizationId },
      include: {
        controller: { select: { id: true, firstName: true, lastName: true } },
        dpias: { select: { id: true, title: true, status: true, outcome: true, createdAt: true } },
      },
    });
    if (!activity) throw new NotFoundException('Processing activity not found');
    return activity;
  }

  async updateActivity(id: string, organizationId: string, dto: any) {
    const activity = await this.prisma.dataProcessingActivity.findFirst({ where: { id, organizationId } });
    if (!activity) throw new NotFoundException('Processing activity not found');
    const data = this.activityFields(dto, false);
    if (has(asBody(dto), 'controllerId')) {
      data.controllerId = await this.assertUser(organizationId, dto.controllerId, 'Responsável pelo tratamento');
    }
    return this.prisma.dataProcessingActivity.update({
      where: { id },
      data,
      include: { controller: { select: { id: true, firstName: true, lastName: true } } },
    });
  }

  async removeActivity(id: string, organizationId: string) {
    const activity = await this.prisma.dataProcessingActivity.findFirst({ where: { id, organizationId } });
    if (!activity) throw new NotFoundException('Processing activity not found');
    return this.prisma.dataProcessingActivity.delete({ where: { id } });
  }

  // ── DPIAs ─────────────────────────────────────────────────────

  async dpiaFeatures(organizationId: string) {
    return { addon: await hasDpiaAddon(this.licensing, organizationId) };
  }

  /**
   * The columns of an assessment that the request really sets. The free text is open to everyone; a change to
   * any of the DPIA_ADDON_FIELDS requires the add-on (sending back what is already stored is not a change).
   */
  private async dpiaFields(organizationId: string, dto: unknown, current: any | null) {
    const body = asBody(dto);
    const data: any = {};
    if (!current || has(body, 'title')) data.title = required(body.title, 'Título', 300);
    if (!current || has(body, 'description')) data.description = required(body.description, 'Descrição', 10000);
    for (const [key, label] of [
      ['necessityTest', 'Necessidade'], ['proportionalityTest', 'Proporcionalidade'],
      ['riskAssessment', 'Avaliação de riscos'], ['mitigationMeasures', 'Medidas de mitigação'],
    ]) {
      if (has(body, key)) data[key] = text(body[key], 10000);
    }

    const paid: any = {};
    if (has(body, 'activityId')) paid.activityId = text(body.activityId, 100);
    if (has(body, 'outcome')) paid.outcome = optionalOneOf(body.outcome, DPIA_OUTCOMES, 'Resultado');
    if (has(body, 'dpoConsultation')) paid.dpoConsultation = text(body.dpoConsultation, 10000);
    if (has(body, 'supervisoryAuthorityConsulted')) {
      paid.supervisoryAuthorityConsulted = bool(body.supervisoryAuthorityConsulted, 'Autoridade de controlo consultada');
    }
    if (has(body, 'screening')) paid.screening = body.screening === null ? null : parseScreening(body.screening);
    if (has(body, 'risks')) paid.risks = parseRisks(body.risks);
    if (has(body, 'dpoName')) paid.dpoName = text(body.dpoName, 200);
    if (has(body, 'dpoAdvice')) paid.dpoAdvice = optionalOneOf(body.dpoAdvice, DPO_ADVICE, 'Parecer do encarregado');
    if (has(body, 'dpoOpinionAt')) paid.dpoOpinionAt = date(body.dpoOpinionAt, 'Data do parecer');
    if (has(body, 'subjectsViews')) paid.subjectsViews = text(body.subjectsViews, 10000);

    const changed = DPIA_ADDON_FIELDS.filter((key) => key in paid && changes(paid[key], current?.[key]));
    if (changed.length) {
      await assertDpiaAddon(this.licensing, organizationId);
      for (const key of changed) data[key] = paid[key];
      if (data.activityId) await this.assertActivity(organizationId, data.activityId);
      if (data.screening === null) data.screening = Prisma.DbNull;
    }
    return data;
  }

  async createDpia(dto: any, ownerId: string, organizationId: string) {
    const data = await this.dpiaFields(organizationId, dto, null);
    // A new assessment always starts as a draft.
    return this.prisma.dpia.create({
      data: { ...data, ownerId, organizationId, status: 'DRAFT' },
      include: {
        owner: { select: { id: true, firstName: true, lastName: true } },
        activity: { select: { id: true, name: true } },
      },
    });
  }

  async findAllDpias(organizationId: string, status?: unknown) {
    const wanted = statusFilter(status, DPIA_STATUSES, 'Estado', DPIA_STATUS_ALIASES);
    return this.prisma.dpia.findMany({
      where: { organizationId, ...(wanted && { status: wanted }) },
      orderBy: { updatedAt: 'desc' },
      include: {
        owner: { select: { id: true, firstName: true, lastName: true } },
        activity: { select: { id: true, name: true } },
      },
    });
  }

  /** Everything the assessment screen and the document for signature need. */
  async findOneDpia(id: string, organizationId: string) {
    const dpia = await this.prisma.dpia.findFirst({
      where: { id, organizationId },
      include: {
        owner: { select: { id: true, firstName: true, lastName: true } },
        organization: { select: { name: true } },
        activity: {
          select: {
            id: true, name: true, purpose: true, legalBasis: true, dataCategories: true, dataSubjects: true,
            recipients: true, retentionPeriod: true, internationalTransfers: true, transferCountries: true,
          },
        },
      },
    });
    if (!dpia) throw new NotFoundException('DPIA not found');
    return dpia;
  }

  async updateDpia(id: string, organizationId: string, dto: any) {
    const dpia = await this.prisma.dpia.findFirst({ where: { id, organizationId } });
    if (!dpia) throw new NotFoundException('DPIA not found');
    const data = await this.dpiaFields(organizationId, dto, dpia);
    if (has(dto, 'ownerId')) data.ownerId = await this.assertUser(organizationId, dto.ownerId, 'Responsável');
    if (has(dto, 'status')) {
      data.status = withAlias(dto.status, DPIA_STATUSES, DPIA_STATUS_ALIASES, 'Estado');
      // The date of conclusion is set by the server, when the assessment moves to completed.
      if (data.status === 'COMPLETED' && dpia.status !== 'COMPLETED') data.reviewedAt = new Date();
    }
    return this.prisma.dpia.update({
      where: { id },
      data,
      include: {
        owner: { select: { id: true, firstName: true, lastName: true } },
        activity: { select: { id: true, name: true } },
      },
    });
  }

  async removeDpia(id: string, organizationId: string) {
    const dpia = await this.prisma.dpia.findFirst({ where: { id, organizationId } });
    if (!dpia) throw new NotFoundException('DPIA not found');
    return this.prisma.dpia.delete({ where: { id } });
  }

  // ── Breach Notifications ──────────────────────────────────────

  private breachFields(dto: unknown, creating: boolean) {
    const body = asBody(dto);
    const data: any = {};
    if (creating || has(body, 'title')) data.title = required(body.title, 'Título', 300);
    if (creating || has(body, 'description')) data.description = required(body.description, 'Descrição', 10000);
    if (creating || has(body, 'discoveredAt')) data.discoveredAt = requiredDate(body.discoveredAt, 'Data de deteção');
    if (has(body, 'severity')) data.severity = oneOf(body.severity, BREACH_SEVERITIES, 'Severidade');
    if (has(body, 'affectedDataSubjects')) {
      data.affectedDataSubjects = body.affectedDataSubjects === null || body.affectedDataSubjects === ''
        ? null
        : intBetween(body.affectedDataSubjects, 0, 2_000_000_000, 'Titulares afetados');
    }
    if (has(body, 'affectedDataCategories')) data.affectedDataCategories = stringList(body.affectedDataCategories, 'Categorias afetadas');
    if (has(body, 'supervisoryAuthorityNotifiedAt')) {
      data.supervisoryAuthorityNotifiedAt = date(body.supervisoryAuthorityNotifiedAt, 'Data de notificação à autoridade');
    }
    if (has(body, 'supervisoryAuthorityReference')) data.supervisoryAuthorityReference = text(body.supervisoryAuthorityReference, 300);
    if (has(body, 'dataSubjectsNotifiedAt')) data.dataSubjectsNotifiedAt = date(body.dataSubjectsNotifiedAt, 'Data de notificação aos titulares');
    if (has(body, 'containmentMeasures')) data.containmentMeasures = text(body.containmentMeasures, 10000);
    if (has(body, 'rootCause')) data.rootCause = text(body.rootCause, 10000);
    return data;
  }

  /** Nobody can be told of a breach before it is detected, nor at a time that has not come yet. */
  private assertNoticeDates(data: any, current?: { discoveredAt: Date; supervisoryAuthorityNotifiedAt: Date | null; dataSubjectsNotifiedAt: Date | null }) {
    // the form works to the minute
    const minute = (d: Date) => Math.floor(d.getTime() / 60_000);
    const discoveredAt: Date | undefined = data.discoveredAt ?? current?.discoveredAt;
    const notices = [
      ['supervisoryAuthorityNotifiedAt', 'Data de notificação à autoridade'],
      ['dataSubjectsNotifiedAt', 'Data de notificação aos titulares'],
    ] as const;
    for (const [key, label] of notices) {
      // only what this request changes: an older record stays editable elsewhere
      if (data[key] === undefined && data.discoveredAt === undefined) continue;
      const notifiedAt: Date | null | undefined = data[key] === undefined ? current?.[key] : data[key];
      if (!notifiedAt) continue;
      if (notifiedAt.getTime() > Date.now() + 5 * 60_000) throw new BadRequestException(`${label} não pode ser no futuro`);
      if (discoveredAt && minute(notifiedAt) < minute(discoveredAt)) {
        throw new BadRequestException(`${label} não pode ser anterior à data de deteção`);
      }
    }
  }

  async createBreach(dto: any, ownerId: string, organizationId: string) {
    const data = this.breachFields(dto, true);
    this.assertNoticeDates(data);
    const breach = await this.prisma.breachNotification.create({
      data: { ...data, ownerId, organizationId, status: 'IDENTIFIED' },
      include: { owner: { select: { id: true, firstName: true, lastName: true } } },
    });
    emitDomainEvent(organizationId, 'breach.reported', {
      id: breach.id, severity: (breach as any).severity, discoveredAt: breach.discoveredAt, status: breach.status,
    });
    return breach;
  }

  async findAllBreaches(organizationId: string) {
    return this.prisma.breachNotification.findMany({
      where: { organizationId },
      orderBy: { discoveredAt: 'desc' },
      include: { owner: { select: { id: true, firstName: true, lastName: true } } },
    });
  }

  async findOneBreach(id: string, organizationId: string) {
    const breach = await this.prisma.breachNotification.findFirst({
      where: { id, organizationId },
      include: { owner: { select: { id: true, firstName: true, lastName: true } } },
    });
    if (!breach) throw new NotFoundException('Breach notification not found');
    return breach;
  }

  async updateBreach(id: string, organizationId: string, dto: any) {
    const breach = await this.prisma.breachNotification.findFirst({ where: { id, organizationId } });
    if (!breach) throw new NotFoundException('Breach notification not found');
    const data = this.breachFields(dto, false);
    this.assertNoticeDates(data, breach);
    if (has(dto, 'status')) data.status = withAlias(dto.status, BREACH_STATUSES, BREACH_STATUS_ALIASES, 'Estado');
    if (has(dto, 'ownerId')) data.ownerId = await this.assertUser(organizationId, dto.ownerId, 'Responsável');
    return this.prisma.breachNotification.update({ where: { id }, data });
  }

  async removeBreach(id: string, organizationId: string) {
    const breach = await this.prisma.breachNotification.findFirst({ where: { id, organizationId } });
    if (!breach) throw new NotFoundException('Breach notification not found');
    return this.prisma.breachNotification.delete({ where: { id } });
  }

  // ── Article 30 ROPA report data ───────────────────────────────

  async getRopaReport(organizationId: string) {
    const activities = await this.prisma.dataProcessingActivity.findMany({
      where: { organizationId, status: 'ACTIVE' },
      orderBy: { name: 'asc' },
      include: { controller: { select: { firstName: true, lastName: true } } },
    });

    return {
      generatedAt: new Date(),
      organizationId,
      totalActivities: activities.length,
      activities: activities.map(a => ({
        ...a,
        controllerName: `${a.controller.firstName} ${a.controller.lastName}`,
      })),
    };
  }

  // ── DSAR (Data Subject Access Requests) ───────────────────────

  /** The editable fields of a request. Dates of reception, response and extension have their own rules. */
  private async dsarFields(organizationId: string, dto: any, current: any | null) {
    const has = (key: string) => dto?.[key] !== undefined;
    const data: any = {};
    if (!current || has('requestType')) data.requestType = oneOf(dto?.requestType, DSAR_TYPES, 'Tipo de pedido');
    if (!current || has('subjectName')) data.subjectName = required(dto?.subjectName, 'Nome do titular', 300);
    if (!current || has('subjectEmail')) {
      data.subjectEmail = required(dto?.subjectEmail, 'Email do titular', 320);
      if (!EMAIL_RE.test(data.subjectEmail)) throw new BadRequestException('Email do titular inválido');
    }
    if (has('subjectId')) data.subjectId = text(dto.subjectId, 200);
    if (has('description')) data.description = text(dto.description, 10000);
    if (has('responseNotes')) data.responseNotes = text(dto.responseNotes, 10000);
    if (has('extensionReason')) data.extensionReason = text(dto.extensionReason, 4000);
    if (has('identityVerified')) data.identityVerified = dto.identityVerified === true;
    if (has('dueAt') && dto.dueAt) data.dueAt = date(dto.dueAt, 'Prazo');
    if (has('receivedAt') && dto.receivedAt) data.receivedAt = date(dto.receivedAt, 'Data de receção');
    if (current && has('status')) data.status = oneOf(dto.status, DSAR_STATUSES, 'Estado');

    // Putting someone in charge is part of the add-on; keeping or clearing what is there is not.
    if (has('handlerId')) {
      const handlerId = text(dto.handlerId, 100);
      if (handlerId && handlerId !== (current?.handlerId ?? null)) {
        await assertDsarAddon(this.licensing, organizationId);
        const user = await (this.prisma as any).user.findFirst({ where: { id: handlerId, organizationId } });
        if (!user) throw new BadRequestException('Responsável não pertence à organização');
      }
      data.handlerId = handlerId;
    }
    return data;
  }

  async createDsar(dto: any, organizationId: string, user?: Actor) {
    const data = await this.dsarFields(organizationId, dto, null);
    const receivedAt: Date = data.receivedAt ?? new Date();
    assertReceived(receivedAt);
    const created = await this.prisma.dataSubjectRequest.create({
      data: {
        ...data,
        organizationId,
        // the time to answer runs from the reception of the request, not from its registration here
        dueAt: data.dueAt ?? dsarDefaultDue(receivedAt),
        receivedAt,
      },
      include: { handler: { select: { id: true, firstName: true, lastName: true } } },
    });
    await recordDsarEvent(this.prisma, created.id, 'CREATED', user, 'Registado na aplicação');
    emitDomainEvent(organizationId, 'dsar.received', { id: created.id, requestType: created.requestType, dueAt: created.dueAt });
    return created;
  }

  async findAllDsars(organizationId: string, status?: unknown) {
    const wanted = statusFilter(status, DSAR_STATUSES, 'Estado');
    return this.prisma.dataSubjectRequest.findMany({
      where: { organizationId, ...(wanted && { status: wanted }) },
      orderBy: { receivedAt: 'desc' },
      include: { handler: { select: { id: true, firstName: true, lastName: true } } },
    });
  }

  async findOneDsar(id: string, organizationId: string) {
    const dsar = await this.prisma.dataSubjectRequest.findFirst({
      where: { id, organizationId },
      include: { handler: { select: { id: true, firstName: true, lastName: true } } },
    });
    if (!dsar) throw new NotFoundException('DSAR not found');
    return dsar;
  }

  async updateDsar(id: string, organizationId: string, dto: any, user?: Actor) {
    const dsar = await this.prisma.dataSubjectRequest.findFirst({ where: { id, organizationId } });
    if (!dsar) throw new NotFoundException('DSAR not found');
    const data = await this.dsarFields(organizationId, dto, dsar);
    // The response date is set by the server when the request is closed: a refusal is also an answer (Art. 12(4)).
    if (data.status && data.status !== dsar.status && CLOSED_STATUSES.includes(data.status) && !dsar.respondedAt) {
      data.respondedAt = new Date();
    }
    // the form sends the day only: saving it again is not a change of deadline
    const day = (d: Date) => d.toISOString().slice(0, 10);
    const receivedChanged = !!data.receivedAt && day(dsar.receivedAt) !== day(data.receivedAt);
    if (receivedChanged) {
      assertReceived(data.receivedAt);
      const answeredAt: Date | null | undefined = data.respondedAt ?? dsar.respondedAt;
      if (answeredAt && day(data.receivedAt) > day(answeredAt)) {
        throw new BadRequestException('A data de receção não pode ser posterior à data de resposta');
      }
      // a deadline that was still the default one follows the date of reception; one chosen or extended stays
      const followsReception = !dsar.extendedAt && !!dsar.dueAt && day(dsar.dueAt) === day(dsarDefaultDue(dsar.receivedAt));
      if (followsReception && (!data.dueAt || day(data.dueAt) === day(dsar.dueAt))) data.dueAt = dsarDefaultDue(data.receivedAt);
    } else {
      delete data.receivedAt;
    }
    const dueChanged = !!data.dueAt && (!dsar.dueAt || day(dsar.dueAt) !== day(data.dueAt));
    if (dueChanged) data.reminderStage = null;
    else delete data.dueAt;

    const updated = await this.prisma.dataSubjectRequest.update({
      where: { id },
      data,
      include: { handler: { select: { id: true, firstName: true, lastName: true } } },
    });

    if (data.status && data.status !== dsar.status) {
      await recordDsarEvent(this.prisma, id, 'STATUS_CHANGED', user, `${dsar.status} → ${data.status}`);
    }
    if (receivedChanged) {
      await recordDsarEvent(this.prisma, id, 'RECEIVED_CHANGED', user, `${day(dsar.receivedAt)} → ${day(data.receivedAt)}`);
    }
    if (dueChanged) {
      await recordDsarEvent(this.prisma, id, 'DUE_CHANGED', user, `${dsar.dueAt ? day(dsar.dueAt) : '—'} → ${day(data.dueAt)}`);
    }
    if (data.handlerId !== undefined && data.handlerId !== (dsar.handlerId ?? null)) {
      const handler = (updated as any).handler;
      await recordDsarEvent(this.prisma, id, 'HANDLER_CHANGED', user, handler ? `${handler.firstName} ${handler.lastName}` : '—');
    }
    if (data.responseNotes !== undefined && data.responseNotes !== (dsar.responseNotes ?? null)) {
      await recordDsarEvent(this.prisma, id, 'NOTES_CHANGED', user);
    }
    return updated;
  }

  async removeDsar(id: string, organizationId: string) {
    const dsar = await this.prisma.dataSubjectRequest.findFirst({ where: { id, organizationId } });
    if (!dsar) throw new NotFoundException('DSAR not found');
    const sent = await (this.prisma as any).dsarMessage?.count({ where: { requestId: id } });
    if (sent) throw new BadRequestException('O pedido tem comunicações registadas como comprovativo e não pode ser apagado');
    return this.prisma.dataSubjectRequest.delete({ where: { id } });
  }

  async getDsarStats(organizationId: string) {
    const now = new Date();
    const [all, overdue] = await Promise.all([
      this.prisma.dataSubjectRequest.groupBy({
        by: ['status'],
        where: { organizationId },
        _count: true,
      }),
      this.prisma.dataSubjectRequest.count({
        where: {
          organizationId,
          dueAt: { lt: now },
          status: { notIn: CLOSED_STATUSES as any },
        },
      }),
    ]);
    return {
      byStatus: all.reduce((acc: any, a) => ({ ...acc, [a.status]: a._count }), {}),
      total: all.reduce((s, a) => s + a._count, 0),
      overdue,
    };
  }

  // ── Consent Records ───────────────────────────────────────────

  /** `status` and `withdrawnAt` are not set here: a consent is revoked through the withdraw route. */
  private async consentFields(organizationId: string, dto: unknown, current: any | null) {
    const body = asBody(dto);
    const data: any = {};
    if (!current || has(body, 'subjectEmail')) {
      data.subjectEmail = required(body.subjectEmail, 'Email do titular', 320);
      if (data.subjectEmail !== current?.subjectEmail && !EMAIL_RE.test(data.subjectEmail)) {
        throw new BadRequestException('Email do titular inválido');
      }
    }
    if (!current || has(body, 'purpose')) data.purpose = required(body.purpose, 'Finalidade', 4000);
    if (has(body, 'legalBasis')) {
      // the column is free text: keep what older records have, check what is new
      data.legalBasis = body.legalBasis === current?.legalBasis ? body.legalBasis : oneOf(body.legalBasis, LEGAL_BASES, 'Base legal');
    }
    if (has(body, 'subjectName')) data.subjectName = text(body.subjectName, 300);
    if (has(body, 'consentMethod')) data.consentMethod = text(body.consentMethod, 100);
    if (has(body, 'ipAddress')) data.ipAddress = text(body.ipAddress, 100);
    if (has(body, 'version')) data.version = text(body.version, 100);
    if (has(body, 'notes')) data.notes = text(body.notes, 10000);
    const consentedAt = date(body.consentedAt, 'Data do consentimento');
    if (consentedAt) data.consentedAt = consentedAt;
    if (has(body, 'expiresAt')) data.expiresAt = date(body.expiresAt, 'Data de expiração');
    if (has(body, 'activityId')) {
      data.activityId = text(body.activityId, 100);
      if (data.activityId) await this.assertActivity(organizationId, data.activityId);
    }
    return data;
  }

  async createConsent(dto: any, organizationId: string) {
    const data = await this.consentFields(organizationId, dto, null);
    return this.prisma.consentRecord.create({
      data: { ...data, organizationId, consentedAt: data.consentedAt ?? new Date() },
    });
  }

  async findAllConsents(organizationId: string, status?: unknown) {
    const wanted = statusFilter(status, CONSENT_STATUSES, 'Estado');
    return this.prisma.consentRecord.findMany({
      where: { organizationId, ...(wanted && { status: wanted }) },
      orderBy: { consentedAt: 'desc' },
      include: { activity: { select: { id: true, name: true } } },
    });
  }

  async findOneConsent(id: string, organizationId: string) {
    const record = await this.prisma.consentRecord.findFirst({
      where: { id, organizationId },
      include: { activity: { select: { id: true, name: true, purpose: true } } },
    });
    if (!record) throw new NotFoundException('Consent record not found');
    return record;
  }

  async updateConsent(id: string, organizationId: string, dto: any) {
    const record = await this.prisma.consentRecord.findFirst({ where: { id, organizationId } });
    if (!record) throw new NotFoundException('Consent record not found');
    const data = await this.consentFields(organizationId, dto, record);
    return this.prisma.consentRecord.update({ where: { id }, data });
  }

  async withdrawConsent(id: string, organizationId: string) {
    const record = await this.prisma.consentRecord.findFirst({ where: { id, organizationId } });
    if (!record) throw new NotFoundException('Consent record not found');
    return this.prisma.consentRecord.update({
      where: { id },
      data: { status: 'WITHDRAWN', withdrawnAt: new Date() },
    });
  }

  async removeConsent(id: string, organizationId: string) {
    const record = await this.prisma.consentRecord.findFirst({ where: { id, organizationId } });
    if (!record) throw new NotFoundException('Consent record not found');
    return this.prisma.consentRecord.delete({ where: { id } });
  }

  // ── Public DSAR Portal ────────────────────────────────────────

  async getPublicDsarInfo(orgSlug: string) {
    const org = await this.prisma.organization.findUnique({
      where: { slug: orgSlug },
      select: { id: true, name: true, logoUrl: true, country: true },
    });
    if (!org) throw new NotFoundException('Organisation not found');
    return {
      orgName: org.name,
      logoUrl: org.logoUrl,
      requestTypes: [
        { type: 'ACCESS',       label: 'Direito de Acesso (Art. 15)',           description: 'Obter cópia dos seus dados pessoais' },
        { type: 'RECTIFICATION', label: 'Direito de Retificação (Art. 16)',    description: 'Corrigir dados inexatos ou incompletos' },
        { type: 'ERASURE',      label: 'Direito ao Apagamento (Art. 17)',       description: 'Solicitar a eliminação dos seus dados' },
        { type: 'RESTRICTION',  label: 'Direito de Limitação (Art. 18)',        description: 'Limitar o tratamento dos seus dados' },
        { type: 'PORTABILITY',  label: 'Direito à Portabilidade (Art. 20)',     description: 'Receber os seus dados em formato estruturado' },
        { type: 'OBJECTION',    label: 'Direito de Oposição (Art. 21)',         description: 'Opor-se ao tratamento dos seus dados' },
        { type: 'AUTOMATED',    label: 'Decisões Automatizadas (Art. 22)',      description: 'Não ficar sujeito a uma decisão tomada apenas por meios automatizados' },
      ],
    };
  }

  /** `lang`: the language the person was reading the form in, for the confirmation e-mail. */
  async submitPublicDsar(orgSlug: string, dto: any, lang: Lang = 'pt') {
    const org = await this.prisma.organization.findUnique({
      where: { slug: orgSlug },
      select: { id: true, name: true },
    });
    if (!org) throw new NotFoundException('Organisation not found');

    if (!dto?.subjectEmail || !dto?.type) {
      throw new BadRequestException('Email e tipo de pedido são obrigatórios');
    }
    const requestType = oneOf(dto.type, DSAR_TYPES, 'Tipo de pedido');
    const subjectEmail = required(dto.subjectEmail, 'Email', 320);
    if (!EMAIL_RE.test(subjectEmail)) throw new BadRequestException('Email inválido');
    const subjectName = text(dto.subjectName, 200);

    const dsar = await this.prisma.dataSubjectRequest.create({
      data: {
        organizationId: org.id,
        requestType:    requestType as any,
        subjectName:    subjectName || 'Não fornecido',
        subjectEmail,
        description:    text(dto.description, 5000),
        status:         'RECEIVED' as any,
        receivedAt:     new Date(),
        dueAt:          dsarDefaultDue(new Date()),
      },
    });
    await recordDsarEvent(this.prisma, dsar.id, 'CREATED', null, 'Recebido pelo formulário público');
    emitDomainEvent(org.id, 'dsar.received', { id: dsar.id, requestType: dsar.requestType, dueAt: dsar.dueAt });
    // not awaited: the person who asked does not wait for the mail server, and a failed alert does not lose the request
    void alertDsarReceived(this.prisma, this.mail, { id: dsar.id, organizationId: org.id, requestType, dueAt: dsar.dueAt });

    // Send confirmation email to requester. The page only says so when it really left: without a mail provider nothing is sent.
    let confirmationSent = false;
    if (this.mail.getMode() !== 'stub') {
      try {
        await this.mail.sendDsarConfirmation(subjectEmail, subjectName, org.name, dsar.id, lang);
        confirmationSent = true;
      } catch { /* best-effort */ }
    }

    return {
      success: true,
      confirmationSent,
      requestId: dsar.id,
      message: 'O seu pedido foi registado. Receberá uma resposta no prazo de 30 dias conforme o RGPD.',
      dueDate: dsar.dueAt,
    };
  }
}
