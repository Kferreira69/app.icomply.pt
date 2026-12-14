import { BadRequestException, NotFoundException } from '@nestjs/common';
import { OrganizationsService } from '../organizations/organizations.service';
import { DoraService } from './dora.service';

const setup = () => {
  const prisma = {
    doraIncident: {
      findFirst: jest.fn().mockResolvedValue({ id: 'i1', organizationId: 'org1', detectedAt: new Date('2026-01-01T10:00') }),
      update: jest.fn().mockResolvedValue({}),
    },
    doraTest: {
      findFirst: jest.fn().mockResolvedValue({ id: 't1', organizationId: 'org1' }),
      update: jest.fn().mockResolvedValue({}),
    },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u2' }) },
  };
  return { prisma, service: new DoraService(prisma as any) };
};

// A whole record as the API returns it, sent back with a few edits.
const readBack = {
  id: 'another-id',
  organizationId: 'org2',
  reportedById: 'u9',
  createdAt: '2020-01-01T00:00:00.000Z',
  updatedAt: '2020-01-01T00:00:00.000Z',
  organization: { connect: { id: 'org2' } },
  reportedBy: { connect: { id: 'u9' } },
  conductedBy: { connect: { id: 'u9' } },
  itsmIncidents: { connect: [{ id: 'x' }] },
};

const written = (fn: jest.Mock) => fn.mock.calls[0][0].data;

describe('DoraService.updateIncident', () => {
  it('writes the editable fields and nothing else', async () => {
    const { prisma, service } = setup();
    await service.updateIncident('org1', 'u1', 'i1', {
      ...readBack,
      title: ' Falha de rede ',
      description: 'Descrição',
      severity: 'MAJOR',
      category: 'AVAILABILITY',
      status: 'RESOLVED',
      affectedSystems: ['ERP', ' CRM '],
      detectedAt: '2026-01-01T10:00',
      resolvedAt: '2026-01-02T10:00:00.000Z',
      rootCause: 'Cabo',
      impact: '',
      estimatedLoss: 1500,
      reportedToRegulator: true,
      initialReportAt: '2026-01-01T12:00:00.000Z',
      intermediaryReportAt: '',
      finalReportAt: undefined,
      regulatoryRef: 'REF-1',
    } as any);

    expect(prisma.doraIncident.update.mock.calls[0][0].where).toEqual({ id: 'i1' });
    expect(written(prisma.doraIncident.update)).toStrictEqual({
      title: 'Falha de rede',
      description: 'Descrição',
      severity: 'MAJOR',
      category: 'AVAILABILITY',
      status: 'RESOLVED',
      affectedSystems: ['ERP', 'CRM'],
      rootCause: 'Cabo',
      impact: null,
      estimatedLoss: 1500,
      reportedToRegulator: true,
      regulatoryRef: 'REF-1',
      resolvedAt: new Date('2026-01-02T10:00:00.000Z'),
      initialReportAt: new Date('2026-01-01T12:00:00.000Z'),
    });
  });

  it('leaves alone what was not sent', async () => {
    const { prisma, service } = setup();
    await service.updateIncident('org1', 'u1', 'i1', { status: 'CLOSED' } as any);
    expect(written(prisma.doraIncident.update)).toStrictEqual({ status: 'CLOSED' });
  });

  it.each([
    [{ title: '  ' }],
    [{ severity: 'HUGE' }],
    [{ status: null }],
    [{ affectedSystems: 'ERP' }],
    [{ estimatedLoss: 'muito' }],
    [{ reportedToRegulator: 'talvez' }],
    [{ resolvedAt: 'ontem' }],
  ])('refuses %j', async (body) => {
    const { prisma, service } = setup();
    await expect(service.updateIncident('org1', 'u1', 'i1', body as any)).rejects.toThrow(BadRequestException);
    expect(prisma.doraIncident.update).not.toHaveBeenCalled();
  });

  it('does not find an incident that the organisation does not have', async () => {
    const { prisma, service } = setup();
    prisma.doraIncident.findFirst.mockResolvedValue(null);
    await expect(service.updateIncident('org1', 'u1', 'i1', { title: 'x' })).rejects.toThrow(NotFoundException);
    expect(prisma.doraIncident.update).not.toHaveBeenCalled();
  });
});

