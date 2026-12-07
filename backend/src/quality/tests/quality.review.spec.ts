import { BadRequestException } from '@nestjs/common';
import { QualityService } from '../quality.service';

const ORG = 'org-1';
const echo = async ({ data }: any) => ({ id: 'x', ...data });

function make() {
  const prisma: any = {
    capaRecord: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(echo),
    },
    nonConformance: {
      findFirst: jest.fn().mockResolvedValue({ id: 'n1', closedAt: new Date('2026-01-01') }),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(echo),
      update: jest.fn().mockImplementation(echo),
    },
    qualityControl: { findMany: jest.fn().mockResolvedValue([{ id: 'k', status: 'IMPLEMENTED' }]) },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u2' }) },
  };
  return { service: new QualityService(prisma), prisma };
}

describe('quality dashboard', () => {
  it('the CAPA totals are counted over all of them, not over the 20 that are listed', async () => {
    const { service, prisma } = make();
    prisma.capaRecord.count.mockImplementation(async ({ where }: any) => {
      if (where.status === 'CLOSED') return 40;
      return where.dueDate ? 7 : 55;
    });
    const result = await service.getDashboard(ORG);
    expect(result.summary).toMatchObject({ openCapas: 55, closedCapas: 40, overdue: 7 });
    // an overdue CAPA is one that is still open, whatever its stored status
    const whereOpen = prisma.capaRecord.count.mock.calls.map((c: any[]) => c[0].where).find((w: any) => w.dueDate);
    expect(whereOpen.status.in).toEqual(expect.arrayContaining(['OPEN', 'IN_PROGRESS', 'PENDING_VERIFICATION', 'OVERDUE']));
    expect(whereOpen.status.in).not.toContain('CLOSED');
    expect(prisma.capaRecord.findMany.mock.calls[0][0].take).toBe(20);
  });
});

describe('quality lists and references', () => {
  it('CAPA filters are plain, known values', async () => {
    const { service, prisma } = make();
    await expect(service.listCapas(ORG, { in: ['CORRECTIVE'] } as any)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.listCapas(ORG, 'CORRECTIVE', 'DONE')).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.capaRecord.findMany).not.toHaveBeenCalled();
    await service.listCapas(ORG, 'CORRECTIVE', 'OPEN');
    expect(prisma.capaRecord.findMany.mock.calls[0][0].where).toEqual({ organizationId: ORG, type: 'CORRECTIVE', status: 'OPEN' });
  });

  it('the CAPA and NC codes are unique in the database, so a number already used is not given again', async () => {
    const { service, prisma } = make();
    prisma.capaRecord.findUnique.mockResolvedValueOnce({ id: 'taken' }).mockResolvedValue(null);
    await service.createCapa(ORG, 'u1', { type: 'CORRECTIVE', title: 'T', description: 'D' });
    expect(prisma.capaRecord.findUnique).toHaveBeenCalledTimes(2);
    expect(prisma.capaRecord.create.mock.calls[0][0].data.capaId).toMatch(/^CAPA-\d{6}$/);

    prisma.nonConformance.findUnique.mockResolvedValueOnce({ id: 'taken' }).mockResolvedValue(null);
    await service.createNC(ORG, { title: 'T', category: 'PROCESS', severity: 'MINOR' });
    expect(prisma.nonConformance.findUnique).toHaveBeenCalledTimes(2);
    expect(prisma.nonConformance.create.mock.calls[0][0].data.ncId).toMatch(/^NC-\d{6}$/);
  });
});

describe('non-conformance closing date', () => {
  it('a reopened non-conformance is no longer closed', async () => {
    const { service, prisma } = make();
    await service.updateNC(ORG, 'n1', { status: 'INVESTIGATING' });
    expect(prisma.nonConformance.update.mock.calls[0][0].data).toEqual({ status: 'INVESTIGATING', closedAt: null });
  });
});
