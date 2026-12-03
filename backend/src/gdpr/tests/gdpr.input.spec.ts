import { BadRequestException, NotFoundException } from '@nestjs/common';
import { GdprService } from '../gdpr.service';

const ORG = 'org-1';
const USER = 'user-1';

function model(extra: Record<string, any> = {}) {
  return {
    findFirst: jest.fn().mockResolvedValue(null),
    create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'new', ...data })),
    update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'x', ...data })),
    ...extra,
  };
}

function make() {
  const prisma: any = {
    dataProcessingActivity: model(),
    dpia: model(),
    breachNotification: model(),
    consentRecord: model(),
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u2' }) },
  };
  const licensing: any = { hasActiveAddon: jest.fn().mockResolvedValue(false) };
  return { service: new GdprService(prisma, {} as any, licensing), prisma };
}

const serverSet = {
  organizationId: 'org-x', id: 'id-x', controllerId: 'user-x',
  createdAt: '2000-01-01', updatedAt: '2000-01-01', withdrawnAt: '2000-01-01',
};

describe('GdprService forms', () => {
  describe('processing activities', () => {
    const body = { name: ' Payroll ', purpose: 'p', legalBasis: 'CONTRACT', retentionPeriod: '5y', dataCategories: ['a', ' b '], internationalTransfers: true };

    it('create: organisation and controller are filled in by the server', async () => {
      const { service, prisma } = make();
      await service.createActivity({ ...serverSet, ...body } as any, USER, ORG);
      const data = prisma.dataProcessingActivity.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ organizationId: ORG, controllerId: USER, name: 'Payroll', dataCategories: ['a', 'b'], internationalTransfers: true });
      for (const k of ['id', 'createdAt', 'updatedAt']) expect(data).not.toHaveProperty(k);
    });

    it('update: unknown record -> 404; saves the fields of the screen', async () => {
      const { service, prisma } = make();
      await expect(service.updateActivity('a1', ORG, { name: 'x' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.dataProcessingActivity.findFirst.mock.calls[0][0].where).toEqual({ id: 'a1', organizationId: ORG });

      prisma.dataProcessingActivity.findFirst.mockResolvedValue({ id: 'a1' });
      await service.updateActivity('a1', ORG, { ...serverSet, purpose: 'new', status: 'INACTIVE' });
      const call = prisma.dataProcessingActivity.update.mock.calls[0][0];
      expect(call.where).toEqual({ id: 'a1' });
      expect(call.data).toMatchObject({ purpose: 'new', status: 'INACTIVE' });
      expect(call.data).toHaveProperty('controllerId'); // the controller keeps being a user of the organisation
      expect(call.data.controllerId).toBe('u2');
      for (const k of ['organizationId', 'id', 'createdAt']) expect(call.data).not.toHaveProperty(k);
    });

    it('update: unknown controller and invalid enum / boolean / list are rejected', async () => {
      const { service, prisma } = make();
      prisma.dataProcessingActivity.findFirst.mockResolvedValue({ id: 'a1' });
      await expect(service.updateActivity('a1', ORG, { legalBasis: 'FUN' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateActivity('a1', ORG, { status: 'DELETED' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateActivity('a1', ORG, { dpoConsulted: 'yes' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateActivity('a1', ORG, { recipients: 'not-a-list' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateActivity('a1', ORG, { recipients: new Array(101).fill('x') })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateActivity('a1', ORG, { reviewDate: 'garbage' })).rejects.toBeInstanceOf(BadRequestException);
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.updateActivity('a1', ORG, { controllerId: 'u-unknown' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({ id: 'u-unknown', organizationId: ORG });
      expect(prisma.dataProcessingActivity.update).not.toHaveBeenCalled();
    });
  });

  describe('breaches', () => {
    it('create: always IDENTIFIED, numbers and dates validated', async () => {
      const { service, prisma } = make();
      await service.createBreach({ ...serverSet, title: 'T', description: 'D', discoveredAt: '2030-01-01T10:00:00.000Z', affectedDataSubjects: '40', status: 'CLOSED' }, USER, ORG);
      const data = prisma.breachNotification.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ organizationId: ORG, ownerId: USER, status: 'IDENTIFIED', affectedDataSubjects: 40 });
      expect(data.discoveredAt).toBeInstanceOf(Date);
      expect(data).not.toHaveProperty('id');

      const base = { title: 'T', description: 'D', discoveredAt: '2030-01-01' };
      await expect(service.createBreach({ ...base, discoveredAt: undefined }, USER, ORG)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createBreach({ ...base, discoveredAt: 'nope' }, USER, ORG)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createBreach({ ...base, severity: 'EXTREME' }, USER, ORG)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createBreach({ ...base, affectedDataSubjects: -1 }, USER, ORG)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createBreach({ ...base, affectedDataSubjects: 1.5 }, USER, ORG)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('update: old status name mapped, owner and status validated', async () => {
      const { service, prisma } = make();
      await expect(service.updateBreach('b1', ORG, { title: 'x' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.breachNotification.findFirst.mock.calls[0][0].where).toEqual({ id: 'b1', organizationId: ORG });

      prisma.breachNotification.findFirst.mockResolvedValue({ id: 'b1' });
      await service.updateBreach('b1', ORG, { ...serverSet, status: 'NOTIFIED', rootCause: 'rc', ownerId: undefined });
      const data = prisma.breachNotification.update.mock.calls[0][0].data;
      expect(data).toMatchObject({ status: 'NOTIFYING', rootCause: 'rc' });
      for (const k of ['organizationId', 'id', 'ownerId', 'createdAt']) expect(data).not.toHaveProperty(k);

      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.updateBreach('b1', ORG, { ownerId: 'u-unknown' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateBreach('b1', ORG, { status: 'BOGUS' })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('consent records', () => {
    const base = { subjectEmail: 'a@b.pt', purpose: 'newsletter' };

    it('create: a new record is active until it is withdrawn', async () => {
      const { service, prisma } = make();
      await service.createConsent({ ...serverSet, ...base, status: 'WITHDRAWN', legalBasis: 'CONSENT', consentedAt: '2030-01-01', expiresAt: '2031-01-01' }, ORG);
      const data = prisma.consentRecord.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ organizationId: ORG, subjectEmail: 'a@b.pt', legalBasis: 'CONSENT' });
      expect(data.consentedAt).toBeInstanceOf(Date);
      expect(data.expiresAt).toBeInstanceOf(Date);
      for (const k of ['id', 'status', 'withdrawnAt', 'createdAt']) expect(data).not.toHaveProperty(k);
    });

    it('create/update: validate required fields, enums, dates and the linked activity', async () => {
      const { service, prisma } = make();
      await expect(service.createConsent({ purpose: 'x' }, ORG)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createConsent({ ...base, legalBasis: 'MAGIC' }, ORG)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createConsent({ ...base, expiresAt: 'never' }, ORG)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createConsent({ ...base, activityId: 'a-unknown' }, ORG)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.dataProcessingActivity.findFirst.mock.calls[0][0].where).toEqual({ id: 'a-unknown', organizationId: ORG });
      expect(prisma.consentRecord.create).not.toHaveBeenCalled();
    });

    it('update: only the editable fields change', async () => {
      const { service, prisma } = make();
      await expect(service.updateConsent('c1', ORG, { notes: 'x' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.consentRecord.findFirst.mock.calls[0][0].where).toEqual({ id: 'c1', organizationId: ORG });

      prisma.consentRecord.findFirst.mockResolvedValue({ id: 'c1' });
      await service.updateConsent('c1', ORG, { ...serverSet, status: 'ACTIVE', notes: ' n ' });
      const data = prisma.consentRecord.update.mock.calls[0][0].data;
      expect(data).toEqual({ notes: 'n' });
    });
  });
});
