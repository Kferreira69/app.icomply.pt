import { BadRequestException } from '@nestjs/common';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { RegulatoryMonitorService } from '../regulatory-feed/regulatory-monitor.service';
import { AdvancedReportingService } from '../reports/advanced/advanced.service';
import { IdentityVerificationService } from '../identity-verification/identity-verification.service';
import { LicensingService } from './licensing.service';
import { EntitlementsService } from './entitlements.service';
import { addonsForCustomer, licenceForCustomer } from './client-view';
import { buildInvoiceLines } from './billing-lines';
import { addonEndDate, addonExpired, addonInForce, inForceWhere } from './addon-validity';
import { ADDON_CATALOGUE } from './licensing.service';

const past = new Date(Date.now() - 1000);
const future = new Date(Date.now() + 86_400_000);

describe('add-on validity', () => {
  it.each([
    ['no record', null, false],
    ['on, no end date', { enabled: true, expiresAt: null }, true],
    ['on, end date ahead', { enabled: true, expiresAt: future }, true],
    ['on, end date passed', { enabled: true, expiresAt: past }, false],
    ['on, end date passed, as text', { enabled: true, expiresAt: past.toISOString() }, false],
    ['off, end date ahead', { enabled: false, expiresAt: future }, false],
  ])('%s', (_name, addon, expected) => {
    expect(addonInForce(addon as any)).toBe(expected);
  });

  it('ends at the very instant of the end date', () => {
    const at = new Date('2026-12-31T23:59:59.999Z');
    expect(addonExpired({ expiresAt: at }, at)).toBe(true);
    expect(addonExpired({ expiresAt: at }, new Date(at.getTime() - 1))).toBe(false);
  });
});

describe('the end date chosen in the backoffice', () => {
  const now = new Date('2026-01-10T12:00:00Z');
  it('lasts until the day is over in Portugal, in winter', () => {
    expect(addonEndDate('2026-12-31', now)?.toISOString()).toBe('2026-12-31T23:59:59.999Z');
  });
  it('lasts until the day is over in Portugal, in summer', () => {
    expect(addonEndDate('2026-07-31', now)?.toISOString()).toBe('2026-07-31T22:59:59.999Z');
  });
  it('accepts today', () => {
    expect(addonEndDate('2026-01-10', now)?.toISOString()).toBe('2026-01-10T23:59:59.999Z');
  });
  it('can be removed', () => {
    expect(addonEndDate(null, now)).toBeNull();
    expect(addonEndDate('', now)).toBeNull();
  });
  it.each(['2026-01-09', '2026-02-30', 'amanhã', 42])('refuses %p', (value) => {
    expect(() => addonEndDate(value, now)).toThrow(BadRequestException);
  });
});

