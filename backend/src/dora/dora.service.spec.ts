import { DoraService } from './dora.service';

type Incident = { organizationId: string; severity: string; status: string };
type Test = { organizationId: string; status: string; plannedDate: Date };

/** Just enough of Prisma to answer the dashboard from two in-memory registers. */
function serviceWith(incidents: Incident[] = [], tests: Test[] = []) {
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
    findMany: async ({ where }: any) => rows.filter(r => matches(r, where)),
    groupBy: async ({ by: [field], where }: any) => {
      const groups = new Map<string, number>();
      for (const r of rows.filter(row => matches(row, where))) groups.set(r[field], (groups.get(r[field]) ?? 0) + 1);
      return [...groups].map(([value, n]) => ({ [field]: value, _count: n }));
    },
  });
  return new DoraService({ doraIncident: table(incidents), doraTest: table(tests) } as any);
}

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

  it('scores the completed tests and subtracts ten points per major incident', async () => {
    const tests = [test('COMPLETED', -30), test('COMPLETED', -20), test('COMPLETED', -10), test('PLANNED')];

    expect((await serviceWith([], tests).getDashboard('org-1')).complianceScore).toBe(75);
    expect((await serviceWith([incident('MAJOR', 'CLOSED')], tests).getDashboard('org-1')).complianceScore).toBe(65);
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
});
