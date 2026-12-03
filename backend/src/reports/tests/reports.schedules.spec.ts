import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ReportsService } from '../reports.service';

const ORG = 'org-1';

function make(schedule: any = { id: 's1', organizationId: ORG }) {
  const prisma: any = {
    organization: { findUnique: jest.fn().mockResolvedValue({ name: 'Org' }) },
    project: { findFirst: jest.fn().mockResolvedValue({ id: 'p1' }) },
    report: { create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'rep1', ...data })) },
    reportSchedule: {
      findFirst: jest.fn().mockResolvedValue(schedule),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 's1', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 's1', ...data })),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const service = new ReportsService(prisma, {} as any, {} as any, { get: jest.fn() } as any, {} as any);
  (service as any).processReport = jest.fn().mockResolvedValue(undefined);
  return { service, prisma };
}

describe('ReportsService – input handling', () => {
  describe('createSchedule', () => {
    it('forces organisation/creator, derives nextRunAt and ignores protected fields', async () => {
      const { service, prisma } = make();
      await service.createSchedule(ORG, 'user-1', {
        name: 'Mensal', type: 'RISK_REGISTER', format: 'EXCEL', frequency: 'WEEKLY', recipients: [' A@x.pt ', 'a@x.pt', 'b@x.pt'],
        organizationId: 'org-2', createdById: 'x', nextRunAt: '2000-01-01', lastRunAt: '2000-01-01', id: 'z',
      });
      const data = prisma.reportSchedule.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ organizationId: ORG, createdById: 'user-1', name: 'Mensal', type: 'RISK_REGISTER', format: 'EXCEL', frequency: 'WEEKLY', isActive: true });
      expect(data.recipients).toEqual(['a@x.pt', 'b@x.pt']);
      expect(data.nextRunAt.getTime()).toBeGreaterThan(Date.now() + 6 * 86400000);
      expect(data).not.toHaveProperty('lastRunAt');
      expect(data).not.toHaveProperty('id');
    });

    it('accepts the comma-separated recipients string the page can send, and rejects bad input', async () => {
      const { service, prisma } = make();
      await service.createSchedule(ORG, 'u', { name: 'n', recipients: 'a@x.pt, b@x.pt' });
      expect(prisma.reportSchedule.create.mock.calls[0][0].data.recipients).toEqual(['a@x.pt', 'b@x.pt']);
      await expect(service.createSchedule(ORG, 'u', { name: 'n', recipients: ['not-an-email'] })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createSchedule(ORG, 'u', { name: 'n', recipients: Array.from({ length: 21 }, (_, i) => `u${i}@x.pt`) })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createSchedule(ORG, 'u', { name: 'n', type: 'NOPE' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createSchedule(ORG, 'u', { name: 'n', frequency: 'HOURLY' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createSchedule(ORG, 'u', { name: '' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('only keeps projectId in parameters and requires it to be a project of the organisation', async () => {
      const { service, prisma } = make();
      await service.createSchedule(ORG, 'u', { name: 'n', parameters: { projectId: 'p1', extra: 'x' } });
      expect(prisma.reportSchedule.create.mock.calls[0][0].data.parameters).toEqual({ projectId: 'p1' });
      expect(prisma.project.findFirst.mock.calls[0][0].where).toEqual({ id: 'p1', organizationId: ORG });
      prisma.project.findFirst.mockResolvedValue(null);
      await expect(service.createSchedule(ORG, 'u', { name: 'n', parameters: { projectId: 'foreign' } })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('updateSchedule', () => {
    it('is scoped to the organisation', async () => {
      const { service, prisma } = make(null);
      await expect(service.updateSchedule('s1', ORG, { isActive: false })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.reportSchedule.findFirst.mock.calls[0][0].where).toEqual({ id: 's1', organizationId: ORG });
      expect(prisma.reportSchedule.update).not.toHaveBeenCalled();
    });

    it('cannot move the schedule to another organisation or rewrite run bookkeeping', async () => {
      const { service, prisma } = make();
      await service.updateSchedule('s1', ORG, { isActive: false, organizationId: 'org-2', createdById: 'x', lastRunAt: 'x', nextRunAt: 'x' });
      const data = prisma.reportSchedule.update.mock.calls[0][0].data;
      expect(data.isActive).toBe(false);
      for (const k of ['organizationId', 'createdById', 'lastRunAt']) expect(data).not.toHaveProperty(k);
      expect(data.nextRunAt).toBeUndefined();
    });

    it('recomputes nextRunAt when the frequency changes and validates it', async () => {
      const { service, prisma } = make();
      await service.updateSchedule('s1', ORG, { frequency: 'DAILY' });
      expect(prisma.reportSchedule.update.mock.calls[0][0].data.nextRunAt).toBeInstanceOf(Date);
      await expect(service.updateSchedule('s1', ORG, { frequency: 'NOPE' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateSchedule('s1', ORG, { isActive: 'yes' })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('removeSchedule', () => {
    it('deletes inside the organisation only', async () => {
      const { service, prisma } = make();
      await service.removeSchedule('s1', ORG);
      expect(prisma.reportSchedule.deleteMany.mock.calls[0][0].where).toEqual({ id: 's1', organizationId: ORG });
    });
  });

  describe('generate', () => {
    it('validates type/format (format defaults to PDF) and the project reference', async () => {
      const { service, prisma } = make();
      await expect(service.generate(ORG, 'NOPE' as any, 'PDF' as any)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.generate(ORG, 'RISK_REGISTER' as any, 'DOCX' as any)).rejects.toBeInstanceOf(BadRequestException);
      await service.generate(ORG, 'RISK_REGISTER' as any, undefined as any, { projectId: 'p1' });
      expect(prisma.report.create.mock.calls[0][0].data).toMatchObject({ organizationId: ORG, type: 'RISK_REGISTER', format: 'PDF', projectId: 'p1' });
      prisma.project.findFirst.mockResolvedValue(null);
      await expect(service.generate(ORG, 'RISK_REGISTER' as any, 'PDF' as any, { projectId: 'foreign' })).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
