import { Prisma } from '../../generated/prisma/client';
import { AuthService } from '../../auth/auth.service';
import { HealthController } from '../../health/health.controller';
import { IntegrationHubService } from '../../integration-hub/integration-hub.service';
import { PermissionsService } from '../../permissions/permissions.service';
import { WebhooksService } from '../../webhooks/webhooks.service';

describe('What only who can change a thing gets to see', () => {
  const webhookService = () => new WebhooksService(
    { webhook: { findMany: jest.fn().mockResolvedValue([{ id: 'w1', url: 'https://example.test', secret: 's' }]) } } as any,
    {} as any,
  );

  it('keeps the webhook signing secret from readers', async () => {
    expect((await webhookService().list('o1'))[0]).not.toHaveProperty('secret');
    expect((await webhookService().list('o1', true))[0]).toHaveProperty('secret', 's');
  });

  it('erases the credentials of a disconnected integration and answers without them', async () => {
    const update = jest.fn().mockResolvedValue({});
    const service = new IntegrationHubService(
      { platformIntegration: { findUnique: jest.fn().mockResolvedValue({ key: 'k' }), update } } as any,
      {} as any,
    );

    await service.disconnect('o1', 'k');

    const call = update.mock.calls[0][0];
    expect(call.data.credentials).toBe(Prisma.DbNull);
    expect(call.select).not.toHaveProperty('credentials');
  });

  it('answers about permissions only inside the organisation', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const service = new PermissionsService({ user: { findFirst, findUnique: jest.fn() } } as any);

    await expect(service.getColleaguePermissions('o1', 'other')).rejects.toThrow('User not found');
    expect(findFirst).toHaveBeenCalledWith({ where: { id: 'other', organizationId: 'o1' }, select: { id: true } });
  });

  it('does not replace a second factor that is already on', async () => {
    const update = jest.fn();
    const prisma = { user: { findUnique: jest.fn().mockResolvedValue({ email: 'a@example.test', totpEnabled: true }), update } };
    const service = new AuthService(prisma as any, {} as any, {} as any, {} as any, {} as any);

    await expect(service.setup2FA('u1')).rejects.toThrow('O 2FA já está activo');
    expect(update).not.toHaveBeenCalled();
  });

  it('does not say publicly why email is failing', async () => {
    const controller = new HealthController(
      { $queryRaw: jest.fn().mockResolvedValue(1) } as any,
      { testConnection: jest.fn().mockResolvedValue({ ok: false, mode: 'smtp', error: 'auth failed for user x' }) } as any,
      null,
    );

    expect((await controller.check()).services.mail).toEqual({ status: 'down', mode: 'smtp' });
  });
});
