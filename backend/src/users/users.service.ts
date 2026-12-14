import {
  Injectable,
  Optional,
  Logger,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { MailService } from '../common/mail/mail.service';
import { StorageService } from '../common/storage/storage.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { Prisma, UserRole } from '../generated/prisma/client';
import { hashPassword, verifyPassword } from '../common/security/password';
import { v4 as uuid } from 'uuid';
import { withoutUserSecrets } from '../common/security/user-secrets';
import { endSessions } from '../common/security/session';
import { LoginProtectionService } from '../auth/login-protection.service';
import { seatsOf, takesSeat, Seats } from '../licensing/user-limit';
import { LAST_ADMIN, isAdminRole, lockUsers, managesUsers, otherAdmins } from './admin-accounts';

const MAX_PAGE_SIZE = 200;
const MAX_PAGE = 100_000;
const MAX_PASSWORD = 200;
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const PASSWORD_LINK_HOURS = 24;

// Changing how one of these signs in asks the administrator who does it to confirm with their own password.
const CONFIRMATION_ROLES = ['ADMIN', 'SUPPORT', 'SUPER_ADMIN'];

/** The image type of the first bytes of a file (JPEG, PNG, GIF, WebP), or null when it is none of them. */
export function imageType(buffer?: Buffer): string | null {
  if (!buffer || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  const head = buffer.subarray(0, 6).toString('latin1');
  if (head === 'GIF87a' || head === 'GIF89a') return 'image/gif';
  if (buffer.subarray(0, 4).toString('latin1') === 'RIFF' && buffer.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private prisma: PrismaService,
    private mail: MailService,
    private storage: StorageService,
    @Optional() private protection?: LoginProtectionService,
  ) {}

  private roleOrder: UserRole[] = [
    'VIEWER', 'EXTERNAL_AUDITOR', 'INTERNAL_AUDITOR', 'CONSULTANT', 'TECNICO_IT', 'HEAD_RH',
    'LEGAL', 'COMPLIANCE_MANAGER', 'CISO', 'ADMIN',
    'SUPPORT', // above ADMIN: only a platform super-admin can create or assign support agents
    'SUPER_ADMIN',
  ];

  // Account changes are limited to roles at or below the requester's. Skipped when the caller role is unknown.
  private assertCanManage(target: { role?: UserRole | string | null }, requesterRole?: UserRole) {
    if (!requesterRole) return;
    const targetIdx = this.roleOrder.indexOf(target?.role as UserRole);
    if (targetIdx > this.roleOrder.indexOf(requesterRole)) {
      throw new ForbiddenException('Não pode gerir um utilizador com uma role superior à sua');
    }
  }

  // The trail of who did what to an account. Never carries secrets: only the target and what changed.
  private async audit(organizationId: string, userId: string | undefined, action: string, targetId: string, metadata: Record<string, unknown>) {
    try {
      await this.prisma.auditLog.create({
        data: { organizationId, userId: userId ?? null, action, entity: 'User', entityId: targetId, metadata: { targetUserId: targetId, ...metadata } as any },
      });
    } catch (e: any) {
      // The change is already made: a failure to write the trail is logged, not turned into an error for the person.
      this.logger.error(`Audit entry ${action} for user ${targetId} not written: ${e?.message}`);
    }
  }

  /** Places of the plan: how many are taken and how many there are (limit null = no limit). */
  seats(organizationId: string): Promise<Seats> {
    return seatsOf(this.prisma, organizationId);
  }

  private async assertSeatFree(tx: Prisma.TransactionClient, organizationId: string) {
    const { used, limit } = await seatsOf(tx, organizationId);
    if (limit !== null && used >= limit) {
      throw new ForbiddenException(
        `O plano permite ${limit} utilizadores e já estão ocupados ${used} (ativos e convidados). Suspenda ou elimine quem já não precisa, ou contacte a iComply para aumentar o limite.`,
      );
    }
  }

  /** Runs `work` only if another active administrator remains, with no other such change in between. */
  private withAnotherAdmin<T>(organizationId: string, targetId: string, work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await lockUsers(tx, organizationId);
      if ((await otherAdmins(tx, organizationId, [targetId])) === 0) throw new ForbiddenException(LAST_ADMIN);
      return work(tx);
    });
  }

  /**
   * For an account of an administrator (or above), whoever changes how it signs in confirms with their own password.
   * Accounts that sign in without a password of their own have nothing to confirm with and are not blocked.
   */
  private async confirmActor(target: { role?: string | null }, requesterId?: string, currentPassword?: unknown) {
    if (!CONFIRMATION_ROLES.includes(target.role as string)) return {};
    const actor = requesterId
      ? await this.prisma.user.findUnique({ where: { id: requesterId }, select: { passwordHash: true } })
      : null;
    if (!actor) throw new ForbiddenException('Confirme com a sua palavra-passe');
    if (!actor.passwordHash) return { confirmedWith: 'no-password-account' };
    if (typeof currentPassword !== 'string' || !currentPassword) throw new ForbiddenException('Confirme com a sua palavra-passe');
    await this.protection?.attempt('confirm', requesterId!);
    if (!(await verifyPassword(currentPassword, actor.passwordHash))) {
      throw new ForbiddenException('A sua palavra-passe está incorreta');
    }
    await this.protection?.succeeded('confirm', requesterId!);
    return { confirmedWith: 'password' };
  }

  /** Who is acting and for which organisation, as written in the e-mails to the person affected. */
  private async actorNames(requesterId: string) {
    const actor = await this.prisma.user.findUnique({
      where: { id: requesterId },
      select: { firstName: true, lastName: true, email: true, organization: { select: { name: true } } },
    });
    return {
      by: [actor?.firstName, actor?.lastName].filter(Boolean).join(' ') || actor?.email || 'Um administrador',
      orgName: actor?.organization?.name ?? 'a sua organização',
    };
  }

  /** The change is made whether or not the e-mail goes out. */
  private async tellPerson(
    target: { id: string; email: string; firstName?: string | null },
    requesterId: string | undefined,
    what: 'password' | 'second-factor',
  ) {
    if (!requesterId || requesterId === target.id) return;
    try {
      await this.mail.sendCredentialsChanged(target.email, {
        name: target.firstName || target.email,
        what,
        ...(await this.actorNames(requesterId)),
      });
    } catch (e: any) {
      this.logger.warn(`Notice of changed credentials not sent to user ${target.id}: ${e?.message}`);
    }
  }

  async create(dto: CreateUserDto, organizationId: string, creatorRole: UserRole, requesterId?: string) {
    // Role escalation protection
    const roleOrder = this.roleOrder;
    const creatorIdx = roleOrder.indexOf(creatorRole);
    const newRoleIdx = roleOrder.indexOf(dto.role || 'VIEWER');
    if (newRoleIdx < 0 || newRoleIdx > creatorIdx) {
      throw new ForbiddenException('Cannot create a user with higher role than yourself');
    }

    const email = dto.email.trim().toLowerCase();
    const exists = await this.prisma.user.findUnique({ where: { email } });
    if (exists) throw new ConflictException('Email already in use');

    const inviteToken = uuid();
    const inviteExpiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000); // 7 days

    const role = dto.role || UserRole.VIEWER;
    let user;
    try {
      user = await this.prisma.$transaction(async (tx) => {
        // The count and the new account in one step: two invitations at the same moment cannot take the last place.
        if (takesSeat(role)) {
          await lockUsers(tx, organizationId);
          await this.assertSeatFree(tx, organizationId);
        }
        return tx.user.create({
          data: {
            email,
            firstName: dto.firstName.trim(),
            lastName: dto.lastName.trim(),
            phone: dto.phone?.trim() || null,
            role,
            organizationId,
            inviteToken,
            inviteExpiresAt,
            status: 'INVITED',
          },
          include: { organization: true },
        });
      });
    } catch (e) {
      // Two invitations to the same address at the same moment: the second one loses, as a conflict (not a 500).
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('Email already in use');
      }
      throw e;
    }

    await this.audit(organizationId, requesterId, 'USER_INVITED', user.id, { targetEmail: user.email, role: user.role });

    // The account exists whether or not the e-mail goes out: a mail server that is down must not look like a
    // failed invitation (the next try would then say the address is already in use). "Resend invitation" is there.
    let emailSent = true;
    try {
      await this.mail.sendInvite(user.email, inviteToken, dto.firstName || user.email, user.organization.name);
    } catch (e: any) {
      emailSent = false;
      this.logger.warn(`Invitation e-mail not sent to user ${user.id}: ${e?.message}`);
    }

    return { ...withoutUserSecrets(user), emailSent };
  }

  async findAll(organizationId: string, pageParam: unknown = 1, limitParam: unknown = 20, searchParam?: unknown) {
    // All three come from the query string: a page below 1, a huge limit or `search[x]=y` (an object) are not errors
    // of the server.
    const limit = Math.min(Math.max(Math.trunc(Number(limitParam)) || 20, 1), MAX_PAGE_SIZE);
    const page = Math.min(Math.max(Math.trunc(Number(pageParam)) || 1, 1), MAX_PAGE);
    const search = typeof searchParam === 'string' ? searchParam.trim().slice(0, 200) : '';
    const skip = (page - 1) * limit;
    const where: any = {
      organizationId,
      status: { not: 'DELETED' },
    };
    if (search) {
      where.OR = [
        { email: { contains: search, mode: 'insensitive' } },
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: this.safeSelect(),
      }),
      this.prisma.user.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: string, organizationId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, organizationId },
      select: this.safeSelect(),
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async update(id: string, organizationId: string, dto: UpdateUserDto, requesterId: string, requesterRole: UserRole) {
    const target = await this.findOne(id, organizationId);
    this.assertCanManage(target, requesterRole);

    if (dto.role && id === requesterId) {
      throw new ForbiddenException('Não pode alterar a sua própria role. Peça a outro administrador.');
    }
    if (dto.role) {
      const requesterIdx = this.roleOrder.indexOf(requesterRole);
      const newRoleIdx = this.roleOrder.indexOf(dto.role);
      if (newRoleIdx > requesterIdx) {
        throw new ForbiddenException('Cannot assign a role higher than your own');
      }
    }

    // Only the profile fields below can be changed here - never organizationId, status, password/MFA/invite
    // columns or anything else the body may carry.
    const data: Prisma.UserUncheckedUpdateManyInput = {};
    if (dto.firstName !== undefined) data.firstName = dto.firstName;
    if (dto.lastName !== undefined) data.lastName = dto.lastName;
    if (dto.phone !== undefined) data.phone = dto.phone;
    if (dto.role !== undefined) data.role = dto.role;

    // updateMany keeps the organisation scope inside the write itself; then read back the safe projection.
    const write = (db: Prisma.TransactionClient) => db.user.updateMany({ where: { id, organizationId }, data });
    const demotion = dto.role !== undefined && !isAdminRole(dto.role) && isAdminRole(target.role) && target.status === 'ACTIVE';
    const { count } = demotion ? await this.withAnotherAdmin(organizationId, id, write) : await write(this.prisma);
    if (count === 0) throw new NotFoundException('User not found');
    if (data.role !== undefined && data.role !== target.role) {
      await this.audit(organizationId, requesterId, 'USER_ROLE_CHANGED', id, { targetEmail: target.email, from: target.role, to: data.role });
    }
    return this.findOne(id, organizationId);
  }

  async setOrgRole(id: string, organizationId: string, orgRoleId: string | null, requesterRole?: UserRole) {
    const target = await this.findOne(id, organizationId);
    this.assertCanManage(target, requesterRole);

    const write = (db: Prisma.TransactionClient) => db.user.updateMany({ where: { id, organizationId }, data: { orgRoleId } });
    let takesManagementAway = false;
    if (orgRoleId) {
      const role = await this.prisma.orgRole.findFirst({ where: { id: orgRoleId, organizationId } });
      if (!role) throw new NotFoundException('Role personalizado não encontrado');
      takesManagementAway = !managesUsers(role) && isAdminRole(target.role) && target.status === 'ACTIVE';
    }

    if (takesManagementAway) await this.withAnotherAdmin(organizationId, id, write);
    else await write(this.prisma);
    return this.findOne(id, organizationId);
  }


  async suspend(id: string, organizationId: string, requesterId: string, requesterRole?: UserRole) {
    if (id === requesterId) throw new ForbiddenException('Não pode suspender a sua própria conta');
    const target = await this.findOne(id, organizationId);
    this.assertCanManage(target, requesterRole);
    const write = (db: Prisma.TransactionClient) => db.user.update({
      where: { id },
      // Open sessions and pending reset and invitation links stop working together with the account.
      data: {
        status: 'SUSPENDED',
        inviteToken: null,
        inviteExpiresAt: null,
        passwordResetToken: null,
        passwordResetExpiresAt: null,
        ...endSessions(),
      },
      select: this.safeSelect(),
    });
    const updated = isAdminRole(target.role) && target.status === 'ACTIVE'
      ? await this.withAnotherAdmin(organizationId, id, write)
      : await write(this.prisma);

    await this.prisma.auditLog.create({
      data: {
        organizationId,
        userId: requesterId,
        action: 'USER_SUSPENDED',
        entity: 'User',
        entityId: id,
        metadata: { targetUserId: id, targetEmail: updated.email },
      },
    });

    return updated;
  }

  async reactivate(id: string, organizationId: string, requesterId?: string, requesterRole?: UserRole) {
    const target = await this.findOne(id, organizationId);
    this.assertCanManage(target, requesterRole);
    // Only a suspension is lifted here: a closed account stays closed and an invitation not yet accepted is not
    // an active account (the person has no password).
    if (target.status !== 'SUSPENDED') throw new BadRequestException('Só é possível reativar uma conta suspensa');
    // Someone suspended before ever choosing a password goes back to "invited" (the invitation is sent again from
    // there), not to an active account nobody can sign in to.
    const credentials = await this.prisma.user.findFirst({ where: { id, organizationId }, select: { passwordHash: true } });
    const updated = await this.prisma.$transaction(async (tx) => {
      if (takesSeat(target.role)) {
        await lockUsers(tx, organizationId);
        await this.assertSeatFree(tx, organizationId);
      }
      return tx.user.update({
        where: { id },
        data: { status: credentials?.passwordHash ? 'ACTIVE' : 'INVITED' },
        select: this.safeSelect(),
      });
    });

    await this.prisma.auditLog.create({
      data: {
        organizationId,
        userId: requesterId,
        action: 'USER_REACTIVATED',
        entity: 'User',
        entityId: id,
        metadata: { targetUserId: id, targetEmail: updated.email },
      },
    });

    return updated;
  }

  /** For someone who lost the authenticator app: they sign in with the password and set 2FA up again. */
  async reset2FA(id: string, organizationId: string, requesterId: string, requesterRole?: UserRole, currentPassword?: unknown) {
    if (id === requesterId) throw new ForbiddenException('Para o seu próprio 2FA use a página de Segurança');
    const target = await this.findOne(id, organizationId);
    this.assertCanManage(target, requesterRole);
    const confirmation = await this.confirmActor(target, requesterId, currentPassword);
    // Who handles reports chooses a new password too, from their own mailbox: an administrator who had set the old
    // one would otherwise be able to sign in as them.
    const newPassword = await this.handlesReports(organizationId, id);
    if (newPassword && this.mail.getMode?.() === 'stub') {
      throw new BadRequestException('Esta pessoa trata denúncias: para repor o 2FA o envio de email tem de estar configurado.');
    }
    const [updated] = await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id },
        data: {
          totpEnabled: false,
          totpSecret: null,
          totpVerifiedAt: null,
          ...(newPassword && { passwordHash: await hashPassword(uuid()) }),
          ...endSessions(),
        },
        select: this.safeSelect(),
      }),
      this.prisma.userRecoveryCode.deleteMany({ where: { userId: id } }),
    ]);

    await this.prisma.auditLog.create({
      data: {
        organizationId,
        userId: requesterId,
        action: 'USER_2FA_RESET',
        entity: 'User',
        entityId: id,
        metadata: { targetUserId: id, targetEmail: updated.email, ...confirmation },
      },
    });
    await this.tellPerson(updated, requesterId, 'second-factor');
    if (newPassword) await this.sendPasswordLink(id, organizationId, requesterId, requesterRole);

    return updated;
  }

  /** Designated in the whistleblowing channel. */
  private async handlesReports(organizationId: string, userId: string): Promise<boolean> {
    const channel = await this.prisma.whistleblowChannel.findUnique({
      where: { organizationId },
      select: { officerId: true, deputyId: true, handlerIds: true },
    });
    return !!channel && [channel.officerId, channel.deputyId, ...channel.handlerIds].includes(userId);
  }

  /**
   * Permanently delete a user, but only if they have no meaningful activity
   * (no assigned/created tasks, no owned risks, no evidence uploads, no CAPA
   * items, no owned policies). This avoids breaking FK referential integrity
   * or losing audit trail for users who've done real work — suspend should
   * be used instead in that case.
   */
  async remove(id: string, organizationId: string, requesterId: string, requesterRole?: UserRole) {
    if (id === requesterId) throw new ForbiddenException('Não pode eliminar a sua própria conta');
    const user = await this.findOne(id, organizationId);
    this.assertCanManage(user, requesterRole);

    const [
      assignedTasks,
      createdTasks,
      risks,
      evidences,
      capaItems,
      createdCapas,
      ownedPolicies,
      taskComments,
      auditParticipations,
    ] = await Promise.all([
      this.prisma.task.count({ where: { assigneeId: id } }),
      this.prisma.task.count({ where: { createdById: id } }),
      this.prisma.risk.count({ where: { ownerId: id } }),
      this.prisma.evidence.count({ where: { uploadedById: id } }),
      this.prisma.capa.count({ where: { assigneeId: id } }),
      this.prisma.capa.count({ where: { createdById: id } }),
      this.prisma.policy.count({ where: { ownerId: id } }),
      this.prisma.taskComment.count({ where: { userId: id } }),
      this.prisma.auditParticipant.count({ where: { userId: id } }),
    ]);

    const activity: Array<[string, number]> = [
      ['tarefas atribuídas', assignedTasks],
      ['tarefas criadas', createdTasks],
      ['riscos', risks],
      ['evidências carregadas', evidences],
      ['itens CAPA atribuídos', capaItems],
      ['itens CAPA criados', createdCapas],
      ['políticas', ownedPolicies],
      ['comentários em tarefas', taskComments],
      ['participações em auditorias', auditParticipations],
    ];

    const blocking = activity.find(([, count]) => count > 0);
    if (blocking) {
      const [label, count] = blocking;
      throw new ConflictException(
        `Utilizador tem ${count} ${label} — não pode ser eliminado. Considere suspender.`,
      );
    }

    // AuditLog rows where this user was the actor are historical trail, not
    // "activity" that should block deletion — detach them (userId is nullable)
    // instead of losing the log entries, then delete the user in the same transaction.
    const erase = async (tx: Prisma.TransactionClient) => {
      await tx.auditLog.updateMany({ where: { userId: id }, data: { userId: null } });
      await tx.user.delete({ where: { id } });
    };
    try {
      if (isAdminRole(user.role) && user.status === 'ACTIVE') await this.withAnotherAdmin(organizationId, id, erase);
      else await this.prisma.$transaction(erase);
    } catch (e) {
      // Any other FK reference we didn't explicitly count (e.g. policy
      // acknowledgments, whistleblowing records, HR training) also counts
      // as real activity — surface it as a conflict instead of a raw 500.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2003') {
        throw new ConflictException(
          'Utilizador tem registos associados noutras áreas da plataforma — não pode ser eliminado. Considere suspender.',
        );
      }
      throw e;
    }

    await this.prisma.auditLog.create({
      data: {
        organizationId,
        userId: requesterId,
        action: 'USER_DELETED',
        entity: 'User',
        entityId: id,
        metadata: { targetUserId: id, targetEmail: user.email },
      },
    });

    return { success: true };
  }

  async adminSetPassword(
    id: string, organizationId: string, newPassword: string,
    requesterRole?: UserRole, requesterId?: string, currentPassword?: unknown,
  ) {
    const target = await this.findOne(id, organizationId);
    this.assertCanManage(target, requesterRole);
    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      throw new ForbiddenException('Password must be at least 8 characters');
    }
    if (newPassword.length > MAX_PASSWORD) throw new BadRequestException(`A palavra-passe pode ter no máximo ${MAX_PASSWORD} caracteres`);
    if (id !== requesterId && (await this.handlesReports(organizationId, id))) {
      throw new ForbiddenException('Esta pessoa trata denúncias: envie-lhe o link para definir a palavra-passe.');
    }
    const confirmation = await this.confirmActor(target, requesterId, currentPassword);
    const hashed = await hashPassword(newPassword);
    const updated = await this.prisma.user.update({
      where: { id },
      // A reset link sent before no longer works once somebody chose the password; open sessions end.
      data: { passwordHash: hashed, passwordResetToken: null, passwordResetExpiresAt: null, ...endSessions() },
      select: this.safeSelect(),
    });
    if (updated.email) await this.protection?.forgetPasswordAttempts(updated.email);
    await this.audit(organizationId, requesterId, 'USER_PASSWORD_SET', id, { targetEmail: updated.email, ...confirmation });
    await this.tellPerson(updated, requesterId, 'password');
    return updated;
  }

  /** E-mails the person a link to choose a new password: the administrator never knows it. */
  async sendPasswordLink(id: string, organizationId: string, requesterId: string, requesterRole?: UserRole) {
    if (id === requesterId) throw new ForbiddenException('Para a sua própria palavra-passe use a página de Segurança');
    const target = await this.findOne(id, organizationId);
    this.assertCanManage(target, requesterRole);
    if (target.status !== 'ACTIVE') throw new BadRequestException('Só é possível enviar o link a uma conta ativa');
    if (this.mail.getMode?.() === 'stub') {
      throw new BadRequestException('O envio de email não está configurado: defina a palavra-passe manualmente.');
    }

    const token = uuid();
    await this.prisma.user.update({
      where: { id },
      data: { passwordResetToken: token, passwordResetExpiresAt: new Date(Date.now() + PASSWORD_LINK_HOURS * 3600 * 1000) },
    });
    try {
      await this.mail.sendPasswordLink(target.email, token, {
        name: target.firstName || target.email,
        hours: PASSWORD_LINK_HOURS,
        ...(await this.actorNames(requesterId)),
      });
    } catch (e: any) {
      this.logger.warn(`Password link not sent to user ${id}: ${e?.message}`);
      throw new ServiceUnavailableException('Não foi possível enviar o email. Tente de novo ou defina a palavra-passe.');
    }
    await this.audit(organizationId, requesterId, 'USER_PASSWORD_LINK_SENT', id, { targetEmail: target.email });
    return { success: true };
  }

  async selfChangePassword(id: string, currentPassword: string, newPassword: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('User not found');
    if (user.passwordHash) {
      const valid = typeof currentPassword === 'string' && await verifyPassword(currentPassword, user.passwordHash);
      if (!valid) throw new ForbiddenException('Current password is incorrect');
    }
    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      throw new ForbiddenException('Password must be at least 8 characters');
    }
    if (newPassword.length > MAX_PASSWORD) throw new BadRequestException(`A palavra-passe pode ter no máximo ${MAX_PASSWORD} caracteres`);
    const hashed = await hashPassword(newPassword);
    // Every other session ends; the controller issues this one again.
    await this.prisma.user.update({
      where: { id },
      data: { passwordHash: hashed, passwordResetToken: null, passwordResetExpiresAt: null, ...endSessions() },
    });
    return { success: true };
  }

  async resendInvite(id: string, organizationId: string, requesterRole?: UserRole) {
    const user = await this.findOne(id, organizationId);
    this.assertCanManage(user, requesterRole);
    // An invitation is sent again only while it is pending. Doing it for a suspended or closed account would put it
    // back in the "invited" state, from which accepting the link signs the person in again.
    if (user.status !== 'INVITED') throw new BadRequestException('Só é possível reenviar o convite a quem ainda o não aceitou');
    const inviteToken = uuid();
    const inviteExpiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000);

    const updated = await this.prisma.user.update({
      where: { id },
      data: { inviteToken, inviteExpiresAt },
      include: { organization: true },
    });

    await this.mail.sendInvite(
      updated.email,
      inviteToken,
      updated.firstName || updated.email,
      updated.organization.name,
    );

    return withoutUserSecrets(updated);
  }

  async uploadAvatar(userId: string, file: Express.Multer.File): Promise<{ avatarUrl: string }> {
    if (!file) throw new BadRequestException('Nenhum ficheiro recebido.');
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowed.includes(file.mimetype)) throw new BadRequestException('Formato inválido. Use JPEG, PNG ou WebP.');
    if (file.size > AVATAR_MAX_BYTES) throw new BadRequestException('Imagem demasiado grande (máx 2MB).');
    // The type is what the browser said: what is stored is the type of the bytes themselves.
    const type = imageType(file.buffer);
    if (!type) throw new BadRequestException('O ficheiro não é uma imagem válida. Use JPEG, PNG ou WebP.');

    // Store as base64 data URL — avoids S3/local serving complexity and never expires
    const avatarUrl = `data:${type};base64,${file.buffer.toString('base64')}`;

    await this.prisma.user.update({ where: { id: userId }, data: { avatarUrl } });
    return { avatarUrl };
  }

  private safeSelect() {
    return {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      role: true,
      status: true,
      avatarUrl: true,
      phone: true,
      lastLoginAt: true,
      totpEnabled: true,
      organizationId: true,
      orgRoleId: true,
      orgRole: { select: { id: true, name: true } },
      createdAt: true,
      updatedAt: true,
    };
  }
}
