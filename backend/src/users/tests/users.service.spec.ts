import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { UsersService } from '../users.service';

const ORG = 'org-1';

function make(target: any = { id: 'u2', role: 'VIEWER', organizationId: ORG }) {
  const prisma: any = {
    user: {
      findFirst: jest.fn().mockResolvedValue(target),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'new', ...data, organization: { name: 'Org' } })),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      update: jest.fn().mockResolvedValue({}),
    },
    orgRole: { findFirst: jest.fn().mockResolvedValue({ id: 'r1' }) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
  };
  const mail: any = { sendInvite: jest.fn().mockResolvedValue(undefined) };
  const storage: any = {};
  return { service: new UsersService(prisma, mail, storage), prisma };
}

describe('UsersService', () => {
  describe('update', () => {
    it('writes only profile fields, scoped to the organisation, ignoring protected columns', async () => {
      const { service, prisma } = make();
      await service.update('u2', ORG, {
        firstName: 'Ana', phone: '123', organizationId: 'org-2', passwordHash: 'x', status: 'ACTIVE',
        emailVerified: true, mfaSecret: 'S', email: 'a@b.c', id: 'other',
      } as any, 'admin-1', 'ADMIN' as any);
      const call = prisma.user.updateMany.mock.calls[0][0];
      expect(call.where).toEqual({ id: 'u2', organizationId: ORG });
      expect(call.data).toEqual({ firstName: 'Ana', phone: '123' });
    });

    it('rejects a user from another organisation', async () => {
      const { service, prisma } = make();
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.update('u9', ORG, { firstName: 'x' }, 'admin-1', 'ADMIN' as any)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.user.updateMany).not.toHaveBeenCalled();
    });

    it('limits role changes', async () => {
      const { service, prisma } = make();
      await expect(service.update('u2', ORG, { role: 'SUPER_ADMIN' as any }, 'admin-1', 'ADMIN' as any)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.update('admin-1', ORG, { role: 'VIEWER' as any }, 'admin-1', 'ADMIN' as any)).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.user.updateMany).not.toHaveBeenCalled();
      await service.update('u2', ORG, { role: 'CISO' as any }, 'admin-1', 'ADMIN' as any);
      expect(prisma.user.updateMany.mock.calls[0][0].data).toEqual({ role: 'CISO' });
    });

    it('limits account changes to roles at or below the requester', async () => {
      const { service, prisma } = make({ id: 'sa', role: 'SUPER_ADMIN', organizationId: ORG });
      await expect(service.update('sa', ORG, { firstName: 'x' }, 'admin-1', 'ADMIN' as any)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.adminSetPassword('sa', ORG, 'longenough1', 'ADMIN' as any)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.suspend('sa', ORG, 'admin-1', 'ADMIN' as any)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.remove('sa', ORG, 'admin-1', 'ADMIN' as any)).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.user.updateMany).not.toHaveBeenCalled();
      expect(prisma.user.update).not.toHaveBeenCalled();
    });
  });

  describe('create', () => {
    it('forces the caller organisation and refuses roles above the creator', async () => {
      const { service, prisma } = make();
      await expect(service.create({ email: 'a@b.pt', firstName: 'A', lastName: 'B', role: 'SUPER_ADMIN' as any }, ORG, 'ADMIN' as any)).rejects.toBeInstanceOf(ForbiddenException);
      await service.create({ email: 'A@B.pt', firstName: 'A', lastName: 'B', role: 'CISO' as any, organizationId: 'org-2' } as any, ORG, 'ADMIN' as any);
      const data = prisma.user.create.mock.calls[0][0].data;
      expect(data.organizationId).toBe(ORG);
      expect(data.email).toBe('a@b.pt');
      expect(data.status).toBe('INVITED');
    });
  });

  describe('setOrgRole', () => {
    it('is scoped to the organisation and checks the custom role belongs to it', async () => {
      const { service, prisma } = make();
      await service.setOrgRole('u2', ORG, 'r1', 'ADMIN' as any);
      expect(prisma.orgRole.findFirst.mock.calls[0][0].where).toEqual({ id: 'r1', organizationId: ORG });
      expect(prisma.user.updateMany.mock.calls[0][0].where).toEqual({ id: 'u2', organizationId: ORG });
    });
  });
});

describe('UsersService suspend', () => {
  it('closes the pending reset and invitation links with the account', async () => {
    const { service, prisma } = make();
    prisma.user.update.mockResolvedValue({ email: 'a@example.com' });
    await service.suspend('u2', ORG, 'admin-1', 'ADMIN' as any);
    expect(prisma.user.update.mock.calls[0][0].data).toEqual({
      status: 'SUSPENDED', inviteToken: null, inviteExpiresAt: null,
      passwordResetToken: null, passwordResetExpiresAt: null,
    });
  });
});

describe('UsersService reset 2FA', () => {
  it('turns it off for a user of the organisation and records who did it', async () => {
    const { service, prisma } = make();
    prisma.user.update.mockResolvedValue({ email: 'a@example.com' });
    await service.reset2FA('u2', ORG, 'admin-1', 'ADMIN' as any);
    expect(prisma.user.update.mock.calls[0][0].data).toEqual({ totpEnabled: false, totpSecret: null, totpVerifiedAt: null });
    expect(prisma.auditLog.create.mock.calls[0][0].data).toMatchObject({ action: 'USER_2FA_RESET', userId: 'admin-1', entityId: 'u2' });
  });

  it('refuses oneself, a higher role and another organisation', async () => {
    const own = make();
    await expect(own.service.reset2FA('admin-1', ORG, 'admin-1', 'ADMIN' as any)).rejects.toBeInstanceOf(ForbiddenException);
    const higher = make({ id: 'u2', role: 'SUPER_ADMIN', organizationId: ORG });
    await expect(higher.service.reset2FA('u2', ORG, 'admin-1', 'ADMIN' as any)).rejects.toBeInstanceOf(ForbiddenException);
    const foreign = make();
    foreign.prisma.user.findFirst.mockResolvedValue(null);
    await expect(foreign.service.reset2FA('u9', ORG, 'admin-1', 'ADMIN' as any)).rejects.toBeInstanceOf(NotFoundException);
    for (const { prisma } of [own, higher, foreign]) expect(prisma.user.update).not.toHaveBeenCalled();
  });
});
