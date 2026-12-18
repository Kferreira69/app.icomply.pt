import { BadRequestException, ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { UsersController } from '../users.controller';
import { UsersService } from '../users.service';
import { LAST_ADMIN, managesUsers } from '../admin-accounts';
import { translateMessage } from '../../common/i18n/errors/translate';
import { LANGS } from '../../common/i18n/language';

const ORG = 'org-1';
const OWN = 'my-own-password';

type Account = {
  id: string; role: string; status: string; email: string; firstName: string; lastName: string;
  organizationId: string; passwordHash: string | null; orgRole?: any; [key: string]: any;
};

const account = (id: string, role: string, status = 'ACTIVE', extra: Partial<Account> = {}): Account => ({
  id, role, status, email: `${id}@example.com`, firstName: id, lastName: 'Silva', organizationId: ORG,
  passwordHash: null, orgRole: null, ...extra,
});

const matches = (a: Account, where: any = {}) =>
  Object.entries(where).every(([key, wanted]: [string, any]) => {
    if (wanted?.in) return wanted.in.includes(a[key]);
    if (wanted?.notIn) return !wanted.notIn.includes(a[key]);
    return a[key] === wanted;
  });

async function make(
  accounts: Account[],
  license: { plan: string; maxUsers: number } | null = null,
  channel: { officerId: string; deputyId: string | null; handlerIds: string[] } | null = null,
) {
  const hash = await argon2.hash(OWN);
  accounts.forEach((a) => { if (a.passwordHash === 'own') a.passwordHash = hash; });
  const organization = { name: 'Cliente, Lda', isDemoMode: false, license };
  const find = ({ where }: any) => {
    const found = accounts.find((a) => matches(a, where));
    return Promise.resolve(found ? { ...found, organization } : null);
  };
  // One transaction at a time, as the lock of the organisation does in the database.
  let queue: Promise<unknown> = Promise.resolve();
  const prisma: any = {
    user: {
      findFirst: jest.fn(find),
      findUnique: jest.fn(find),
      findMany: jest.fn(async ({ where }: any) => accounts.filter((a) => matches(a, where))),
      count: jest.fn(async ({ where }: any) => accounts.filter((a) => matches(a, where)).length),
      create: jest.fn(async ({ data }: any) => {
        const created = account(`new${accounts.length}`, data.role, data.status, { email: data.email });
        accounts.push(created);
        return { ...created, organization };
      }),
      update: jest.fn(async ({ where, data }: any) => ({ ...Object.assign(accounts.find((a) => a.id === where.id)!, data) })),
      updateMany: jest.fn(async ({ where, data }: any) => {
        const found = accounts.filter((a) => matches(a, where));
        found.forEach((a) => Object.assign(a, data));
        return { count: found.length };
      }),
      delete: jest.fn(async ({ where }: any) => accounts.splice(accounts.findIndex((a) => a.id === where.id), 1)),
    },
    organization: { findUnique: jest.fn(async () => organization) },
    orgRole: { findFirst: jest.fn() },
    whistleblowChannel: { findUnique: jest.fn(async () => channel) },
    auditLog: { create: jest.fn().mockResolvedValue({}), updateMany: jest.fn() },
    userRecoveryCode: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    $executeRaw: jest.fn().mockResolvedValue(1),
    $transaction: jest.fn((work: any) => {
      if (typeof work !== 'function') return Promise.all(work);
      const run = queue.then(() => work(prisma));
      queue = run.catch(() => undefined);
      return run;
    }),
  };
  for (const model of ['task', 'risk', 'evidence', 'capa', 'policy', 'taskComment', 'auditParticipant']) {
    prisma[model] = { count: jest.fn().mockResolvedValue(0) };
  }
  const mail: any = {
    getMode: jest.fn().mockReturnValue('smtp'),
    sendInvite: jest.fn(),
    sendPasswordLink: jest.fn(),
    sendCredentialsChanged: jest.fn(),
  };
  const protection: any = { attempt: jest.fn(), succeeded: jest.fn(), forgetPasswordAttempts: jest.fn() };
  const service = new UsersService(prisma, mail, {} as any, protection);
  return { service, prisma, mail, protection, accounts, get: (id: string) => accounts.find((a) => a.id === id)! };
}

const admin = () => account('boss', 'ADMIN', 'ACTIVE', { passwordHash: 'own' });
const other = (extra: Partial<Account> = {}) => account('ana', 'ADMIN', 'ACTIVE', extra);

describe('An administrator changing how another administrator signs in', () => {
  it('confirms with their own password', async () => {
    const { service, prisma, get, protection } = await make([admin(), other()]);

    for (const attempt of [undefined, '', 'not-my-password']) {
      await expect(service.adminSetPassword('ana', ORG, 'brand-new-pass', 'ADMIN' as any, 'boss', attempt)).rejects.toThrow(ForbiddenException);
      await expect(service.reset2FA('ana', ORG, 'boss', 'ADMIN' as any, attempt)).rejects.toThrow(ForbiddenException);
    }
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(protection.attempt).toHaveBeenCalledWith('confirm', 'boss');

    await service.adminSetPassword('ana', ORG, 'brand-new-pass', 'ADMIN' as any, 'boss', OWN);
    expect(get('ana').sessionsValidFrom).toBeInstanceOf(Date);
    expect(prisma.auditLog.create.mock.calls[0][0].data.metadata).toMatchObject({ confirmedWith: 'password' });
  });

  it('is not asked for an ordinary account', async () => {
    const { service, get } = await make([admin(), account('rui', 'VIEWER')]);
    await service.adminSetPassword('rui', ORG, 'brand-new-pass', 'ADMIN' as any, 'boss');
    await service.reset2FA('rui', ORG, 'boss', 'ADMIN' as any);
    expect(get('rui')).toMatchObject({ totpEnabled: false });
    expect(get('rui').sessionsValidFrom).toBeInstanceOf(Date);
  });

  it('does not block an administrator who signs in without a password of their own', async () => {
    const { service, prisma } = await make([account('sso', 'ADMIN'), other()]);
    await service.reset2FA('ana', ORG, 'sso', 'ADMIN' as any);
    expect(prisma.auditLog.create.mock.calls[0][0].data.metadata).toMatchObject({ confirmedWith: 'no-password-account' });
  });
});

describe('The accounts of who handles reports', () => {
  const team = { officerId: 'rui', deputyId: null, handlerIds: ['eva'] };
  const members = () => [admin(), account('rui', 'VIEWER'), account('eva', 'VIEWER')];

  it('never have a password chosen by an administrator', async () => {
    const { service, prisma } = await make(members(), null, team);
    for (const id of ['rui', 'eva']) {
      await expect(service.adminSetPassword(id, ORG, 'brand-new-pass', 'ADMIN' as any, 'boss', OWN)).rejects.toThrow(/link/);
    }
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('get a new password, chosen from their own mailbox, when 2FA is turned off', async () => {
    const { service, mail, get } = await make(members(), null, team);
    get('rui').passwordHash = 'what-was-there';
    await service.reset2FA('rui', ORG, 'boss', 'ADMIN' as any);
    expect(get('rui').passwordHash).not.toBe('what-was-there');
    expect(mail.sendPasswordLink).toHaveBeenCalledWith('rui@example.com', expect.any(String), expect.anything());
  });

  it('keep their 2FA when the link could not be sent at all', async () => {
    const { service, mail, prisma } = await make(members(), null, team);
    mail.getMode.mockReturnValue('stub');
    await expect(service.reset2FA('rui', ORG, 'boss', 'ADMIN' as any)).rejects.toThrow(BadRequestException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
});

describe('The person affected is told', () => {
  it('when the password is set and when 2FA is turned off', async () => {
    const { service, mail } = await make([admin(), account('rui', 'VIEWER')]);

    await service.adminSetPassword('rui', ORG, 'brand-new-pass', 'ADMIN' as any, 'boss');
    await service.reset2FA('rui', ORG, 'boss', 'ADMIN' as any);

    expect(mail.sendCredentialsChanged.mock.calls.map((c: any) => [c[0], c[1].what])).toEqual([
      ['rui@example.com', 'password'], ['rui@example.com', 'second-factor'],
    ]);
    expect(mail.sendCredentialsChanged.mock.calls[0][1]).toMatchObject({ by: 'boss Silva', orgName: 'Cliente, Lda' });
    expect(JSON.stringify(mail.sendCredentialsChanged.mock.calls)).not.toContain('brand-new-pass');
  });

  it('and a mail server that is down does not undo the change', async () => {
    const { service, mail, get } = await make([admin(), account('rui', 'VIEWER')]);
    mail.sendCredentialsChanged.mockRejectedValue(new Error('smtp down'));

    await expect(service.reset2FA('rui', ORG, 'boss', 'ADMIN' as any)).resolves.toBeDefined();
    expect(get('rui').totpEnabled).toBe(false);
  });
});

describe('Link to set a new password', () => {
  it('goes to the person and the administrator never sees it', async () => {
    const { service, mail, get } = await make([admin(), account('rui', 'VIEWER')]);

    const answer = await service.sendPasswordLink('rui', ORG, 'boss', 'ADMIN' as any);

    expect(answer).toEqual({ success: true });
    const [to, token, data] = mail.sendPasswordLink.mock.calls[0];
    expect(to).toBe('rui@example.com');
    expect(get('rui').passwordResetToken).toBe(token);
    expect(get('rui').passwordResetExpiresAt.getTime()).toBeGreaterThan(Date.now() + (data.hours - 1) * 3600_000);
    expect(get('rui').sessionsValidFrom).toBeUndefined(); // nothing ends until the new password is chosen
  });

  it('is refused for an account that is not active, for oneself and for a higher role', async () => {
    const { service, mail } = await make([admin(), account('inv', 'VIEWER', 'INVITED'), account('sus', 'VIEWER', 'SUSPENDED'), account('root', 'SUPER_ADMIN')]);

    await expect(service.sendPasswordLink('inv', ORG, 'boss', 'ADMIN' as any)).rejects.toThrow(BadRequestException);
    await expect(service.sendPasswordLink('sus', ORG, 'boss', 'ADMIN' as any)).rejects.toThrow(BadRequestException);
    await expect(service.sendPasswordLink('boss', ORG, 'boss', 'ADMIN' as any)).rejects.toThrow(ForbiddenException);
    await expect(service.sendPasswordLink('root', ORG, 'boss', 'ADMIN' as any)).rejects.toThrow(ForbiddenException);
    expect(mail.sendPasswordLink).not.toHaveBeenCalled();
  });

  it('says so when the e-mail cannot go out', async () => {
    const { service, mail } = await make([admin(), account('rui', 'VIEWER')]);
    mail.sendPasswordLink.mockRejectedValue(new Error('smtp down'));
    await expect(service.sendPasswordLink('rui', ORG, 'boss', 'ADMIN' as any)).rejects.toThrow(ServiceUnavailableException);

    mail.getMode.mockReturnValue('stub');
    await expect(service.sendPasswordLink('rui', ORG, 'boss', 'ADMIN' as any)).rejects.toThrow('não está configurado');
  });
});

describe('The last active administrator', () => {
  // Someone else of the platform acting on the only administrator of the organisation.
  const only = () => [admin(), account('rui', 'VIEWER'), account('inv', 'ADMIN', 'INVITED'), account('sus', 'ADMIN', 'SUSPENDED')];

  it('cannot be suspended, deleted or demoted', async () => {
    const { service, get, accounts } = await make(only());

    await expect(service.suspend('boss', ORG, 'x', 'SUPER_ADMIN' as any)).rejects.toThrow(LAST_ADMIN);
    await expect(service.remove('boss', ORG, 'x', 'SUPER_ADMIN' as any)).rejects.toThrow(LAST_ADMIN);
    await expect(service.update('boss', ORG, { role: 'CISO' as any }, 'x', 'SUPER_ADMIN' as any)).rejects.toThrow(LAST_ADMIN);

    expect(get('boss')).toMatchObject({ role: 'ADMIN', status: 'ACTIVE' });
    expect(accounts).toHaveLength(4);
  });

  it('can once there is another one', async () => {
    const { service, get } = await make([...only(), other()]);
    await service.update('boss', ORG, { role: 'CISO' as any }, 'ana', 'ADMIN' as any);
    expect(get('boss').role).toBe('CISO');
  });

  it('stays when two administrators suspend each other at the same moment', async () => {
    const { service, accounts } = await make([admin(), other()]);

    const results = await Promise.allSettled([
      service.suspend('ana', ORG, 'boss', 'ADMIN' as any),
      service.suspend('boss', ORG, 'ana', 'ADMIN' as any),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(accounts.filter((a) => a.status === 'ACTIVE')).toHaveLength(1);
  });

  it('does not stop the removal of an invitation or of a suspended administrator', async () => {
    const { service, accounts } = await make(only());
    await service.remove('inv', ORG, 'boss', 'ADMIN' as any);
    await service.remove('sus', ORG, 'boss', 'ADMIN' as any);
    expect(accounts.map((a) => a.id)).toEqual(['boss', 'rui']);
  });

  it('cannot get a custom role without user management', async () => {
    const { service, prisma } = await make(only());
    prisma.orgRole.findFirst.mockResolvedValue({ id: 'r1', isActive: true, permissions: { risks: 'write' } });
    await expect(service.setOrgRole('boss', ORG, 'r1', 'ADMIN' as any)).rejects.toThrow(LAST_ADMIN);

    prisma.orgRole.findFirst.mockResolvedValue({ id: 'r2', isActive: true, permissions: { users: 'write' } });
    await expect(service.setOrgRole('boss', ORG, 'r2', 'ADMIN' as any)).resolves.toBeDefined();
  });

  it('does not count an administrator whose custom role cannot manage users', async () => {
    expect(managesUsers(null)).toBe(true);
    expect(managesUsers({ isActive: false, permissions: { users: 'none' } })).toBe(true);
    expect(managesUsers({ isActive: true, permissions: { users: 'read' } })).toBe(false);
    const limited = other({ orgRole: { isActive: true, permissions: { users: 'read' } } });
    const { service } = await make([...only(), limited]);
    await expect(service.suspend('boss', ORG, 'x', 'SUPER_ADMIN' as any)).rejects.toThrow(LAST_ADMIN);
  });

  it('is said in the language of the reader', () => {
    for (const lang of LANGS.filter((l) => l !== 'pt')) expect(translateMessage(LAST_ADMIN, lang)).not.toBe(LAST_ADMIN);
  });
});

describe('Places of the plan', () => {
  const invite = (service: UsersService, email: string, role = 'VIEWER', by = 'ADMIN') =>
    service.create({ email, firstName: 'A', lastName: 'B', role: role as any }, ORG, by as any, 'boss');
  const people = () => [admin(), account('a', 'VIEWER'), account('b', 'VIEWER'), account('c', 'VIEWER', 'INVITED')];
  const starter = { plan: 'STARTER', maxUsers: 5 };

  it('counts the active and the invited, not the suspended nor the platform staff', async () => {
    const { service } = await make(
      [...people(), account('s', 'VIEWER', 'SUSPENDED'), account('h', 'SUPPORT'), account('r', 'SUPER_ADMIN')],
      starter,
    );
    await expect(service.seats(ORG)).resolves.toEqual({ used: 4, limit: 5 });
  });

  it('refuses the invitation that would go over, saying what to do', async () => {
    const { service, accounts } = await make(people(), starter);
    await invite(service, 'five@x.pt');
    const error = await invite(service, 'six@x.pt').catch((e) => e);

    expect(error).toBeInstanceOf(ForbiddenException);
    expect(error.message).toContain('O plano permite 5 utilizadores e já estão ocupados 5');
    expect(translateMessage(error.message, 'en')).toContain('The plan allows 5 users and 5 places are taken');
    expect(accounts).toHaveLength(5);
  });

  it('gives the last place to only one of two invitations made at the same moment', async () => {
    const { service, accounts, prisma } = await make(people(), starter);

    const results = await Promise.allSettled([invite(service, 'x@x.pt'), invite(service, 'y@x.pt')]);

    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(accounts).toHaveLength(5);
    expect(prisma.$executeRaw).toHaveBeenCalled();
  });

  it('lets platform staff in without a place', async () => {
    const { service } = await make([...people(), account('d', 'VIEWER')], starter);
    await expect(invite(service, 'help@x.pt', 'SUPPORT', 'SUPER_ADMIN')).resolves.toMatchObject({ role: 'SUPPORT' });
  });

  it('refuses a reactivation over the limit and never touches who is already there', async () => {
    const accounts = [...people(), account('d', 'VIEWER'), account('e', 'VIEWER'), account('s', 'VIEWER', 'SUSPENDED')];
    const { service, get, prisma } = await make(accounts, starter);

    await expect(service.reactivate('s', ORG, 'boss', 'ADMIN' as any)).rejects.toThrow('O plano permite 5');
    expect(get('s').status).toBe('SUSPENDED');
    expect(prisma.user.update).not.toHaveBeenCalled();
    // over the limit, the existing accounts are still managed normally
    await expect(service.update('a', ORG, { firstName: 'Novo' }, 'boss', 'ADMIN' as any)).resolves.toBeDefined();
    await expect(service.suspend('a', ORG, 'boss', 'ADMIN' as any)).resolves.toBeDefined();
  });

  it('does not limit an Enterprise licence left with the number it was born with', async () => {
    const { service } = await make([...people(), account('d', 'VIEWER'), account('e', 'VIEWER')], { plan: 'ENTERPRISE', maxUsers: 5 });
    await expect(invite(service, 'more@x.pt')).resolves.toBeDefined();
    await expect(service.seats(ORG)).resolves.toEqual({ used: 7, limit: null });
  });
});

describe('Changing one\'s own password in the users routes', () => {
  it('answers with a new session and new cookies', async () => {
    const service = { selfChangePassword: jest.fn().mockResolvedValue({ success: true }) };
    const auth = { issueSession: jest.fn().mockResolvedValue({ accessToken: 'a', refreshToken: 'r' }) };
    const res = { cookie: jest.fn() };

    const answer = await new UsersController(service as any, auth as any).selfChangePassword('u1', 'old', 'new-password', true, res as any);

    expect(answer).toEqual({ success: true, accessToken: 'a', refreshToken: 'r' });
    expect(auth.issueSession).toHaveBeenCalledWith('u1', true);
    expect(res.cookie).toHaveBeenCalledTimes(2);
  });

  it('keeps the session of an administrator who sets their own password', async () => {
    const service = { adminSetPassword: jest.fn().mockResolvedValue({ id: 'boss' }) };
    const auth = { issueSession: jest.fn().mockResolvedValue({ accessToken: 'a', refreshToken: 'r' }) };
    const controller = new UsersController(service as any, auth as any);
    const res = { cookie: jest.fn() };

    await controller.adminSetPassword('boss', ORG, 'new-password', 'ADMIN' as any, 'boss', OWN, false, res as any);
    expect(res.cookie).toHaveBeenCalledTimes(2);

    res.cookie.mockClear();
    await controller.adminSetPassword('ana', ORG, 'new-password', 'ADMIN' as any, 'boss', OWN, false, res as any);
    expect(res.cookie).not.toHaveBeenCalled();
  });
});
