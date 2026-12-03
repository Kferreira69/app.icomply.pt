import { createHmac } from 'crypto';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { RETRY_DELAYS_MIN, WEBHOOK_EVENTS, WebhooksService } from '../webhooks.service';
import { WebhookScheduleService } from '../webhook-schedule.service';
import { emitDomainEvent, onDomainEvent } from '../../common/events/domain-events';
import { isInternalHost, isPrivateAddress, postPublic } from '../../common/net/public-http';

jest.mock('../../common/net/public-http', () => ({
  ...jest.requireActual('../../common/net/public-http'),
  postPublic: jest.fn(),
}));
const post = postPublic as jest.Mock;
const settle = () => new Promise((resolve) => setImmediate(resolve));

const HOOK = { id: 'w1', organizationId: 'org-1', url: 'https://example.com/in', secret: 's3cret-s3cret', isActive: true, failureCount: 0 };

function make({ addon = true, hooks = [HOOK] as any[] } = {}) {
  const prisma: any = {
    webhook: { findMany: jest.fn().mockResolvedValue(hooks), update: jest.fn().mockResolvedValue({}) },
    webhookDelivery: {
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'd1', ...data })),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findMany: jest.fn().mockResolvedValue([]),
    },
  };
  const licensing: any = { hasActiveAddon: jest.fn().mockResolvedValue(addon) };
  return { service: new WebhooksService(prisma, licensing), prisma, licensing };
}

beforeEach(() => post.mockReset());

describe('webhook delivery', () => {
  it('sends nothing without the add-on', async () => {
    const { service, prisma } = make({ addon: false });
    await service.fire('org-1', 'risk.created', { id: 'r1' });
    expect(prisma.webhookDelivery.create).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });

  it('asks only for active webhooks of that organisation that chose the event', async () => {
    const { service, prisma, licensing } = make({ hooks: [] });
    await service.fire('org-1', 'task.completed', {});
    expect(prisma.webhook.findMany.mock.calls[0][0].where).toEqual({ organizationId: 'org-1', isActive: true, events: { has: 'task.completed' } });
    expect(licensing.hasActiveAddon).not.toHaveBeenCalled();
  });

  it('signs the time and the body, and records success', async () => {
    post.mockResolvedValue(204);
    const { service, prisma } = make();
    await service.fire('org-1', 'risk.created', { id: 'r1' });
    const [url, headers, body] = post.mock.calls[0];
    expect(url).toBe(HOOK.url);
    expect(JSON.parse(body)).toMatchObject({ id: 'd1', event: 'risk.created', data: { id: 'r1' } });
    const expected = createHmac('sha256', HOOK.secret).update(`${headers['X-iComply-Timestamp']}.${body}`).digest('hex');
    expect(headers['X-iComply-Signature']).toBe(`sha256=${expected}`);
    expect(prisma.webhookDelivery.update.mock.calls[0][0].data).toMatchObject({ success: true, statusCode: 204, attempts: 1, nextAttemptAt: null });
    expect(prisma.webhook.update.mock.calls[0][0].data).toMatchObject({ failureCount: 0 });
  });

  it('books another attempt after a failure without counting it against the webhook', async () => {
    post.mockResolvedValue(500);
    const { service, prisma } = make();
    const before = Date.now();
    await service.fire('org-1', 'risk.created', {});
    const delivery = prisma.webhookDelivery.update.mock.calls[0][0].data;
    expect(delivery).toMatchObject({ success: false, statusCode: 500, attempts: 1 });
    expect(delivery.nextAttemptAt.getTime()).toBeGreaterThanOrEqual(before + RETRY_DELAYS_MIN[0] * 60_000);
    const hook = prisma.webhook.update.mock.calls[0][0].data;
    expect(hook).not.toHaveProperty('failureCount');
    expect(hook).not.toHaveProperty('isActive');
  });

  it('gives up after the last wait, and switches off a webhook that keeps failing', async () => {
    post.mockRejectedValue(new Error('connect ECONNREFUSED'));
    const { service, prisma } = make();
    prisma.webhookDelivery.findMany.mockResolvedValue([{
      id: 'd1', event: 'risk.created', payload: { event: 'risk.created', data: {} }, attempts: RETRY_DELAYS_MIN.length,
      nextAttemptAt: new Date(0), webhook: { ...HOOK, failureCount: 9 },
    }]);
    await service.retryDue();
    expect(prisma.webhookDelivery.update.mock.calls[0][0].data).toMatchObject({ success: false, nextAttemptAt: null, errorMsg: 'connect ECONNREFUSED' });
    expect(prisma.webhook.update.mock.calls[0][0].data).toMatchObject({ failureCount: { increment: 1 }, isActive: false });
  });

  it('does not retry what another run already claimed, or without the add-on', async () => {
    const pending = { id: 'd1', event: 'e', payload: {}, attempts: 1, nextAttemptAt: new Date(0), webhook: HOOK };
    const claimed = make();
    claimed.prisma.webhookDelivery.findMany.mockResolvedValue([pending]);
    claimed.prisma.webhookDelivery.updateMany.mockResolvedValue({ count: 0 });
    await claimed.service.retryDue();
    const ended = make({ addon: false });
    ended.prisma.webhookDelivery.findMany.mockResolvedValue([pending]);
    await ended.service.retryDue();
    expect(post).not.toHaveBeenCalled();
    expect(ended.prisma.webhookDelivery.update.mock.calls[0][0].data).toEqual({ nextAttemptAt: null });
  });

  it('receives the events announced elsewhere in the application', async () => {
    const { service } = make({ hooks: [] });
    const fire = jest.spyOn(service, 'fire').mockResolvedValue(undefined);
    service.onModuleInit();
    emitDomainEvent('org-1', 'audit.started', { id: 'a1' });
    await settle();
    service.onModuleDestroy();
    emitDomainEvent('org-1', 'audit.started', { id: 'a2' });
    await settle();
    expect(fire.mock.calls).toEqual([['org-1', 'audit.started', { id: 'a1' }]]);
  });

  it('a failing subscriber never reaches the code that announced the event', async () => {
    const off = onDomainEvent(() => { throw new Error('boom'); });
    expect(() => emitDomainEvent('org-1', 'x', {})).not.toThrow();
    await settle();
    off();
  });
});

