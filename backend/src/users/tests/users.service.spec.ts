import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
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
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
    },
    orgRole: { findFirst: jest.fn().mockResolvedValue({ id: 'r1' }) },
    whistleblowChannel: { findUnique: jest.fn().mockResolvedValue(null) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    organization: { findUnique: jest.fn().mockResolvedValue({ name: 'Org', license: null }) },
    userRecoveryCode: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    $executeRaw: jest.fn().mockResolvedValue(1),
    $transaction: jest.fn(async (work: any) => (typeof work === 'function' ? work(prisma) : Promise.all(work))),
  };
  const mail: any = { sendInvite: jest.fn().mockResolvedValue(undefined) };
  const storage: any = {};
  return { service: new UsersService(prisma, mail, storage), prisma, mail };
}
const makeWithMail = () => make();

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
      passwordResetToken: null, passwordResetExpiresAt: null, sessionsValidFrom: expect.any(Date),
    });
  });
});

describe('UsersService reset 2FA', () => {
  it('turns it off for a user of the organisation and records who did it', async () => {
    const { service, prisma } = make();
    prisma.user.update.mockResolvedValue({ email: 'a@example.com' });
    await service.reset2FA('u2', ORG, 'admin-1', 'ADMIN' as any);
    expect(prisma.user.update.mock.calls[0][0].data).toEqual({
      totpEnabled: false, totpSecret: null, totpVerifiedAt: null, sessionsValidFrom: expect.any(Date),
    });
    expect(prisma.userRecoveryCode.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u2' } });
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

describe('UsersService listing and invitations', () => {
  it('survives a hostile query string: page below 1, enormous limit, an object as search', async () => {
    const { service, prisma } = make();
    prisma.user.findMany = jest.fn().mockResolvedValue([]);
    prisma.user.count = jest.fn().mockResolvedValue(0);
    const result = await service.findAll(ORG, -5, 1_000_000, { contains: 'x' } as any);
    const call = prisma.user.findMany.mock.calls[0][0];
    expect(call.skip).toBe(0);
    expect(call.take).toBe(200);
    expect(call.where.OR).toBeUndefined(); // an object is not a search term
    expect(call.where.organizationId).toBe(ORG);
    expect(result.limit).toBe(200);
    await service.findAll(ORG, 3, 0, 'ana');
    expect(prisma.user.findMany.mock.calls[1][0]).toMatchObject({ skip: 40, take: 20 }); // limit 0 -> default, never a division by zero
    expect(prisma.user.findMany.mock.calls[1][0].where.OR).toHaveLength(3);
  });

  it('answers a second invitation to the same address with a conflict, not a 500', async () => {
    const { service, prisma } = make();
    prisma.user.create.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' }));
    await expect(service.create({ email: 'a@b.pt', firstName: 'A', lastName: 'B' }, ORG, 'ADMIN' as any)).rejects.toBeInstanceOf(ConflictException);
  });

  it('still reports the account as created when the invitation e-mail cannot be sent', async () => {
    const { service, mail } = makeWithMail();
    mail.sendInvite.mockRejectedValue(new Error('smtp down'));
    const created = await service.create({ email: 'a@b.pt', firstName: ' A ', lastName: 'B', phone: ' 912 ' }, ORG, 'ADMIN' as any, 'admin-1');
    expect(created).toMatchObject({ email: 'a@b.pt', firstName: 'A', phone: '912', emailSent: false });
  });

  it('only lifts a suspension, and a suspended invitee goes back to "invited"', async () => {
    for (const status of ['ACTIVE', 'INVITED', 'DELETED']) {
      const { service, prisma } = make({ id: 'u2', role: 'VIEWER', organizationId: ORG, status });
      await expect(service.reactivate('u2', ORG, 'admin-1', 'ADMIN' as any)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    }
    const withPassword = make({ id: 'u2', role: 'VIEWER', organizationId: ORG, status: 'SUSPENDED', passwordHash: 'h', email: 'a@b.pt' });
    withPassword.prisma.user.update.mockResolvedValue({ email: 'a@b.pt' });
    await withPassword.service.reactivate('u2', ORG, 'admin-1', 'ADMIN' as any);
    expect(withPassword.prisma.user.update.mock.calls[0][0].data).toEqual({ status: 'ACTIVE' });

    const never = make({ id: 'u2', role: 'VIEWER', organizationId: ORG, status: 'SUSPENDED', email: 'a@b.pt' });
    never.prisma.user.update.mockResolvedValue({ email: 'a@b.pt' });
    await never.service.reactivate('u2', ORG, 'admin-1', 'ADMIN' as any);
    expect(never.prisma.user.update.mock.calls[0][0].data).toEqual({ status: 'INVITED' });
  });

  it('resends an invitation only to someone who has not accepted it (never revives a suspended or active account)', async () => {
    for (const status of ['ACTIVE', 'SUSPENDED', 'DELETED']) {
      const { service, prisma } = make({ id: 'u2', role: 'VIEWER', organizationId: ORG, status });
      await expect(service.resendInvite('u2', ORG, 'ADMIN' as any)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    }
    const { service, prisma } = make({ id: 'u2', role: 'VIEWER', organizationId: ORG, status: 'INVITED' });
    prisma.user.update.mockResolvedValue({ id: 'u2', email: 'a@b.pt', firstName: 'A', organization: { name: 'Org' } });
    await service.resendInvite('u2', ORG, 'ADMIN' as any);
    expect(prisma.user.update.mock.calls[0][0].data).not.toHaveProperty('status');
  });

  it('records a role change and an administrator-set password in the audit trail', async () => {
    const { service, prisma } = make({ id: 'u2', email: 'a@b.pt', role: 'VIEWER', organizationId: ORG });
    await service.update('u2', ORG, { role: 'CISO' as any }, 'admin-1', 'ADMIN' as any);
    expect(prisma.auditLog.create.mock.calls[0][0].data).toMatchObject({ action: 'USER_ROLE_CHANGED', userId: 'admin-1', entityId: 'u2' });
    expect(prisma.auditLog.create.mock.calls[0][0].data.metadata).toMatchObject({ from: 'VIEWER', to: 'CISO' });

    prisma.user.update.mockResolvedValue({ email: 'a@b.pt' });
    await service.adminSetPassword('u2', ORG, 'longenough1', 'ADMIN' as any, 'admin-1');
    expect(prisma.user.update.mock.calls[0][0].data).toMatchObject({ passwordResetToken: null, passwordResetExpiresAt: null });
    const entry = prisma.auditLog.create.mock.calls[1][0].data;
    expect(entry).toMatchObject({ action: 'USER_PASSWORD_SET', userId: 'admin-1' });
    expect(JSON.stringify(entry)).not.toContain('longenough1');
    await expect(service.adminSetPassword('u2', ORG, 'x'.repeat(201), 'ADMIN' as any, 'admin-1')).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('UsersService avatar', () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);
  const file = (buffer: Buffer, mimetype = 'image/png') => ({ buffer, mimetype, size: buffer.length }) as any;

  it('stores the type of the bytes, not the one the browser claimed', async () => {
    const { service, prisma } = make();
    const stored = await service.uploadAvatar('u1', file(png, 'image/webp'));
    expect(stored.avatarUrl.startsWith('data:image/png;base64,')).toBe(true);
    expect(prisma.user.update.mock.calls[0][0].where).toEqual({ id: 'u1' });
  });

  it('refuses a file that is not an image although it says it is', async () => {
    const { service, prisma } = make();
    await expect(service.uploadAvatar('u1', file(Buffer.from('<svg onload="alert(1)"></svg>......')))).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
});
