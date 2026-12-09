import { UnauthorizedException } from '@nestjs/common';
import { authenticator } from 'otplib';
import { TokenBlacklistService } from '../../common/security/token-blacklist.service';
import { AuthService } from '../auth.service';

const STEP_MS = 30_000;
const USED = 'Código 2FA já utilizado. Aguarde pelo código seguinte.';
const WRONG = 'Código 2FA inválido';

/** A Redis that only knows `SET key value EX ttl NX`, which is all that spending a code needs. */
const redis = () => {
  const keys = new Set<string>();
  return {
    set: jest.fn(async (key: string, _v: string, _ex: string, _ttl: number, nx: string) => {
      if (nx === 'NX' && keys.has(key)) return null;
      keys.add(key);
      return 'OK';
    }),
  };
};

/** One account whose stored columns change as the service writes them. */
const setup = (enabled: boolean) => {
  const account = {
    id: 'u1', email: 'a@example.com', status: 'ACTIVE', role: 'VIEWER', organizationId: 'org-1',
    passwordHash: 'h', totpSecret: authenticator.generateSecret() as string | null, totpEnabled: enabled,
    organization: { id: 'org-1', name: 'Org' },
  };
  const prisma = {
    user: {
      findUnique: jest.fn(async () => ({ ...account })),
      update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => Object.assign(account, data)),
    },
    userRecoveryCode: { deleteMany: jest.fn(), createMany: jest.fn(), updateMany: jest.fn(), count: jest.fn() },
    auditLog: { create: jest.fn() },
    $transaction: jest.fn(async (work: Promise<unknown>[]) => Promise.all(work)),
  };
  const jwt = { sign: jest.fn().mockReturnValue('t') };
  const config = { get: jest.fn((_: string, def?: unknown) => def) };
  const store = redis();
  const service = new AuthService(
    prisma as any, jwt as any, config as any, {} as any, new TokenBlacklistService(store as any),
  );
  jest.spyOn(service as any, 'verifyPassword').mockResolvedValue(true);

  const codeAt = (offset: number) =>
    authenticator.clone({ epoch: Date.now() + offset * STEP_MS }).generate(account.totpSecret!);
  const signIn = (totpCode?: string) =>
    service.login({ email: account.email, password: 'correct-password', totpCode });

  return { account, jwt, service, store, codeAt, signIn };
};

describe('A code of the authenticator app', () => {
  // Fixed in the middle of a step, so that no test straddles two of them.
  beforeEach(() => jest.useFakeTimers({ now: Date.UTC(2026, 0, 15, 12, 0, 15) }));
  afterEach(() => jest.useRealTimers());

  it('signs in once, and not a second time', async () => {
    const { jwt, codeAt, signIn } = setup(true);
    const code = codeAt(0);

    await expect(signIn(code)).resolves.toHaveProperty('accessToken');
    jwt.sign.mockClear();
    await expect(signIn(code)).rejects.toThrow(USED);
    expect(jwt.sign).not.toHaveBeenCalled();
  });

  it.each([-1, 1])('is also good for one use when it belongs to the step %i away', async (offset) => {
    const { codeAt, signIn } = setup(true);
    const code = codeAt(offset);

    await expect(signIn(code)).resolves.toHaveProperty('accessToken');
    await expect(signIn(code)).rejects.toThrow(USED);
  });

  it('stays spent for as long as it could still be accepted', async () => {
    const { store, codeAt, signIn } = setup(true);
    await signIn(codeAt(1));

    // Accepted from one step before to one step after its own: 90 seconds in all.
    expect(store.set.mock.calls[0][3]).toBeGreaterThanOrEqual(90);
  });

  it('does not keep the code, nor the secret, in the mark', async () => {
    const { account, store, codeAt, signIn } = setup(true);
    const code = codeAt(0);
    await signIn(code);

    const key = store.set.mock.calls[0][0];
    expect(key).toMatch(/^once:2fa:u1:/);
    expect(key).not.toContain(account.totpSecret);
    expect(key.split(':').pop()).not.toBe(code);
  });

  it('used to turn 2FA on cannot be used to sign in or to turn it off; the next one can', async () => {
    const { account, service, codeAt, signIn } = setup(false);
    const code = codeAt(0);

    await service.verify2FA('u1', code);
    expect(account.totpEnabled).toBe(true);
    await expect(signIn(code)).rejects.toThrow(USED);
    await expect(service.disable2FA('u1', code)).rejects.toThrow(USED);
    expect(account.totpEnabled).toBe(true);

    await expect(signIn(codeAt(1))).resolves.toHaveProperty('accessToken');
  });

  it('is spent for the second call of the two that check it', async () => {
    const { service, codeAt } = setup(true);
    const code = codeAt(0);

    await expect(service.validate2FA('u1', code)).resolves.toBe(true);
    await expect(service.validate2FA('u1', code)).rejects.toThrow(USED);
  });

  it('is accepted again for a new secret', async () => {
    const { account, service, codeAt } = setup(true);
    await service.disable2FA('u1', codeAt(0));

    account.totpSecret = authenticator.generateSecret();
    await expect(service.verify2FA('u1', codeAt(0))).resolves.toHaveProperty('recoveryCodes');
  });

  it.each([undefined, '', 'abcdef'])('is needed to turn 2FA off: %p changes nothing', async (token) => {
    const { account, service, store } = setup(true);

    await expect(service.disable2FA('u1', token as string)).rejects.toThrow(WRONG);
    expect(account.totpEnabled).toBe(true);
    expect(account.totpSecret).not.toBeNull();
    expect(store.set).not.toHaveBeenCalled();
  });

  it('leaves an active secret alone when 2FA is set up again', async () => {
    const { account, service } = setup(true);
    const secret = account.totpSecret;

    await expect(service.setup2FA('u1')).rejects.toThrow('O 2FA já está activo');
    expect(account).toMatchObject({ totpEnabled: true, totpSecret: secret });
  });

  it('is refused two steps away', async () => {
    const { codeAt, signIn } = setup(true);

    await expect(signIn(codeAt(2))).rejects.toThrow(UnauthorizedException);
    await expect(signIn(codeAt(-2))).rejects.toThrow(WRONG);
  });
});
