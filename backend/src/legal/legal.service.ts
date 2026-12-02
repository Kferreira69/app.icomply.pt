import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import { PrismaService } from '../common/prisma/prisma.service';
import { MailService } from '../common/mail/mail.service';
import type {
  AcceptDpaDto, NoticeKind, PublishDpaDto, PublishNoticeDto, RecordSignedDpaDto,
} from './dto/legal.dto';

/** Days between publishing a notice and the change taking effect (the DPA promises it: decision of 2026-12-02). */
export const NOTICE_DAYS = 30;
const KINDS_WITH_NOTICE_PERIOD: NoticeKind[] = ['SUBPROCESSOR', 'DPA', 'PRIVACY'];
const PLATFORM_ORG = 'contemporary constellation';
const DAY = 86_400_000;

export interface Actor { userId: string; organizationId: string; role: string }

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const day = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Notices to customers (in the application and by email, with proof of reading and a right to object) and
 * acceptance of the data processing agreement (in the application, or a signed PDF recorded by the platform).
 */
@Injectable()
export class LegalService {
  private readonly logger = new Logger(LegalService.name);

  constructor(private prisma: PrismaService, private mail: MailService, private config: ConfigService) {}

  private get db(): any { return this.prisma; }
  private get dpoEmail() { return this.config.get<string>('LEGAL_DPO_EMAIL') || 'dpo@icomply.pt'; }

  // ── Who is who ───────────────────────────────────────────────

  async assertPlatformAdmin(userId: string) {
    const user = await this.db.user.findUnique({ where: { id: userId }, include: { organization: { select: { name: true } } } });
    if (!user || user.role !== 'SUPER_ADMIN' || !user.organization.name.toLowerCase().includes(PLATFORM_ORG)) {
      throw new ForbiddenException('Acesso restrito ao backoffice da Contemporary Constellation');
    }
  }

  private async isCustomerAdmin(actor: Actor) {
    if (actor.role !== 'ADMIN' && actor.role !== 'SUPER_ADMIN') return false;
    const org = await this.db.organization.findUnique({ where: { id: actor.organizationId }, select: { name: true } });
    return !!org && !org.name.toLowerCase().includes(PLATFORM_ORG);
  }

  // ── DPA ──────────────────────────────────────────────────────

  /** The latest version that customers must accept (minor versions do not ask for a new acceptance). */
  private requiredVersion() {
    return this.db.dpaVersion.findFirst({
      where: { requiresAcceptance: true },
      orderBy: { publishedAt: 'desc' },
      select: { version: true, publishedAt: true, sha256: true },
    });
  }

  /** The organisation's acceptance that covers `required`: that version or a newer one. */
  private async acceptanceFor(organizationId: string, required: { publishedAt: Date }) {
    const covering = await this.db.dpaVersion.findMany({
      where: { publishedAt: { gte: required.publishedAt } },
      select: { version: true },
    });
    return this.db.dpaAcceptance.findFirst({
      where: { organizationId, version: { in: covering.map((v: any) => v.version) } },
      orderBy: { signedAt: 'desc' },
      select: { version: true, method: true, signerName: true, signerRole: true, signedAt: true },
    });
  }

  async status(actor: Actor) {
    const admin = await this.isCustomerAdmin(actor);
    const required = await this.requiredVersion();
    const accepted = required ? await this.acceptanceFor(actor.organizationId, required) : null;
    const org = await this.db.organization.findUnique({ where: { id: actor.organizationId }, select: { name: true } });
    if (admin) await this.addressOpenNotices(actor);
    const unread = await this.db.legalNoticeReceipt.count({ where: { userId: actor.userId, readAt: null } });
    return {
      dpa: {
        required: admin && !!required && !accepted,
        version: required?.version ?? null,
        accepted,
        organizationName: org?.name ?? '',
      },
      unreadNotices: unread,
    };
  }

  async currentDpaPdf() {
    const latest = await this.db.dpaVersion.findFirst({ orderBy: { publishedAt: 'desc' } });
    if (!latest) throw new NotFoundException('Ainda não há um DPA publicado.');
    return { fileName: latest.fileName as string, pdf: Buffer.from(latest.pdf), version: latest.version as string };
  }

