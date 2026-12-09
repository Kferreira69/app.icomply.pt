import 'reflect-metadata';
import { BadRequestException, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { AuthController } from '../auth.controller';
import { AuthService } from '../auth.service';
import { TotpCodeDto } from '../dto/totp-code.dto';

const service = (user: any) => {
  const prisma = { user: { findUnique: jest.fn().mockResolvedValue(user) } };
  const config = { get: jest.fn((_: string, def?: unknown) => def) };
  return new AuthService(prisma as any, {} as any, config as any, {} as any, {} as any);
};

describe('Change of password of an account without a password of its own', () => {
  it('answers 400 instead of failing while comparing against no hash', async () => {
    const sso = service({ id: 'u1', passwordHash: null });
    await expect(sso.changePassword('u1', { currentPassword: 'x', newPassword: 'Aa1!aaaaaaaa' } as any))
      .rejects.toThrow(BadRequestException);
  });
});

describe('POST /auth/2fa/validate with a wrong code', () => {
  it('is a 401, not an unhandled Error (500)', async () => {
    const auth = { validate2FA: jest.fn().mockResolvedValue(false) };
    const controller = new AuthController(auth as any, {} as any);
    await expect(controller.validate2FA('u1', { token: '000000' })).rejects.toThrow(UnauthorizedException);
  });
});

describe('The code of the authenticator app in a request', () => {
  const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
  const meta = { type: 'body' as const, metatype: TotpCodeDto };

  it('is accepted as text', async () => {
    await expect(pipe.transform({ token: '123456' }, meta)).resolves.toMatchObject({ token: '123456' });
  });

  it.each([[{ token: { $gt: '' } }], [{ token: 123456 }], [{}], [{ token: '1'.repeat(50) }], [{ token: '1', extra: 1 }]])(
    'refuses %j before it reaches the service',
    async (body) => {
      await expect(pipe.transform(body, meta)).rejects.toThrow(BadRequestException);
    },
  );
});
