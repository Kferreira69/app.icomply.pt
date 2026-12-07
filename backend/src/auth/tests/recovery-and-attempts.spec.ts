import { HttpException, UnauthorizedException } from '@nestjs/common';
import { authenticator } from 'otplib';
import { AuthService } from '../auth.service';
import { TokenBlacklistService } from '../../common/security/token-blacklist.service';
import { ATTEMPT_LIMITS, LoginProtectionService } from '../login-protection.service';
import { RECOVERY_CODE_COUNT } from '../recovery-codes';
import { translateMessage } from '../../common/i18n/errors/translate';
import { FakeRedis } from './fake-redis';

const credentials = { email: 'a@example.com', password: 'correct-password' };

const setup = (totpEnabled = false) => {
  const secret = authenticator.generateSecret();
  const account: any = {
    id: 'u1', email: credentials.email, status: 'ACTIVE', role: 'VIEWER', organizationId: 'org-1',
    passwordHash: 'h', totpSecret: secret, totpEnabled, sessionsValidFrom: null, organization: { id: 'org-1' },
  };
  let codes: any[] = [];
  const mine = (where: any) => (c: any) =>
    (where.codeHash === undefined || c.codeHash === where.codeHash) && (where.usedAt !== null || c.usedAt === null);
  const prisma: any = {
    user: {
      findUnique: jest.fn(async () => ({ ...account })),
      update: jest.fn(async ({ data }: any) => Object.assign(account, data)),
    },
    userRecoveryCode: {
      deleteMany: jest.fn(async () => { codes = []; return { count: 0 }; }),
      createMany: jest.fn(async ({ data }: any) => { codes = data.map((d: any) => ({ ...d, usedAt: null })); }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        const found = codes.filter(mine(where));
        found.forEach((c) => Object.assign(c, data));
        return { count: found.length };
      }),
      count: jest.fn(async ({ where }: any) => codes.filter(mine(where)).length),
    },
    auditLog: { create: jest.fn() },
    $transaction: jest.fn(async (work: Promise<unknown>[]) => Promise.all(work)),
  };
  const redis = new FakeRedis();
  const protection = new LoginProtectionService(redis as any);
  const jwt = { sign: jest.fn().mockReturnValue('t') };
  const config = { get: jest.fn((_: string, def?: unknown) => def) };
  const service = new AuthService(prisma, jwt as any, config as any, {} as any, new TokenBlacklistService(redis as any), protection);
  jest.spyOn(service as any, 'verifyPassword').mockImplementation(async (...args: any[]) => args[0] === credentials.password);
  const actions = () => prisma.auditLog.create.mock.calls.map((c: any) => c[0].data.action);
  const code = () => authenticator.generate(account.totpSecret);
  const wrongCode = () => (code() === '000000' ? '111111' : '000000');
  const enable = async () => (await service.verify2FA('u1', code())).recoveryCodes;
  return { service, protection, redis, account, prisma, jwt, actions, code, wrongCode, enable, stored: () => codes };
};

