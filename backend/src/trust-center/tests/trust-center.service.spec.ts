import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { TrustCenterService } from '../trust-center.service';
import { TrustCenterController } from '../trust-center.controller';
import { ComplianceMetricsService } from '../../common/services/compliance-metrics.service';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';

const ORG = 'org-1';

// An organisation as the two queries see it: the licence row (status) and the facts of the plan rule.
type Org = { plan?: string; modules?: string[]; grants?: string[]; isDemo?: boolean; isPlatform?: boolean; status?: string; pastDueSince?: Date; noLicence?: boolean };
const BOUGHT: Org = { plan: 'STARTER', modules: ['trustCenter'] };
const NOT_BOUGHT: Org = { plan: 'PROFESSIONAL' };
const ENTERPRISE: Org = { plan: 'ENTERPRISE' };
const DEFAULT_FLAG: Record<string, string> = { trust_center: 'ENTERPRISE' };

const licenceRow = (org: Org | null) => (!org || org.noLicence ? null : { status: org.status ?? 'ACTIVE', pastDueSince: org.pastDueSince ?? null });
const planRule = (org: Org | null, flags: Record<string, string>): any => ({
  flags: jest.fn().mockResolvedValue(flags),
  factsFor: jest.fn().mockResolvedValue({
    plan: org?.plan ?? null, isDemo: !!org?.isDemo, isPlatform: !!org?.isPlatform,
    modules: new Set(org?.modules ?? []), addons: new Set(), grants: new Set(org?.grants ?? []),
  }),
});

function make(org: Org | null = BOUGHT, flags: Record<string, string> = DEFAULT_FLAG) {
  const prisma: any = {
    license: { findUnique: jest.fn().mockResolvedValue(licenceRow(org)) },
    trustCenterSettings: {
      findUnique: jest.fn().mockResolvedValue(null),
      upsert: jest.fn().mockImplementation(async (a: any) => ({ id: 't1', ...a.create })),
    },
  };
  return { service: new TrustCenterService(prisma, {} as any, planRule(org, flags)), prisma };
}