describe('what the server answers', () => {
  const service = (stored: any) => {
    const upsert = jest.fn().mockResolvedValue({});
    const svc: any = Object.create(LicensingService.prototype);
    svc.prisma = {
      license: { findUnique: jest.fn().mockResolvedValue({ id: 'lic' }) },
      addonCatalogueItem: { findUnique: jest.fn().mockResolvedValue(null) },
      licenseAddon: { findUnique: jest.fn().mockResolvedValue(stored), upsert },
      subscriptionEvent: { create: jest.fn() },
    };
    return { svc, upsert };
  };

  it('an expired add-on is not active', async () => {
    await expect(service({ enabled: true, expiresAt: past }).svc.hasActiveAddon('o', 'fria_engine')).resolves.toBe(false);
  });
  it('an add-on still inside its dates is active', async () => {
    await expect(service({ enabled: true, expiresAt: future }).svc.hasActiveAddon('o', 'fria_engine')).resolves.toBe(true);
  });

  it('switching on again after it expired takes a new date or an explicit none', async () => {
    const a = service({ enabled: false, expiresAt: past });
    await expect(a.svc.toggleAddon('o', 'fria_engine', true)).rejects.toThrow('Este add-on expirou');
    await expect(a.svc.toggleAddon('o', 'fria_engine', true, undefined, { price: 30 })).rejects.toThrow('Este add-on expirou');
    expect(a.upsert).not.toHaveBeenCalled();
    await a.svc.toggleAddon('o', 'fria_engine', true, undefined, { expiresAt: null });
    expect(a.upsert.mock.calls[0][0].update).toEqual({ enabled: true, expiresAt: null });
  });
  it('saving the price of an expired add-on does not revive it', async () => {
    const { svc, upsert } = service({ enabled: true, expiresAt: past });
    await svc.toggleAddon('o', 'fria_engine', true, undefined, { price: 30 });
    expect(upsert.mock.calls[0][0].update).toEqual({ enabled: true, price: 30 });
  });
  it('switching on again keeps an end date that is still ahead', async () => {
    const { svc, upsert } = service({ enabled: false, expiresAt: future });
    await svc.toggleAddon('o', 'fria_engine', true);
    expect(upsert.mock.calls[0][0].update).toEqual({ enabled: true });
  });
  it('switching off leaves the date alone', async () => {
    const { svc, upsert } = service({ enabled: true, expiresAt: future });
    await svc.toggleAddon('o', 'fria_engine', false);
    expect(upsert.mock.calls[0][0].update).toEqual({ enabled: false });
  });
  it('an end date can be set and removed', async () => {
    const a = service({ enabled: true, expiresAt: null });
    await a.svc.toggleAddon('o', 'fria_engine', true, undefined, { expiresAt: '2999-12-31' });
    expect(a.upsert.mock.calls[0][0].update.expiresAt.toISOString()).toBe('2999-12-31T23:59:59.999Z');
    const b = service({ enabled: true, expiresAt: future });
    await b.svc.toggleAddon('o', 'fria_engine', true, undefined, { expiresAt: null });
    expect(b.upsert.mock.calls[0][0].update.expiresAt).toBeNull();
  });
  it('a date in the past is refused and nothing is written', async () => {
    const { svc, upsert } = service({ enabled: true, expiresAt: null });
    await expect(svc.toggleAddon('o', 'fria_engine', true, undefined, { expiresAt: '2020-01-01' })).rejects.toThrow(BadRequestException);
    expect(upsert).not.toHaveBeenCalled();
  });
});

describe('the other places that decide by add-on', () => {
  it('plan access only counts add-ons in force', async () => {
    const findUnique = jest.fn().mockResolvedValue(null);
    const none = { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue(null) };
    const svc: any = Object.create(EntitlementsService.prototype);
    svc.facts = new Map();
    svc.prisma = { featureFlag: none, whistleblowReport: none, dataSubjectRequest: none, organization: { findUnique } };
    await svc.factsFor('o');
    const where = findUnique.mock.calls[0][0].select.license.select.addons.where;
    expect(where.enabled).toBe(true);
    expect(where.OR).toEqual([{ expiresAt: null }, { expiresAt: { gt: expect.any(Date) } }]);
  });

  it('the filter and the function are the same rule', () => {
    const now = new Date();
    expect(inForceWhere(now)).toEqual({ enabled: true, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] });
  });

  it('the customer is told an expired add-on is off', () => {
    const rows = [
      { addonKey: 'a', enabled: true, expiresAt: past },
      { addonKey: 'b', enabled: true, expiresAt: future },
      { addonKey: 'c', enabled: true, expiresAt: null },
    ];
    for (const role of ['USER', 'ADMIN', 'SUPER_ADMIN']) {
      expect(addonsForCustomer(rows, role).map((a: any) => a.enabled)).toEqual([false, true, true]);

      expect(addonsForCustomer(rows, role).map((a: any) => !!a.expired)).toEqual([true, false, false]);
      expect(licenceForCustomer({ addons: rows }, role).addons.map((a: any) => a.enabled)).toEqual([false, true, true]);
    }
    expect(rows[0].enabled).toBe(true);
  });

  it('an expired add-on is not invoiced', () => {
    const list: any = { plans: {}, modules: [], addons: ADDON_CATALOGUE };
    const addons = [{ addonKey: 'api_access', enabled: true, price: 79, expiresAt: past }, { addonKey: 'fria_engine', enabled: true, price: 39, expiresAt: future }];
    const { lines } = buildInvoiceLines({ plan: 'CUSTOM', billingCycle: 'MONTHLY', modules: [], addons } as any, list);
    expect(lines).toHaveLength(1);
    expect(lines[0].name).toContain('FRIA Engine');
  });
});