describe('DoraService.updateTest', () => {
  it('writes the editable fields and nothing else', async () => {
    const { prisma, service } = setup();
    await service.updateTest('org1', 't1', {
      ...readBack,
      title: 'Teste anual',
      testType: 'TLPT',
      status: 'COMPLETED',
      scope: 'Produção',
      provider: 'Fornecedor',
      plannedDate: '2026-03-01',
      executedDate: '2026-03-02',
      nextTestDate: '',
      remediationDeadline: '2026-04-01',
      findings: 'Duas',
      criticalFindings: 1,
      highFindings: 0,
      remediationStatus: 'Em curso',
    } as any);

    expect(written(prisma.doraTest.update)).toStrictEqual({
      title: 'Teste anual',
      testType: 'TLPT',
      status: 'COMPLETED',
      scope: 'Produção',
      provider: 'Fornecedor',
      findings: 'Duas',
      criticalFindings: 1,
      highFindings: 0,
      remediationStatus: 'Em curso',
      plannedDate: new Date('2026-03-01'),
      executedDate: new Date('2026-03-02'),
      remediationDeadline: new Date('2026-04-01'),
    });
    expect(prisma.user.findFirst).not.toHaveBeenCalled();
  });

  it('takes as conductor a user of the organisation, or clears it', async () => {
    const { prisma, service } = setup();
    await service.updateTest('org1', 't1', { conductedById: 'u2' });
    expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({ id: 'u2', organizationId: 'org1' });
    expect(written(prisma.doraTest.update)).toStrictEqual({ conductedById: 'u2' });

    prisma.doraTest.update.mockClear();
    await service.updateTest('org1', 't1', { conductedById: '' });
    expect(written(prisma.doraTest.update)).toStrictEqual({ conductedById: null });
  });

  it('refuses a conductor the organisation does not have', async () => {
    const { prisma, service } = setup();
    prisma.user.findFirst.mockResolvedValue(null);
    await expect(service.updateTest('org1', 't1', { conductedById: 'u9' })).rejects.toThrow(BadRequestException);
    expect(prisma.doraTest.update).not.toHaveBeenCalled();
  });

  it.each([[{ testType: 'OTHER' }], [{ criticalFindings: -1 }], [{ highFindings: 1.5 }], [{ plannedDate: 'amanhã' }]])(
    'refuses %j',
    async (body) => {
      const { prisma, service } = setup();
      await expect(service.updateTest('org1', 't1', body as any)).rejects.toThrow(BadRequestException);
      expect(prisma.doraTest.update).not.toHaveBeenCalled();
    },
  );
});

// ── Dashboard ──

type Incident = { organizationId: string; severity: string; status: string };
type Test = { organizationId: string; status: string; plannedDate: Date };

/** Just enough of Prisma to answer the dashboards from two in-memory registers. */
function registers(incidents: Incident[], tests: Test[]) {
  const matches = (row: any, where: any): boolean =>
    Object.entries(where).every(([key, cond]: [string, any]) => {
      if (cond && typeof cond === 'object') {
        if (cond.in) return cond.in.includes(row[key]);
        if (cond.lt) return row[key] < cond.lt;
        if (cond.lte) return row[key] <= cond.lte;
        if (cond.gte) return row[key] >= cond.gte;
      }
      return row[key] === cond;
    });
  const table = (rows: any[]) => ({
    count: async ({ where }: any) => rows.filter(r => matches(r, where)).length,
    findMany: async ({ where, take }: any) => rows.filter(r => matches(r, where)).slice(0, take),
    groupBy: async ({ by: [field], where }: any) => {
      const groups = new Map<string, number>();
      for (const r of rows.filter(row => matches(row, where))) groups.set(r[field], (groups.get(r[field]) ?? 0) + 1);
      return [...groups].map(([value, n]) => ({ [field]: value, _count: n }));
    },
  });
  return { doraIncident: table(incidents), doraTest: table(tests) };
}

const serviceWith = (incidents: Incident[] = [], tests: Test[] = []) =>
  new DoraService(registers(incidents, tests) as any);

const incident = (severity: string, status: string, organizationId = 'org-1'): Incident => ({ organizationId, severity, status });
const test = (status: string, days = 90, organizationId = 'org-1'): Test => ({
  organizationId, status, plannedDate: new Date(Date.now() + days * 86400000),
});

