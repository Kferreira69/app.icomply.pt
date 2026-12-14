import { emitDomainEvent } from '../common/events/domain-events';
import { CUSTOM_KEPT_BEFORE, EntitlementsService } from './entitlements.service';

const FLAGS = [
  { key: 'tasks', requiredPlan: 'FREE', isActive: true },
  { key: 'nis2', requiredPlan: 'STARTER', isActive: true },
  { key: 'management_body', requiredPlan: 'ENTERPRISE', isActive: true },
  { key: 'esg', requiredPlan: 'PROFESSIONAL', isActive: false },
  { key: 'client_hub', requiredPlan: 'ENTERPRISE', isActive: true },
  { key: 'soc2', requiredPlan: 'STARTER', isActive: true },
];

function build(org: any, mode?: string) {
  const prisma: any = {
    planFeatureFlag: { findMany: jest.fn().mockResolvedValue(FLAGS) },
    organization: { findUnique: jest.fn().mockResolvedValue(org) },
    featureFlag: { findMany: jest.fn().mockResolvedValue([]) },
    whistleblowReport: { findFirst: jest.fn().mockResolvedValue(null) },
    dataSubjectRequest: { findFirst: jest.fn().mockResolvedValue(null) },
  };
  const service = new EntitlementsService(prisma, { get: () => mode } as any);
  return { service, prisma };
}

const org = (plan: string, license: any = null, extra: any = {}) => ({
  name: 'Cliente', plan, isDemoMode: false,
  license: license && { modules: [], addons: [], featureFlags: [], ...license },
  ...extra,
});

describe('EntitlementsService', () => {
  it('answers per feature, with the plan each needs', async () => {
    const { service } = build(org('STARTER'));
    const mine = await service.mine('o1');
    expect(mine.plan).toBe('STARTER');
    expect(mine.features.nis2).toMatchObject({ allowed: true, via: 'plan' });
    expect(mine.features.management_body).toMatchObject({ allowed: false, requiredPlan: 'ENTERPRISE' });
    expect(mine.features.esg).toMatchObject({ allowed: false, disabled: true });
  });

  it('opens by licence module, add-on or a grant that has not expired', async () => {
    const future = new Date(Date.now() + 86_400_000);
    const past = new Date(Date.now() - 86_400_000);
    const { service } = build(org('FREE', {
      modules: [{ module: 'nis2' }],
      addons: [{ addonKey: 'multi_entity' }],
      featureFlags: [{ key: 'management_body', expiresAt: future }, { key: 'soc2', expiresAt: past }],
    }));
    const { features } = await service.mine('o1');
    expect(features.nis2.via).toBe('module');
    expect(features.client_hub.via).toBe('addon');
    expect(features.management_body.via).toBe('grant');
    expect(features.soc2.allowed).toBe(false);
  });

  it('keeps a CUSTOM licence open while only logging, and closes it when the rule is applied', async () => {
    const logging = await build(org('CUSTOM'), undefined).service.mine('o1');
    expect(logging.enforcement).toBe('log');
    expect(logging.features.management_body).toMatchObject({ allowed: true, via: 'legacy', wouldBlock: true });
    expect(logging.features.esg.allowed).toBe(false); // switched off stays off

    const applied = await build(org('CUSTOM'), 'writes').service.mine('o1');
    expect(applied.features.management_body).toMatchObject({ allowed: false, wouldBlock: false });
    expect(applied.features.tasks.allowed).toBe(true);
  });

  it('never softens an ordinary plan: a FREE organisation stays closed in log mode', async () => {
    const { features } = await build(org('FREE'), 'log').service.mine('o1');
    expect(features.management_body.allowed).toBe(false);
  });

  it('applies the rule to the API as it is, whatever the mode', async () => {
    const { service } = build(org('CUSTOM'), 'log');
    expect(await service.decide('o1', ['management_body'])).toMatchObject({ allowed: false });
  });

  it('exempts the platform organisation and demonstrations', async () => {
    const platform = build(org('FREE', null, { name: 'Contemporary Constellation' })).service;
    expect((await platform.decide('o1', ['management_body'])).via).toBe('platform');
    const demo = build(org('FREE', null, { isDemoMode: true })).service;
    expect((await demo.decide('o1', ['management_body'])).via).toBe('demo');
  });

  it('reads what an organisation has once, until it is told that it changed', async () => {
    const { service, prisma } = build(org('STARTER'));
    await service.mine('o1');
    await service.mine('o1');
    expect(prisma.organization.findUnique).toHaveBeenCalledTimes(1);
    service.invalidate('o1');
    await service.mine('o1');
    expect(prisma.organization.findUnique).toHaveBeenCalledTimes(2);
  });

  it('counts what it would refuse and logs it once an hour per organisation and feature', async () => {
    const { service } = build(org('FREE'));
    const warn = jest.spyOn((service as any).logger, 'warn').mockImplementation(() => undefined);
    service.record('o1', ['management_body'], 'FREE', 'POST');
    service.record('o1', ['management_body'], 'FREE', 'PUT');
    expect(warn).toHaveBeenCalledTimes(1);
    (service as any).prisma.organization.findMany = jest.fn().mockResolvedValue([{ id: 'o1', name: 'Cliente' }]);
    expect((await service.wouldBlock()).rows).toEqual([expect.objectContaining({ organizationId: 'o1', organization: 'Cliente', feature: 'management_body', count: 2 })]);
  });
});

