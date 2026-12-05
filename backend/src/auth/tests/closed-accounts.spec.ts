import { BadRequestException } from '@nestjs/common';
import { AuthService } from '../auth.service';

const setup = (user: any) => {
  const prisma = {
    user: {
      findUnique: jest.fn().mockResolvedValue(user),
      findFirst: jest.fn().mockResolvedValue(user),
      update: jest.fn().mockResolvedValue({}),
    },
    auditLog: { create: jest.fn() },
  };
  const mail = { sendPasswordReset: jest.fn() };
  const jwt = { sign: jest.fn().mockReturnValue('t') };
  const config = { get: jest.fn((_: string, def?: unknown) => def) };
  const service = new AuthService(prisma as any, jwt as any, config as any, mail as any, {} as any);
  return { prisma, mail, service };
};

describe.each(['SUSPENDED', 'DELETED'])('A %s account stays closed', (status) => {
  const user = { id: 'u1', email: 'a@example.com', status, organizationId: 'org-1' };

  it('gets no reset link, with the same answer as any address', async () => {
    const { prisma, mail, service } = setup(user);
    await expect(service.forgotPassword({ email: user.email })).resolves.toEqual({ message: 'If the email exists, a reset link was sent' });
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(mail.sendPasswordReset).not.toHaveBeenCalled();
  });

  it('cannot use a reset link or an invitation it already had', async () => {
    const { prisma, service } = setup(user);
    await expect(service.resetPassword({ token: 'x', password: 'Aa1!aaaaaaaa' } as any)).rejects.toThrow(BadRequestException);
    await expect(service.acceptInvite('x', 'Aa1!aaaaaaaa', 'A', 'B')).rejects.toThrow(BadRequestException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
});

describe('Login response', () => {
  it('carries no secret column of the user', async () => {
    const { service } = setup({
      id: 'u1', email: 'a@example.com', status: 'ACTIVE', organizationId: 'org-1', role: 'VIEWER',
      passwordHash: 'h', totpSecret: 'S', totpEnabled: false, inviteToken: 'i', inviteExpiresAt: new Date(),
      passwordResetToken: 'r', passwordResetExpiresAt: new Date(), organization: { id: 'org-1' },
    });
    jest.spyOn(service as any, 'verifyPassword').mockResolvedValue(true);
    const { user } = await service.login({ email: 'a@example.com', password: 'p' });
    expect(Object.keys(user).sort()).toEqual(['email', 'id', 'organization', 'organizationId', 'role', 'status', 'totpEnabled']);
  });
});
