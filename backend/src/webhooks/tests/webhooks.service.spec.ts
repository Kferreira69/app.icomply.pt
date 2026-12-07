import { BadRequestException, NotFoundException } from '@nestjs/common';
import { WebhooksService } from '../webhooks.service';

const ORG = 'org-1';

function make(existing: any = { id: 'w1', organizationId: ORG, isActive: true }) {
  const prisma: any = {
    webhook: {
      findFirst: jest.fn().mockResolvedValue(existing),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'w1', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'w1', ...data })),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const licensing: any = { hasActiveAddon: jest.fn().mockResolvedValue(false) };
  return { service: new WebhooksService(prisma, licensing), prisma };
}

describe('WebhooksService', () => {
  describe('create', () => {
    it('forces organisation and creator, generates a secret and ignores protected fields', async () => {
      const { service, prisma } = make();
      await service.create(ORG, 'user-1', {
        name: 'Slack', url: 'https://hooks.slack.com/x', events: ['risk.created', 'risk.created'],
        organizationId: 'org-2', createdById: 'someone', failureCount: 99, id: 'z',
      });
      const data = prisma.webhook.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ organizationId: ORG, createdById: 'user-1', name: 'Slack', events: ['risk.created'], isActive: true });
      expect(data.secret).toMatch(/^[0-9a-f]{32}$/);
      expect(data).not.toHaveProperty('failureCount');
      expect(data).not.toHaveProperty('id');
    });

    it('accepts only public http(s) targets, known events and a name', async () => {
      const { service } = make();
      const ok = { name: 'n', url: 'https://example.com/hook', events: [] };
      for (const url of ['http://localhost:3000/x', 'http://127.0.0.1/x', 'http://169.254.169.254/latest', 'http://10.0.0.5/x',
        'http://192.168.1.1/x', 'http://[::1]/x', 'ftp://example.com/x', 'file:///etc/passwd', 'https://user:pw@example.com/x', 'nope']) {
        await expect(service.create(ORG, 'u', { ...ok, url })).rejects.toBeInstanceOf(BadRequestException);
      }
      await expect(service.create(ORG, 'u', { ...ok, events: ['nope.event'] })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, 'u', { ...ok, events: 'risk.created' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, 'u', { ...ok, name: '' })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('update', () => {
    it('is scoped to the organisation', async () => {
      const { service, prisma } = make(null);
      await expect(service.update('w1', ORG, { isActive: false })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.webhook.findFirst.mock.calls[0][0].where).toEqual({ id: 'w1', organizationId: ORG });
      expect(prisma.webhook.update).not.toHaveBeenCalled();
    });

    it('writes only name/url/events/isActive/secret — not organisation, failure count or creator', async () => {
      const { service, prisma } = make();
      await service.update('w1', ORG, {
        isActive: false, name: ' New ', organizationId: 'org-2', failureCount: 0, createdById: 'x', lastTriggeredAt: 'now', secret: 'short',
      }).catch(() => undefined);
      expect(prisma.webhook.update).not.toHaveBeenCalled(); // secret too short -> 400
      await service.update('w1', ORG, {
        isActive: false, name: ' New ', organizationId: 'org-2', failureCount: 0, createdById: 'x', lastTriggeredAt: 'now', secret: 'a-long-enough-secret',
      });
      expect(prisma.webhook.update.mock.calls[0][0].data).toEqual({ isActive: false, name: 'New', secret: 'a-long-enough-secret' });
    });

    it('validates the url on update too', async () => {
      const { service } = make();
      await expect(service.update('w1', ORG, { url: 'http://localhost/x' })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('remove', () => {
    it('deletes inside the organisation only', async () => {
      const { service, prisma } = make();
      await service.remove('w1', ORG);
      expect(prisma.webhook.deleteMany.mock.calls[0][0].where).toEqual({ id: 'w1', organizationId: ORG });
    });
  });

  describe('limits and re-activation', () => {
    it('refuses a webhook beyond the maximum', async () => {
      const { service, prisma } = make();
      prisma.webhook.count.mockResolvedValue(25);
      await expect(service.create(ORG, 'u', { name: 'n', url: 'https://example.com/h' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.webhook.create).not.toHaveBeenCalled();
    });

    it('starts the failure count again when a webhook is switched back on (otherwise the next failure switches it off at once)', async () => {
      const { service, prisma } = make();
      await service.update('w1', ORG, { isActive: true });
      expect(prisma.webhook.update.mock.calls[0][0].data).toEqual({ isActive: true, failureCount: 0 });
      await service.update('w1', ORG, { isActive: false });
      expect(prisma.webhook.update.mock.calls[1][0].data).toEqual({ isActive: false });
    });

    it('does not let a trailing dot slip a local name past the address check', async () => {
      const { service } = make();
      for (const url of ['http://localhost./x', 'http://metadata.internal./x', 'http://127.0.0.1./x']) {
        await expect(service.create(ORG, 'u', { name: 'n', url })).rejects.toBeInstanceOf(BadRequestException);
      }
    });
  });
});