it('switching on an add-on that is past its end date asks for a new one', async () => {
  const upsert = jest.fn();
  const svc: any = Object.create(LicensingService.prototype);
  svc.prisma = {
    license: { findUnique: jest.fn().mockResolvedValue({ id: 'lic' }) },
    licenseAddon: { findUnique: jest.fn().mockResolvedValue({ enabled: true, expiresAt: past }), upsert },
  };
  await expect(svc.toggleAddon('o', 'fria_engine', true)).rejects.toThrow('Este add-on expirou');
  expect(upsert).not.toHaveBeenCalled();
});

describe('each place that asks, with no date, a date ahead and a date passed', () => {
  const states: [string, Date | null, boolean][] = [['no date', null, true], ['date ahead', future, true], ['date passed', past, false]];
  const matches = (where: any, expiresAt: Date | null) =>
    where.enabled === true && where.OR.some((c: any) => (c.expiresAt === null ? expiresAt === null : !!expiresAt && expiresAt > c.expiresAt.gt));

  describe.each(states)('%s', (_name, expiresAt, open) => {
    it('the gate used by services, reminders, API keys, webhooks and public links', async () => {
      const svc: any = Object.create(LicensingService.prototype);
      svc.prisma = {
        license: { findUnique: jest.fn().mockResolvedValue({ id: 'lic' }) },
        licenseAddon: { findUnique: jest.fn().mockResolvedValue({ enabled: true, expiresAt }) },
      };
      await expect(svc.hasActiveAddon('o', 'any')).resolves.toBe(open);
    });

    it('plan access', async () => {
      const findUnique = jest.fn().mockResolvedValue(null);
      const none = { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue(null) };
      const svc: any = Object.create(EntitlementsService.prototype);
      svc.facts = new Map();
      svc.prisma = { featureFlag: none, whistleblowReport: none, dataSubjectRequest: none, organization: { findUnique } };
      await svc.factsFor('o');
      expect(matches(findUnique.mock.calls[0][0].select.license.select.addons.where, expiresAt)).toBe(open);
    });

    it('regulatory collection', async () => {
      const count = jest.fn().mockResolvedValue(0);
      const svc: any = Object.create(RegulatoryMonitorService.prototype);
      Object.defineProperty(svc, 'db', { value: { licenseAddon: { count } } });
      await svc.anyoneSubscribed();
      expect(matches(count.mock.calls[0][0].where, expiresAt)).toBe(open);
    });

    it('daily indicators of advanced reporting', async () => {
      const findMany = jest.fn().mockResolvedValue([]);
      const svc: any = Object.create(AdvancedReportingService.prototype);
      svc.prisma = { licenseAddon: { findMany } };
      await svc.recordDay();
      expect(matches(findMany.mock.calls[0][0].where, expiresAt)).toBe(open);
    });
  });
});