  async acceptDpa(actor: Actor, dto: AcceptDpaDto, meta: { ip?: string; userAgent?: string }) {
    if (!(await this.isCustomerAdmin(actor))) {
      throw new ForbiddenException('Só um administrador da organização pode aceitar o DPA.');
    }
    const latest = await this.db.dpaVersion.findFirst({ orderBy: { publishedAt: 'desc' }, select: { version: true, sha256: true } });
    if (!latest || latest.version !== dto.version) {
      throw new ConflictException('Há uma versão mais recente do DPA. Atualize a página e leia-a antes de aceitar.');
    }
    await this.db.dpaAcceptance.create({
      data: {
        organizationId: actor.organizationId,
        version: latest.version,
        method: 'IN_APP',
        signerName: dto.signerName,
        signerRole: dto.signerRole,
        userId: actor.userId,
        sha256: latest.sha256,
        ip: meta.ip?.slice(0, 64) ?? null,
        userAgent: meta.userAgent?.slice(0, 300) ?? null,
      },
    });
    this.logger.log(`DPA ${latest.version} accepted by organisation ${actor.organizationId}`);
    return this.status(actor);
  }

  async publishDpa(userId: string, dto: PublishDpaDto, file?: { buffer: Buffer; originalname: string }) {
    await this.assertPlatformAdmin(userId);
    if (!file?.buffer?.length || file.buffer.subarray(0, 5).toString() !== '%PDF-') {
      throw new BadRequestException('Envie o DPA em PDF.');
    }
    if (await this.db.dpaVersion.findUnique({ where: { version: dto.version }, select: { id: true } })) {
      throw new ConflictException(`A versão ${dto.version} já foi publicada. Use um número novo.`);
    }
    const created = await this.db.dpaVersion.create({
      data: {
        version: dto.version,
        fileName: `DPA_iComply_v${dto.version}.pdf`,
        pdf: file.buffer,
        sha256: createHash('sha256').update(file.buffer).digest('hex'),
        requiresAcceptance: dto.requiresAcceptance ?? true,
        publishedById: userId,
      },
      select: { version: true, sha256: true, requiresAcceptance: true, publishedAt: true },
    });
    return created;
  }

  /** A customer that signed outside the application (formal signature): the platform records it. */
  async recordSignedDpa(userId: string, dto: RecordSignedDpaDto) {
    await this.assertPlatformAdmin(userId);
    const version = await this.db.dpaVersion.findUnique({ where: { version: dto.version }, select: { sha256: true } });
    if (!version) throw new NotFoundException(`A versão ${dto.version} do DPA não está publicada.`);
    const org = await this.db.organization.findUnique({ where: { id: dto.organizationId }, select: { id: true } });
    if (!org) throw new NotFoundException('Organização não encontrada.');
    const signedAt = new Date(dto.signedAt);
    if (signedAt.getTime() > Date.now() + DAY) throw new BadRequestException('A data de assinatura não pode ser no futuro.');
    return this.db.dpaAcceptance.create({
      data: {
        organizationId: dto.organizationId,
        version: dto.version,
        method: 'SIGNED_PDF',
        signerName: dto.signerName,
        signerRole: dto.signerRole,
        userId,
        sha256: version.sha256,
        reference: dto.reference,
        signedAt,
      },
    });
  }

  // ── Notices ──────────────────────────────────────────────────

  private recipients(organizationId?: string) {
    return this.db.user.findMany({
      where: {
        role: 'ADMIN',
        status: 'ACTIVE',
        ...(organizationId ? { organizationId } : {}),
        organization: { NOT: { name: { contains: PLATFORM_ORG, mode: 'insensitive' } } },
      },
      select: { id: true, email: true, organizationId: true },
    });
  }