describe('a received report', () => {
  it('can always be read and handled, without opening the rest of the channel', async () => {
    const { service, prisma } = build(org('FREE'));
    prisma.planFeatureFlag.findMany.mockResolvedValue([{ key: 'whistleblow', requiredPlan: 'ENTERPRISE', isActive: true }]);
    expect((await service.decide('o1', ['whistleblow_reports'])).allowed).toBe(false);
    service.invalidate('o1');
    prisma.whistleblowReport.findFirst.mockResolvedValue({ id: 'r1' });
    expect((await service.decide('o1', ['whistleblow_reports'])).allowed).toBe(true);
    expect((await service.decide('o1', ['whistleblow'])).allowed).toBe(false);
  });
});

describe('a received data subject request', () => {
  it('can always be read and handled, without opening the rest of the GDPR', async () => {
    const { service, prisma } = build(org('STARTER'));
    prisma.planFeatureFlag.findMany.mockResolvedValue([{ key: 'gdpr_basic', requiredPlan: 'PROFESSIONAL', isActive: true }]);
    expect((await service.decide('o1', ['dsar_requests'])).allowed).toBe(false);
    service.invalidate('o1');
    prisma.dataSubjectRequest.findFirst.mockResolvedValue({ id: 'r1' });
    expect((await service.decide('o1', ['dsar_requests'])).allowed).toBe(true);
    expect((await service.decide('o1', ['gdpr_basic'])).allowed).toBe(false);
  });

  it('is also open to whoever has the GDPR, with or without requests', async () => {
    const { service, prisma } = build(org('FREE', { modules: [{ module: 'gdpr' }] }));
    prisma.planFeatureFlag.findMany.mockResolvedValue([{ key: 'gdpr_basic', requiredPlan: 'PROFESSIONAL', isActive: true }]);
    expect((await service.decide('o1', ['dsar_requests'])).via).toBe('module');
  });
});

describe('what the rule keeps for a few seconds', () => {
  it.each([
    ['dsar.received', 'dsar_requests', 'dataSubjectRequest', 'gdpr_basic'],
    ['whistleblow.received', 'whistleblow_reports', 'whistleblowReport', 'whistleblow'],
  ])('is forgotten on %s, so what just arrived opens at once', async (event, feature, table, flag) => {
    const { service, prisma } = build(org('FREE'));
    prisma.planFeatureFlag.findMany.mockResolvedValue([{ key: flag, requiredPlan: 'ENTERPRISE', isActive: true }]);
    prisma.organization.findMany = jest.fn().mockResolvedValue([]);
    await service.onModuleInit();
    try {
      expect((await service.decide('o1', [feature])).allowed).toBe(false);
      prisma[table].findFirst.mockResolvedValue({ id: 'r1' });
      expect((await service.decide('o1', [feature])).allowed).toBe(false); // still the kept answer

      emitDomainEvent('o1', event, {});
      await new Promise((resolve) => setImmediate(resolve));
      expect((await service.decide('o1', [feature])).allowed).toBe(true);
    } finally {
      service.onModuleDestroy();
    }
  });
});

