import { REQUIRE_FEATURE_KEY } from '../../licensing/require-feature.decorator';
import { DsarController } from '../dsar.controller';
import { GdprController } from '../gdpr.controller';
import { alertDsarReceived } from '../dsar-alerts';
import { LicensingService } from '../../licensing/licensing.service';

const needs = (controller: any, method?: string) =>
  (method && Reflect.getMetadata(REQUIRE_FEATURE_KEY, controller.prototype[method]))
  ?? Reflect.getMetadata(REQUIRE_FEATURE_KEY, controller);

describe('GDPR routes and the plan', () => {
  it('leaves reading and handling requests open to whoever received one', () => {
    for (const method of ['findAllDsars', 'getDsarStats', 'findOneDsar', 'updateDsar']) {
      expect(needs(GdprController, method)).toEqual(['dsar_requests']);
    }
    for (const method of Object.getOwnPropertyNames(DsarController.prototype).filter((m) => m !== 'constructor')) {
      expect(needs(DsarController, method)).toEqual(['dsar_requests']);
    }
  });

  it('keeps registering, deleting and the rest of the GDPR behind the plan', () => {
    for (const method of ['createDsar', 'removeDsar', 'getDashboard', 'findAllActivities', 'createActivity', 'findAllConsents']) {
      expect(needs(GdprController, method)).toEqual(['gdpr_basic']);
    }
  });
});

describe('the alert of a request received through the public form', () => {
  const request = { id: 'abcdef12-3456', organizationId: 'o1', requestType: 'ACCESS', dueAt: new Date('2027-01-13T10:00:00Z') };
  const admin = (id: string, notificationSettings: unknown = null) => ({ id, email: `${id}@example.test`, notificationSettings });

  function setup(users: any[], mode = 'smtp') {
    const prisma: any = {
      organization: { findUnique: jest.fn().mockResolvedValue({ isActive: true, users }) },
      notification: { create: jest.fn(async (a: any) => ({ id: `n-${a.data.userId}` })), update: jest.fn() },
    };
    const mail: any = {
      sendTicketEmail: jest.fn().mockResolvedValue(undefined),
      appLink: (path: string) => `https://app.test${path}`,
      getMode: () => mode,
    };
    return { prisma, mail };
  }

  it('reaches every administrator in the application and by email, without saying who asked', async () => {
    const { prisma, mail } = setup([admin('a1'), admin('a2')]);
    await alertDsarReceived(prisma, mail, { ...request, subjectName: 'Maria', subjectEmail: 'maria@example.test' } as any);

    expect(prisma.notification.create).toHaveBeenCalledTimes(2);
    expect(mail.sendTicketEmail).toHaveBeenCalledTimes(2);
    expect(prisma.notification.create.mock.calls[0][0].data).toMatchObject({
      userId: 'a1', entityType: 'DataSubjectRequest', entityId: request.id,
    });
    const sent = JSON.stringify([prisma.notification.create.mock.calls, mail.sendTicketEmail.mock.calls]);
    expect(sent).toContain('ABCDEF12');
    expect(sent).toContain('13/01/2027');
    expect(sent).not.toMatch(/Maria|maria@/);
    expect(prisma.organization.findUnique.mock.calls[0][0].select.users.where)
      .toEqual({ role: { in: ['ADMIN', 'SUPER_ADMIN'] }, status: 'ACTIVE' });
  });

  it('follows what each person chose for email, and always notifies in the application', async () => {
    const { prisma, mail } = setup([admin('off', { emailEnabled: false }), admin('weekly', { frequency: 'weekly' })]);
    await alertDsarReceived(prisma, mail, request);
    expect(mail.sendTicketEmail).not.toHaveBeenCalled();
    expect(prisma.notification.create).toHaveBeenCalledTimes(2);
    expect(prisma.notification.create.mock.calls[0][0].data.emailPending).toBeUndefined();
    expect(prisma.notification.create.mock.calls[1][0].data.emailPending).toBe(true);
  });

  it('never fails, and one refused email does not stop the others', async () => {
    const { prisma, mail } = setup([admin('a1'), admin('a2')]);
    mail.sendTicketEmail.mockRejectedValueOnce(new Error('refused'));
    await expect(alertDsarReceived(prisma, mail, request)).resolves.toBeUndefined();
    expect(mail.sendTicketEmail).toHaveBeenCalledTimes(2);
    expect(prisma.notification.update).toHaveBeenCalledTimes(1);

    prisma.organization.findUnique.mockRejectedValueOnce(new Error('down'));
    await expect(alertDsarReceived(prisma, mail, request)).resolves.toBeUndefined();
  });
});

describe('an exception given again', () => {
  it('does not keep the date it had expired on', async () => {
    const upsert = jest.fn().mockResolvedValue({});
    const prisma: any = { license: { findUnique: jest.fn().mockResolvedValue({ id: 'l1' }) }, featureFlag: { upsert } };
    await LicensingService.prototype.setFeatureFlag.call({ prisma }, 'o1', 'policies', true);
    expect(upsert.mock.calls[0][0].update).toEqual({ enabled: true, expiresAt: null });
    const until = new Date('2027-06-30T00:00:00Z');
    await LicensingService.prototype.setFeatureFlag.call({ prisma }, 'o1', 'policies', true, until);
    expect(upsert.mock.calls[1][0].update).toEqual({ enabled: true, expiresAt: until });
  });
});
