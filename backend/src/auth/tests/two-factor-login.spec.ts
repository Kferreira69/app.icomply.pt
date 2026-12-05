import { UnauthorizedException } from '@nestjs/common';
import { authenticator } from 'otplib';
import { AuthController } from '../auth.controller';
import { AuthService } from '../auth.service';

const secret = authenticator.generateSecret();
const account = (totpEnabled: boolean) => ({
  id: 'u1', email: 'a@example.com', status: 'ACTIVE', role: 'VIEWER', organizationId: 'org-1',
  passwordHash: 'h', totpSecret: totpEnabled ? secret : null, totpEnabled, organization: { id: 'org-1' },
});

const setup = (totpEnabled: boolean) => {
  const prisma = {
    user: { findUnique: jest.fn().mockResolvedValue(account(totpEnabled)), update: jest.fn() },
    auditLog: { create: jest.fn() },
  };
  const jwt = { sign: jest.fn().mockReturnValue('t') };
  const config = { get: jest.fn((_: string, def?: unknown) => def) };
  const blacklist = { useOnce: jest.fn().mockResolvedValue(true) };
  const service = new AuthService(prisma as any, jwt as any, config as any, {} as any, blacklist as any);
  jest.spyOn(service as any, 'verifyPassword').mockResolvedValue(true);
  return { prisma, jwt, service };
};

const credentials = { email: 'a@example.com', password: 'correct-password' };

describe('Sign-in with two factors', () => {
  it('issues no token and records no session with the password alone', async () => {
    const { prisma, jwt, service } = setup(true);
    await expect(service.login(credentials)).resolves.toEqual({ mfaRequired: true });
    expect(jwt.sign).not.toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('refuses a wrong code', async () => {
    const { jwt, service } = setup(true);
    const wrong = authenticator.generate(secret) === '000000' ? '111111' : '000000';
    await expect(service.login({ ...credentials, totpCode: wrong })).rejects.toThrow(UnauthorizedException);
    expect(jwt.sign).not.toHaveBeenCalled();
  });

  it('signs in with the right code', async () => {
    const { service } = setup(true);
    const result = await service.login({ ...credentials, totpCode: authenticator.generate(secret) });
    expect(result).toHaveProperty('accessToken', 't');
  });

  it('changes nothing for an account without 2FA', async () => {
    const { service } = setup(false);
    await expect(service.login(credentials)).resolves.toHaveProperty('accessToken', 't');
  });

  const call = async (totpEnabled: boolean, body: Record<string, unknown> = credentials) => {
    const { service } = setup(totpEnabled);
    const limits = { giveBack: jest.fn().mockResolvedValue(undefined) };
    const res = { cookie: jest.fn() };
    const req = { headers: {}, ip: '127.0.0.1', rateLimitKeys: { short: 'k-short', long: 'k-long' } };
    const done = new AuthController(service, limits as any).login(body as any, req as any, res as any);
    return { done, limits, res };
  };

  it('sets no session cookie while the code is missing', async () => {
    const { done, res } = await call(true);
    await expect(done).resolves.toEqual({ mfaRequired: true });
    expect(res.cookie).not.toHaveBeenCalled();
  });

  it('does not count the password step against the attempts per minute', async () => {
    const { done, limits } = await call(true);
    await done;
    expect(limits.giveBack).toHaveBeenCalledTimes(1);
    expect(limits.giveBack).toHaveBeenCalledWith('k-short', 'short');
  });

  it('counts a wrong code, a finished sign-in and a sign-in without 2FA', async () => {
    const wrong = authenticator.generate(secret) === '000000' ? '111111' : '000000';
    const refused = await call(true, { ...credentials, totpCode: wrong });
    await expect(refused.done).rejects.toThrow(UnauthorizedException);
    const right = await call(true, { ...credentials, totpCode: authenticator.generate(secret) });
    await right.done;
    const plain = await call(false);
    await plain.done;
    for (const c of [refused, right, plain]) expect(c.limits.giveBack).not.toHaveBeenCalled();
  });
});