describe('an organisation without a licence record', () => {
  it('is opened by the exceptions held on the organisation itself', async () => {
    const { service, prisma } = build(org('FREE'));
    expect((await service.decide('o1', ['management_body'])).allowed).toBe(false);
    service.invalidate('o1');
    prisma.featureFlag.findMany.mockResolvedValue([{ key: 'management_body', expiresAt: null }]);
    expect((await service.decide('o1', ['management_body'])).allowed).toBe(true);
    expect(prisma.featureFlag.findMany.mock.calls[0][0].where).toEqual({ organizationId: 'o1', licenseId: null, enabled: true });
  });
});

describe('CUSTOM licences from before the rule', () => {
  it('keep every paid feature as an exception, never undo a removed one, and leave newer licences out', async () => {
    const upserts: any[] = [];
    const prisma: any = {
      organization: { findMany: jest.fn(async () => [{ id: 'o1', license: { id: 'l1' } }]) },
      featureFlag: { findMany: jest.fn(async () => []), upsert: jest.fn(async (a: any) => { upserts.push(a); }) },
    };
    const service = new EntitlementsService(prisma, { get: () => undefined } as any);
    await service.keepCustomLicences();

    const query = prisma.organization.findMany.mock.calls[0][0].where;
    expect(query).toMatchObject({ plan: 'CUSTOM' });
    expect(query.createdAt.lt).toEqual(CUSTOM_KEPT_BEFORE);
    const keys = upserts.map(u => u.create.key);
    expect(keys).toEqual(expect.arrayContaining(['management_body', 'ai_assistant', 'policies', 'whistleblow']));
    expect(keys).not.toContain('trust_center'); // sold on its own
    expect(keys).not.toContain('dashboard'); // free: nothing to keep
    expect(upserts.every(u => u.create.enabled && Object.keys(u.update).length === 0)).toBe(true);
  });

  it('say nothing and write nothing when a restart finds the exceptions already there', async () => {
    const rows: any[] = [];
    const prisma: any = {
      organization: { findMany: jest.fn(async () => [{ id: 'o1', license: { id: 'l1' } }, { id: 'o2', license: null }]) },
      featureFlag: {
        findMany: jest.fn(async () => rows),
        findFirst: jest.fn(async () => null),
        create: jest.fn(async (a: any) => { rows.push(a.data); }),
        upsert: jest.fn(async (a: any) => { rows.push(a.create); }),
      },
    };
    const service = new EntitlementsService(prisma, { get: () => undefined } as any);
    const warn = jest.spyOn((service as any).logger, 'warn').mockImplementation(() => undefined);

    await service.keepCustomLicences();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('2 organização(ões)');
    const written = rows.length;

    await service.keepCustomLicences();
    expect(rows).toHaveLength(written);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe('the exceptions the rule created', () => {
  it('are listed by organisation, leaving out the ones given by hand', async () => {
    const prisma: any = {
      featureFlag: { findMany: jest.fn(async () => [
        { key: 'policies', organizationId: 'o1', metadata: { reason: 'already in use before the plan was required' } },
        { key: 'esg', organizationId: 'o1', metadata: { reason: 'CUSTOM licence before the plan rule' } },
        { key: 'nis2', organizationId: 'o2', metadata: null },
      ]) },
      organization: { findMany: jest.fn(async () => [{ id: 'o1', name: 'Cliente', plan: 'FREE' }]) },
    };
    const service = new EntitlementsService(prisma, { get: () => undefined } as any);
    expect(await service.keptExceptions()).toEqual({
      organizations: 1,
      rows: [{ organizationId: 'o1', organization: 'Cliente', plan: 'FREE', features: ['esg', 'policies'] }],
    });
    expect(prisma.organization.findMany.mock.calls[0][0].where.id.in).toEqual(['o1']);
  });
});
