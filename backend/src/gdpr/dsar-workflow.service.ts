// ── DSAR workflow: identity, extension, response and proof ───
import { createHash } from 'crypto';
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { MailService } from '../common/mail/mail.service';
import { StorageService } from '../common/storage/storage.service';
import { LicensingService } from '../licensing/licensing.service';
import { safeFileName } from '../common/storage/upload-rules';
import { date, intBetween, oneOf, required, text } from '../common/utils/input';
import {
  Actor, CLOSED_STATUSES, actorName, addMonths, assertDsarAddon, endOfDay, hasDsarAddon,
  recordDsarEvent, startOfDay,
} from './dsar-common';

export const DSAR_FILE_MAX_BYTES = 10 * 1024 * 1024;
export const DSAR_MAX_FILES = 20;
export const DSAR_EMAIL_MAX_BYTES = 10 * 1024 * 1024;
export const DSAR_FILE_EXT = ['pdf', 'doc', 'docx', 'odt', 'xls', 'xlsx', 'ods', 'csv', 'txt', 'png', 'jpg', 'jpeg'];
export const isAllowedDsarFile = (name: string): boolean =>
  DSAR_FILE_EXT.includes((name.split('.').pop() || '').toLowerCase());

export const IDENTITY_METHODS = ['DOCUMENT', 'ACCOUNT', 'CONTACT_MATCH', 'IDENTITY_VERIFICATION', 'OTHER'] as const;

const FILE_FIELDS = { id: true, fileName: true, size: true, sha256: true, messageId: true, uploadedByName: true, createdAt: true };

@Injectable()
export class DsarWorkflowService {
  private readonly logger = new Logger(DsarWorkflowService.name);

  constructor(
    private prisma: PrismaService,
    private mail: MailService,
    private storage: StorageService,
    private licensing: LicensingService,
  ) {}

  private get db(): any {
    return this.prisma as any;
  }

