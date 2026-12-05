import { ValidationPipe } from '@nestjs/common';
import { PublishDpaDto } from './dto/legal.dto';

// the options of main.ts that change what a multipart text field becomes
const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: true } });
const received = (body: Record<string, unknown>) => pipe.transform(body, { type: 'body', metatype: PublishDpaDto });

describe('publishing a DPA version, as the form sends it', () => {
  it('keeps "false" as no acceptance asked', async () => {
    await expect(received({ version: '0.1', requiresAcceptance: 'false' })).resolves.toMatchObject({ requiresAcceptance: false });
    await expect(received({ version: '0.1', requiresAcceptance: false })).resolves.toMatchObject({ requiresAcceptance: false });
  });

  it('keeps "true" as acceptance asked, and leaves an absent field to the default', async () => {
    await expect(received({ version: '0.1', requiresAcceptance: 'true' })).resolves.toMatchObject({ requiresAcceptance: true });
    expect((await received({ version: '0.1' })).requiresAcceptance).toBeUndefined();
  });
});