describe('DoraService.getDashboard', () => {
  it('gives no score and no ICT risk index to an organisation without records', async () => {
    const dashboard = await serviceWith().getDashboard('org-1');

    expect(dashboard.complianceScore).toBeNull();
    expect(dashboard.ictRiskScore).toBeNull();
    expect(dashboard).toMatchObject({ totalIncidents: 0, totalTests: 0, openIncidents: 0, majorIncidents: 0, overdueTests: 0 });
  });

  it('ignores the records of other organisations', async () => {
    const dashboard = await serviceWith(
      [incident('MAJOR', 'OPEN', 'org-2')],
      [test('COMPLETED', -10, 'org-2')],
    ).getDashboard('org-1');

    expect(dashboard.complianceScore).toBeNull();
    expect(dashboard.ictRiskScore).toBeNull();
  });

  it('gives no score without resilience tests, even with incidents', async () => {
    const dashboard = await serviceWith([incident('MAJOR', 'OPEN')]).getDashboard('org-1');

    expect(dashboard.complianceScore).toBeNull();
    // The incidents are a real basis for the risk index.
    expect(dashboard.ictRiskScore).toBe(25);
  });

  const fourTests = () => [test('COMPLETED', -30), test('COMPLETED', -20), test('COMPLETED', -10), test('PLANNED')];

  it('scores the completed tests', async () => {
    expect((await serviceWith([], fourTests()).getDashboard('org-1')).complianceScore).toBe(75);
  });

  it.each(['OPEN', 'INVESTIGATING'])('subtracts ten points for a major incident that is %s', async (status) => {
    const dashboard = await serviceWith([incident('MAJOR', status)], fourTests()).getDashboard('org-1');
    expect(dashboard.complianceScore).toBe(65);
  });

  it.each(['RESOLVED', 'CLOSED'])('no longer subtracts for a major incident that is %s', async (status) => {
    const dashboard = await serviceWith([incident('MAJOR', status)], fourTests()).getDashboard('org-1');
    expect(dashboard.complianceScore).toBe(75);
    // The counter of major incidents stays the whole register.
    expect(dashboard.majorIncidents).toBe(1);
  });

  it('subtracts only for the open ones when there are both, and only for major ones', async () => {
    const dashboard = await serviceWith(
      [incident('MAJOR', 'OPEN'), incident('MAJOR', 'CLOSED'), incident('SIGNIFICANT', 'OPEN'), incident('MAJOR', 'OPEN', 'org-2')],
      fourTests(),
    ).getDashboard('org-1');
    expect(dashboard.complianceScore).toBe(65);
  });

  it('keeps a real zero when there are tests and none is completed', async () => {
    const dashboard = await serviceWith([], [test('PLANNED')]).getDashboard('org-1');

    expect(dashboard.complianceScore).toBe(0);
    expect(dashboard.totalTests).toBe(1);
    expect(dashboard.ictRiskScore).toBe(0);
  });

  it('weighs major and open incidents and overdue tests in the ICT risk index, up to 100', async () => {
    const some = await serviceWith(
      [incident('MAJOR', 'OPEN'), incident('MINOR', 'INVESTIGATING')],
      [test('PLANNED', -5)],
    ).getDashboard('org-1');
    expect(some.ictRiskScore).toBe(40); // 1 major × 20 + 2 open × 5 + 1 overdue × 10

    const many = await serviceWith(Array.from({ length: 8 }, () => incident('MAJOR', 'OPEN'))).getDashboard('org-1');
    expect(many.ictRiskScore).toBe(100);
  });

  it('never goes below zero, however many major incidents are open', async () => {
    const incidents = Array.from({ length: 9 }, () => incident('MAJOR', 'OPEN'));
    expect((await serviceWith(incidents, fourTests()).getDashboard('org-1')).complianceScore).toBe(0);
  });

  it('counts every upcoming test, not only the five it lists', async () => {
    const dashboard = await serviceWith([], [
      ...Array.from({ length: 6 }, () => test('PLANNED', 10)),
      test('IN_PROGRESS', 20),
      test('PLANNED', -5), // overdue: still on the list
      test('PLANNED', 45), // beyond the 30 days
      test('COMPLETED', 10),
      test('PLANNED', 10, 'org-2'),
    ]).getDashboard('org-1');

    expect(dashboard.upcomingTests).toHaveLength(5);
    expect(dashboard.upcomingTestsCount).toBe(8);
  });
});

