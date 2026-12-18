import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { LicensingService } from './licensing.service';
import { ApiKeysService } from '../api-access/api-keys.service';
import { WebhooksService } from '../webhooks/webhooks.service';
import { VendorQuestionnaireService } from '../vendor-questionnaire/vendor-questionnaire.service';

const past = new Date(Date.now() - 1000);
const future = new Date(Date.now() + 86_400_000);

/** The real gate, over one stored add-on row. */
function licensingWith(row: { enabled: boolean; expiresAt: Date | null }) {
  const svc: any = Object.create(LicensingService.prototype);
  svc.prisma = {
    license: { findUnique: jest.fn().mockResolvedValue({ id: 'lic' }) },
    licenseAddon: { findUnique: jest.fn().mockResolvedValue(row) },
  };
  return svc as LicensingService;
}

describe.each([
  ['on, no end date', { enabled: true, expiresAt: null }, true],
  ['on, date ahead', { enabled: true, expiresAt: future }, true],
  ['on, date passed', { enabled: true, expiresAt: past }, false],
  ['switched off', { enabled: false, expiresAt: null }, false],
])('add-on %s', (_name, row, open) => {
  const licensing = licensingWith(row);

  describe('an API key issued earlier', () => {
    const redis = { incr: jest.fn().mockResolvedValue(1), pexpire: jest.fn() };
    const keys = new ApiKeysService({} as any, licensing, redis);
    const use = () => keys.assertUsable({ id: 'k', organizationId: 'o', ratePerMinute: 60 });
    it(open ? 'is accepted' : 'is refused', async () => {
      if (open) await expect(use()).resolves.toBeUndefined();
      else await expect(use()).rejects.toThrow(ForbiddenException);
    });
  });

  describe('outgoing webhooks', () => {
    const webhook = { id: 'w', organizationId: 'o', isActive: true };
    const make = () => {
      const prisma: any = {
        webhook: { findMany: jest.fn().mockResolvedValue([webhook]) },
        webhookDelivery: {
          create: jest.fn().mockResolvedValue({ id: 'd' }),
          findMany: jest.fn().mockResolvedValue([{ id: 'd', nextAttemptAt: past, webhook }]),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          update: jest.fn(),
        },
      };
      const svc: any = new WebhooksService(prisma, licensing);
      svc.attempt = jest.fn().mockResolvedValue(undefined);
      return { svc, prisma };
    };
    it(open ? 'a new event is sent' : 'a new event is not sent', async () => {
      const { svc, prisma } = make();
      await svc.fire('o', 'task.created', {});
      expect(svc.attempt).toHaveBeenCalledTimes(open ? 1 : 0);
      expect(prisma.webhookDelivery.create).toHaveBeenCalledTimes(open ? 1 : 0);
    });
    it(open ? 'a waiting retry is sent' : 'a waiting retry is dropped', async () => {
      const { svc, prisma } = make();
      await svc.retryDue();
      expect(svc.attempt).toHaveBeenCalledTimes(open ? 1 : 0);
      if (!open) expect(prisma.webhookDelivery.update).toHaveBeenCalledWith({ where: { id: 'd' }, data: { nextAttemptAt: null } });
    });
  });

  describe('a public vendor questionnaire link', () => {
    const svc: any = Object.create(VendorQuestionnaireService.prototype);
    svc.licensing = licensing;
    svc.openQuestionnaire = jest.fn().mockResolvedValue({ id: 'q', token: 't', sections: [], vendor: { organizationId: 'o' } });
    svc.prisma = {
      organization: { findUnique: jest.fn().mockResolvedValue({ name: 'Org' }) },
      vendorQuestionnaireAttachment: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
    };
    Object.defineProperty(svc, 'db', { value: svc.prisma });

    it('still opens', async () => {
      await expect(svc.getPublicForm('t')).resolves.toMatchObject({ id: 'q' });
    });
    it(open ? 'offers attachments' : 'offers no attachments', async () => {
      const form = await svc.getPublicForm('t');
      expect(form.evidence === null).toBe(!open);
    });
    it(open ? 'gets as far as asking for the file' : 'refuses a file', async () => {
      await expect(svc.addAttachment('t', undefined)).rejects.toThrow(new BadRequestException(open ? 'Ficheiro em falta' : 'Este questionário não aceita anexos'));
    });
  });
});
