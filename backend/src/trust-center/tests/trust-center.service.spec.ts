import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { TrustCenterService } from '../trust-center.service';
import { TrustCenterController } from '../trust-center.controller';
import { ComplianceMetricsService } from '../../common/services/compliance-metrics.service';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';

const ORG = 'org-1';

// What the licence query returns: the plan and the enabled 'trustCenter' module rows.
const BOUGHT = { plan: 'STARTER', modules: [{ id: 'm1' }] };
const NOT_BOUGHT = { plan: 'PROFESSIONAL', modules: [] };
const ENTERPRISE = { plan: 'ENTERPRISE', modules: [] };

function make(license: object | null = BOUGHT) {
  const prisma: any = {
    license: { findUnique: jest.fn().mockResolvedValue(license) },
    trustCenterSettings: {
      findUnique: jest.fn().mockResolvedValue(null),
      upsert: jest.fn().mockImplementation(async (a: any) => ({ id: 't1', ...a.create })),
    },
  };
  return { service: new TrustCenterService(prisma, {} as any), prisma };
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

function makePublic(opts: { settings?: object; unified?: Controls; soa?: Controls; license?: object | null } = {}) {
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
    license: { findUnique: jest.fn().mockResolvedValue(opts.license === undefined ? BOUGHT : opts.license) },
  };
  return { service: new TrustCenterService(prisma, new ComplianceMetricsService(prisma)), prisma };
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

  it('is published with the add-on or the Enterprise plan, and not otherwise', async () => {
    for (const license of [BOUGHT, ENTERPRISE]) {
      await expect(makePublic({ license }).service.getPublicProfile('org')).resolves.toHaveProperty('stats');
    }
    const late = (days: number) => ({ ...BOUGHT, status: 'PAST_DUE', pastDueSince: new Date(Date.now() - days * 86_400_000) });
    // a failed renewal keeps the page for as long as it keeps the access
    await expect(makePublic({ license: late(20) }).service.getPublicProfile('org')).resolves.toHaveProperty('stats');
    const stopped = ['SUSPENDED', 'CANCELLED', 'EXPIRED'].map((status) => ({ ...ENTERPRISE, status }));
    for (const license of [NOT_BOUGHT, null, late(31), ...stopped, { ...BOUGHT, status: 'CANCELLED' }]) {
      const { service, prisma } = makePublic({ license });
      await expect(service.getPublicProfile('org')).rejects.toThrow(new NotFoundException('Trust Center not enabled'));
      expect(prisma.evidence.count).not.toHaveBeenCalled();
    }
    const { service, prisma } = makePublic();
    await service.getPublicProfile('org');
    expect(prisma.license.findUnique.mock.calls[0][0]).toEqual({
      where: { organizationId: ORG },
      select: { plan: true, status: true, pastDueSince: true, modules: { where: { module: 'trustCenter', enabled: true }, select: { id: true } } },
    });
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