describe('the monthly fee of identity verification', () => {
  const report = (expiresAt: Date | null) => {
    const svc: any = Object.create(IdentityVerificationService.prototype);
    svc.prisma = {
      identityVerification: { findMany: jest.fn().mockResolvedValue([]) },
      licenseAddon: { findMany: jest.fn().mockResolvedValue([{ enabled: true, expiresAt, license: { organization: { id: 'o', name: 'Org' } } }]) },
    };
    svc.commercialFrom = () => ({ history: [{ monthlyFee: 15, includedAmount: 15, from: '2020-01-01T00:00:00.000Z', acceptedAt: '2020-01-01T00:00:00.000Z' }] });
    svc.isAccepted = () => false;
    svc.registry = { list: () => [] };
    return svc.usageReport('2026-06');
  };
  it.each([
    ['no date', null, 1],
    ['ended before the month', new Date('2026-05-20T00:00:00Z'), 0],
    ['ends during the month', new Date('2026-06-15T00:00:00Z'), 1],
    ['ends after the month', new Date('2026-09-01T00:00:00Z'), 1],
  ])('%s', async (_name, expiresAt, lines) => {
    expect((await report(expiresAt)).billing).toHaveLength(lines);
  });
});

describe('what is remembered and what is shown', () => {
  it('a remembered plan answer ends with the add-on', async () => {
    const soon = new Date(Date.now() + 5_000);
    const none = { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue(null) };
    const svc: any = Object.create(EntitlementsService.prototype);
    svc.facts = new Map();
    svc.prisma = {
      featureFlag: none, whistleblowReport: none, dataSubjectRequest: none,
      organization: { findUnique: jest.fn().mockResolvedValue({ license: { addons: [{ addonKey: 'ai_copilot', expiresAt: soon }] } }) },
    };
    await svc.factsFor('o');
    expect(svc.facts.get('o').until).toBe(soon.getTime());
  });

  it('the customer is told which add-ons ended', () => {
    expect(addonsForCustomer([{ addonKey: 'a', enabled: true, expiresAt: past }], 'USER')).toEqual([{ addonKey: 'a', enabled: false, expiresAt: past, expired: true }]);
    expect(addonsForCustomer([{ addonKey: 'b', enabled: false, expiresAt: past }], 'USER')).toEqual([{ addonKey: 'b', enabled: false, expiresAt: past }]);
    expect(addonsForCustomer([{ addonKey: 'a', enabled: true, expiresAt: past, price: 9 }], 'ADMIN')).toEqual([{ addonKey: 'a', enabled: false, expiresAt: past, price: 9, expired: true }]);
  });
});

describe('add-ons sent with the licence', () => {
  const service = (rows: any[]) => {
    const svc: any = Object.create(LicensingService.prototype);
    svc.prisma = {
      license: { findUnique: jest.fn().mockResolvedValue({ id: 'lic' }) },
      licenseAddon: { findMany: jest.fn().mockResolvedValue(rows) },
    };
    return svc;
  };
  it('switching on one that is past its date is refused before anything is written', async () => {
    const svc = service([{ addonKey: 'fria_engine', enabled: false, expiresAt: past }]);
    svc.prisma.license.upsert = jest.fn();
    svc.saveBillingData = jest.fn();
    await expect(svc.upsert('o', { billing: {}, addons: [{ addonKey: 'fria_engine' }] })).rejects.toThrow('Este add-on expirou');
    expect(svc.prisma.license.upsert).not.toHaveBeenCalled();
    expect(svc.saveBillingData).not.toHaveBeenCalled();
  });
  it.each([
    ['with no end date', { expiresAt: null }, null],
    ['with a new date', { expiresAt: '2999-12-31' }, new Date('2999-12-31T23:59:59.999Z')],
  ])('it can be switched on %s', async (_name, extra, expected) => {
    const svc = service([{ addonKey: 'fria_engine', enabled: false, expiresAt: past }]);
    const dates = await svc.addonDatesFor('o', [{ addonKey: 'fria_engine', ...extra }]);
    expect(dates.get('fria_engine')).toEqual({ expiresAt: expected });
  });
  it.each([
    ['already on and past its date', { enabled: true, expiresAt: past }, {}],
    ['off and staying off', { enabled: false, expiresAt: past }, { enabled: false }],
    ['off, with a date ahead', { enabled: false, expiresAt: future }, {}],
    ['off, with no date', { enabled: false, expiresAt: null }, {}],
  ])('%s: the date is left alone', async (_name, row, sent) => {
    const svc = service([{ addonKey: 'fria_engine', ...row }]);
    await expect(svc.addonDatesFor('o', [{ addonKey: 'fria_engine', ...sent }])).resolves.toEqual(new Map());
  });
});