describe('calendar events', () => {
  it('announces what fell due in the last day, only for organisations that asked', async () => {
    const seen: string[] = [];
    const off = onDomainEvent((org, event) => { seen.push(`${org}:${event}`); });
    const prisma: any = {
      webhook: { findMany: jest.fn().mockResolvedValue([{ organizationId: 'org-1' }]) },
      task: { findMany: jest.fn().mockResolvedValue([{ id: 't1' }]) },
      capa: { findMany: jest.fn().mockResolvedValue([]) },
      capaRecord: { findMany: jest.fn().mockResolvedValue([{ id: 'c1' }]) },
      evidence: { findMany: jest.fn().mockResolvedValue([{ id: 'e1' }]) },
    };
    const now = new Date('2026-12-03T07:15:00Z');
    await new WebhookScheduleService(prisma).announceDue(now);
    await settle();
    off();
    expect(seen.sort()).toEqual(['org-1:capa.overdue', 'org-1:evidence.expiring', 'org-1:task.overdue']);
    expect(prisma.task.findMany.mock.calls[0][0].where.dueDate).toEqual({ gte: new Date('2026-12-02T07:15:00Z'), lt: now });
  });
});

describe('events offered', () => {
  it('are all announced somewhere in the application', () => {
    const sources: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) {
          if (!['generated', 'tests'].includes(entry.name)) walk(path);
        } else if (entry.name.endsWith('.service.ts') && entry.name !== 'webhooks.service.ts') {
          sources.push(readFileSync(path, 'utf8'));
        }
      }
    };
    walk(join(__dirname, '..', '..'));
    const announced = sources.filter((s) => s.includes('emitDomainEvent')).join(' ');
    expect(WEBHOOK_EVENTS.filter((event) => !announced.includes(`'${event}'`))).toEqual([]);
  });
});

describe('addresses a webhook may reach', () => {
  it('recognises private and reserved addresses', () => {
    for (const a of ['0.0.0.0', '10.1.2.3', '127.0.0.1', '169.254.169.254', '172.16.0.1', '172.31.255.1', '192.168.0.1', '100.64.0.1',
      '224.0.0.1', '255.255.255.255', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1']) expect([a, isPrivateAddress(a)]).toEqual([a, true]);
    for (const a of ['8.8.8.8', '172.32.0.1', '100.128.0.1', '2001:4860:4860::8888']) expect([a, isPrivateAddress(a)]).toEqual([a, false]);
  });

  it('refuses internal names and literal addresses before connecting', async () => {
    for (const h of ['localhost', 'a.localhost', 'db.internal', 'printer.local', '[::1]', '127.0.0.1']) expect(isInternalHost(h)).toBe(true);
    expect(isInternalHost('hooks.example.com')).toBe(false);
    const real = jest.requireActual('../../common/net/public-http');
    await expect(real.postPublic('http://127.0.0.1:1/x', {}, '{}')).rejects.toThrow('não permitido');
    await expect(real.postPublic('ftp://example.com/x', {}, '{}')).rejects.toThrow('não permitido');
  });
});
