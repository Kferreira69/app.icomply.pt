import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../common/prisma/prisma.service';
import { MailService } from '../common/mail/mail.service';
import { StorageService } from '../common/storage/storage.service';
import { LicensingService } from '../licensing/licensing.service';
import { receiptPdf } from './signature-receipt.pdf';
import {
  DEFAULT_STATEMENT, KIND_CONTROLS, MAX_RECIPIENTS, Person, SIGNED_EVIDENCE_ADDON_KEY,
  documentHash, linkExpiry, looksLikeAiPolicy, mergePeople, newToken, recordHash, sha256, verifyChain,
} from './signatures.rules';
import type { CreateSignatureRequestDto, LinkSignDto, PeopleDto, SignDto } from './dto/signatures.dto';

export interface Meta { ip?: string; userAgent?: string }

interface FrozenAttachment {
  id: string; title: string; fileName: string; fileSize: number; mimeType: string; version: string; sha256: string; s3Key: string;
}

/** What the client sees of an attachment: never where it is stored. */
const publicAttachment = (a: FrozenAttachment) => ({
  id: a.id, title: a.title, fileName: a.fileName, fileSize: a.fileSize, version: a.version, sha256: a.sha256,
});

const fullName = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`.trim();
const LINK_GONE = 'Esta ligação não é válida ou já não está ativa. Peça uma nova a quem lhe enviou o pedido.';

@Injectable()
export class SignaturesService {
  private readonly logger = new Logger(SignaturesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly storage: StorageService,
    private readonly licensing: LicensingService,
    private readonly config: ConfigService,
  ) {}

  private get db(): any { return this.prisma; }

  private get appUrl() {
    return (this.config.get<string>('FRONTEND_URL') || 'https://app.icomply.pt').replace(/\/+$/, '');
  }

  private async assertAddon(organizationId: string) {
    if (!(await this.licensing.hasActiveAddon(organizationId, SIGNED_EVIDENCE_ADDON_KEY))) {
      throw new ForbiddenException('Esta função faz parte do add-on Evidência Assinada, que não está ativo na sua organização.');
    }
  }

  // ── Managing requests ────────────────────────────────────────

  async features(organizationId: string) {
    return {
      addon: await this.licensing.hasActiveAddon(organizationId, SIGNED_EVIDENCE_ADDON_KEY),
      email: this.mail.getMode() !== 'stub',
    };
  }

  /** What the "new request" form needs: approved policies and the people of the organisation. */
  async options(organizationId: string) {
    const [policies, users] = await Promise.all([
      this.db.policy.findMany({
        where: { organizationId, status: 'APPROVED' },
        select: { id: true, title: true, version: true, _count: { select: { attachments: true } } },
        orderBy: { title: 'asc' },
      }),
      this.db.user.findMany({
        where: { organizationId, status: { in: ['ACTIVE', 'INVITED'] } },
        select: { id: true, firstName: true, lastName: true, email: true, status: true },
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      }),
    ]);
    return {
      defaultStatement: DEFAULT_STATEMENT,
      aiControls: KIND_CONTROLS.AI_POLICY,
      policies: policies.map((p: any) => ({
        id: p.id, title: p.title, version: p.version, attachments: p._count.attachments,
        suggestedKind: looksLikeAiPolicy(p.title) ? 'AI_POLICY' : 'POLICY',
      })),
      users: users.map((u: any) => ({ id: u.id, name: fullName(u), email: u.email, active: u.status === 'ACTIVE' })),
    };
  }

  /** The people to ask: accounts of this organisation, plus names and emails typed by hand. */
  private async people(organizationId: string, dto: PeopleDto): Promise<Person[]> {
    const ids = [...new Set(dto.userIds ?? [])];
    const emails = (dto.external ?? []).map((e) => e.email.trim());
    const users = ids.length || emails.length
      ? await this.db.user.findMany({
          where: {
            organizationId,
            OR: [{ id: { in: ids } }, ...emails.map((email) => ({ email: { equals: email, mode: 'insensitive' } }))],
          },
          select: { id: true, firstName: true, lastName: true, email: true, status: true },
        })
      : [];
    if (ids.some((id) => !users.some((u: any) => u.id === id))) {
      throw new BadRequestException('Há pessoas escolhidas que não pertencem à sua organização.');
    }
    // Only an active account can sign by logging in; the others get a personal link.
    const asPerson = (u: any, jobTitle: string | null = null): Person => ({
      userId: u.status === 'ACTIVE' ? u.id : null, name: fullName(u), email: u.email, jobTitle,
    });
    const chosen = users.filter((u: any) => ids.includes(u.id)).map((u: any) => asPerson(u));
    const typed = (dto.external ?? []).map((e): Person => {
      const account = users.find((u: any) => u.email.toLowerCase() === e.email.trim().toLowerCase());
      return account
        ? asPerson(account, e.jobTitle || null)
        : { userId: null, name: e.name, email: e.email, jobTitle: e.jobTitle || null };
    });
    return mergePeople(chosen, typed);
  }

  private async readStored(key: string): Promise<Buffer> {
    const buffer = this.storage.readLocalFile(key) ?? (await this.storage.readS3Buffer(key));
    if (!buffer) throw new NotFoundException('Ficheiro não encontrado no armazenamento');
    return buffer;
  }

  /** Copies the current file of each attachment, so that the request keeps it whatever happens to the policy. */
  private async freezeAttachments(organizationId: string, attachments: any[]): Promise<FrozenAttachment[]> {
    const frozen: FrozenAttachment[] = [];
    for (const att of attachments) {
      const version = att.versions.find((v: any) => v.version === att.currentVersion) ?? att.versions[0];
      if (!version) continue;
      const buffer = await this.readStored(version.s3Key);
      const copy = await this.storage.uploadFile(buffer, version.fileName, version.mimeType, `signatures/${organizationId}`);
      frozen.push({
        id: att.id, title: att.title, fileName: version.fileName, fileSize: buffer.length, mimeType: version.mimeType,
        version: version.version, sha256: sha256(buffer), s3Key: copy.key,
      });
    }
    return frozen;
  }

  async create(organizationId: string, userId: string, dto: CreateSignatureRequestDto) {
    await this.assertAddon(organizationId);
    const policy = await this.db.policy.findFirst({
      where: { id: dto.policyId, organizationId },
      include: { attachments: { orderBy: { createdAt: 'asc' }, include: { versions: { orderBy: { createdAt: 'desc' } } } } },
    });
    if (!policy) throw new NotFoundException('Política não encontrada');
    if (policy.status !== 'APPROVED') {
      throw new BadRequestException('Só se pede a assinatura de uma política aprovada.');
    }
    const people = await this.people(organizationId, dto);
    if (!people.length) throw new BadRequestException('Escolha pelo menos uma pessoa.');
    if (people.length > MAX_RECIPIENTS) throw new BadRequestException(`No máximo ${MAX_RECIPIENTS} pessoas por pedido.`);

    const dueDate = dto.dueDate ? new Date(dto.dueDate) : null;
    // the whole of the deadline day counts
    if (dueDate && dueDate.getTime() + 86_400_000 < Date.now()) {
      throw new BadRequestException('O prazo não pode estar no passado.');
    }
    const allowed = KIND_CONTROLS[dto.kind];
    const controlCodes = (dto.controlCodes ?? allowed).filter((c) => allowed.includes(c));
    const statement = dto.statement || DEFAULT_STATEMENT;
    const attachments = await this.freezeAttachments(organizationId, policy.attachments);
    const author = await this.db.user.findUnique({ where: { id: userId }, select: { firstName: true, lastName: true } });

    const request = await this.db.signatureRequest.create({
      data: {
        organizationId,
        kind: dto.kind,
        title: policy.title,
        statement,
        sourceId: policy.id,
        sourceVersion: policy.version,
        documentText: policy.content,
        attachments,
        sha256: documentHash({ title: policy.title, version: policy.version, statement, text: policy.content, attachments }),
        controlCodes,
        dueDate,
        createdById: userId,
        createdByName: author ? fullName(author) : '',
        recipients: { create: people },
      },
      include: { recipients: true },
    });

    this.inviteInBackground(request, request.recipients);
    return { id: request.id, recipients: request.recipients.length };
  }

  private inviteInBackground(request: any, recipients: any[]) {
    this.invite(request, recipients).catch((err) => this.logger.error(`Signature invitations failed (${request.id}): ${err?.message}`));
  }

  /** Account holders get a notification and an email; the others a personal link, replaced at each sending. */
  async invite(request: any, recipients: any[]): Promise<void> {
    const org = await this.db.organization.findUnique({ where: { id: request.organizationId }, select: { name: true } });
    const emailWorks = this.mail.getMode() !== 'stub';
    for (const r of recipients) {
      try {
        let url = `${this.appUrl}/signatures`;
        if (r.userId) {
          await this.db.notification.create({
            data: {
              organizationId: request.organizationId,
              userId: r.userId,
              type: 'SYSTEM',
              title: 'Tem um documento por assinar',
              message: `${request.title} (versão ${request.sourceVersion})`,
              entityType: 'SignatureRequest',
              entityId: request.id,
            },
          });
        } else {
          // without email nobody could receive the link: leave none behind
          if (!emailWorks) continue;
          const token = newToken();
          await this.db.signatureRecipient.update({
            where: { id: r.id },
            data: { tokenHash: sha256(token), tokenExpires: linkExpiry(request.dueDate) },
          });
          // after # the token is not sent to any server nor written in access logs
          url = `${this.appUrl}/assinar#${token}`;
        }
        const sent = await this.mail.sendSignatureRequest(r.email, {
          name: r.name, organizationName: org?.name ?? '', title: request.title, version: request.sourceVersion,
          dueDate: request.dueDate, url, personal: !r.userId,
        });
        if (sent) await this.db.signatureRecipient.update({ where: { id: r.id }, data: { sentAt: new Date() } });
      } catch (err: any) {
        this.logger.warn(`Signature invitation not sent (recipient ${r.id}): ${err?.message}`);
      }
    }
  }

  private async own(organizationId: string, id: string, include?: any) {
    const request = await this.db.signatureRequest.findFirst({ where: { id, organizationId }, include });
    if (!request) throw new NotFoundException('Pedido não encontrado');
    return request;
  }

  /** People who are being asked (a revoked, unsigned person no longer counts). */
  private counts(recipients: { revokedAt: Date | null; record: unknown }[]) {
    const signed = recipients.filter((r) => r.record).length;
    const total = recipients.filter((r) => r.record || !r.revokedAt).length;
    return { signed, total };
  }

  /** True when the policy has moved on since the document was frozen. */
  private async currentVersions(organizationId: string, ids: string[]) {
    const policies = await this.db.policy.findMany({
      where: { organizationId, id: { in: ids } },
      select: { id: true, version: true },
    });
    return new Map<string, string>(policies.map((p: any) => [p.id, p.version]));
  }

  private summary(r: any, versions: Map<string, string>) {
    const current = versions.get(r.sourceId) ?? null;
    return {
      id: r.id, kind: r.kind, title: r.title, version: r.sourceVersion, status: r.status, dueDate: r.dueDate,
      controlCodes: r.controlCodes, createdAt: r.createdAt, createdByName: r.createdByName,
      policyId: r.sourceId, newerPolicyVersion: current && current !== r.sourceVersion ? current : null,
      ...this.counts(r.recipients),
    };
  }

  async list(organizationId: string) {
    const requests = await this.db.signatureRequest.findMany({
      where: { organizationId },
      include: { recipients: { select: { revokedAt: true, record: { select: { id: true } } } } },
      orderBy: { createdAt: 'desc' },
    });
    const versions = await this.currentVersions(organizationId, requests.map((r: any) => r.sourceId));
    return requests.map((r: any) => this.summary(r, versions));
  }

  async detail(organizationId: string, id: string) {
    const request = await this.own(organizationId, id, {
      recipients: { include: { record: true }, orderBy: { name: 'asc' } },
      records: true,
    });
    const versions = await this.currentVersions(organizationId, [request.sourceId]);
    // acceptances made with the simple button of the policy, before or beside this mechanism: no hash
    const earlier = versions.has(request.sourceId)
      ? await this.db.policyAcknowledgment.findMany({
          where: { policyId: request.sourceId },
          include: { user: { select: { firstName: true, lastName: true } } },
          orderBy: { acknowledgedAt: 'desc' },
        })
      : [];
    return {
      ...this.summary(request, versions),
      statement: request.statement,
      documentText: request.documentText,
      attachments: (request.attachments as FrozenAttachment[]).map(publicAttachment),
      sha256: request.sha256,
      chain: verifyChain(request.records),
      recipients: request.recipients.map((r: any) => ({
        id: r.id, name: r.record?.signerName ?? r.name, email: r.email, jobTitle: r.record?.signerRole ?? r.jobTitle,
        hasAccount: !!r.userId, sentAt: r.sentAt, revokedAt: r.revokedAt,
        signedAt: r.record?.signedAt ?? null, method: r.record?.method ?? null, recordId: r.record?.id ?? null,
      })),
      earlierAcknowledgments: earlier.map((a: any) => ({
        name: fullName(a.user), version: a.policyVersion, at: a.acknowledgedAt,
      })),
    };
  }

  async addPeople(organizationId: string, id: string, dto: PeopleDto) {
    await this.assertAddon(organizationId);
    const request = await this.own(organizationId, id, { recipients: { select: { email: true } } });
    if (request.status !== 'OPEN') throw new ConflictException('O pedido está fechado.');
    const existing = new Set(request.recipients.map((r: any) => r.email.toLowerCase()));
    const people = (await this.people(organizationId, dto)).filter((p) => !existing.has(p.email));
    if (existing.size + people.length > MAX_RECIPIENTS) {
      throw new BadRequestException(`No máximo ${MAX_RECIPIENTS} pessoas por pedido.`);
    }
    const added = [];
    for (const p of people) added.push(await this.db.signatureRecipient.create({ data: { ...p, requestId: id } }));
    if (added.length) this.inviteInBackground(request, added);
    return { added: added.length };
  }

  /** Sends the invitation again to who has not signed (one person, or all). */
  async remind(organizationId: string, id: string, recipientId?: string) {
    await this.assertAddon(organizationId);
    const request = await this.own(organizationId, id, { recipients: { include: { record: { select: { id: true } } } } });
    if (request.status !== 'OPEN') throw new ConflictException('O pedido está fechado.');
    const pending = request.recipients.filter((r: any) => !r.record && !r.revokedAt && (!recipientId || r.id === recipientId));
    if (!pending.length) throw new BadRequestException('Não há ninguém por assinar.');
    if (this.mail.getMode() === 'stub' && pending.every((r: any) => !r.userId)) {
      throw new BadRequestException('O envio de email não está configurado neste ambiente: a ligação não pode ser enviada.');
    }
    this.inviteInBackground(request, pending);
    return { invited: pending.length, email: this.mail.getMode() !== 'stub' };
  }

  /** The person is no longer asked (left the organisation, wrong email). A signature already given stays. */
  async revoke(organizationId: string, id: string, recipientId: string) {
    await this.own(organizationId, id);
    const recipient = await this.db.signatureRecipient.findFirst({
      where: { id: recipientId, requestId: id },
      include: { record: { select: { id: true } } },
    });
    if (!recipient) throw new NotFoundException('Pessoa não encontrada neste pedido');
    if (recipient.record) throw new ConflictException('Esta pessoa já assinou: o registo mantém-se.');
    await this.db.signatureRecipient.update({
      where: { id: recipientId },
      data: { revokedAt: new Date(), tokenHash: null, tokenExpires: null },
    });
    return { revoked: true };
  }

  /** CLOSED: no more signatures, what was collected counts. CANCELLED: made by mistake, left out of the coverage. */
  async finish(organizationId: string, id: string, status: 'CLOSED' | 'CANCELLED') {
    const request = await this.own(organizationId, id);
    if (request.status !== 'OPEN') throw new ConflictException('O pedido já está fechado.');
    await this.db.signatureRequest.update({ where: { id }, data: { status, closedAt: new Date() } });
    return { status };
  }

  /** For each ISO/IEC 42001 control, the latest request that is evidence for it. */
  async coverage(organizationId: string) {
    const requests = await this.list(organizationId); // newest first
    const byControl: Record<string, unknown> = {};
    for (const r of requests) {
      if (r.status === 'CANCELLED') continue;
      for (const code of r.controlCodes) {
        byControl[code] ??= {
          requestId: r.id, title: r.title, version: r.version, signed: r.signed, total: r.total,
          newerPolicyVersion: r.newerPolicyVersion,
        };
      }
    }
    return byControl;
  }

  async attachmentFile(organizationId: string, id: string, attachmentId: string) {
    const request = await this.own(organizationId, id);
    return this.frozenFile(request, attachmentId);
  }

  private async frozenFile(request: any, attachmentId: string) {
    const att = (request.attachments as FrozenAttachment[]).find((a) => a.id === attachmentId);
    if (!att) throw new NotFoundException('Anexo não encontrado');
    const buffer = await this.readStored(att.s3Key);
    return { buffer, fileName: att.fileName };
  }

  private async receiptFor(request: any, recordId: string) {
    const records = await this.db.signatureRecord.findMany({ where: { requestId: request.id } });
    const record = records.find((r: any) => r.id === recordId);
    if (!record) throw new NotFoundException('Assinatura não encontrada');
    const org = await this.db.organization.findUnique({ where: { id: request.organizationId }, select: { name: true } });
    const pdf = await receiptPdf({
      ...record,
      organizationName: org?.name ?? '',
      title: request.title,
      version: record.sourceVersion,
      documentText: request.documentText,
      attachments: request.attachments,
      documentSha256: record.documentSha256,
      controlCodes: request.controlCodes,
      chainOk: verifyChain(records).ok && request.sha256 === documentHash({
        title: request.title, version: request.sourceVersion, statement: request.statement,
        text: request.documentText, attachments: request.attachments,
      }),
    });
    const day = record.signedAt.toISOString().slice(0, 10).replace(/-/g, '');
    return { pdf, fileName: `${day}_comprovativo_${record.signerName.replace(/[^\p{L}\p{N}]+/gu, '_')}.pdf` };
  }

  async receipt(organizationId: string, id: string, recordId: string) {
    const request = await this.own(organizationId, id);
    return this.receiptFor(request, recordId);
  }

  // ── Signing with the platform account ────────────────────────

  async mine(organizationId: string, userId: string) {
    const rows = await this.db.signatureRecipient.findMany({
      where: { userId, request: { organizationId } },
      include: { request: true, record: { select: { signedAt: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return rows
      .filter((r: any) => r.record || (r.request.status === 'OPEN' && !r.revokedAt))
      .map((r: any) => ({
        id: r.id, title: r.request.title, version: r.request.sourceVersion, dueDate: r.request.dueDate,
        policyId: r.request.sourceId, signedAt: r.record?.signedAt ?? null,
      }));
  }

  private async myRecipient(organizationId: string, userId: string, recipientId: string) {
    const recipient = await this.db.signatureRecipient.findFirst({
      where: { id: recipientId, userId, request: { organizationId } },
      include: { request: true, record: true },
    });
    if (!recipient || (!recipient.record && recipient.revokedAt)) throw new NotFoundException('Pedido não encontrado');
    return recipient;
  }

  private async signingView(recipient: any) {
    const { request, record } = recipient;
    const org = await this.db.organization.findUnique({ where: { id: request.organizationId }, select: { name: true } });
    return {
      organizationName: org?.name ?? '',
      title: request.title,
      version: request.sourceVersion,
      statement: request.statement,
      documentText: request.documentText,
      attachments: (request.attachments as FrozenAttachment[]).map(publicAttachment),
      sha256: request.sha256,
      dueDate: request.dueDate,
      open: request.status === 'OPEN',
      person: { name: recipient.name, email: recipient.email, jobTitle: recipient.jobTitle },
      signed: record ? { at: record.signedAt, name: record.signerName, role: record.signerRole, hash: record.hash } : null,
    };
  }

  async myDocument(organizationId: string, userId: string, recipientId: string) {
    return this.signingView(await this.myRecipient(organizationId, userId, recipientId));
  }

  async myAttachment(organizationId: string, userId: string, recipientId: string, attachmentId: string) {
    const recipient = await this.myRecipient(organizationId, userId, recipientId);
    return this.frozenFile(recipient.request, attachmentId);
  }

  async myReceipt(organizationId: string, userId: string, recipientId: string) {
    const recipient = await this.myRecipient(organizationId, userId, recipientId);
    if (!recipient.record) throw new NotFoundException('Ainda não assinou este documento');
    return this.receiptFor(recipient.request, recipient.record.id);
  }

  async signMine(organizationId: string, userId: string, recipientId: string, dto: SignDto, meta: Meta) {
    const recipient = await this.myRecipient(organizationId, userId, recipientId);
    const user = await this.db.user.findUnique({ where: { id: userId }, select: { firstName: true, lastName: true, email: true } });
    await this.record(recipient, {
      method: 'ACCOUNT', signerName: fullName(user), signerEmail: user.email, signerRole: dto.jobTitle, userId,
    }, meta);
    return this.myDocument(organizationId, userId, recipientId);
  }

  // ── Signing with a personal link (no account) ────────────────

  private async linkRecipient(token: string) {
    const recipient = await this.db.signatureRecipient.findUnique({
      where: { tokenHash: sha256(token) },
      include: { request: true, record: true },
    });
    const expired = !recipient?.tokenExpires || recipient.tokenExpires.getTime() < Date.now();
    // after signing, the link still shows the receipt until it expires; a closed request takes no new signature
    if (!recipient || expired || recipient.revokedAt || (!recipient.record && recipient.request.status !== 'OPEN')) {
      throw new NotFoundException(LINK_GONE);
    }
    return recipient;
  }

  async linkDocument(token: string) {
    return this.signingView(await this.linkRecipient(token));
  }

  async linkAttachment(token: string, attachmentId: string) {
    const recipient = await this.linkRecipient(token);
    return this.frozenFile(recipient.request, attachmentId);
  }

  async linkReceipt(token: string) {
    const recipient = await this.linkRecipient(token);
    if (!recipient.record) throw new NotFoundException('Ainda não assinou este documento');
    return this.receiptFor(recipient.request, recipient.record.id);
  }

  async signLink(dto: LinkSignDto, meta: Meta) {
    const recipient = await this.linkRecipient(dto.token);
    await this.record(recipient, {
      method: 'LINK', signerName: dto.name, signerEmail: recipient.email, signerRole: dto.jobTitle, userId: null,
    }, meta);
    return this.linkDocument(dto.token);
  }

  // ── The record itself ────────────────────────────────────────

  private async record(
    recipient: any,
    signer: { method: 'ACCOUNT' | 'LINK'; signerName: string; signerEmail: string; signerRole: string; userId: string | null },
    meta: Meta,
  ) {
    const { request } = recipient;
    await this.db.$transaction(async (tx: any) => {
      // one signature at a time per request: the number and the previous hash must not be shared
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${request.id}))`;
      const fresh = await tx.signatureRecipient.findUnique({
        where: { id: recipient.id },
        include: { record: { select: { id: true } }, request: { select: { status: true } } },
      });
      if (fresh.record) throw new ConflictException('Este documento já foi assinado.');
      if (fresh.revokedAt || fresh.request.status !== 'OPEN') throw new ConflictException('Este pedido já não aceita assinaturas.');
      const last = await tx.signatureRecord.findFirst({ where: { requestId: request.id }, orderBy: { sequence: 'desc' } });
      const data = {
        organizationId: request.organizationId,
        requestId: request.id,
        recipientId: recipient.id,
        sequence: (last?.sequence ?? 0) + 1,
        ...signer,
        sourceVersion: request.sourceVersion,
        documentSha256: request.sha256,
        statement: request.statement,
        signedAt: new Date(),
        ip: meta.ip?.slice(0, 64) ?? null,
        userAgent: meta.userAgent?.slice(0, 300) ?? null,
        previousHash: last?.hash ?? null,
      };
      await tx.signatureRecord.create({ data: { ...data, hash: recordHash(data) } });
    }, { maxWait: 10_000, timeout: 15_000 });
  }
}
