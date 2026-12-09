import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { AuthController } from '../auth.controller';
import { AuthService } from '../auth.service';
import { JwtStrategy } from '../strategies/jwt.strategy';
import { sessionEnded } from '../../common/security/session';

const SECRET = 'access-secret-for-tests';
const REFRESH_SECRET = 'refresh-secret-for-tests';

const setup = async () => {
  const account: any = {
    id: 'u1', email: 'a@example.com', status: 'ACTIVE', role: 'VIEWER', organizationId: 'org-1',
    passwordHash: await argon2.hash('old-password'), totpSecret: null, totpEnabled: false,
    sessionsValidFrom: null, organization: { id: 'org-1' },
  };
  const prisma = {
    user: {
      findUnique: jest.fn(async () => ({ ...account })),
      findFirst: jest.fn(async () => ({ ...account })),
      update: jest.fn(async ({ data }: any) => Object.assign(account, data)),
    },
    auditLog: { create: jest.fn() },
  };
  const jwt = new JwtService({ secret: SECRET, signOptions: { expiresIn: '8h' } });
  const config = { get: jest.fn((key: string, def?: unknown) => ({ JWT_SECRET: SECRET, JWT_REFRESH_SECRET: REFRESH_SECRET } as any)[key] ?? def) };
  const blacklist = { revoke: jest.fn(), isRevoked: jest.fn().mockResolvedValue(false) };
  const service = new AuthService(prisma as any, jwt, config as any, {} as any, blacklist as any);
  const strategy = new JwtStrategy(config as any, prisma as any, blacklist as any);
  const accepts = (token: string) => strategy.validate(jwt.verify(token));
  const signIn = async (password = 'old-password', rememberMe = false) => {
    const result = await service.login({ email: account.email, password, rememberMe });
    if (!('accessToken' in result)) throw new Error('unexpected 2FA step');
    return result;
  };
  return { service, jwt, account, accepts, signIn };
};

describe('Sessions end when the credentials change', () => {
  it('ends the other sessions on a password change and keeps the one that changed it', async () => {
    const { service, accepts, signIn } = await setup();
    const elsewhere = await signIn();
    const here = await signIn();
    await expect(accepts(elsewhere.accessToken)).resolves.toMatchObject({ id: 'u1' });

    const renewed = await service.changePassword('u1', { currentPassword: 'old-password', newPassword: 'new-password' });

    for (const old of [elsewhere, here]) {
      await expect(accepts(old.accessToken)).rejects.toThrow('Token has been revoked');
      await expect(service.refreshToken(old.refreshToken)).rejects.toThrow('Invalid or expired refresh token');
    }
    await expect(accepts(renewed.accessToken)).resolves.toMatchObject({ id: 'u1' });
    await expect(service.refreshToken(renewed.refreshToken)).resolves.toHaveProperty('accessToken');
  });

  it('ends every session when the password is reset by link', async () => {
    const { service, accepts, signIn } = await setup();
    const before = await signIn();

    await service.resetPassword({ token: 't', password: 'new-password' });

    await expect(accepts(before.accessToken)).rejects.toThrow('Token has been revoked');
    await expect(service.refreshToken(before.refreshToken)).rejects.toThrow('Invalid or expired refresh token');
    const after = await signIn('new-password');
    await expect(accepts(after.accessToken)).resolves.toMatchObject({ id: 'u1' });
  });

  it('keeps "remember me" in the renewed session, also after a renewal', async () => {
    const { service, jwt, accepts, signIn } = await setup();
    const first = await signIn('old-password', true);
    await expect(accepts(first.accessToken)).resolves.toMatchObject({ rememberMe: true });

    const { accessToken } = await service.refreshToken(first.refreshToken);

    await expect(accepts(accessToken)).resolves.toMatchObject({ rememberMe: true });
    const renewed = await service.changePassword('u1', { currentPassword: 'old-password', newPassword: 'new-password' }, true);
    const { exp, iat } = jwt.decode(renewed.refreshToken) as { exp: number; iat: number };
    expect(exp - iat).toBe(30 * 24 * 3600);
  });

  it('keeps the sessions opened before this rule existed, until something changes', async () => {
    const { jwt, account, accepts } = await setup();
    const older = jwt.sign({ sub: 'u1', jti: 'older', iat: Math.floor(Date.now() / 1000) - 60 });
    await expect(accepts(older)).resolves.toMatchObject({ id: 'u1' });

    account.sessionsValidFrom = new Date();

    await expect(accepts(older)).rejects.toThrow('Token has been revoked');
  });

  it('judges a token of the same second by the mark it carries', () => {
    const changedAt = new Date('2026-12-07T10:00:00.500Z');
    const second = Math.floor(changedAt.getTime() / 1000);
    expect(sessionEnded({ iat: second }, changedAt)).toBe(true);
    expect(sessionEnded({ iat: second, sv: 0 }, changedAt)).toBe(true);
    expect(sessionEnded({ iat: second, sv: changedAt.getTime() }, changedAt)).toBe(false);
    expect(sessionEnded({ iat: second }, null)).toBe(false);
  });

  it('answers a password change with new cookies', async () => {
    const { service } = await setup();
    const res = { cookie: jest.fn() };

    const result = await new AuthController(service, {} as any).changePassword(
      'u1', { currentPassword: 'old-password', newPassword: 'new-password' }, false, res as any,
    );

    expect(res.cookie).toHaveBeenCalledWith('access_token', result.accessToken, expect.objectContaining({ httpOnly: true }));
    expect(res.cookie).toHaveBeenCalledWith('refresh_token', result.refreshToken, expect.objectContaining({ path: '/api/v1/auth/refresh' }));
  });

  it('ends nothing when the current password is wrong', async () => {
    const { service, accepts, signIn } = await setup();
    const session = await signIn();

    await expect(service.changePassword('u1', { currentPassword: 'nope-nope', newPassword: 'new-password' })).rejects.toThrow();

    await expect(accepts(session.accessToken)).resolves.toMatchObject({ id: 'u1' });
  });
});