  async features(organizationId: string) {
    const org = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { slug: true } });
    return {
      addonActive: await hasDsarAddon(this.licensing, organizationId),
      publicFormPath: org?.slug ? `/dsar/${org.slug}` : null,
      emailAvailable: this.mail.getMode() !== 'stub',
    };
  }

  /** People who can be put in charge of a request. */
  handlers(organizationId: string) {
    return this.db.user.findMany({
      where: { organizationId, status: 'ACTIVE' },
      select: { id: true, firstName: true, lastName: true },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });
  }

  /** Approved identity checks that can be given as evidence of who the requester is. */
  verifications(organizationId: string) {
    return this.db.identityVerification.findMany({
      where: { organizationId, status: 'APPROVED', subjectType: 'INDIVIDUAL' },
      select: { id: true, subjectName: true, decidedAt: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  private async own(id: string, organizationId: string) {
    const request = await this.db.dataSubjectRequest.findFirst({ where: { id, organizationId } });
    if (!request) throw new NotFoundException('Pedido não encontrado');
    return request;
  }

  private assertOpen(request: { status: string }) {
    if (CLOSED_STATUSES.includes(request.status)) {
      throw new BadRequestException('O pedido está fechado. Reabra-o para continuar.');
    }
  }

  /** Everything recorded about a request. Readable with or without the add-on. */
  async file(id: string, organizationId: string) {
    const request = await this.db.dataSubjectRequest.findFirst({
      where: { id, organizationId },
      include: {
        handler: { select: { id: true, firstName: true, lastName: true } },
        organization: { select: { name: true } },
        events: { orderBy: { createdAt: 'asc' } },
        messages: { orderBy: { sentAt: 'asc' } },
        attachments: { orderBy: { createdAt: 'asc' }, select: FILE_FIELDS },
      },
    });
    if (!request) throw new NotFoundException('Pedido não encontrado');
    return request;
  }

  async verifyIdentity(id: string, dto: any, user: Actor) {
    const organizationId = user.organizationId as string;
    await assertDsarAddon(this.licensing, organizationId);
    const request = await this.own(id, organizationId);

    const method = oneOf(dto?.method, IDENTITY_METHODS, 'Método');
    let reference = text(dto?.reference, 500);
    let detail = reference;
    if (method === 'IDENTITY_VERIFICATION') {
      const verification = reference
        ? await this.db.identityVerification.findFirst({ where: { id: reference, organizationId, status: 'APPROVED' } })
        : null;
      if (!verification) throw new BadRequestException('Escolha uma verificação de identidade aprovada');
      reference = verification.id;
      detail = verification.subjectName;
    } else if (method === 'OTHER' && !reference) {
      throw new BadRequestException('Descreva como confirmou a identidade');
    }

    const updated = await this.db.dataSubjectRequest.update({
      where: { id: request.id },
      data: {
        identityVerified: true,
        identityMethod: method,
        identityReference: reference,
        identityVerifiedAt: new Date(),
        identityVerifiedBy: actorName(user),
      },
    });
    await recordDsarEvent(this.db, request.id, 'IDENTITY_VERIFIED', user, [method, detail].filter(Boolean).join(' · '));
    return updated;
  }

  /**
   * Art. 12(3): up to two further months, and the data subject is told, with the reasons, within one month of
   * receipt. The notice goes by email from here, or the person records when it was given by other means.
   */
  async extend(id: string, dto: any, user: Actor, now = new Date()) {
    const organizationId = user.organizationId as string;
    await assertDsarAddon(this.licensing, organizationId);
    const request = await this.own(id, organizationId);
    this.assertOpen(request);
    if (request.extendedAt) throw new BadRequestException('O prazo deste pedido já foi prorrogado');

    const months = intBetween(dto?.months, 1, 2, 'Meses');
    const reason = required(dto?.reason, 'Justificação', 4000);
    const sendEmail = dto?.sendEmail === true;
    const informedAt = sendEmail ? now : date(dto?.informedAt, 'Data em que o titular foi informado');
    if (!informedAt) throw new BadRequestException('Indique quando o titular foi informado');
    if (informedAt > endOfDay(now)) throw new BadRequestException('A data não pode ser futura');
    if (informedAt < startOfDay(request.receivedAt)) {
      throw new BadRequestException('A data não pode ser anterior à receção do pedido');
    }
    const limit = endOfDay(addMonths(request.receivedAt, 1));
    if (informedAt > limit) {
      throw new BadRequestException(
        `A prorrogação tem de ser comunicada no prazo de um mês a contar da receção (até ${pt(limit)}).`,
      );
    }

    const dueAt = addMonths(request.dueAt, months);
    const subject = 'Prorrogação do prazo de resposta ao seu pedido RGPD';
    const body = [
      `O prazo de resposta ao seu pedido foi prorrogado por ${months === 1 ? 'um mês' : 'dois meses'}, até ${pt(dueAt)}.`,
      '',
      'Motivo:',
      reason,
    ].join('\n');
    if (sendEmail) await this.deliver(request, subject, body, [], user);

    const updated = await this.db.dataSubjectRequest.update({
      where: { id: request.id },
      data: {
        dueAt,
        originalDueAt: request.dueAt,
        extendedAt: now,
        extensionMonths: months,
        extensionReason: reason,
        extensionInformedAt: informedAt,
        reminderStage: null,
      },
    });
    await this.db.dsarMessage.create({
      data: {
        requestId: request.id,
        kind: 'EXTENSION',
        channel: sendEmail ? 'EMAIL' : 'OTHER',
        recipient: sendEmail ? request.subjectEmail : (text(dto?.recipient, 300) ?? 'Informado por outro meio'),
        subject,
        body,
        sentAt: informedAt,
        sentByName: actorName(user),
      },
    });
    await recordDsarEvent(this.db, request.id, 'DEADLINE_EXTENDED', user, `${pt(request.dueAt)} → ${pt(dueAt)} · ${reason}`);
    return updated;
  }

  // ── Files ────────────────────────────────────────────────────

  async addAttachment(id: string, file: Express.Multer.File | undefined, user: Actor) {
    const organizationId = user.organizationId as string;
    await assertDsarAddon(this.licensing, organizationId);
    const request = await this.own(id, organizationId);
    if (!file) throw new BadRequestException('Ficheiro em falta');
    const fileName = safeFileName(file.originalname);
    if (!isAllowedDsarFile(fileName)) {
      throw new BadRequestException(`Tipo de ficheiro não permitido. Permitidos: ${DSAR_FILE_EXT.join(', ')}`);
    }
    if (file.size > DSAR_FILE_MAX_BYTES) throw new BadRequestException('Ficheiro demasiado grande (máx. 10 MB)');
    const count = await this.db.dsarAttachment.count({ where: { requestId: request.id } });
    if (count >= DSAR_MAX_FILES) throw new BadRequestException(`No máximo ${DSAR_MAX_FILES} ficheiros por pedido`);

    const stored = await this.storage.uploadFile(file.buffer, fileName, 'application/octet-stream', 'dsar');
    const saved = await this.db.dsarAttachment.create({
      data: {
        requestId: request.id,
        fileName,
        mimeType: String(file.mimetype).slice(0, 150),
        size: file.size,
        sha256: createHash('sha256').update(file.buffer).digest('hex'),
        storageKey: stored.key,
        uploadedByName: actorName(user),
      },
      select: FILE_FIELDS,
    });
    await recordDsarEvent(this.db, request.id, 'FILE_ADDED', user, fileName);
    return saved;
  }

  async getAttachment(id: string, attachmentId: string, organizationId: string) {
    await this.own(id, organizationId);
    const file = await this.db.dsarAttachment.findFirst({ where: { id: attachmentId, requestId: id } });
    if (!file) throw new NotFoundException('Anexo não encontrado');
    return { buffer: await this.read(file.storageKey), fileName: file.fileName as string };
  }

  /** A file that went out with a message is part of the proof and stays. */
  async removeAttachment(id: string, attachmentId: string, user: Actor) {
    await this.own(id, user.organizationId as string);
    const file = await this.db.dsarAttachment.findFirst({ where: { id: attachmentId, requestId: id } });
    if (!file) throw new NotFoundException('Anexo não encontrado');
    if (file.messageId) throw new BadRequestException('Este ficheiro foi enviado ao titular e fica como comprovativo');
    await this.db.dsarAttachment.delete({ where: { id: file.id } });
    await this.storage.deleteFile(file.storageKey).catch(() => undefined);
    await recordDsarEvent(this.db, id, 'FILE_REMOVED', user, file.fileName);
    return { success: true };
  }

  private async read(storageKey: string): Promise<Buffer> {
    const buffer = this.storage.readLocalFile(storageKey) ?? (await this.storage.readS3Buffer(storageKey));
    if (!buffer) throw new NotFoundException('Ficheiro não encontrado no armazenamento');
    return buffer;
  }

  // ── Response ─────────────────────────────────────────────────

  /** Sends the response (or records one sent by other means) and keeps what was sent. */
  async respond(id: string, dto: any, user: Actor, now = new Date()) {
    const organizationId = user.organizationId as string;
    await assertDsarAddon(this.licensing, organizationId);
    const request = await this.own(id, organizationId);
    this.assertOpen(request);

    const channel = oneOf(dto?.channel, ['EMAIL', 'OTHER'] as const, 'Canal');
    const subject = required(dto?.subject, 'Assunto', 200).replace(/[\r\n]+/g, ' ');
    const body = required(dto?.body, 'Resposta', 20000);
    const ids: string[] = Array.isArray(dto?.attachmentIds) ? dto.attachmentIds.slice(0, DSAR_MAX_FILES).map(String) : [];
    const files = ids.length
      ? await this.db.dsarAttachment.findMany({ where: { id: { in: ids }, requestId: request.id, messageId: null } })
      : [];
    if (files.length !== new Set(ids).size) throw new BadRequestException('Há anexos que não pertencem a este pedido');

    let sentAt = now;
    let recipient = request.subjectEmail as string;
    if (channel === 'EMAIL') {
      const total = files.reduce((sum: number, f: any) => sum + f.size, 0);
      if (total > DSAR_EMAIL_MAX_BYTES) throw new BadRequestException('Os anexos do email não podem passar 10 MB no total');
      const attachments = await Promise.all(
        files.map(async (f: any) => ({ filename: f.fileName as string, content: await this.read(f.storageKey) })),
      );
      await this.deliver(request, subject, body, attachments, user);
    } else {
      recipient = required(dto?.recipient, 'Como e para onde foi enviada', 300);
      const given = date(dto?.sentAt, 'Data de envio');
      if (!given) throw new BadRequestException('Indique a data de envio');
      if (given > endOfDay(now)) throw new BadRequestException('A data de envio não pode ser futura');
      if (given < startOfDay(request.receivedAt)) {
        throw new BadRequestException('A data de envio não pode ser anterior à receção do pedido');
      }
      sentAt = given;
    }

    const message = await this.db.dsarMessage.create({
      data: { requestId: request.id, kind: 'RESPONSE', channel, recipient, subject, body, sentAt, sentByName: actorName(user) },
    });
    if (files.length) {
      await this.db.dsarAttachment.updateMany({ where: { id: { in: ids }, requestId: request.id }, data: { messageId: message.id } });
    }
    const complete = dto?.complete !== false;
    if (complete) {
      await this.db.dataSubjectRequest.update({
        where: { id: request.id },
        data: { status: 'COMPLETED', respondedAt: request.respondedAt ?? sentAt },
      });
    }
    await recordDsarEvent(this.db, request.id, 'RESPONSE_SENT', user, `${channel === 'EMAIL' ? 'Email' : 'Outro meio'} · ${recipient}`);
    return { message, completed: complete };
  }

  /** Nothing is recorded as sent unless the mail server accepted it. */
  private async deliver(
    request: any,
    subject: string,
    body: string,
    attachments: Array<{ filename: string; content: Buffer }>,
    user: Actor,
  ) {
    if (this.mail.getMode() === 'stub') {
      throw new BadRequestException('O envio de email não está configurado. Envie por outro meio e registe o envio.');
    }
    const org = await this.prisma.organization.findUnique({ where: { id: request.organizationId }, select: { name: true } });
    try {
      await this.mail.sendDsarMessage(request.subjectEmail, {
        subject,
        body,
        orgName: org?.name ?? '',
        reference: String(request.id).substring(0, 8).toUpperCase(),
        replyTo: user.email,
        attachments,
      });
    } catch (e: any) {
      this.logger.error(`DSAR email failed for request ${request.id}: ${e?.message}`);
      throw new BadRequestException('O email não foi enviado. Nada ficou registado; tente de novo.');
    }
  }
}

const pt = (d: Date) => d.toLocaleDateString('pt-PT', { timeZone: 'Europe/Lisbon' });
