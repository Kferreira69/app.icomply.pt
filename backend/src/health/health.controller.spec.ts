import { HealthController } from './health.controller';

function setup() {
  const prisma = { $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]) };
  const mail = { testConnection: jest.fn().mockResolvedValue({ ok: true, mode: 'smtp' }) };
  const redis = { ping: jest.fn().mockResolvedValue('PONG') };
  return { mail, controller: new HealthController(prisma as any, mail as any, redis as any) };
}

describe('GET /health (public)', () => {
  it('asks the mail server once for many calls, instead of one handshake per call', async () => {
    const { mail, controller } = setup();
    for (let i = 0; i < 20; i++) await controller.check();
    expect(mail.testConnection).toHaveBeenCalledTimes(1);
  });

  it('still reports the database, the cache and the mail', async () => {
    const { controller } = setup();
    expect(await controller.check()).toMatchObject({
      status: 'ok', services: { database: 'up', redis: 'up', mail: { status: 'up', mode: 'smtp' } },
    });
  });

  it('does not fail when the check of the mail server throws', async () => {
    const { mail, controller } = setup();
    mail.testConnection.mockRejectedValue(new Error('boom'));
    expect(await controller.check()).toMatchObject({ status: 'ok', services: { mail: { status: 'down' } } });
  });
});
