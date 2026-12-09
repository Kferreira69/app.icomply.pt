import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { AuthService } from '../auth.service';

const REFRESH_SECRET = 'refresh-secret-for-tests';

const setup = (passwordHash = '$argon2id$first') => {
  const account = {
    id: 'u1', email: 'a@example.com', status: 'ACTIVE', role: 'VIEWER', organizationId: 'org-1',
    passwordHash, totpSecret: null, totpEnabled: false, organization: { id: 'org-1' },
  };
  const prisma = {
    user: {
      findUnique: jest.fn(async () => ({ ...account })),
      update: jest.fn(async ({ data }: { data: object }) => Object.assign(account, data)),
    },
    auditLog: { create: jest.fn() },
  };
  const jwt = new JwtService({ secret: 'access-secret-for-tests', signOptions: { expiresIn: '8h' } });
  const config = { get: jest.fn((key: string, def?: unknown) => (key === 'JWT_REFRESH_SECRET' ? REFRESH_SECRET : def)) };
  const blacklist = { revoke: jest.fn(), isRevoked: jest.fn().mockResolvedValue(false) };
  const service = new AuthService(prisma as any, jwt, config as any, {} as any, blacklist as any);
  jest.spyOn(service as any, 'verifyPassword').mockResolvedValue(true);
  return { service, jwt, account };
};

const signIn = async (service: AuthService) => {
  const result = await service.login({ email: 'a@example.com', password: 'correct-password' });
  if ('mfaRequired' in result) throw new Error('unexpected 2FA step');
  return result;
};

describe('Sessions and password changes', () => {
  it('renews while the password stays the same', async () => {
    const { service } = setup();
    const { refreshToken } = await signIn(service);

    await expect(service.refreshToken(refreshToken)).resolves.toHaveProperty('accessToken');
  });

  it('stops renewing every session once the password changes', async () => {
    const { service, account } = setup();
    const here = await signIn(service);
    const elsewhere = await signIn(service);

    account.passwordHash = '$argon2id$second';

    await expect(service.refreshToken(here.refreshToken)).rejects.toThrow('Invalid or expired refresh token');
    await expect(service.refreshToken(elsewhere.refreshToken)).rejects.toThrow('Invalid or expired refresh token');
    await expect(service.refreshToken((await signIn(service)).refreshToken)).resolves.toHaveProperty('accessToken');
  });

  it('keeps renewing tokens issued before the mark existed', async () => {
    const { service, jwt } = setup();
    const older = jwt.sign({ sub: 'u1', jti: 'older' }, { secret: REFRESH_SECRET, expiresIn: '7d' });

    await expect(service.refreshToken(older)).resolves.toHaveProperty('accessToken');
  });

  it('does not count the silent upgrade of an old hash as a password change', async () => {
    const { service, account } = setup(await bcrypt.hash('correct-password', 4));
    const { refreshToken } = await signIn(service);

    expect(account.passwordHash.startsWith('$argon2')).toBe(true);
    await expect(service.refreshToken(refreshToken)).resolves.toHaveProperty('accessToken');
  });

  it('puts nothing of the stored hash in the token', async () => {
    const { service, jwt } = setup();
    const { refreshToken } = await signIn(service);
    const claims = jwt.decode(refreshToken) as Record<string, unknown>;

    expect(Object.keys(claims).sort()).toEqual(['exp', 'iat', 'jti', 'pwv', 'sub', 'sv']);
    expect(JSON.stringify(claims)).not.toContain('argon2');
  });
});