describe('Recovery codes', () => {
  it('hands out the codes once, when 2FA is turned on, and keeps only hashes', async () => {
    const { enable, stored, service, actions, account } = setup();

    const handed = await enable();

    expect(new Set(handed).size).toBe(RECOVERY_CODE_COUNT);
    expect(handed.every((c) => /^[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(c))).toBe(true);
    expect(account.totpEnabled).toBe(true);
    expect(JSON.stringify(stored())).not.toContain(handed[0].replace('-', ''));
    expect(JSON.stringify(stored())).not.toContain(handed[0]);
    await expect(service.get2FAStatus('u1')).resolves.toEqual({ enabled: true, recoveryCodesLeft: RECOVERY_CODE_COUNT });
    expect(actions()).toContain('USER_2FA_RECOVERY_CODES_GENERATED');
  });

  it('signs in with a recovery code once, however it is typed, and records it', async () => {
    const { enable, service, actions } = setup();
    const [first] = await enable();
    const typed = ` ${first.toLowerCase().replace('-', ' ')} `;

    await expect(service.login({ ...credentials, totpCode: typed })).resolves.toHaveProperty('accessToken');
    await expect(service.login({ ...credentials, totpCode: first })).rejects.toThrow(UnauthorizedException);

    expect(actions().filter((a: string) => a === 'USER_2FA_RECOVERY_CODE_USED')).toHaveLength(1);
    await expect(service.get2FAStatus('u1')).resolves.toMatchObject({ recoveryCodesLeft: RECOVERY_CODE_COUNT - 1 });
  });

  it('asks for a code of the app to make new ones, and the old ones stop working', async () => {
    const { enable, service, code, wrongCode, redis } = setup();
    const old = await enable();

    await expect(service.regenerateRecoveryCodes('u1', old[0])).rejects.toThrow('Código 2FA inválido');
    await expect(service.regenerateRecoveryCodes('u1', wrongCode())).rejects.toThrow('Código 2FA inválido');
    redis.now += 200; // the code used to turn 2FA on is no longer remembered
    const { recoveryCodes } = await service.regenerateRecoveryCodes('u1', code());

    expect(recoveryCodes).toHaveLength(RECOVERY_CODE_COUNT);
    await expect(service.login({ ...credentials, totpCode: old[0] })).rejects.toThrow(UnauthorizedException);
    await expect(service.login({ ...credentials, totpCode: recoveryCodes[0] })).resolves.toHaveProperty('accessToken');
  });

  it('lets whoever lost the phone turn 2FA off with a recovery code', async () => {
    const { enable, service, account, stored } = setup();
    const [first] = await enable();

    await service.disable2FA('u1', first);

    expect(account).toMatchObject({ totpEnabled: false, totpSecret: null });
    expect(stored()).toEqual([]);
  });
});

describe('One-time codes are used once', () => {
  it('refuses the same code of the app a second time', async () => {
    const { service, code } = setup(true);
    const same = code();

    await expect(service.login({ ...credentials, totpCode: same })).resolves.toHaveProperty('accessToken');
    await expect(service.login({ ...credentials, totpCode: same })).rejects.toThrow('já utilizado');
  });
});

describe('Repeated attempts', () => {
  const tooMany = async (work: Promise<unknown>) => {
    const error = await work.catch((e) => e) as HttpException;
    expect(error).toBeInstanceOf(HttpException);
    expect(error.getStatus()).toBe(429);
    expect(translateMessage(error.message, 'en')).toMatch(/^Too many attempts\. Wait \d+ min/);
  };

  it('pauses the second factor of the account, then lets it through again', async () => {
    const { service, redis, code, wrongCode } = setup(true);
    for (let i = 0; i < ATTEMPT_LIMITS.factor.max; i++) {
      await expect(service.login({ ...credentials, totpCode: wrongCode() }, '10.0.0.1')).rejects.toThrow(UnauthorizedException);
    }

    await tooMany(service.login({ ...credentials, totpCode: code() }, '10.0.0.2'));

    // trying during the pause does not make it longer
    redis.now += ATTEMPT_LIMITS.factor.pause - 1;
    await tooMany(service.login({ ...credentials, totpCode: code() }, '10.0.0.2'));
    redis.now += 2;
    await expect(service.login({ ...credentials, totpCode: code() }, '10.0.0.2')).resolves.toHaveProperty('accessToken');
  });

  it('pauses the password only for the address that keeps failing', async () => {
    const { service } = setup(false);
    const wrong = { ...credentials, password: 'wrong-password' };
    for (let i = 0; i < ATTEMPT_LIMITS.password.max; i++) {
      await expect(service.login(wrong, '203.0.113.9')).rejects.toThrow('Invalid credentials');
    }

    await tooMany(service.login(credentials, '203.0.113.9'));
    await expect(service.login(credentials, '198.51.100.7')).resolves.toHaveProperty('accessToken');
  });

  it('forgets the pause once a new password is chosen', async () => {
    const { service, protection } = setup(false);
    for (let i = 0; i < ATTEMPT_LIMITS.password.max; i++) {
      await service.login({ ...credentials, password: 'wrong-password' }, '203.0.113.9').catch(() => undefined);
    }

    await protection.forgetPasswordAttempts(credentials.email);

    await expect(service.login(credentials, '203.0.113.9')).resolves.toHaveProperty('accessToken');
  });

  it('starts counting again after a successful sign-in', async () => {
    const { service } = setup(false);
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < ATTEMPT_LIMITS.password.max - 1; i++) {
        await service.login({ ...credentials, password: 'wrong-password' }, 'ip').catch(() => undefined);
      }
      await expect(service.login(credentials, 'ip')).resolves.toHaveProperty('accessToken');
    }
  });

  it('locks nobody out when Redis does not answer', async () => {
    const down = () => Promise.reject(new Error('connection refused'));
    const protection = new LoginProtectionService({ get: down, set: down, incr: down, del: down } as any);

    await expect(protection.attempt('factor', 'u1')).resolves.toBeUndefined();
    await expect(protection.passwordKey('a@b.pt', 'ip')).resolves.toEqual(expect.any(String));
  });
});
