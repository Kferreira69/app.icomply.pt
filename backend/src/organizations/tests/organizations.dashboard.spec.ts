import { OrganizationsService } from '../organizations.service';

// any model, any method: nothing registered unless the test says otherwise
function make(counts: Record<string, number> = {}) {
  const calls: Record<string, any> = {};
  const prisma: any = new Proxy({}, {
    get: (_, model: string) => ({
      count: async (args: any) => { calls[model] = args; return counts[model] ?? 0; },
      groupBy: async () => [],
      aggregate: async () => ({ _count: { _all: 0 } }),
    }),
  });
  return { service: new OrganizationsService(prisma), calls };
}

describe('OrganizationsService.getDashboardStats', () => {
  it('invents nothing for an organisation without data', async () => {
    const stats: any = await make().service.getDashboardStats('org-1');
    expect(stats.incidents).toEqual({ critical: 0, bySource: { gdpr: 0, nis2: 0, dora: 0, itsm: 0 } });
    expect(stats.domainScores.every((d: any) => d.score === 0)).toBe(true);
    expect(stats).not.toHaveProperty('scoreTrend');
  });

  it('adds up the open critical incidents of every register, for this organisation only', async () => {
    const { service, calls } = make({ breachNotification: 1, nis2IncidentNotification: 2, doraIncident: 3, itsmIncident: 4 });
    const stats: any = await service.getDashboardStats('org-1');
    expect(stats.incidents).toEqual({ critical: 10, bySource: { gdpr: 1, nis2: 2, dora: 3, itsm: 4 } });
    for (const model of ['breachNotification', 'nis2IncidentNotification', 'doraIncident', 'itsmIncident']) {
      expect(calls[model].where.organizationId).toBe('org-1');
      expect(calls[model].where.status).toBeDefined();
    }
  });

  // "open" and "critical" mean here what they mean in each module's own screen
  it('counts what each register itself shows as open and critical', async () => {
    const { service, calls } = make();
    await service.getDashboardStats('org-1');
    // NIS2: the final report ends the incident; no screen sets CLOSED
    expect(calls.nis2IncidentNotification.where.status).toEqual({ notIn: ['CLOSED', 'FINAL_REPORT_SENT'] });
    // ITSM: the form only sets the priority (P1 = critical)
    expect(calls.itsmIncident.where.OR).toEqual([{ priority: 'P1' }, { severity: 'CRITICAL' }]);
  });
});
