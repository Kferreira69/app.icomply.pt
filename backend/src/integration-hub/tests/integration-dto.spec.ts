import 'reflect-metadata';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { TrutoKeyDto, UpsertIntegrationDto } from '../dto/upsert-integration.dto';

const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
const check = (metatype: any, body: unknown) => pipe.transform(body, { type: 'body', metatype });

describe('The Truto key sent to POST /integration-hub/truto/key', () => {
  it('is accepted as text', async () => {
    await expect(check(TrutoKeyDto, { apiKey: 'abc' })).resolves.toMatchObject({ apiKey: 'abc' });
  });

  it.each([[{}], [{ apiKey: { $ne: '' } }], [{ apiKey: 12 }], [{ apiKey: '' }], [{ apiKey: 'a'.repeat(501) }], [{ apiKey: 'a\u0000b' }], [{ apiKey: 'a', extra: 1 }]])(
    'refuses %j',
    async (body) => {
      await expect(check(TrutoKeyDto, body)).rejects.toThrow(BadRequestException);
    },
  );
});

describe('The integration sent to POST /integration-hub', () => {
  const ok = { key: 'github', displayName: 'GitHub' };

  it('is accepted with its credentials as an object', async () => {
    await expect(check(UpsertIntegrationDto, { ...ok, credentials: { token: 'x' }, isConnected: true })).resolves.toMatchObject(ok);
  });

  it.each([
    [{ ...ok, key: 'a'.repeat(81) }],
    [{ ...ok, key: 'a\u0000b' }],
    [{ ...ok, displayName: '' }],
    [{ ...ok, category: 'c'.repeat(81) }],
    [{ ...ok, credentials: 'texto' }],
  ])('refuses %j', async (body) => {
    await expect(check(UpsertIntegrationDto, body)).rejects.toThrow(BadRequestException);
  });
});
