import { CisService } from '../cis.service';
import { WorkforceService } from '../../workforce/workforce.service';

const ORG = 'org-1';
const EARLIER = new Date('2026-01-10T10:00:00Z');

function makePrisma(model: string) {
  const prisma: any = {
    [model]: {
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u1' }) },
    $transaction: jest.fn().mockImplementation(async (ops: any[]) => Promise.all(ops)),
  };
  return prisma;
}

describe.each([
  ['cisControl', 'IMPLEMENTED', (p: any) => new CisService(p)],
  ['workforceCompliance', 'COMPLIANT', (p: any) => new WorkforceService(p)],
] as const)('%s bulk update', (model, done, build) => {
  it('a control already complete keeps the date it was completed on', async () => {
    const prisma = makePrisma(model);
    prisma[model].findMany.mockResolvedValue([{ id: 'c1', completedAt: EARLIER }, { id: 'c2', completedAt: null }]);
    const service: any = build(prisma);
    await service.bulkUpdate(ORG, [{ id: 'c1', status: done }, { id: 'c2', status: done }]);
    const writes = prisma[model].updateMany.mock.calls.map((c: any[]) => c[0]);
    expect(writes[0].data.completedAt).toBe(EARLIER);
    expect(writes[1].data.completedAt).toBeInstanceOf(Date);
    // organisation scope on the read and on every write
    expect(prisma[model].findMany.mock.calls[0][0].where).toEqual({ id: { in: ['c1', 'c2'] }, organizationId: ORG });
    for (const w of writes) expect(w.where.organizationId).toBe(ORG);
  });

  it('all the changes are written together in one transaction', async () => {
    const prisma = makePrisma(model);
    const service: any = build(prisma);
    await service.bulkUpdate(ORG, [{ id: 'c1', status: done }, { id: 'c2', status: done }]);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.$transaction.mock.calls[0][0]).toHaveLength(2);
  });

  it('an invalid item stops the batch before anything is written', async () => {
    const prisma = makePrisma(model);
    const service: any = build(prisma);
    await expect(service.bulkUpdate(ORG, [{ id: 'c1', status: done }, { id: 'c2', status: 'NOPE' }])).rejects.toThrow();
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma[model].updateMany).not.toHaveBeenCalled();
  });
});
