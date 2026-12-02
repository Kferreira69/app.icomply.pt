import { Controller, Module, Post, Req } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { useBodyParsers } from './body-parsers';

@Controller()
class EchoController {
  @Post('echo') echo(@Req() req: any) {
    return { raw: req.rawBody?.toString() ?? null, body: req.body };
  }
}

@Module({ controllers: [EchoController] })
class EchoModule {}

describe('useBodyParsers', () => {
  let app: NestExpressApplication;
  let url: string;

  beforeAll(async () => {
    app = await NestFactory.create<NestExpressApplication>(EchoModule, { rawBody: true, logger: false });
    useBodyParsers(app);
    await app.listen(0, '127.0.0.1');
    url = `${await app.getUrl()}/echo`;
  });
  afterAll(() => app.close());

  const post = (body: string) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body });

  it('keeps the exact bytes received, which webhook signatures are computed over', async () => {
    const body = '{"a":  1}';
    const res = await post(body);
    expect(await res.json()).toEqual({ raw: body, body: { a: 1 } });
  });

  it('still refuses bodies above the limit', async () => {
    const res = await post(JSON.stringify({ a: 'x'.repeat(1_100_000) }));
    expect(res.status).toBe(413);
  });
});
