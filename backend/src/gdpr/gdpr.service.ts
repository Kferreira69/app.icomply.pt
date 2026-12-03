import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { MailService } from '../common/mail/mail.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { CreateProcessingActivityDto } from './dto/create-processing-activity.dto';
import { LicensingService } from '../licensing/licensing.service';
import { date, oneOf, required, text } from '../common/utils/input';
import {
  Actor, CLOSED_STATUSES, DSAR_STATUSES, DSAR_TYPES, EMAIL_RE, assertDsarAddon, recordDsarEvent,
} from './dsar-common';
import { ProcessingActivityStatus, DpiaStatus, DpiaOutcome, BreachStatus, BreachSeverity } from '../generated/prisma/client';

@Injectable()
export class GdprService {
  constructor(
    private prisma: PrismaService,
    private mail: MailService,
    private licensing: LicensingService,
  ) {}

  // ── Dashboard stats ───────────────────────────────────────────

  async getDashboard(organizationId: string) {
    const [activities, dpias, breaches] = await Promise.all([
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
    };
  }

  // ── Processing Activities (ROPA — Article 30) ─────────────────

  async createActivity(dto: CreateProcessingActivityDto, controllerId: string, organizationId: string) {
    return this.prisma.dataProcessingActivity.create({
      data: { ...dto, controllerId, organizationId },
      include: {
        controller: { select: { id: true, firstName: true, lastName: true } },
        _count: { select: { dpias: true } },
      },
    });
  }

  async findAllActivities(organizationId: string, status?: ProcessingActivityStatus) {
    return this.prisma.dataProcessingActivity.findMany({
      where: { organizationId, ...(status && { status }) },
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

  async updateActivity(id: string, organizationId: string, data: Partial<CreateProcessingActivityDto>) {
    const activity = await this.prisma.dataProcessingActivity.findFirst({ where: { id, organizationId } });
    if (!activity) throw new NotFoundException('Processing activity not found');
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

  async createDpia(dto: any, ownerId: string, organizationId: string) {
    return this.prisma.dpia.create({
      data: { ...dto, ownerId, organizationId, status: DpiaStatus.DRAFT },
      include: {
        owner: { select: { id: true, firstName: true, lastName: true } },
        activity: { select: { id: true, name: true } },
      },
    });
  }

  async findAllDpias(organizationId: string, status?: DpiaStatus) {
    return this.prisma.dpia.findMany({
      where: { organizationId, ...(status && { status }) },
      orderBy: { updatedAt: 'desc' },
      include: {
        owner: { select: { id: true, firstName: true, lastName: true } },
        activity: { select: { id: true, name: true } },
      },
    });
  }

  async findOneDpia(id: string, organizationId: string) {
    const dpia = await this.prisma.dpia.findFirst({
      where: { id, organizationId },
      include: {
        owner: { select: { id: true, firstName: true, lastName: true } },
        activity: { select: { id: true, name: true, purpose: true, legalBasis: true } },
      },
    });
    if (!dpia) throw new NotFoundException('DPIA not found');
    return dpia;
  }

  async updateDpia(id: string, organizationId: string, data: any) {
    const dpia = await this.prisma.dpia.findFirst({ where: { id, organizationId } });
    if (!dpia) throw new NotFoundException('DPIA not found');
    return this.prisma.dpia.update({
      where: { id },
      data,
      include: { owner: { select: { id: true, firstName: true, lastName: true } } },
    });
  }

  async removeDpia(id: string, organizationId: string) {
    const dpia = await this.prisma.dpia.findFirst({ where: { id, organizationId } });
    if (!dpia) throw new NotFoundException('DPIA not found');
    return this.prisma.dpia.delete({ where: { id } });
  }

  // ── Breach Notifications ──────────────────────────────────────

  async createBreach(dto: any, ownerId: string, organizationId: string) {
    return this.prisma.breachNotification.create({
      data: { ...dto, ownerId, organizationId, status: BreachStatus.IDENTIFIED },
      include: { owner: { select: { id: true, firstName: true, lastName: true } } },
    });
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

  async updateBreach(id: string, organizationId: string, data: any) {
    const breach = await this.prisma.breachNotification.findFirst({ where: { id, organizationId } });
    if (!breach) throw new NotFoundException('Breach notification not found');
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
    // Default: 30 days (Art. 12 GDPR)
    const created = await this.prisma.dataSubjectRequest.create({
      data: {
        ...data,
        organizationId,
        dueAt: data.dueAt ?? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        receivedAt: data.receivedAt ?? new Date(),
      },
      include: { handler: { select: { id: true, firstName: true, lastName: true } } },
    });
    await recordDsarEvent(this.prisma, created.id, 'CREATED', user, 'Registado na aplicação');
    return created;
  }

  async findAllDsars(organizationId: string, status?: string) {
    return this.prisma.dataSubjectRequest.findMany({
      where: { organizationId, ...(status && { status: status as any }) },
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
    // The response date is set by the server when the request is completed.
    if (data.status === 'COMPLETED' && !dsar.respondedAt) data.respondedAt = new Date();
    // the form sends the day only: saving it again is not a change of deadline
    const day = (d: Date) => d.toISOString().slice(0, 10);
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

  async createConsent(dto: any, organizationId: string) {
    return this.prisma.consentRecord.create({
      data: {
        ...dto,
        organizationId,
        consentedAt: dto.consentedAt ? new Date(dto.consentedAt) : new Date(),
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : undefined,
      },
    });
  }

  async findAllConsents(organizationId: string, status?: string) {
    return this.prisma.consentRecord.findMany({
      where: { organizationId, ...(status && { status: status as any }) },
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

  async updateConsent(id: string, organizationId: string, data: any) {
    const record = await this.prisma.consentRecord.findFirst({ where: { id, organizationId } });
    if (!record) throw new NotFoundException('Consent record not found');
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
      ],
    };
  }

  async submitPublicDsar(orgSlug: string, dto: any) {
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
        dueAt:          new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days (Art. 12 GDPR)
      },
    });
    await recordDsarEvent(this.prisma, dsar.id, 'CREATED', null, 'Recebido pelo formulário público');

    // Send confirmation email to requester
    try {
      await this.mail.sendDsarConfirmation(subjectEmail, subjectName || 'Titular', org.name, dsar.id);
    } catch { /* best-effort */ }

    return {
      success: true,
      requestId: dsar.id,
      message: 'O seu pedido foi registado. Receberá uma resposta no prazo de 30 dias conforme o RGPD.',
      dueDate: dsar.dueAt,
    };
  }
}