  /** Administrators who arrive after a notice was published still see it while the change has not taken effect. */
  private async addressOpenNotices(actor: Actor) {
    const open = await this.db.legalNotice.findMany({
      where: { effectiveAt: { gte: new Date() }, receipts: { none: { userId: actor.userId } } },
      select: { id: true },
    });
    if (!open.length) return;
    const user = await this.db.user.findUnique({ where: { id: actor.userId }, select: { email: true } });
    await this.db.legalNoticeReceipt.createMany({
      data: open.map((n: any) => ({ noticeId: n.id, organizationId: actor.organizationId, userId: actor.userId, email: user.email })),
      skipDuplicates: true,
    });
  }

  async publishNotice(userId: string, dto: PublishNoticeDto) {
    await this.assertPlatformAdmin(userId);
    const effectiveAt = new Date(dto.effectiveAt);
    if (KINDS_WITH_NOTICE_PERIOD.includes(dto.kind)) {
      const earliest = day(new Date(Date.now() + NOTICE_DAYS * DAY));
      if (day(effectiveAt) < earliest) {
        throw new BadRequestException(`Este tipo de aviso exige ${NOTICE_DAYS} dias de antecedência: a data mais próxima é ${earliest}.`);
      }
    }
    const notice = await this.db.legalNotice.create({
      data: {
        kind: dto.kind,
        titlePt: dto.titlePt,
        bodyPt: dto.bodyPt,
        titleEn: dto.titleEn || null,
        bodyEn: dto.bodyEn || null,
        effectiveAt,
        publishedById: userId,
      },
    });

    const recipients = await this.recipients();
    await this.db.legalNoticeReceipt.createMany({
      data: recipients.map((r: any) => ({ noticeId: notice.id, organizationId: r.organizationId, userId: r.id, email: r.email })),
      skipDuplicates: true,
    });
    await this.db.notification.createMany({
      data: recipients.map((r: any) => ({
        organizationId: r.organizationId,
        userId: r.id,
        type: 'SYSTEM',
        title: notice.titlePt,
        message: `Aviso legal. Produz efeitos a ${day(effectiveAt)}. Leia em Definições → Avisos legais.`,
        entityType: 'LegalNotice',
        entityId: notice.id,
      })),
    });
    const email = await this.sendNoticeEmails(notice, recipients);
    this.logger.log(`legal notice ${notice.id} published to ${recipients.length} administrators (${email.sent} emails)`);
    return { id: notice.id, recipients: recipients.length, emailsSent: email.sent, emailsFailed: email.failed };
  }

  private async sendNoticeEmails(notice: any, recipients: { id: string; email: string }[]) {
    const configured = (await this.mail.testConnection()).mode !== 'stub';
    const message = [
      ...escapeHtml(notice.bodyPt).split(/\n+/),
      `Produz efeitos a <strong>${day(notice.effectiveAt)}</strong>.`,
      `Pode opor-se, por escrito, até essa data: na plataforma, em Definições → Avisos legais, ou para ${escapeHtml(this.dpoEmail)}.`,
    ].join('<br><br>');
    let sent = 0;
    let failed = 0;
    for (const r of recipients) {
      let error: string | null = configured ? null : 'email não configurado neste ambiente';
      if (configured) {
        try {
          await this.mail.sendNotification(r.email, escapeHtml(notice.titlePt), message);
        } catch (err) {
          error = (err as Error).message.slice(0, 300);
        }
      }
      if (error) failed++; else sent++;
      await this.db.legalNoticeReceipt.updateMany({
        where: { noticeId: notice.id, userId: r.id },
        data: error ? { emailError: error } : { emailSentAt: new Date() },
      });
    }
    return { sent, failed };
  }

  async myNotices(actor: Actor) {
    const receipts = await this.db.legalNoticeReceipt.findMany({
      where: { userId: actor.userId },
      include: { notice: true },
      orderBy: { createdAt: 'desc' },
    });
    return receipts.map((r: any) => ({
      id: r.notice.id,
      kind: r.notice.kind,
      titlePt: r.notice.titlePt,
      bodyPt: r.notice.bodyPt,
      titleEn: r.notice.titleEn,
      bodyEn: r.notice.bodyEn,
      publishedAt: r.notice.publishedAt,
      effectiveAt: r.notice.effectiveAt,
      readAt: r.readAt,
      objectedAt: r.objectedAt,
      objection: r.objection,
    }));
  }

