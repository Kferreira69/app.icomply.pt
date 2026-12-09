import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { MailService } from '../common/mail/mail.service';
import { StorageService } from '../common/storage/storage.service';
import { EVIDENCE_FILE_GONE } from '../evidence/evidence.service';
import { boolStrict, date, oneOf, required, text, textList } from '../common/utils/input';
import { isPast, linkAudit, linkEnd, linkUnavailable, LinkAction, newLinkToken } from '../common/security/public-link';
import { EMAIL_PATTERN, plain } from '../common/utils/typed-text';

export const PORTAL_PERMISSIONS = ['EVIDENCE', 'CONTROLS', 'FINDINGS', 'POLICIES', 'RISKS'] as const;
export const REQUEST_TYPES = ['EVIDENCE_REQUEST', 'CLARIFICATION', 'FINDING'] as const;
export const ENTITY_TYPES = ['Evidence', 'Control', 'Policy', 'Risk'] as const;
/** A link is the whole credential: it cannot be given for years, and a visitor cannot fill the table. */
export const MAX_ACCESS_DAYS = 365;
export const MAX_REQUESTS_PER_SESSION = 200;

/** The framework chosen for the access lives in its scope; the screen reads it as `framework`. */
const withFramework = (session: any) => {
  const framework = session?.scope?.framework;
  return typeof framework === 'string' ? { ...session, framework } : session;
};

@Injectable()
export class AuditorPortalService {
  private readonly logger = new Logger(AuditorPortalService.name);

  constructor(private prisma: PrismaService, private mail: MailService, private storage: StorageService) {}

  // ── Management (authenticated) ────────────────────────────────

  /** The token is the access itself: only who can manage accesses gets it back. */
  async listSessions(organizationId: string, canManage = false) {
    const sessions = await (this.prisma as any).auditorSession.findMany({
      where: { organizationId },
      include: { requests: { orderBy: { createdAt: 'desc' } } },
      orderBy: { createdAt: 'desc' },
    });
    return canManage
      ? sessions.map(withFramework)
      : sessions.map(({ token: _token, ...session }: any) => withFramework(session));
  }

  async createSession(organizationId: string, userId: string, dto: any) {
    // dto is typed `any`: pick and check what is accepted, so that a wrong value is a 400 and nothing else is written
    const auditorEmail = required(plain(dto?.auditorEmail, 'Email do auditor'), 'Email do auditor', 254).toLowerCase();
    if (!EMAIL_PATTERN.test(auditorEmail)) throw new BadRequestException('Email do auditor inválido');
    const permissions = dto?.permissions === undefined
      ? ['EVIDENCE', 'CONTROLS', 'FINDINGS', 'POLICIES']
      : [...new Set(textList(dto.permissions, 'Permissões', PORTAL_PERMISSIONS.length, 20))];
    if (!permissions.length || permissions.some((p) => !(PORTAL_PERMISSIONS as readonly string[]).includes(p))) {
      throw new BadRequestException(`Permissões inválidas. Permitidas: ${PORTAL_PERMISSIONS.join(', ')}`);
    }
    const expiresAt = date(plain(dto?.expiresAt, 'Data de validade'), 'Data de validade') ?? new Date(Date.now() + 30 * 86400000);
    if (expiresAt.getTime() <= Date.now()) throw new BadRequestException('A data de validade tem de ser futura');
    this.assertNotTooLong(expiresAt);
    // The screen asks which framework the audit is about; it is kept in the scope of the access.
    const framework = text(plain(dto?.framework, 'Norma'), 60);
    const session = await (this.prisma as any).auditorSession.create({
      data: {
        organizationId,
        createdById: userId,
        token: newLinkToken(),
        auditorName:  required(plain(dto?.auditorName, 'Nome do auditor'), 'Nome do auditor', 200),
        auditorFirm:  text(plain(dto?.auditorFirm, 'Empresa'), 200),
        auditorEmail,
        scope:        framework ? { framework } : undefined,
        permissions,
        expiresAt,
        notes:        text(plain(dto?.notes, 'Notas'), 5000),
      },
    });

    return { ...withFramework(session), emailSent: await this.sendInvite(session, organizationId) };
  }

