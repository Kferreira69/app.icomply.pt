import { ForbiddenException } from '@nestjs/common';
import * as argon2 from 'argon2';
import * as bcrypt from 'bcryptjs';
import { UsersService } from '../users.service';

const setup = (passwordHash: string) => {
  const prisma = {
    user: {
      findUnique: jest.fn().mockResolvedValue({ id: 'u1', passwordHash }),
      findFirst: jest.fn().mockResolvedValue({ id: 'u1', role: 'VIEWER' }),
      update: jest.fn().mockResolvedValue({}),
    },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    whistleblowChannel: { findUnique: jest.fn().mockResolvedValue(null) },
  };
  return { prisma, service: new UsersService(prisma as any, {} as any, {} as any) };
};

const written = (prisma: any): string => prisma.user.update.mock.calls[0][0].data.passwordHash;

describe('Changing a password', () => {
  it.each([
    ['Argon2', () => argon2.hash('current-pass', { type: argon2.argon2id })],
    ['older bcrypt', () => bcrypt.hash('current-pass', 4)],
  ])('accepts the current password stored as %s', async (_kind, hash) => {
    const { prisma, service } = setup(await hash());
    await expect(service.selfChangePassword('u1', 'current-pass', 'next-password')).resolves.toEqual({ success: true });
    expect(await argon2.verify(written(prisma), 'next-password')).toBe(true);
  });

  it('refuses a wrong or missing current password', async () => {
    const { prisma, service } = setup(await argon2.hash('current-pass'));
    await expect(service.selfChangePassword('u1', 'other-pass', 'next-password')).rejects.toThrow(ForbiddenException);
    await expect(service.selfChangePassword('u1', undefined as any, 'next-password')).rejects.toThrow(ForbiddenException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('refuses a new password that is short or missing', async () => {
    const { prisma, service } = setup(await argon2.hash('current-pass'));
    await expect(service.selfChangePassword('u1', 'current-pass', 'short')).rejects.toThrow(ForbiddenException);
    await expect(service.selfChangePassword('u1', 'current-pass', undefined as any)).rejects.toThrow(ForbiddenException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('stores a password set by an administrator with Argon2', async () => {
    const { prisma, service } = setup('x');
    await service.adminSetPassword('u1', 'org-1', 'next-password', 'ADMIN' as any);
    expect(await argon2.verify(written(prisma), 'next-password')).toBe(true);
  });
});