  private async myReceipt(actor: Actor, noticeId: string) {
    const receipt = await this.db.legalNoticeReceipt.findUnique({
      where: { noticeId_userId: { noticeId, userId: actor.userId } },
      include: { notice: true },
    });
    if (!receipt) throw new NotFoundException('Aviso não encontrado.');
    return receipt;
  }

  async markRead(actor: Actor, noticeId: string) {
    const receipt = await this.myReceipt(actor, noticeId);
    if (!receipt.readAt) {
      await this.db.legalNoticeReceipt.update({ where: { id: receipt.id }, data: { readAt: new Date() } });
    }
    return { ok: true };
  }

  async objectTo(actor: Actor, noticeId: string, reason: string) {
    const receipt = await this.myReceipt(actor, noticeId);
    if (!(await this.isCustomerAdmin(actor))) throw new ForbiddenException('Só um administrador se pode opor em nome da organização.');
    if (day(new Date()) > day(receipt.notice.effectiveAt)) {
      throw new BadRequestException(`O prazo terminou. Escreva para ${this.dpoEmail}.`);
    }
    if (receipt.objectedAt) throw new ConflictException('A sua oposição já está registada.');
    const now = new Date();
    await this.db.legalNoticeReceipt.update({
      where: { id: receipt.id },
      data: { objectedAt: now, objection: reason, readAt: receipt.readAt ?? now },
    });
    const org = await this.db.organization.findUnique({ where: { id: actor.organizationId }, select: { name: true } });
    try {
      await this.mail.sendNotification(
        this.dpoEmail,
        'Oposição a um aviso legal',
        `${escapeHtml(org?.name ?? actor.organizationId)} (${escapeHtml(receipt.email)}) opôs-se a «${escapeHtml(receipt.notice.titlePt)}»:<br><br>${escapeHtml(reason)}`,
      );
    } catch (err) {
      // the objection is recorded and shows in the backoffice even if this email fails
      this.logger.error(`objection to notice ${noticeId} not emailed: ${(err as Error).message}`);
    }
    return { ok: true };
  }

  // ── Backoffice ───────────────────────────────────────────────

  async overview(userId: string) {
    await this.assertPlatformAdmin(userId);
    const [versions, acceptances, notices, orgs, recipients] = await Promise.all([
      this.db.dpaVersion.findMany({
        orderBy: { publishedAt: 'desc' },
        select: { version: true, requiresAcceptance: true, publishedAt: true, sha256: true },
      }),
      this.db.dpaAcceptance.findMany({ orderBy: { signedAt: 'desc' } }),
      this.db.legalNotice.findMany({
        orderBy: { publishedAt: 'desc' },
        include: { receipts: { select: { organizationId: true, email: true, readAt: true, emailSentAt: true, objectedAt: true, objection: true } } },
      }),
      this.db.organization.findMany({
        where: { NOT: { name: { contains: PLATFORM_ORG, mode: 'insensitive' } } },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
      this.recipients(),
    ]);
    const names = new Map<string, string>(orgs.map((o: any) => [o.id, o.name]));
    return {
      noticeDays: NOTICE_DAYS,
      recipients: recipients.length,
      versions,
      organizations: orgs.map((o: any) => {
        const last = acceptances.find((a: any) => a.organizationId === o.id);
        return {
          id: o.id,
          name: o.name,
          dpa: last ? { version: last.version, method: last.method, signerName: last.signerName, signedAt: last.signedAt, reference: last.reference } : null,
        };
      }),
      notices: notices.map((n: any) => ({
        id: n.id,
        kind: n.kind,
        titlePt: n.titlePt,
        publishedAt: n.publishedAt,
        effectiveAt: n.effectiveAt,
        recipients: n.receipts.length,
        emailed: n.receipts.filter((r: any) => r.emailSentAt).length,
        read: n.receipts.filter((r: any) => r.readAt).length,
        objections: n.receipts.filter((r: any) => r.objectedAt).map((r: any) => ({
          organization: names.get(r.organizationId) ?? r.organizationId,
          email: r.email,
          at: r.objectedAt,
          reason: r.objection,
        })),
      })),
    };
  }
}
