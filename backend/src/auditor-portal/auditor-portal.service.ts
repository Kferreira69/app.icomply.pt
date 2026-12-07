import { Injectable, Logger, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { MailService } from '../common/mail/mail.service';
import { StorageService } from '../common/storage/storage.service';
import { EVIDENCE_FILE_GONE } from '../evidence/evidence.service';
import { required } from '../common/utils/input';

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
    return canManage ? sessions : sessions.map(({ token: _token, ...session }: any) => session);
  }

  async createSession(organizationId: string, userId: string, dto: any) {
    const session = await (this.prisma as any).auditorSession.create({
      data: {
        organizationId,
        createdById: userId,
        auditorName:  dto.auditorName,
        auditorFirm:  dto.auditorFirm,
        auditorEmail: dto.auditorEmail,
        scope:        dto.scope,
        permissions:  dto.permissions || ['EVIDENCE', 'CONTROLS', 'FINDINGS', 'POLICIES'],
        expiresAt:    dto.expiresAt ? new Date(dto.expiresAt) : new Date(Date.now() + 30 * 86400000),
        notes:        dto.notes,
      },
    });

    return { ...session, emailSent: await this.sendInvite(session, organizationId) };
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

  async deactivateSession(id: string, organizationId: string) {
    const s = await (this.prisma as any).auditorSession.findFirst({ where: { id, organizationId } });
    if (!s) throw new NotFoundException('Session not found');
    return (this.prisma as any).auditorSession.update({ where: { id }, data: { isActive: false } });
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
    if (!session || !session.isActive) throw new ForbiddenException('Invalid or expired session');
    if (new Date(session.expiresAt) < new Date()) {
      await (this.prisma as any).auditorSession.update({ where: { token }, data: { isActive: false } });
      throw new ForbiddenException('Session expired');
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
    return (this.prisma as any).auditorRequest.create({
      data: { sessionId: session.id, type: dto.type || 'CLARIFICATION', subject: required(dto?.subject, 'Assunto', 300), message: dto.message, entityType: dto.entityType, entityId: dto.entityId, status: 'OPEN' },
    });
  }

  async respondToRequest(id: string, organizationId: string, response: string) {
    const req = await (this.prisma as any).auditorRequest.findFirst({ where: { id, session: { organizationId } } });
    if (!req) throw new NotFoundException('Request not found');
    return (this.prisma as any).auditorRequest.update({ where: { id }, data: { response, status: 'RESPONDED', respondedAt: new Date() } });
  }
}
