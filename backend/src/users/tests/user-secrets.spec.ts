import { UserRole } from '../../generated/prisma/client';
import { UsersService } from '../users.service';

const stored = {
  id: 'u2', email: 'new@example.test', firstName: 'Nova', lastName: 'Pessoa', role: UserRole.VIEWER,
  organizationId: 'o1', status: 'INVITED', passwordHash: 'h', totpSecret: 's', inviteToken: 'i',
  inviteExpiresAt: new Date(), passwordResetToken: 'r', passwordResetExpiresAt: new Date(),
  organization: { id: 'o1', name: 'Cliente' },
};
const secrets = ['passwordHash', 'totpSecret', 'inviteToken', 'inviteExpiresAt', 'passwordResetToken', 'passwordResetExpiresAt', 'organization'];

const setup = () => {
  const prisma = {
    user: {
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(stored),
      create: jest.fn().mockResolvedValue({ ...stored }),
      update: jest.fn().mockResolvedValue({ ...stored }),
      count: jest.fn().mockResolvedValue(0),
    },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    organization: { findUnique: jest.fn().mockResolvedValue(null) },
    $executeRaw: jest.fn().mockResolvedValue(1),
    $transaction: jest.fn(async (work: any): Promise<unknown> => work(prisma)),
  };
  const mail = { sendInvite: jest.fn() };
  return { service: new UsersService(prisma as any, mail as any, {} as any), mail };
};

const expectSafe = (result: object) => {
  expect(result).toMatchObject({ id: 'u2', email: 'new@example.test' });
  for (const column of secrets) expect(result).not.toHaveProperty(column);
};

describe('Answers about a user carry no secret column', () => {
  it('on creation', async () => {
    const { service, mail } = setup();

    expectSafe(await service.create({ email: 'new@example.test', firstName: 'Nova', lastName: 'Pessoa' } as any, 'o1', UserRole.ADMIN));
    expect(mail.sendInvite).toHaveBeenCalledWith('new@example.test', expect.any(String), 'Nova', 'Cliente');
  });

  it('on resending the invite', async () => {
    const { service } = setup();

    expectSafe(await service.resendInvite('u2', 'o1', UserRole.ADMIN));
  });
});