describe('TrustCenterService.updateSettings', () => {
  it('is keyed by the caller organisation and writes only the whitelisted settings', async () => {
    const { service, prisma } = make();
    await service.updateSettings(ORG, {
      isPublic: true, showFrameworks: false, customTitle: ' Título ', contactEmail: 'sec@empresa.pt',
      accentColor: '#112233', logoUrl: 'https://cdn.empresa.pt/logo.png',
      organizationId: 'org-2', id: 'x', createdAt: 'x',
    });
    const call = prisma.trustCenterSettings.upsert.mock.calls[0][0];
    expect(call.where).toEqual({ organizationId: ORG });
    expect(call.create.organizationId).toBe(ORG);
    expect(call.create).toMatchObject({ isPublic: true, showFrameworks: false, customTitle: 'Título', accentColor: '#112233' });
    for (const k of ['id', 'createdAt']) {
      expect(call.create).not.toHaveProperty(k);
      expect(call.update).not.toHaveProperty(k);
    }
    expect(call.update).not.toHaveProperty('organizationId');
  });

  it('validates the values shown on the public page', async () => {
    const { service } = make();
    await expect(service.updateSettings(ORG, { accentColor: 'red;} body{display:none' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.updateSettings(ORG, { logoUrl: 'javascript:alert(1)' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.updateSettings(ORG, { contactEmail: 'not an email' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.updateSettings(ORG, { isPublic: 'yes' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('turns blank optional values into null and a blank colour into the default', async () => {
    const { service, prisma } = make();
    await service.updateSettings(ORG, { customMessage: '', contactEmail: '', accentColor: '' });
    expect(prisma.trustCenterSettings.upsert.mock.calls[0][0].update).toEqual({
      customMessage: null, contactEmail: null, accentColor: '#2563eb',
    });
  });
});

describe('Trust Center add-on in the settings', () => {
  it('tells the screen whether the organisation has it', async () => {
    await expect(make(NOT_BOUGHT).service.getSettings(ORG)).resolves.toMatchObject({ licensed: false, isPublic: false });
    const bought = make();
    bought.prisma.trustCenterSettings.findUnique.mockResolvedValue({ id: 't1', isPublic: true });
    await expect(bought.service.getSettings(ORG)).resolves.toMatchObject({ licensed: true, isPublic: true, id: 't1' });
  });

  it('publishes with an exception given in the backoffice', async () => {
    const { service, prisma } = make({ ...NOT_BOUGHT, grants: ['trust_center'] });
    await expect(service.getSettings(ORG)).resolves.toMatchObject({ licensed: true });
    await service.updateSettings(ORG, { isPublic: true });
    expect(prisma.trustCenterSettings.upsert).toHaveBeenCalledTimes(1);
  });

  it('does not publish without it, but lets the page be prepared and switched off', async () => {
    const { service, prisma } = make(NOT_BOUGHT);
    await expect(service.updateSettings(ORG, { isPublic: true })).rejects.toThrow(new ForbiddenException('Disponível com o add-on Trust Center.'));
    expect(prisma.trustCenterSettings.upsert).not.toHaveBeenCalled();
    await service.updateSettings(ORG, { isPublic: false });
    await service.updateSettings(ORG, { customTitle: 'Título' });
    expect(prisma.trustCenterSettings.upsert).toHaveBeenCalledTimes(2);
  });
});

const SHOWN = {
  isPublic: true, showFrameworks: true, showEvidence: true, showAudits: true,
  showPolicies: true, showVendors: true, showRisks: false,
};

type Controls = Array<{ status: string }>;

function makePublic(opts: { settings?: object; unified?: Controls; soa?: Controls; org?: Org | null; flags?: Record<string, string> } = {}) {
  const who = opts.org === undefined ? BOUGHT : opts.org;
  const lastAudit = { title: 'Auditoria', completedAt: new Date('2026-05-01') };
  const prisma: any = {
    organization: {
      findUnique: jest.fn().mockResolvedValue({
        id: ORG, name: 'Org', slug: 'org', projects: [], trustCenter: { ...SHOWN, ...opts.settings },
      }),
    },
    unifiedControl: { findMany: jest.fn().mockResolvedValue(opts.unified ?? []) },
    soaControl: { findMany: jest.fn().mockResolvedValue(opts.soa ?? []) },
    task: { count: jest.fn().mockResolvedValue(0) },
    evidence: { count: jest.fn().mockResolvedValue(7) },
    audit: { count: jest.fn().mockResolvedValue(2), findFirst: jest.fn().mockResolvedValue(lastAudit) },
    policy: { count: jest.fn().mockResolvedValue(3) },
    vendor: { count: jest.fn().mockResolvedValue(4) },
    risk: {
      findMany: jest.fn().mockResolvedValue([
        { inherentScore: 25, status: 'IDENTIFIED' }, { inherentScore: 20, status: 'ASSESSED' },
        { inherentScore: 12, status: 'MITIGATED' }, { inherentScore: 6, status: 'ACCEPTED' }, { inherentScore: 5, status: 'CLOSED' },
      ]),
    },
    license: { findUnique: jest.fn().mockResolvedValue(licenceRow(who)) },
  };
  return { service: new TrustCenterService(prisma, new ComplianceMetricsService(prisma), planRule(who, opts.flags ?? DEFAULT_FLAG)), prisma };
}

describe('TrustCenterService.getPublicProfile', () => {
  const statuses = (...list: string[]) => list.map((status) => ({ status }));

  it('answers anonymous visitors', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, TrustCenterController.prototype.getPublicProfile)).toBe(true);
    for (const method of ['getSettings', 'updateSettings'] as const) {
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, TrustCenterController.prototype[method])).toBeUndefined();
    }
  });

  it('counts the implemented and verified unified controls, not the evidence', async () => {
    const { service, prisma } = makePublic({
      unified: statuses('IMPLEMENTED', 'VERIFIED', 'IN_PROGRESS', 'NOT_STARTED', 'GAP'),
      soa: statuses('IMPLEMENTED', 'IMPLEMENTED', 'IMPLEMENTED'),
    });
    const { stats } = await service.getPublicProfile('org');
    expect(stats.controlsImplemented).toBe(2);
    expect(prisma.unifiedControl.findMany.mock.calls[0][0].where).toEqual({ organizationId: ORG, applicable: true });
  });

  it('falls back to the SoA, and says nothing when no control is recorded', async () => {
    const soa = await makePublic({ soa: statuses('IMPLEMENTED', 'PARTIALLY_IMPLEMENTED') }).service.getPublicProfile('org');
    expect(soa.stats.controlsImplemented).toBe(1);
    const none = await makePublic().service.getPublicProfile('org');
    expect(none.stats.controlsImplemented).toBeNull();
    const nothingYet = await makePublic({ soa: statuses('NOT_STARTED') }).service.getPublicProfile('org');
    expect(nothingYet.stats.controlsImplemented).toBe(0);
  });

  it('counts completed audits and assessed vendors only', async () => {
    const { service, prisma } = makePublic();
    await service.getPublicProfile('org');
    expect(prisma.audit.count.mock.calls[0][0].where).toEqual({ organizationId: ORG, status: 'COMPLETED' });
    expect(prisma.audit.findFirst.mock.calls[0][0].where.completedAt).toEqual({ not: null });
    expect(prisma.vendor.count.mock.calls[0][0].where).toEqual({ organizationId: ORG, lastAssessedAt: { not: null } });
  });

  it('does not send the sections the organisation hid', async () => {
    const hidden = { showEvidence: false, showAudits: false, showPolicies: false, showVendors: false };
    const { stats } = await makePublic({ settings: hidden }).service.getPublicProfile('org');
    expect(stats).toMatchObject({ evidence: null, audits: null, policies: null, vendors: null, lastAudit: null });
  });

  it('sends risk totals only when the organisation switched that section on', async () => {
    const off = await makePublic().service.getPublicProfile('org');
    expect(off.stats.risks).toBeNull();
    expect(off.stats.riskSummary).toBeNull();
    const { service, prisma } = makePublic({ settings: { showRisks: true } });
    const { stats } = await service.getPublicProfile('org');
    expect(stats.risks).toBe(5);
    expect(stats.riskSummary).toEqual({
      levels: { critical: 2, high: 1, medium: 1, low: 1 },
      status: { open: 2, mitigated: 1, accepted: 1, closed: 1 },
    });
    // nothing that identifies a risk is read
    expect(prisma.risk.findMany).toHaveBeenCalledWith({ where: { organizationId: ORG }, select: { inherentScore: true, status: true } });
  });

  const opens = async (opts: Parameters<typeof makePublic>[0]) =>
    expect(makePublic(opts).service.getPublicProfile('org')).resolves.toHaveProperty('stats');
  const closed = async (opts: Parameters<typeof makePublic>[0]) => {
    const { service, prisma } = makePublic(opts);
    await expect(service.getPublicProfile('org')).rejects.toThrow(new NotFoundException('Trust Center not enabled'));
    expect(prisma.evidence.count).not.toHaveBeenCalled();
  };
  const late = (days: number): Org => ({ ...BOUGHT, status: 'PAST_DUE', pastDueSince: new Date(Date.now() - days * 86_400_000) });

  it('is published with the add-on or the Enterprise plan, and not otherwise', async () => {
    for (const org of [BOUGHT, ENTERPRISE]) await opens({ org });
    // a failed renewal keeps the page for as long as it keeps the access
    await opens({ org: late(20) });
    for (const org of [NOT_BOUGHT, null, late(31)]) await closed({ org });
    const { service, prisma } = makePublic();
    await service.getPublicProfile('org');
    expect(prisma.license.findUnique.mock.calls[0][0]).toEqual({
      where: { organizationId: ORG }, select: { status: true, pastDueSince: true },
    });
  });

  it('honours an exception given in the backoffice, with or without a licence record', async () => {
    await opens({ org: { ...NOT_BOUGHT, grants: ['trust_center'] } });
    await opens({ org: { plan: 'FREE', noLicence: true, grants: ['trust_center'] } });
  });

  it('follows the minimum plan set in the backoffice', async () => {
    await closed({ org: NOT_BOUGHT });
    await opens({ org: NOT_BOUGHT, flags: { trust_center: 'PROFESSIONAL' } });
    await opens({ org: { plan: 'FREE' }, flags: { trust_center: 'FREE' } });
    // without the flag row the add-on stays paid
    await closed({ org: NOT_BOUGHT, flags: {} });
  });

  it('closes for everyone when the feature is switched off', async () => {
    for (const org of [BOUGHT, ENTERPRISE, { ...NOT_BOUGHT, grants: ['trust_center'] }]) await closed({ org, flags: { trust_center: 'DISABLED' } });
  });

  it('asks demo and platform organisations for the add-on like any other', async () => {
    for (const who of [{ isDemo: true }, { isPlatform: true }]) {
      await closed({ org: { ...NOT_BOUGHT, ...who } });
      await opens({ org: { ...BOUGHT, ...who } });
    }
  });

  it('stays closed while the licence grants no access, whatever opens the feature', async () => {
    for (const status of ['SUSPENDED', 'CANCELLED', 'EXPIRED']) {
      await closed({ org: { ...ENTERPRISE, status } });
      await closed({ org: { ...BOUGHT, status } });
      await closed({ org: { ...NOT_BOUGHT, status, grants: ['trust_center'] } });
      await closed({ org: { ...NOT_BOUGHT, status }, flags: { trust_center: 'FREE' } });
    }
  });

  it('gives the same answer for an unknown organisation and a switched-off Trust Center', async () => {
    const off = makePublic({ settings: { isPublic: false } });
    const unknown = makePublic();
    unknown.prisma.organization.findUnique.mockResolvedValue(null);
    for (const { service } of [off, unknown]) {
      await expect(service.getPublicProfile('org')).rejects.toThrow(new NotFoundException('Trust Center not enabled'));
    }
  });
});