// ── The main dashboard ──

/** The main dashboard of an organisation that has nothing but its DORA registers. */
function mainDashboard(incidents: Incident[] = [], tests: Test[] = []) {
  const empty = { count: async () => 0, groupBy: async () => [], aggregate: async () => ({ _count: { _all: 0 } }) };
  const dora: Record<string, unknown> = registers(incidents, tests);
  const prisma = new Proxy({}, { get: (_, model: string) => dora[model] ?? empty });
  return new OrganizationsService(prisma as any).getDashboardStats('org-1') as Promise<any>;
}

const doraEntry = (stats: any) => stats.domainScores.find((d: any) => d.domain === 'DORA');

describe('DORA score on the main dashboard', () => {
  const done = () => test('COMPLETED', -10);
  const cases: Array<[string, Incident[], Test[], number]> = [
    ['all tests completed', [], [done()], 100],
    ['an open major incident', [incident('MAJOR', 'OPEN')], [done(), done(), done(), test('PLANNED')], 65],
    ['a major incident under investigation', [incident('MAJOR', 'INVESTIGATING')], [done()], 90],
    ['a closed major incident', [incident('MAJOR', 'CLOSED')], [done()], 100],
    ['no test completed', [], [test('PLANNED')], 0],
    ['penalties above the tests completed', [incident('MAJOR', 'OPEN')], [test('PLANNED')], 0],
  ];

  it.each(cases)('is the one of the DORA page with %s', async (_, incidents, tests, score) => {
    const page = await serviceWith(incidents, tests).getDashboard('org-1');
    const entry = doraEntry(await mainDashboard(incidents, tests));

    expect(page.complianceScore).toBe(score);
    expect(entry).toMatchObject({ score, measured: true });
  });

  it('is left out without tests of this organisation, as the DORA page has none', async () => {
    const incidents = [incident('MAJOR', 'OPEN')];
    const tests = [test('COMPLETED', -10, 'org-2')];

    expect((await serviceWith(incidents, tests).getDashboard('org-1')).complianceScore).toBeNull();
    const stats = await mainDashboard(incidents, tests);
    expect(doraEntry(stats)).toBeUndefined();
    expect(stats.overallMaturity).toBe(0);
  });

  it('enters the overall maturity, a real zero included', async () => {
    // The other domain listed is ISO 27001, at zero.
    const full = await mainDashboard([], [done()]);
    expect(full.maturityScores.map((d: any) => [d.domain, d.maturity])).toEqual([['ISO 27001', 0], ['DORA', 5]]);
    expect(full.overallMaturity).toBe(2.5);

    const zero = await mainDashboard([], [test('PLANNED')]);
    expect(zero.maturityScores.find((d: any) => d.domain === 'DORA')).toMatchObject({ score: 0, maturity: 0 });
    expect(zero.overallMaturity).toBe(0);
  });
});

describe('the filters of the lists, read from the query string', () => {
  const lists = () => {
    const prisma = {
      doraIncident: { findMany: jest.fn().mockResolvedValue([]) },
      doraTest: { findMany: jest.fn().mockResolvedValue([]) },
    };
    return { prisma, service: new DoraService(prisma as any) };
  };

  it('ignores a filter that is empty and refuses one that does not exist or comes as an object', async () => {
    const { prisma, service } = lists();
    await service.listIncidents('org1', { severity: '' as any });
    expect(prisma.doraIncident.findMany.mock.calls[0][0].where).toEqual({ organizationId: 'org1' });
    await expect(service.listIncidents('org1', { severity: 'TALVEZ' as any })).rejects.toThrow(BadRequestException);
    await expect(service.listIncidents('org1', { status: { not: 'X' } as any })).rejects.toThrow(BadRequestException);
    await expect(service.listTests('org1', { testType: { not: 'X' } as any })).rejects.toThrow(BadRequestException);
    expect(prisma.doraTest.findMany).not.toHaveBeenCalled();
  });
});
