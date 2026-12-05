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
  const service = new AuthService(prisma as any, jwt as any, config as any, {} as any, {} as any);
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

  it('sets no session cookie while the code is missing', async () => {
    const { service } = setup(true);
    const res = { cookie: jest.fn() };
    const req = { headers: {}, ip: '127.0.0.1' };
    await expect(new AuthController(service).login(credentials, req as any, res as any)).resolves.toEqual({ mfaRequired: true });
    expect(res.cookie).not.toHaveBeenCalled();
  });
});
