import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { VendorsService } from '../vendors.service';

const ORG = 'org-1';

function make(addon = true) {
  const prisma: any = {
    vendor: {
      findFirst: jest.fn().mockResolvedValue({ id: 'v1', organizationId: ORG }),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'v1', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'v1', ...data })),
    },
    vendorAssessment: {
      findFirst: jest.fn().mockResolvedValue({ id: 'a1', score: 70, vendorId: 'v1' }),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'a1', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'a1', ...data })),
    },
  };
  prisma.vendorQuestionnaireAttachment = { findMany: jest.fn().mockResolvedValue([]) };
  const licensing: any = { hasActiveAddon: jest.fn().mockResolvedValue(addon) };
  return { service: new VendorsService(prisma, { deleteFile: jest.fn() } as any, licensing), prisma, licensing };
}

describe('VendorsService', () => {
  describe('create', () => {
    it('sets the organisation and writes the editable columns', async () => {
      const { service, prisma } = make();
      await service.create(ORG, {
        name: ' ACME ', category: 'Cloud', contactEmail: 'a@acme.com', dataProcessor: true, status: 'ACTIVE',
        organizationId: 'org-2', id: 'x', riskScore: 99, lastAssessedAt: '2020-01-01', createdAt: '2000-01-01',
      });
      const data = prisma.vendor.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ organizationId: ORG, name: 'ACME', category: 'Cloud', contactEmail: 'a@acme.com', dataProcessor: true });
      for (const k of ['id', 'riskScore', 'lastAssessedAt', 'createdAt']) expect(data).not.toHaveProperty(k);
    });

    it('keeps the empty strings the page sends valid (as null) and rejects bad enums/dates/emails/name', async () => {
      const { service, prisma } = make();
      await service.create(ORG, { name: 'ACME', contactEmail: '', website: '', contactName: '', dataProcessor: false, contractStart: '2026-01-01T00:00:00.000Z' });
      expect(prisma.vendor.create.mock.calls[0][0].data).toMatchObject({ contactEmail: null, website: null, contactName: null });
      await expect(service.create(ORG, { name: 'x', status: 'GONE' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, { name: 'x', riskLevel: 'EXTREME' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, { name: 'x', contractEnd: 'not-a-date' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, { name: 'x', contactEmail: 'nope' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, { name: '' })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('update', () => {
    it('is scoped to the organisation', async () => {
      const { service, prisma } = make();
      prisma.vendor.findFirst.mockResolvedValue(null);
      await expect(service.update('v1', ORG, { name: 'x' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.vendor.findFirst.mock.calls[0][0].where).toEqual({ id: 'v1', organizationId: ORG });
      expect(prisma.vendor.update).not.toHaveBeenCalled();
    });

    it('writes the editable columns on update', async () => {
      const { service, prisma } = make();
      await service.update('v1', ORG, { notes: 'n', organizationId: 'org-2', riskScore: 100, lastAssessedAt: '2026-01-01', id: 'z' });
      expect(prisma.vendor.update.mock.calls[0][0].data).toEqual({ notes: 'n' });
    });
  });

  describe('periodic reassessment needs the add-on', () => {
    it('refuses to schedule it without the add-on', async () => {
      const { service, prisma } = make(false);
      await expect(service.create(ORG, { name: 'x', reviewIntervalMonths: 12 })).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.update('v1', ORG, { reviewIntervalMonths: 12 })).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.vendor.create).not.toHaveBeenCalled();
      expect(prisma.vendor.update).not.toHaveBeenCalled();
    });

    it('lets the ordinary form through: empty, unchanged or switched off', async () => {
      const { service, prisma } = make(false);
      await service.create(ORG, { name: 'x', reviewIntervalMonths: '' });
      await service.update('v1', ORG, { notes: 'n', reviewIntervalMonths: null });
      prisma.vendor.findFirst.mockResolvedValue({ id: 'v1', organizationId: ORG, reviewIntervalMonths: 12 });
      await service.update('v1', ORG, { notes: 'n', reviewIntervalMonths: 12 });
      await service.update('v1', ORG, { reviewIntervalMonths: null });
      expect(prisma.vendor.update.mock.calls[2][0].data).toMatchObject({ reviewIntervalMonths: null, nextReviewAt: null });
    });

    it('schedules it with the add-on', async () => {
      const { service, prisma } = make();
      await service.create(ORG, { name: 'x', reviewIntervalMonths: 6 });
      expect(prisma.vendor.create.mock.calls[0][0].data.nextReviewAt).toBeInstanceOf(Date);
    });
  });

  describe('assessments', () => {
    it('addAssessment: validates the score and derives the risk level server-side', async () => {
      const { service, prisma } = make();
      await expect(service.addAssessment('v1', ORG, 'u1', { score: 101 })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.addAssessment('v1', ORG, 'u1', { score: 'abc' })).rejects.toBeInstanceOf(BadRequestException);
      await service.addAssessment('v1', ORG, 'u1', { score: 85, findings: ' ok ', vendorId: 'other', assessedById: 'u9' });
      expect(prisma.vendorAssessment.create.mock.calls[0][0].data).toEqual({ vendorId: 'v1', assessedById: 'u1', score: 85, riskLevel: 'LOW', findings: 'ok' });
    });

    it('createAssessment: the vendor must belong to the organisation', async () => {
      const { service, prisma } = make();
      prisma.vendor.findFirst.mockResolvedValue(null);
      await expect(service.createAssessment(ORG, 'u1', { vendorId: 'foreign', score: 50 })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.vendor.findFirst.mock.calls[0][0].where).toEqual({ id: 'foreign', organizationId: ORG });
      await expect(service.createAssessment(ORG, 'u1', {})).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.vendorAssessment.create).not.toHaveBeenCalled();
    });

    it('createAssessment: rejects an invalid risk level', async () => {
      const { service } = make();
      await expect(service.createAssessment(ORG, 'u1', { vendorId: 'v1', score: 50, riskLevel: 'EXTREME' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('updateAssessment: scoped through the vendor, only score/riskLevel/findings are writable', async () => {
      const { service, prisma } = make();
      await service.updateAssessment('a1', ORG, { score: 30, vendorId: 'other', assessedById: 'u9', id: 'z' });
      expect(prisma.vendorAssessment.findFirst.mock.calls[0][0].where).toEqual({ id: 'a1', vendor: { organizationId: ORG } });
      expect(prisma.vendorAssessment.update.mock.calls[0][0].data).toEqual({ score: 30, riskLevel: 'CRITICAL', findings: undefined });
      prisma.vendorAssessment.findFirst.mockResolvedValue(null);
      await expect(service.updateAssessment('a9', ORG, { score: 30 })).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
