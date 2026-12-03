import { BadRequestException, NotFoundException } from '@nestjs/common';
import { BoardReportsService } from '../board-reports.service';

const ORG = 'org-1';

function make() {
  const prisma: any = {
    boardReport: {
      findFirst: jest.fn().mockResolvedValue({ id: 'r1', organizationId: ORG }),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'r-new', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'r1', ...data })),
    },
    boardReportSignoff: {
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 's', ...data })),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn(),
    },
  };
  return { service: new BoardReportsService(prisma, {} as any), prisma };
}

describe('BoardReportsService input handling', () => {
  describe('create', () => {
    it('forces organizationId, createdById and status DRAFT regardless of the body', async () => {
      const { service, prisma } = make();
      await service.create(ORG, 'me', {
        title: ' Q3 ', period: 'Q3 2026', sections: ['risks', 'audits'],
        organizationId: 'extra', createdById: 'extra', status: 'APPROVED', approvedAt: '2020-01-01', pdfUrl: 'http://x', id: 'z',
      });
      const data = prisma.boardReport.create.mock.calls[0][0].data;
      expect(data).toEqual({
        title: 'Q3', period: 'Q3 2026', sections: ['risks', 'audits'], organizationId: ORG, createdById: 'me', status: 'DRAFT',
      });
    });

    it('requires a title and a list of sections', async () => {
      const { service } = make();
      await expect(service.create(ORG, 'me', { period: 'x' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, 'me', { title: 't', sections: 'risks' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, 'me', { title: 't', sections: Array.from({ length: 51 }, () => 's') })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('update', () => {
    it('is scoped to the organisation', async () => {
      const { service, prisma } = make();
      prisma.boardReport.findFirst.mockResolvedValue(null);
      await expect(service.update('r1', ORG, { title: 'x' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.boardReport.findFirst.mock.calls[0][0].where).toEqual({ id: 'r1', organizationId: ORG });
      expect(prisma.boardReport.update).not.toHaveBeenCalled();
    });

    it('cannot change the status (workflow), the owner, the organisation or the approval columns', async () => {
      const { service, prisma } = make();
      await service.update('r1', ORG, {
        title: 'Novo', period: 'Q4', organizationId: 'extra', createdById: 'extra', status: 'APPROVED',
        approvedById: 'me', approvedAt: '2020-01-01', publishedAt: '2020-01-01', pdfUrl: 'x', id: 'z',
      });
      expect(prisma.boardReport.update.mock.calls[0][0].data).toEqual({ title: 'Novo', period: 'Q4' });
    });
  });

  describe('requestSignoff', () => {
    it('is scoped to the organisation', async () => {
      const { service, prisma } = make();
      prisma.boardReport.findFirst.mockResolvedValue(null);
      await expect(service.requestSignoff('r1', ORG, [{ name: 'A', email: 'a@x.pt' }])).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.boardReportSignoff.create).not.toHaveBeenCalled();
    });

    it('only takes name / email / role from each signer and caps the list', async () => {
      const { service, prisma } = make();
      await service.requestSignoff('r1', ORG, [
        { name: 'Ana', email: 'ana@x.pt', role: 'CEO', reportId: 'other', signedAt: '2020-01-01', ipAddress: '1.1.1.1' } as any,
      ]);
      expect(prisma.boardReportSignoff.create.mock.calls[0][0].data).toEqual({ reportId: 'r1', name: 'Ana', email: 'ana@x.pt', role: 'CEO' });
      expect(prisma.boardReport.update.mock.calls[0][0].data).toEqual({ status: 'PENDING_APPROVAL' });

      await expect(service.requestSignoff('r1', ORG, Array.from({ length: 51 }, (_, i) => ({ name: 'n', email: `a${i}@x.pt` })))).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.requestSignoff('r1', ORG, [])).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.requestSignoff('r1', ORG, [{ name: 'n', email: 'not-an-email' }])).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('sign', () => {
    it('needs the email of who is signed in', async () => {
      const { service, prisma } = make();
      await expect(service.sign('r1', 'org-1', undefined as any)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.boardReportSignoff.findFirst).not.toHaveBeenCalled();
    });
  });
});