describe('new code uses the shared rule', () => {
  const root = join(__dirname, '..');
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? (e.name === 'generated' || e.name === 'tests' ? [] : files(join(dir, e.name)))
    : e.name.endsWith('.ts') && !e.name.endsWith('.spec.ts') ? [join(dir, e.name)] : []);

  /**
   * Every place that reads add-on rows, and why it is right. A new read makes this test fail: decide whether it
   * grants anything (then use inForceWhere() or addonInForce()) and add it here with the reason.
   */
  const reviewed: Record<string, string[]> = {
    'ai-billing/ai-wallet.service.ts': ['addons: {'], // who gets the courtesy balance, with inForceWhere()
    'identity-verification/identity-verification.service.ts': [
      'licenseAddon.findUnique', // provider choice and agreed terms (metadata); access is asked with hasActiveAddon
      'licenseAddon.findMany',   // provider routing for every organisation (metadata only)
      'licenseAddon.findMany',   // invoicing report: history stays, the monthly fee checks addonExpired
    ],
    'licensing/entitlements.service.ts': ['addons: {'], // plan access, with inForceWhere()
    'licensing/licensing.service.ts': [
      'addons: true',            // backoffice list of clients: shows the rows; MRR goes through buildInvoiceLines
      'licenseAddon.findMany',   // addonDatesFor: looks for rows past their date
      'addons: true',            // invoicing: buildInvoiceLines applies addonInForce
      'addons: true',            // the licence as stored (backoffice); customer views go through client-view
      'licenseAddon.findMany',   // listAddons: rows as stored; customer views go through client-view
      'licenseAddon.findUnique', // hasActiveAddon, with addonInForce
      'licenseAddon.findUnique', // toggleAddon, with addonExpired
      'addons: true',            // MRR, through buildInvoiceLines
    ],
    'licensing/stripe/addon-subscription.service.ts': ['addons: {', 'addons: true'], // looks for rows with a date, to take their line out of the subscription
    'licensing/stripe/subscription-changes.service.ts': ['addons: true'], // what is charged goes through buildInvoiceLines
    'licensing/stripe/stripe-payments.service.ts': ['addons: true'], // checkout lines, through buildInvoiceLines
    'regulatory-feed/regulatory-monitor.service.ts': ['licenseAddon.count'], // with inForceWhere()
    'reports/advanced/advanced.service.ts': ['licenseAddon.findMany'],       // with inForceWhere()
  };

  it('every read of add-on rows has been reviewed for the end date', () => {
    const found: Record<string, string[]> = {};
    for (const path of files(root)) {
      const reads = readFileSync(path, 'utf8').match(/licenseAddon\s*\.\s*(findMany|findFirst|findUnique|findUniqueOrThrow|findFirstOrThrow|count|groupBy|aggregate)|addons\s*:\s*(true|\{)/g);
      if (reads) found[path.slice(root.length + 1).split('\\').join('/')] = reads.map((r) => r.replace(/\s+/g, ' ').replace(' .', '.').replace('. ', '.')).sort();
    }
    const expected = Object.fromEntries(Object.entries(reviewed).map(([file, reads]) => [file, [...reads].sort()]));
    expect(found).toEqual(expected);
  });

  it('no query on add-on rows filters by enabled alone', () => {
    const found = files(root).filter((path) => {
      const code = readFileSync(path, 'utf8');
      return /licenseAddon\s*\.\s*(findMany|findFirst|findUnique|count|groupBy|aggregate)\s*\(\s*\{[^;]{0,400}?enabled\s*:\s*true/.test(code)
        || /addons\s*:\s*\{\s*where\s*:\s*\{\s*enabled/.test(code);
    });
    expect(found).toEqual([]);
  });
});
