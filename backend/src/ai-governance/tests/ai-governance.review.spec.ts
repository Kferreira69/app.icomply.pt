import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AiGovernanceService } from '../ai-governance.service';

const ORG = 'org-1';

function make() {
  const prisma: any = {
    aiSystem: { groupBy: jest.fn().mockResolvedValue([]), findMany: jest.fn().mockResolvedValue([]) },
    aiRisk: { groupBy: jest.fn().mockResolvedValue([]), findMany: jest.fn().mockResolvedValue([]) },
    aiImpactAssessment: { count: jest.fn().mockResolvedValue(0) },
    ai42001Control: {
      groupBy: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue({ id: 'k1', retiredAt: null }),
      update: jest.fn().mockImplementation(async ({ where, data }: any) => ({ id: where.id, ...data })),
    },
    $transaction: jest.fn().mockImplementation(async (ops: any[]) => Promise.all(ops)),
  };
  return { service: new AiGovernanceService(prisma), prisma };
}

describe('AI governance dashboard', () => {
  it('the compliance score leaves out the controls that do not apply (not applicable is not "undone")', async () => {
    const { service, prisma } = make();
    prisma.ai42001Control.groupBy.mockResolvedValue([
      { status: 'IMPLEMENTED', _count: { id: 2 } },
      { status: 'NOT_STARTED', _count: { id: 2 } },
      { status: 'NOT_APPLICABLE', _count: { id: 4 } },
    ]);
    const result = await service.getDashboard(ORG);
    expect(result).toMatchObject({ totalControls: 4, doneControls: 2, compliance: 50 });
    expect(prisma.ai42001Control.groupBy.mock.calls[0][0].where).toMatchObject({ organizationId: ORG, retiredAt: null, applicable: true });
  });
});

describe('AI governance lists', () => {
  it('filters from the query string are plain, known values', async () => {
    const { service, prisma } = make();
    await expect(service.listSystems(ORG, { status: { contains: 'x' } })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.listSystems(ORG, { aiActRiskLevel: 'EXTREME' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.listRisks(ORG, { status: ['IDENTIFIED', 'CLOSED'] })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.listRisks(ORG, { category: 'NOPE' })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.aiSystem.findMany).not.toHaveBeenCalled();
    expect(prisma.aiRisk.findMany).not.toHaveBeenCalled();

    await service.listRisks(ORG, { status: 'MITIGATING', limit: '500' });
    expect(prisma.aiRisk.findMany.mock.calls[0][0]).toMatchObject({ where: { organizationId: ORG, status: 'MITIGATING' }, take: 500, skip: 0 });
  });

  it('paging cannot run away: junk falls back to the defaults and a huge page is capped', async () => {
    const { service, prisma } = make();
    await service.listRisks(ORG, { page: 'abc', limit: 'lots' });
    expect(prisma.aiRisk.findMany.mock.calls[0][0]).toMatchObject({ skip: 0, take: 20 });
    await service.listRisks(ORG, { page: '99999999999', limit: '500' });
    const { skip } = prisma.aiRisk.findMany.mock.calls[1][0];
    expect(skip).toBeLessThan(2 ** 31);
  });
});

describe('ISO 42001 bulk update', () => {
  it('checks the whole list first and saves it together', async () => {
    const { service, prisma } = make();
    await service.bulkUpdateControls(ORG, [{ id: 'k1', status: 'IMPLEMENTED' }, { id: 'k2', status: 'PLANNED', organizationId: 'x' } as any]);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.ai42001Control.findFirst.mock.calls[0][0].where).toEqual({ id: 'k1', organizationId: ORG });
    const datas = prisma.ai42001Control.update.mock.calls.map((c: any[]) => c[0].data);
    expect(datas).toEqual([{ status: 'IMPLEMENTED' }, { status: 'PLANNED' }]);
  });

  it('writes nothing when one item is bad, foreign, retired or has no id', async () => {
    const { service, prisma } = make();
    await expect(service.bulkUpdateControls(ORG, [{ id: 'k1', status: 'IMPLEMENTED' }, { id: 'k2', status: 'DONE' }])).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.bulkUpdateControls(ORG, [{ status: 'IMPLEMENTED' } as any])).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.bulkUpdateControls(ORG, [null as any])).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.bulkUpdateControls(ORG, [{ id: { $ne: 'x' } } as any])).rejects.toBeInstanceOf(BadRequestException);
    prisma.ai42001Control.findFirst.mockResolvedValueOnce({ id: 'k1', retiredAt: null }).mockResolvedValueOnce(null);
    await expect(service.bulkUpdateControls(ORG, [{ id: 'k1', status: 'PLANNED' }, { id: 'foreign', status: 'PLANNED' }])).rejects.toBeInstanceOf(NotFoundException);
    prisma.ai42001Control.findFirst.mockResolvedValueOnce({ id: 'k1', retiredAt: new Date() });
    await expect(service.bulkUpdateControls(ORG, [{ id: 'k1', status: 'PLANNED' }])).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.ai42001Control.update).not.toHaveBeenCalled();
  });
});
