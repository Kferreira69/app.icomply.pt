import { BadRequestException, NotFoundException } from '@nestjs/common';
import { EsgService } from '../esg.service';

const ORG = 'org-1';

function make() {
  const prisma: any = {
    esgReport: {
      findFirst: jest.fn().mockResolvedValue({ id: 'r1', organizationId: ORG }),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'r-new', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'r1', ...data })),
    },
    esgMetric: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue({ id: 'm1', organizationId: ORG }),
      findUnique: jest.fn().mockResolvedValue({ id: 'm1' }),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      upsert: jest.fn().mockImplementation(async (args: any) => ({ id: 'm1', ...args.create })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'm1', ...data })),
    },
  };
  return { service: new EsgService(prisma), prisma };
}

describe('EsgService input handling', () => {
  describe('initOrganization (seed)', () => {
    it('writes the label into the `indicator` column and tolerates a concurrent first visit', async () => {
      const { service, prisma } = make();
      await service.initOrganization(ORG, 2026);
      const call = prisma.esgMetric.createMany.mock.calls[0][0];
      expect(call.skipDuplicates).toBe(true);
      expect(call.data.length).toBeGreaterThan(20);
      for (const d of call.data) {
        expect(d).toMatchObject({ organizationId: ORG, year: 2026, status: 'NOT_REPORTED' });
        expect(typeof d.indicator).toBe('string');
        expect(d).not.toHaveProperty('title');
      }
    });
  });

  describe('createReport', () => {
    it('forces organizationId / ownerId and ignores status, publishedAt and ids from the body', async () => {
      const { service, prisma } = make();
      await service.createReport(ORG, {
        title: ' Relatório ', year: '2026', framework: 'GRI', description: 'd',
        organizationId: 'extra', ownerId: 'extra', status: 'PUBLISHED', publishedAt: '2020-01-01', id: 'z',
      }, 'me');
      expect(prisma.esgReport.create.mock.calls[0][0].data).toEqual({
        title: 'Relatório', year: 2026, framework: 'GRI', description: 'd', organizationId: ORG, ownerId: 'me',
      });
    });

    it('requires a title and a sane year / framework', async () => {
      const { service, prisma } = make();
      await expect(service.createReport(ORG, { year: 2026 }, 'me')).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createReport(ORG, { title: 't', year: 'abc' }, 'me')).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createReport(ORG, { title: 't', year: 1900 }, 'me')).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createReport(ORG, { title: 't', year: 2026, framework: 'XYZ' }, 'me')).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.esgReport.create).not.toHaveBeenCalled();
    });
  });

  describe('updateReport', () => {
    it('is scoped to the organisation and answers 404 for a foreign report', async () => {
      const { service, prisma } = make();
      prisma.esgReport.findFirst.mockResolvedValue(null);
      await expect(service.updateReport('r1', ORG, { title: 'x' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.esgReport.findFirst.mock.calls[0][0].where).toEqual({ id: 'r1', organizationId: ORG });
      expect(prisma.esgReport.update).not.toHaveBeenCalled();
    });

    it('cannot move the report to another organisation or change the owner', async () => {
      const { service, prisma } = make();
      await service.updateReport('r1', ORG, { title: 'Novo', organizationId: 'extra', ownerId: 'extra', id: 'z', createdAt: 'x' });
      expect(prisma.esgReport.update.mock.calls[0][0].data).toEqual({ title: 'Novo' });
      expect(prisma.esgReport.update.mock.calls[0][0].where).toEqual({ id: 'r1' });
    });

    it('validates the status and stamps publishedAt itself', async () => {
      const { service, prisma } = make();
      await expect(service.updateReport('r1', ORG, { status: 'DONE' })).rejects.toBeInstanceOf(BadRequestException);
      await service.updateReport('r1', ORG, { status: 'PUBLISHED', publishedAt: '2000-01-01' });
      const data = prisma.esgReport.update.mock.calls[0][0].data;
      expect(data.status).toBe('PUBLISHED');
      expect(data.publishedAt.getFullYear()).toBeGreaterThan(2020);
    });
  });

  describe('updateMetric', () => {
    it('is scoped to the organisation', async () => {
      const { service, prisma } = make();
      prisma.esgMetric.findFirst.mockResolvedValue(null);
      await expect(service.updateMetric('m1', ORG, { notes: 'x' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.esgMetric.findFirst.mock.calls[0][0].where).toEqual({ id: 'm1', organizationId: ORG });
      expect(prisma.esgMetric.update).not.toHaveBeenCalled();
    });

    it('accepts what the page sends and ignores identity / verification columns', async () => {
      const { service, prisma } = make();
      await service.updateMetric('m1', ORG, {
        actualValue: 12.5, targetValue: null, status: 'REPORTED', dataSource: 'ERP', methodology: null, notes: ' n ', period: '2026',
        organizationId: 'extra', standardCode: 'X', year: 1999, framework: 'GRI', reportId: 'r', verifiedBy: 'me', verifiedAt: '2020-01-01', id: 'z',
      });
      expect(prisma.esgMetric.update.mock.calls[0][0].data).toEqual({
        actualValue: 12.5, targetValue: null, status: 'REPORTED', dataSource: 'ERP', methodology: null, notes: 'n', period: '2026',
      });
    });

    it('rejects an invalid status or a non-numeric value', async () => {
      const { service } = make();
      await expect(service.updateMetric('m1', ORG, { status: 'DONE' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateMetric('m1', ORG, { actualValue: 'abc' })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('upsertMetric', () => {
    it('keys the upsert on the caller organisation and never lets the body override it', async () => {
      const { service, prisma } = make();
      await service.upsertMetric(ORG, {
        standardCode: 'E1-6', framework: 'CSRD', year: 2026, actualValue: 3, organizationId: 'extra', verifiedBy: 'me', id: 'z',
      });
      const call = prisma.esgMetric.upsert.mock.calls[0][0];
      expect(call.where).toEqual({ organizationId_standardCode_year_framework: { organizationId: ORG, standardCode: 'E1-6', framework: 'CSRD', year: 2026 } });
      expect(call.create.organizationId).toBe(ORG);
      for (const part of [call.create, call.update]) for (const k of ['verifiedBy', 'id']) expect(part).not.toHaveProperty(k);
      expect(call.update).not.toHaveProperty('organizationId');
    });

    it('needs pillar + indicator to create a metric outside the catalogue, and validates the year / pillar', async () => {
      const { service, prisma } = make();
      prisma.esgMetric.findUnique.mockResolvedValue(null);
      await expect(service.upsertMetric(ORG, { standardCode: 'X-1', year: 2026 })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.upsertMetric(ORG, { standardCode: 'X-1', year: 'abc', pillar: 'SOCIAL', indicator: 'i' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.upsertMetric(ORG, { standardCode: 'X-1', year: 2026, pillar: 'MOON', indicator: 'i' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.upsertMetric(ORG, { year: 2026, pillar: 'SOCIAL', indicator: 'i' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.esgMetric.upsert).not.toHaveBeenCalled();
      await service.upsertMetric(ORG, { standardCode: 'X-1', year: 2026, pillar: 'SOCIAL', indicator: 'Indicador' });
      expect(prisma.esgMetric.upsert.mock.calls[0][0].create).toMatchObject({ pillar: 'SOCIAL', indicator: 'Indicador', status: 'NOT_REPORTED' });
    });
  });
});
