import { ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthController } from '../auth.controller';
import { AuthService } from '../auth.service';
import { LoginDto } from '../dto/login.dto';

const DAY_SECONDS = 24 * 60 * 60;
const REFRESH_SECRET = 'refresh-secret-for-tests';

const account = {
  id: 'u1', email: 'a@example.com', status: 'ACTIVE', role: 'VIEWER', organizationId: 'org-1',
  passwordHash: 'h', totpSecret: null, totpEnabled: false, organization: { id: 'org-1' },
};

const setup = () => {
  const revoked = new Set<string>();
  const prisma = {
    user: { findUnique: jest.fn().mockResolvedValue(account), update: jest.fn() },
    auditLog: { create: jest.fn() },
  };
  const jwt = new JwtService({ secret: 'access-secret-for-tests', signOptions: { expiresIn: '8h' } });
  const config = { get: jest.fn((key: string, def?: unknown) => (key === 'JWT_REFRESH_SECRET' ? REFRESH_SECRET : def)) };
  const blacklist = {
    revoke: jest.fn(async (jti: string) => { revoked.add(jti); }),
    isRevoked: jest.fn(async (jti: string) => revoked.has(jti)),
  };
  const service = new AuthService(prisma as any, jwt, config as any, {} as any, blacklist as any);
  jest.spyOn(service as any, 'verifyPassword').mockResolvedValue(true);
  return { service, jwt, blacklist, controller: new AuthController(service, {} as any) };
};

const credentials = { email: 'a@example.com', password: 'correct-password' };

const signIn = async (service: AuthService, extra: Partial<LoginDto> = {}) => {
  const result = await service.login({ ...credentials, ...extra });
  if ('mfaRequired' in result) throw new Error('unexpected 2FA step');
  return result;
};

const lifetime = (jwt: JwtService, token: string) => {
  const { iat, exp } = jwt.decode(token) as { iat: number; exp: number };
  return exp - iat;
};

const response = () => ({ cookie: jest.fn(), clearCookie: jest.fn() });
const request = (extra: object = {}) => ({ headers: {}, cookies: {}, ip: '127.0.0.1', ...extra });

describe('How long a sign-in lasts', () => {
  it('lasts 30 days with "remember me", in the token and in the cookie', async () => {
    const { service, jwt, controller } = setup();
    expect(lifetime(jwt, (await signIn(service, { rememberMe: true })).refreshToken)).toBe(30 * DAY_SECONDS);

    const res = response();
    await controller.login({ ...credentials, rememberMe: true }, request() as any, res as any);
    expect(res.cookie).toHaveBeenCalledWith('refresh_token', expect.any(String), expect.objectContaining({ maxAge: 30 * DAY_SECONDS * 1000 }));
  });

  it('keeps the shorter default without it', async () => {
    const { service, jwt, controller } = setup();
    expect(lifetime(jwt, (await signIn(service)).refreshToken)).toBe(7 * DAY_SECONDS);

    const res = response();
    await controller.login(credentials, request() as any, res as any);
    expect(res.cookie).toHaveBeenCalledWith('refresh_token', expect.any(String), expect.objectContaining({ maxAge: 7 * DAY_SECONDS * 1000 }));
  });

  it('is a field the API accepts', async () => {
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
    await expect(pipe.transform({ ...credentials, rememberMe: true }, { type: 'body', metatype: LoginDto }))
      .resolves.toMatchObject({ rememberMe: true });
  });
});

describe('Signing out', () => {
  it('ends the renewal of the session', async () => {
    const { service, controller } = setup();
    const { accessToken, refreshToken } = await signIn(service, { rememberMe: true });
    await expect(service.refreshToken(refreshToken)).resolves.toHaveProperty('accessToken');

    const req = request({ headers: { authorization: `Bearer ${accessToken}` } });
    await controller.logout(req as any, response() as any, refreshToken);

    await expect(service.refreshToken(refreshToken)).rejects.toThrow('Invalid or expired refresh token');
  });

  it('works when the access token has already gone', async () => {
    const { service, controller } = setup();
    const { refreshToken } = await signIn(service);

    await controller.logout(request() as any, response() as any, refreshToken);

    await expect(service.refreshToken(refreshToken)).rejects.toThrow('Invalid or expired refresh token');
  });

  it('leaves the other sessions of the same person alone', async () => {
    const { service } = setup();
    const here = await signIn(service);
    const elsewhere = await signIn(service);

    await service.logout(here.accessToken, here.refreshToken);

    await expect(service.refreshToken(elsewhere.refreshToken)).resolves.toHaveProperty('accessToken');
  });

  it('ignores a renewal token it did not sign', async () => {
    const { service, jwt, blacklist } = setup();
    const foreign = jwt.sign({ sub: 'u1', jti: 'someone-else' }, { secret: 'another-secret', expiresIn: '7d' });

    await expect(service.logout('', foreign)).resolves.toBeDefined();
    expect(blacklist.revoke).not.toHaveBeenCalled();
  });
});
