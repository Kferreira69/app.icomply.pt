import {
  Injectable,
  Optional,
  UnauthorizedException,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../common/prisma/prisma.service';
import { MailService } from '../common/mail/mail.service';
import { TokenBlacklistService } from '../common/security/token-blacklist.service';
import * as argon2 from 'argon2';
import * as bcrypt from 'bcryptjs'; // kept for migrating legacy bcrypt hashes
import { createHmac } from 'crypto';
import { v4 as uuid } from 'uuid';
import { authenticator } from 'otplib';
import type { StringValue } from 'ms';

// One 30-second step of tolerance each way (RFC 6238), so that a phone clock slightly out does not lock its owner out.
authenticator.options = { window: 1 };
 
const QRCode = require('qrcode') as { toDataURL: (text: string) => Promise<string> };
import { LoginDto } from './dto/login.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginProtectionService } from './login-protection.service';
import { hashRecoveryCode, looksLikeRecoveryCode, newRecoveryCodes, normalizeCode } from './recovery-codes';
import { REMEMBER_ME_DAYS } from './session-cookies';
import { endSessions, sessionEnded, sessionMark } from '../common/security/session';

// A reset link or an old invitation must not bring back an account that an administrator closed.
const CLOSED_ACCOUNT = ['SUSPENDED', 'DELETED'];

export { REMEMBER_ME_DAYS };

const WRONG_CODE = 'Código 2FA inválido';
const USED_CODE = 'Código 2FA já utilizado. Aguarde pelo código seguinte.';

type SecondFactorAccount = {
  id: string;
  organizationId: string;
  totpSecret: string | null;
  sessionsValidFrom?: Date | null;
};

// A code is accepted for at most three 30-second steps (90 s): its mark outlives that.
const SPENT_CODE_SECONDS = 120;

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private config: ConfigService,
    private mail: MailService,
    private blacklist: TokenBlacklistService,
    @Optional() private protection?: LoginProtectionService,
  ) {}

  // ── Password helpers ──────────────────────────────────────────

  /** Hash with Argon2id (default, OWASP recommended). */
  private async hashPassword(plain: string): Promise<string> {
    return argon2.hash(plain, { type: argon2.argon2id });
  }

  /**
   * Verify password against a stored hash.
   * Transparently handles legacy bcrypt hashes so existing users
   * can log in without a forced password reset.
   */
  private async verifyPassword(plain: string, stored: string): Promise<boolean> {
    if (stored.startsWith('$argon2')) {
      return argon2.verify(stored, plain);
    }
    // Legacy bcrypt hash — verify with bcrypt then re-hash with Argon2
    return bcrypt.compare(plain, stored);
  }

  /**
   * Marks a renewal token with the password it was issued under, so that changing or resetting
   * the password ends the renewal of every session opened with the old one.
   */
  private passwordVersion(hash: string | null): string {
    return createHmac('sha256', this.config.get<string>('JWT_REFRESH_SECRET') ?? '')
      .update(hash ?? '')
      .digest('base64url')
      .slice(0, 16);
  }

  // ── Core auth ─────────────────────────────────────────────────

  async validateUser(email: string, password: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      include: { organization: true },
    });

    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.status === 'SUSPENDED' || user.status === 'DELETED') {
      throw new UnauthorizedException('Account is not active');
    }

    const valid = await this.verifyPassword(password, user.passwordHash);
    if (!valid) throw new UnauthorizedException('Invalid credentials');

    // Opportunistically upgrade legacy bcrypt hash to Argon2
    if (user.passwordHash.startsWith('$2') && valid) {
      const newHash = await this.hashPassword(password);
      await this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: newHash },
      });
      user.passwordHash = newHash;
    }

    return user;
  }

  async login(dto: LoginDto, ipAddress?: string, userAgent?: string) {
    const attemptKey = await this.protection?.passwordKey(dto.email, ipAddress);
    if (attemptKey) await this.protection!.attempt('password', attemptKey);
    const user = await this.validateUser(dto.email, dto.password);
    if (attemptKey) await this.protection!.succeeded('password', attemptKey);

    // With 2FA on, the password alone opens no session: no token is issued until the code is right.
    if (user.totpEnabled && user.totpSecret) {
      if (!dto.totpCode) return { mfaRequired: true as const };
      const result = await this.checkSecondFactor(user, dto.totpCode, { recovery: true, ipAddress, userAgent });
      if (result === 'used') throw new UnauthorizedException(USED_CODE);
      if (result === 'wrong') throw new UnauthorizedException(WRONG_CODE);
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date(), status: 'ACTIVE' },
    });

    await this.prisma.auditLog.create({
      data: {
        organizationId: user.organizationId,
        userId: user.id,
        action: 'LOGIN',
        entity: 'User',
        entityId: user.id,
        ipAddress: ipAddress ?? null,
        userAgent: userAgent ?? null,
        metadata: { email: user.email },
      },
    });

    const {
      passwordHash, totpSecret, inviteToken, inviteExpiresAt, passwordResetToken, passwordResetExpiresAt,
      sessionsValidFrom, ...safeUser
    } = user;

    const { accessToken, refreshToken } = this.signSession(user, dto.rememberMe);
    return { accessToken, refreshToken, user: safeUser };
  }

  // ── Session tokens ────────────────────────────────────────────

  private accessToken(
    user: { id: string; email: string; role: string; organizationId: string; sessionsValidFrom?: Date | null },
    rememberMe?: boolean,
  ): string {
    return this.jwt.sign(
      {
        sub: user.id,
        email: user.email,
        role: user.role,
        organizationId: user.organizationId,
        jti: uuid(), // unique token ID — used for blacklisting
        sv: sessionMark(user.sessionsValidFrom),
        ...(rememberMe && { rm: true }),
      },
      { expiresIn: this.config.get<string>('JWT_EXPIRES_IN', '8h') as StringValue },
    );
  }

  private signSession(
    user: {
      id: string; email: string; role: string; organizationId: string;
      passwordHash: string | null; sessionsValidFrom?: Date | null;
    },
    rememberMe?: boolean,
  ) {
    const refreshToken = this.jwt.sign(
      {
        sub: user.id,
        jti: uuid(),
        pwv: this.passwordVersion(user.passwordHash),
        sv: sessionMark(user.sessionsValidFrom),
        ...(rememberMe && { rm: true }),
      },
      {
        secret: this.config.get('JWT_REFRESH_SECRET'),
        expiresIn: rememberMe
          ? (`${REMEMBER_ME_DAYS}d` as StringValue)
          : (this.config.get<string>('JWT_REFRESH_EXPIRES_IN', '7d') as StringValue),
      },
    );
    return { accessToken: this.accessToken(user, rememberMe), refreshToken };
  }

  /** A new session for the person who has just changed their own credentials: all the others have ended. */
  async issueSession(userId: string, rememberMe?: boolean) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.status !== 'ACTIVE') throw new UnauthorizedException('User account is not active');
    return this.signSession(user, rememberMe);
  }

  async logout(token: string, refreshToken?: string) {
    try {
      await this.revokeUntilExpiry(this.jwt.decode(token));
    } catch { /* ignore decode errors */ }
    if (refreshToken) {
      try {
        // Verified, not just decoded: only a token signed here can end a session.
        await this.revokeUntilExpiry(this.jwt.verify(refreshToken, { secret: this.config.get('JWT_REFRESH_SECRET') }));
      } catch { /* expired or not ours: there is nothing to end */ }
    }
    return { message: 'Logged out successfully' };
  }

  private async revokeUntilExpiry(decoded: any) {
    if (!decoded?.jti || !decoded?.exp) return;
    const ttl = decoded.exp - Math.floor(Date.now() / 1000);
    if (ttl > 0) await this.blacklist.revoke(decoded.jti, ttl);
  }

  async refreshToken(token: string) {
    try {
      const payload = this.jwt.verify(token, {
        secret: this.config.get('JWT_REFRESH_SECRET'),
      });
      if (payload.jti && await this.blacklist.isRevoked(payload.jti)) {
        throw new UnauthorizedException('Invalid refresh token');
      }

      const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
      if (!user || user.status !== 'ACTIVE') {
        throw new UnauthorizedException('Invalid refresh token');
      }
      // Tokens issued before this mark existed have none and run out on their own.
      if (payload.pwv && payload.pwv !== this.passwordVersion(user.passwordHash)) {
        throw new UnauthorizedException('Invalid refresh token');
      }
      if (sessionEnded(payload, user.sessionsValidFrom)) {
        throw new UnauthorizedException('Invalid refresh token');
      }

      return { accessToken: this.accessToken(user, payload.rm === true) };
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });

    if (!user || CLOSED_ACCOUNT.includes(user.status)) return { message: 'If the email exists, a reset link was sent' };

    const token = uuid();
    const expiresAt = new Date(Date.now() + 3600 * 1000);

    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordResetToken: token, passwordResetExpiresAt: expiresAt },
    });

    await this.mail.sendPasswordReset(user.email, token);

    return { message: 'If the email exists, a reset link was sent' };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const user = await this.prisma.user.findFirst({
      where: {
        passwordResetToken: dto.token,
        passwordResetExpiresAt: { gt: new Date() },
      },
    });

    if (!user || CLOSED_ACCOUNT.includes(user.status)) throw new BadRequestException('Invalid or expired reset token');

    const hash = await this.hashPassword(dto.password);

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: hash,
        passwordResetToken: null,
        passwordResetExpiresAt: null,
        status: 'ACTIVE',
        ...endSessions(),
      },
    });
    await this.protection?.forgetPasswordAttempts(user.email);

    return { message: 'Password reset successful' };
  }

  async changePassword(userId: string, dto: ChangePasswordDto, rememberMe?: boolean) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    // An account that signs in through its company's identity provider has no password of its own.
    if (!user.passwordHash) throw new BadRequestException('Esta conta não tem palavra-passe própria');

    const valid = await this.verifyPassword(dto.currentPassword, user.passwordHash);
    if (!valid) throw new BadRequestException('Current password is incorrect');

    const hash = await this.hashPassword(dto.newPassword);
    await this.prisma.user.update({
      where: { id: userId },
      // Every other session ends; this one is issued again below.
      data: { passwordHash: hash, passwordResetToken: null, passwordResetExpiresAt: null, ...endSessions() },
    });

    return { message: 'Password changed successfully', ...(await this.issueSession(userId, rememberMe)) };
  }

  async acceptInvite(
    token: string,
    password: string,
    firstName: string,
    lastName: string,
    ipAddress?: string,
    userAgent?: string,
  ) {
    const user = await this.prisma.user.findFirst({
      where: {
        inviteToken: token,
        inviteExpiresAt: { gt: new Date() },
      },
    });

    if (!user || CLOSED_ACCOUNT.includes(user.status)) throw new BadRequestException('Invalid or expired invite token');

    const hash = await this.hashPassword(password);

    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: hash,
        firstName,
        lastName,
        inviteToken: null,
        inviteExpiresAt: null,
        status: 'ACTIVE',
      },
    });

    return this.login({ email: updated.email, password }, ipAddress, userAgent);
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { organization: true },
    });
    if (!user) throw new NotFoundException('User not found');
    const { passwordHash, inviteToken, passwordResetToken, totpSecret, sessionsValidFrom, ...safe } = user;
    return safe;
  }

  // ── 2FA / TOTP ────────────────────────────────────────────────

  /**
   * Checks a code of the authenticator app and spends it: each one is good for a single use (RFC 6238, 5.2).
   */
  private async spendCode(userId: string, token: string, secret: string): Promise<'ok' | 'used' | 'wrong'> {
    if (!authenticator.verify({ token, secret })) return 'wrong';
    // Tied to the secret, so that setting 2FA up again starts afresh.
    const mark = createHmac('sha256', secret).update(token).digest('base64url');
    return (await this.blacklist.useOnce(`2fa:${userId}:${mark}`, SPENT_CODE_SECONDS)) ? 'ok' : 'used';
  }

  /** Generate a new TOTP secret and return the QR code data URL + secret */
  async setup2FA(userId: string): Promise<{ secret: string; qrCodeUrl: string; otpAuthUrl: string }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, totpEnabled: true, organization: { select: { name: true } } },
    });
    if (!user) throw new NotFoundException('User not found');
    // Replacing an active second factor goes through disabling it, which asks for a code.
    if (user.totpEnabled) throw new BadRequestException('O 2FA já está activo. Desactive-o antes de o configurar de novo.');

    const secret = authenticator.generateSecret();
    const otpAuthUrl = authenticator.keyuri(
      user.email,
      `iComply (${user.organization?.name ?? 'iComply'})`,
      secret,
    );
    const qrCodeUrl = await QRCode.toDataURL(otpAuthUrl);

    // Store secret temporarily (not enabled until verified)
    await this.prisma.user.update({
      where: { id: userId },
      data: { totpSecret: secret, totpEnabled: false },
    });

    return { secret, qrCodeUrl, otpAuthUrl };
  }

  /**
   * The second factor: a code of the authenticator app (accepted once) or, where allowed, a recovery code.
   * Attempts are counted per account.
   */
  private async checkSecondFactor(
    account: SecondFactorAccount,
    input: string,
    options: { recovery?: boolean; ipAddress?: string; userAgent?: string } = {},
  ): Promise<'ok' | 'used' | 'wrong'> {
    const key = `${account.id}:${sessionMark(account.sessionsValidFrom)}`;
    await this.protection?.attempt('factor', key);
    const code = normalizeCode(input);

    if (/^\d{6}$/.test(code) && account.totpSecret) {
      const spent = await this.spendCode(account.id, code, account.totpSecret);
      if (spent !== 'ok') return spent;
    } else {
      if (!options.recovery || !looksLikeRecoveryCode(code)) return 'wrong';
      if (!(await this.useRecoveryCode(account, code, options))) return 'wrong';
    }

    await this.protection?.succeeded('factor', key);
    return 'ok';
  }

  /** Marks the code as used (once only) and leaves it in the audit log. */
  private async useRecoveryCode(
    account: SecondFactorAccount,
    code: string,
    request: { ipAddress?: string; userAgent?: string },
  ): Promise<boolean> {
    const codeHash = await hashRecoveryCode(account.id, code);
    const { count } = await this.prisma.userRecoveryCode.updateMany({
      where: { userId: account.id, codeHash, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (count !== 1) return false;

    const remaining = await this.prisma.userRecoveryCode.count({ where: { userId: account.id, usedAt: null } });
    await this.prisma.auditLog.create({
      data: {
        organizationId: account.organizationId,
        userId: account.id,
        action: 'USER_2FA_RECOVERY_CODE_USED',
        entity: 'User',
        entityId: account.id,
        ipAddress: request.ipAddress ?? null,
        userAgent: request.userAgent ?? null,
        metadata: { remaining },
      },
    });
    return true;
  }

  /** Replaces the recovery codes. The codes themselves are returned here and nowhere else. */
  private async replaceRecoveryCodes(userId: string, organizationId: string): Promise<string[]> {
    const codes = newRecoveryCodes();
    const data = await Promise.all(codes.map(async (code) => ({ userId, codeHash: await hashRecoveryCode(userId, code) })));
    await this.prisma.$transaction([
      this.prisma.userRecoveryCode.deleteMany({ where: { userId } }),
      this.prisma.userRecoveryCode.createMany({ data }),
    ]);
    await this.prisma.auditLog.create({
      data: {
        organizationId,
        userId,
        action: 'USER_2FA_RECOVERY_CODES_GENERATED',
        entity: 'User',
        entityId: userId,
        metadata: { count: codes.length },
      },
    });
    return codes;
  }

  /** A wrong code from someone already signed in is a bad request: it says nothing about the session. */
  private async requireSecondFactor(account: SecondFactorAccount, input: string, recovery = false): Promise<void> {
    const result = await this.checkSecondFactor(account, input, { recovery });
    if (result === 'used') throw new BadRequestException(USED_CODE);
    if (result === 'wrong') throw new BadRequestException(WRONG_CODE);
  }

  private secondFactorOf(userId: string) {
    return this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, organizationId: true, totpSecret: true, totpEnabled: true, sessionsValidFrom: true },
    });
  }

  /** Verify a TOTP token and activate 2FA */
  async verify2FA(userId: string, token: string): Promise<{ recoveryCodes: string[] }> {
    const user = await this.secondFactorOf(userId);
    if (!user?.totpSecret) throw new BadRequestException('2FA setup not started');

    await this.requireSecondFactor(user, token);

    await this.prisma.user.update({
      where: { id: userId },
      data: { totpEnabled: true, totpVerifiedAt: new Date() },
    });
    return { recoveryCodes: await this.replaceRecoveryCodes(userId, user.organizationId) };
  }

  /** New recovery codes (the old ones stop working). Asks for a code of the authenticator app. */
  async regenerateRecoveryCodes(userId: string, token: string): Promise<{ recoveryCodes: string[] }> {
    const user = await this.secondFactorOf(userId);
    if (!user?.totpEnabled) throw new BadRequestException('2FA não está activo');
    await this.requireSecondFactor(user, token);
    return { recoveryCodes: await this.replaceRecoveryCodes(userId, user.organizationId) };
  }

  /** Disable 2FA (a code of the app, or a recovery code for whoever lost the phone) */
  async disable2FA(userId: string, token: string): Promise<void> {
    const user = await this.secondFactorOf(userId);
    if (!user?.totpEnabled) throw new BadRequestException('2FA não está activo');

    await this.requireSecondFactor(user, token, true);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { totpEnabled: false, totpSecret: null, totpVerifiedAt: null },
      }),
      this.prisma.userRecoveryCode.deleteMany({ where: { userId } }),
    ]);
  }

  /** Validate TOTP during login — called after password verification */
  async validate2FA(userId: string, token: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { totpSecret: true, totpEnabled: true },
    });
    if (!user?.totpEnabled || !user.totpSecret) return true; // 2FA not enabled — pass through
    const result = await this.spendCode(userId, token, user.totpSecret);
    if (result === 'used') throw new UnauthorizedException(USED_CODE);
    return result === 'ok';
  }

  /** Check if a user has 2FA enabled (used during login to decide if token is needed) */
  async get2FAStatus(userId: string): Promise<{ enabled: boolean; recoveryCodesLeft: number }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { totpEnabled: true },
    });
    const enabled = user?.totpEnabled ?? false;
    const recoveryCodesLeft = enabled
      ? await this.prisma.userRecoveryCode.count({ where: { userId, usedAt: null } })
      : 0;
    return { enabled, recoveryCodesLeft };
  }
}