  /** The access stands even when the email does not go out: the screen says so and offers the link. */
  private async sendInvite(session: any, organizationId: string): Promise<boolean> {
    const org = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { name: true } });
    const url = `${process.env.FRONTEND_URL || 'https://app.icomply.pt'}/auditor/${session.token}`;
    try {
      return await this.mail.sendAuditorInvite(session.auditorEmail, session.auditorName, org?.name || 'iComply', url, session.expiresAt);
    } catch (e: any) {
      this.logger.error(`Auditor invite not sent (session ${session.id}): ${e?.message}`);
      return false;
    }
  }

  private assertNotTooLong(expiresAt: Date) {
    if (expiresAt.getTime() > Date.now() + MAX_ACCESS_DAYS * 86400000) {
      throw new BadRequestException(`O acesso não pode durar mais de ${MAX_ACCESS_DAYS} dias`);
    }
  }

  private async ownSession(id: string, organizationId: string) {
    const s = await (this.prisma as any).auditorSession.findFirst({ where: { id, organizationId } });
    if (!s) throw new NotFoundException('Session not found');
    return s;
  }

  // The change and its trail are written together.
  private async saveSession(s: any, organizationId: string, userId: string | undefined, data: any, actions: LinkAction[]) {
    const db = this.prisma as any;
    const [saved] = await db.$transaction([
      db.auditorSession.update({ where: { id: s.id }, data }),
      ...actions.map((action) => db.auditLog.create(linkAudit(
        organizationId, userId, 'auditor-portal', s.id, action,
        { auditor: s.auditorName, ...(action === 'LINK_EXPIRY_CHANGED' && { expiresAt: data.expiresAt.toISOString() }) },
      ))),
    ]);
    return withFramework(saved);
  }

  async deactivateSession(id: string, organizationId: string, userId?: string) {
    const s = await this.ownSession(id, organizationId);
    return this.saveSession(s, organizationId, userId, { isActive: false }, ['LINK_DISABLED']);
  }

  /** A new link; the previous one stops opening the portal as soon as this is saved. */
  async rotateLink(id: string, organizationId: string, userId: string) {
    const s = await this.ownSession(id, organizationId);
    return this.saveSession(s, organizationId, userId, { token: newLinkToken() }, ['LINK_ROTATED']);
  }

  /** Switches the access off or on, and moves its end. An auditor access always has an end. */
  async setLink(id: string, organizationId: string, userId: string, dto: any) {
    const s = await this.ownSession(id, organizationId);
    const data: { isActive?: boolean; expiresAt?: Date } = {};
    const actions: LinkAction[] = [];
    if (dto?.expiresAt !== undefined) {
      const expiresAt = linkEnd(plain(dto.expiresAt, 'Data de validade'));
      if (!expiresAt) throw new BadRequestException('O acesso de um auditor precisa de uma data de validade');
      this.assertNotTooLong(expiresAt);
      data.expiresAt = expiresAt;
      actions.push('LINK_EXPIRY_CHANGED');
    }
    if (dto?.enabled !== undefined) {
      data.isActive = boolStrict(dto.enabled, 'enabled');
      if (data.isActive && isPast(data.expiresAt ?? s.expiresAt)) {
        throw new BadRequestException('A data de validade tem de ser futura');
      }
      if (data.isActive !== s.isActive) actions.push(data.isActive ? 'LINK_ENABLED' : 'LINK_DISABLED');
    }
    return this.saveSession(s, organizationId, userId, data, actions);
  }

  async resendInvite(id: string, organizationId: string) {
    const s = await (this.prisma as any).auditorSession.findFirst({ where: { id, organizationId } });
    if (!s) throw new NotFoundException('Session not found');
    return { ok: true, emailSent: await this.sendInvite(s, organizationId) };
  }

  // ── Public portal (no auth — token-based) ────────────────────

  /** The session behind a portal link, only while it is active and within its validity. */
  private async openSession(token: string) {
    const session = await (this.prisma as any).auditorSession.findUnique({ where: { token } });
    if (!session || !session.isActive) throw linkUnavailable();
    if (isPast(session.expiresAt)) {
      await (this.prisma as any).auditorSession.update({ where: { token }, data: { isActive: false } });
      throw linkUnavailable();
    }
    return session;
  }

  /** An evidence file for the auditor: same scope as the list in getPortal. */
  async getEvidenceFile(token: string, evidenceId: string) {
    const session = await this.openSession(token);
    if (!(session.permissions || []).includes('EVIDENCE')) throw new NotFoundException('Evidence not found');
    const evidence = await this.prisma.evidence.findFirst({
      where: { id: evidenceId, project: { organizationId: session.organizationId } },
      select: { s3Key: true, fileName: true },
    });
    if (!evidence) throw new NotFoundException('Evidence not found');
    const buffer = await this.storage.readFile(evidence.s3Key);
    if (!buffer) throw new NotFoundException(EVIDENCE_FILE_GONE);
    return { buffer, fileName: evidence.fileName };
  }

  async getPortal(token: string) {
    const session = await this.openSession(token);

    // Update last access
    await (this.prisma as any).auditorSession.update({ where: { token }, data: { lastAccessAt: new Date() } });

    const orgId = session.organizationId;
    const perms: string[] = session.permissions || [];

    // Fetch data based on permissions
    const [evidence, controls, findings, policies, risks] = await Promise.all([
      perms.includes('EVIDENCE') ? this.prisma.evidence.findMany({
        where: { project: { organizationId: orgId } },
        select: { id: true, title: true, status: true, createdAt: true, expiresAt: true, mimeType: true, fileName: true },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }) : Promise.resolve([]),
      perms.includes('CONTROLS') ? this.prisma.soaControl.findMany({
        where: { organizationId: orgId },
        select: { id: true, controlCode: true, title: true, status: true, theme: true },
        orderBy: { controlCode: 'asc' },
      }) : Promise.resolve([]),
      perms.includes('FINDINGS') ? this.prisma.finding.findMany({
        where: { audit: { project: { organizationId: orgId } } },
        include: { audit: { select: { id: true, title: true } } },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }) : Promise.resolve([]),
      perms.includes('POLICIES') ? this.prisma.policy.findMany({
        where: { organizationId: orgId, status: 'APPROVED' },
        select: { id: true, title: true, category: true, version: true, createdAt: true },
        orderBy: { title: 'asc' },
      }) : Promise.resolve([]),
      perms.includes('RISKS') ? this.prisma.risk.findMany({
        where: { organizationId: orgId },
        select: { id: true, title: true, status: true, inherentScore: true, residualScore: true },
        orderBy: { inherentScore: 'desc' },
        take: 100,
      }) : Promise.resolve([]),
    ]);

    return {
      session: { auditorName: session.auditorName, auditorFirm: session.auditorFirm, permissions: perms, expiresAt: session.expiresAt },
      data: { evidence, controls, findings, policies, risks },
      requests: await (this.prisma as any).auditorRequest.findMany({ where: { sessionId: session.id }, orderBy: { createdAt: 'desc' } }),
    };
  }

  async createRequest(token: string, dto: any) {
    const session = await this.openSession(token);
    // A public route: the fields are checked and the number of requests of one link is limited.
    const type = dto?.type === undefined || dto?.type === null ? 'CLARIFICATION' : oneOf(dto.type, REQUEST_TYPES, 'Tipo');
    const subject = required(plain(dto?.subject, 'Assunto'), 'Assunto', 300);
    const message = text(plain(dto?.message, 'Mensagem'), 10_000);
    const entityType = dto?.entityType === undefined || dto?.entityType === null || dto?.entityType === ''
      ? null : oneOf(dto.entityType, ENTITY_TYPES, 'Tipo de registo');
    const entityId = text(plain(dto?.entityId, 'Registo'), 100);
    if (await (this.prisma as any).auditorRequest.count({ where: { sessionId: session.id } }) >= MAX_REQUESTS_PER_SESSION) {
      throw new BadRequestException('Atingiu o número máximo de pedidos deste acesso');
    }
    return (this.prisma as any).auditorRequest.create({
      data: { sessionId: session.id, type, subject, message, entityType, entityId, status: 'OPEN' },
    });
  }

  async respondToRequest(id: string, organizationId: string, response: unknown) {
    const answer = required(plain(response, 'Resposta'), 'Resposta', 10_000);
    const req = await (this.prisma as any).auditorRequest.findFirst({ where: { id, session: { organizationId } } });
    if (!req) throw new NotFoundException('Request not found');
    return (this.prisma as any).auditorRequest.update({ where: { id }, data: { response: answer, status: 'RESPONDED', respondedAt: new Date() } });
  }
}
