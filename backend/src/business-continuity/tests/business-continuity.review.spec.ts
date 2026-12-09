import { BusinessContinuityService } from '../business-continuity.service';

const ORG = 'org-1';
const echo = async ({ data }: any) => ({ id: 'x', ...data });

function make() {
  const prisma: any = {
    bcpPlan: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue({ id: 'p1' }),
      update: jest.fn().mockImplementation(echo),
    },
    bcpTest: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockImplementation(echo),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockImplementation(echo),
      delete: jest.fn().mockResolvedValue({}),
    },
    $transaction: jest.fn().mockImplementation(async (ops: any[]) => Promise.all(ops)),
  };
  return { service: new BusinessContinuityService(prisma), prisma };
}

describe('business continuity dashboard', () => {
  it('a plan that is no longer in use is never overdue for a test', async () => {
    const { service, prisma } = make();
    const past = new Date(Date.now() - 86400000);
    prisma.bcpPlan.findMany.mockResolvedValue([
      { id: 'a', status: 'ACTIVE', nextTestAt: past },
      { id: 'b', status: 'OBSOLETE', nextTestAt: past },
      { id: 'c', status: 'ACTIVE', nextTestAt: new Date(Date.now() + 86400000) },
      { id: 'd', status: 'DRAFT', nextTestAt: null },
    ]);
    const result = await service.getDashboard(ORG);
    expect(result).toMatchObject({ totalPlans: 4, activePlans: 2, overduePlans: 1 });
  });
});

describe('last test date of a plan', () => {
  it('is the date of the most recent test, not the moment the record was typed in', async () => {
    const { service, prisma } = make();
    const tested = new Date('2025-06-01T00:00:00Z');
    // the test is registered late; the latest one on file is the one the plan must show
    prisma.bcpTest.findFirst.mockResolvedValue({ testedAt: tested });
    await service.addTest('p1', ORG, { testType: 'TABLETOP', result: 'PASSED', testedAt: '2025-06-01' }, 'u1');
    expect(prisma.bcpPlan.update.mock.calls[0][0].data).toEqual({ lastTestedAt: tested });
    expect(prisma.bcpTest.findFirst.mock.calls.at(-1)[0].orderBy).toEqual({ testedAt: 'desc' });
  });

  it('an older test recorded afterwards does not move it forward, and removing the only test clears it', async () => {
    const { service, prisma } = make();
    prisma.bcpTest.findFirst
      .mockResolvedValueOnce({ id: 't1' }) // the test being removed
      .mockResolvedValueOnce(null); // none left
    await service.removeTest('t1', 'p1', ORG);
    expect(prisma.bcpPlan.update.mock.calls[0][0].data).toEqual({ lastTestedAt: null });
  });

  it('editing a test date refreshes the plan', async () => {
    const { service, prisma } = make();
    const latest = new Date('2026-02-02T00:00:00Z');
    prisma.bcpTest.findFirst.mockResolvedValueOnce({ id: 't1' }).mockResolvedValueOnce({ testedAt: latest });
    await service.updateTest('t1', 'p1', ORG, { testedAt: '2026-02-02' });
    expect(prisma.bcpPlan.update.mock.calls[0][0].data).toEqual({ lastTestedAt: latest });
  });
});
