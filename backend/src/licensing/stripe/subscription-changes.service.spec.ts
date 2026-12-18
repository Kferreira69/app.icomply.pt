import { alignedBilling, dayOf, nextFirst, partLines, partText, partUntil, rangeText, startOf } from './billing-period';
import { LicensingService } from '../licensing.service';
import { SubscriptionChangesService } from './subscription-changes.service';
import { StripePaymentsService } from './stripe-payments.service';

const StripeSdk = require('stripe');

const TEST: Record<string, string> = { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_test' };
const LIVE: Record<string, string> = { STRIPE_SECRET_KEY: 'sk_live_x', STRIPE_WEBHOOK_SECRET: 'whsec_test', STRIPE_ALLOW_LIVE: '1' };
const get = (env: Record<string, string>) => (k: string) => env[k];

describe('where this way of billing is on', () => {
  it.each([
    ['no Stripe key', {}, false],
    ['a test key', TEST, true],
    ['a live key', LIVE, false],
    ['a live key, switched on by name', { ...LIVE, STRIPE_ALIGNED_BILLING: '1' }, true],
  ])('%s → %s', (_name, env, on) => {
    expect(alignedBilling(get(env as Record<string, string>))).toBe(on);
  });
});

describe('days until the renewal', () => {
  it('bought on 10 January: 22 of 31 days, renews on 1 February', () => {
    expect(partUntil('2027-01-10', '2027-02-01', 'MONTHLY')).toEqual({ from: '2027-01-10', to: '2027-01-31', renewsOn: '2027-02-01', days: 22, of: 31 });
  });
  it.each([
    ['the 1st is a whole month', '2027-01-01', '2027-02-01', 31, 31],
    ['the last day is one day', '2027-01-31', '2027-02-01', 1, 31],
    ['February', '2027-02-15', '2027-03-01', 14, 28],
    ['February of a leap year', '2028-02-15', '2028-03-01', 15, 29],
    ['the month the clocks change', '2027-03-20', '2027-04-01', 12, 31],
    ['December into January', '2027-12-16', '2028-01-01', 16, 31],
  ])('%s', (_name, from, renews, days, of) => {
    expect(partUntil(from, renews, 'MONTHLY')).toMatchObject({ days, of });
  });
  it('a yearly subscription counts the days of the year', () => {
    expect(partUntil('2027-09-01', '2028-03-10', 'ANNUAL')).toMatchObject({ days: 191, of: 366, to: '2028-03-09' });
  });
  it('the next 1st', () => {
    expect(nextFirst('2027-01-10')).toBe('2027-02-01');
    expect(nextFirst('2027-12-31')).toBe('2028-01-01');
  });
  it('days are days in Lisbon, winter and summer', () => {
    expect(startOf('2027-02-01').toISOString()).toBe('2027-02-01T00:00:00.000Z');
    expect(startOf('2027-07-01').toISOString()).toBe('2027-06-30T23:00:00.000Z');
    expect(dayOf(new Date('2027-06-30T23:30:00Z'))).toBe('2027-07-01');
    expect(dayOf(new Date('2027-01-31T23:30:00Z'))).toBe('2027-01-31');
  });
});

describe('what the invoice says', () => {
  it.each([
    ['2027-01-10', '2027-01-31', 'de 10 a 31 de janeiro de 2027'],
    ['2027-01-20', '2027-02-19', 'de 20 de janeiro a 19 de fevereiro de 2027'],
    ['2027-12-20', '2028-01-19', 'de 20 de dezembro de 2027 a 19 de janeiro de 2028'],
    ['2027-01-31', '2027-01-31', 'dia 31 de janeiro de 2027'],
  ])('%s to %s', (from, to, text) => {
    expect(rangeText(from, to)).toBe(text);
  });
  it('39 € bought on the 10th is 27,68 €, with the days on the line', () => {
    const part = partUntil('2027-01-10', '2027-02-01', 'MONTHLY');
    expect(partLines([{ reference: 'ICY-ADDON-FRIA-M', name: 'iComply: FRIA Engine (mensal)', qty: 1, unitPrice: 39 }], part)).toEqual([
      { reference: 'ICY-ADDON-FRIA-M', name: 'iComply: FRIA Engine (mensal), de 10 a 31 de janeiro de 2027 (22 de 31 dias)', qty: 1, unitPrice: 27.68 },
    ]);
  });
  it('a whole period does not count days', () => {
    expect(partText(partUntil('2027-01-01', '2027-02-01', 'MONTHLY'))).toBe('de 1 a 31 de janeiro de 2027');
  });
});

// ── against a simulated Stripe ─────────────────────────────────

const list: any = {
  plans: { STARTER: { label: 'Starter', monthlyPrice: 100, annualPrice: 1000, modules: [] } },
  modules: [{ key: 'dora', label: 'DORA', monthlyPrice: 59, annualPrice: 590 }],
  addons: [{ key: 'fria_engine', label: 'FRIA Engine', monthlyPrice: 39, annualPrice: 390 }],
};
const item = (id: string, name: string) => ({
  id, quantity: 1, current_period_end: startOf('2027-02-01').getTime() / 1000,
  price: { id: `price_${id}`, product: { name } },
});
const PLAN = 'iComply: Plano Starter (mensal), IVA 23 % incluído';
const FRIA = 'iComply: FRIA Engine (mensal), IVA 23 % incluído';
const DORA = 'iComply: Módulo DORA (mensal), IVA 23 % incluído';

function setup(opts: { today?: string; items?: any[]; addons?: any[]; modules?: any[]; events?: any[]; env?: Record<string, string>; licence?: any } = {}) {
  const events: any[] = opts.events ?? [];
  let items: any[] = opts.items ?? [item('si_plan', PLAN)];
  const licence: any = {
    id: 'lic1', organizationId: 'org1', plan: 'STARTER', billingCycle: 'MONTHLY', collectionMethod: 'STRIPE',
    stripeSubscriptionId: 'sub_1', nextBillingDate: startOf('2027-02-01'),
    modules: opts.modules ?? [],
    addons: opts.addons ?? [{ addonKey: 'fria_engine', enabled: true, price: 39, expiresAt: null }],
    ...opts.licence,
  };
  const prisma: any = {
    organization: { findUnique: jest.fn(async () => ({ id: 'org1', country: 'PT', license: licence })) },
    license: { findUnique: jest.fn(async () => licence) },
    licenseModule: {
      update: jest.fn(async ({ where, data }) => Object.assign(licence.modules.find((m: any) => m.module === where.licenseId_module.module), data)),
    },
    licenseAddon: {
      update: jest.fn(async ({ where, data }) => Object.assign(licence.addons.find((a: any) => a.addonKey === where.licenseId_addonKey.addonKey), data)),
    },
    subscriptionEvent: {
      create: jest.fn(async ({ data }) => { const e = { id: `ev${events.length + 1}`, ...data }; events.push(e); return e; }),
      count: jest.fn(async ({ where }) => events.filter((e) => e.type === where.type).length),
      findFirst: jest.fn(async ({ where }) => [...events].reverse().find((e) => where.type.in.includes(e.type) && e.metadata.addonKey === where.metadata.equals) ?? null),
      findMany: jest.fn(async ({ where, distinct }) => distinct
        ? (events.some((e) => e.type === where.type) ? [{ licenseId: 'lic1' }] : [])
        : events.filter((e) => where.type.in.includes(e.type))),
    },
  };
  const stripe = {
    subscriptions: {
      retrieve: jest.fn(async () => ({ id: 'sub_1', status: 'active', customer: 'cus_1', default_payment_method: 'pm_1', items: { data: items } })),
      update: jest.fn(async () => ({})),
    },
    subscriptionItems: {
      create: jest.fn(async () => ({ id: 'si_new' })),
      del: jest.fn(async (id: string) => { items = items.filter((i) => i.id !== id); return {}; }),
    },
    products: { create: jest.fn(async () => ({ id: 'prod_1' })) },
    invoices: {
      create: jest.fn(async () => ({ id: 'in_1' })),
      finalizeInvoice: jest.fn(async () => ({})),
      pay: jest.fn(async () => ({ status: 'paid' })),
      voidInvoice: jest.fn(async () => ({})),
    },
    invoiceItems: { create: jest.fn(async () => ({})) },
  };
  const env = opts.env ?? TEST;
  const entitlements: any = { invalidate: jest.fn() };
  const service = new SubscriptionChangesService(
    prisma, { get: get(env) } as any, { priceList: async () => list } as any, entitlements,
  );
  jest.spyOn(service as any, 'client').mockReturnValue(stripe);
  const today = jest.spyOn(service as any, 'today').mockReturnValue(opts.today ?? '2027-01-10');
  return { service, prisma, stripe, events, licence, entitlements, today };
}

beforeAll(() => { jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] }).setSystemTime(new Date('2027-01-10T12:00:00Z')); });
afterAll(() => { jest.useRealTimers(); });

describe('buying in the middle of the month', () => {
  it('shows the days left and the amount, with VAT', async () => {
    const t = setup();
    await expect(t.service.preview('org1')).resolves.toMatchObject({
      from: '2027-01-10', to: '2027-01-31', renewsOn: '2027-02-01', days: 22, of: 31, total: 34.05,
      lines: [{ unitPrice: 27.68 }],
    });
    expect(t.stripe.invoices.create).not.toHaveBeenCalled();
  });

  it('charges those days and adds the add-on to the subscription at the whole price, without proration', async () => {
    const t = setup();
    await expect(t.service.charge('org1', 34.05, 'admin')).resolves.toEqual({ charged: 34.05, renewsOn: '2027-02-01', stripeInvoiceId: 'in_1' });
    expect(t.stripe.invoiceItems.create).toHaveBeenCalledWith(
      expect.objectContaining({ invoice: 'in_1', amount: 3405, description: 'iComply: FRIA Engine (mensal), de 10 a 31 de janeiro de 2027 (22 de 31 dias), IVA 23 % incluído' }),
      expect.anything(),
    );
    expect(t.stripe.invoices.pay).toHaveBeenCalledWith('in_1', { payment_method: 'pm_1' });
    expect(t.stripe.subscriptionItems.create).toHaveBeenCalledWith(
      expect.objectContaining({ subscription: 'sub_1', proration_behavior: 'none', price_data: expect.objectContaining({ unit_amount: 4797, recurring: { interval: 'month' } }) }),
      expect.anything(),
    );
    expect(t.events).toEqual([expect.objectContaining({ type: 'STRIPE_PART_INVOICE', metadata: expect.objectContaining({ stripeInvoiceId: 'in_1', from: '2027-01-10', to: '2027-01-31' }) })]);
  });

  it('a module bought on its own goes the same way', async () => {
    const t = setup({ addons: [], modules: [{ module: 'dora', enabled: true, monthlyPrice: 59, annualPrice: 590 }] });
    await expect(t.service.preview('org1')).resolves.toMatchObject({ lines: [{ reference: 'ICY-MOD-DORA-M', unitPrice: 41.87 }] });
  });

  it('writes the lines down before the money moves', async () => {
    const t = setup();
    t.stripe.invoices.pay.mockImplementation(async () => { expect(t.events).toHaveLength(1); return { status: 'paid' }; });
    await t.service.charge('org1', 34.05);
  });

  it('a card that is refused changes nothing', async () => {
    const t = setup();
    t.stripe.invoices.pay.mockRejectedValue(new Error('card_declined'));
    await expect(t.service.charge('org1', 34.05)).rejects.toThrow('Nada foi alterado');
    expect(t.stripe.invoices.voidInvoice).toHaveBeenCalledWith('in_1');
    expect(t.stripe.subscriptionItems.create).not.toHaveBeenCalled();
  });

  it('charged but not added says so, and says not to repeat', async () => {
    const t = setup();
    t.stripe.subscriptionItems.create.mockRejectedValue(new Error('timeout'));
    await expect(t.service.charge('org1', 34.05)).rejects.toThrow('Não repita');
  });

  it('charges nothing if the amount is not the one that was confirmed on screen', async () => {
    const t = setup();
    await expect(t.service.charge('org1', 40)).rejects.toThrow('O valor mudou');
    expect(t.stripe.invoices.create).not.toHaveBeenCalled();
  });

  it('what the subscription already charges is not charged again', async () => {
    const t = setup({ items: [item('si_plan', PLAN), item('si_fria', FRIA)] });
    await expect(t.service.charge('org1', 0)).rejects.toThrow('Não há nada por cobrar');
  });

  it('an add-on that ends before the renewal is not put in the subscription', async () => {
    const t = setup({ addons: [{ addonKey: 'fria_engine', enabled: true, price: 39, expiresAt: startOf('2027-01-25') }] });
    await expect(t.service.preview('org1')).resolves.toMatchObject({ lines: [], total: 0 });
  });

  it('the plan is never charged from here', async () => {
    const t = setup({ addons: [], items: [item('si_other', 'outra coisa')] });
    await expect(t.service.preview('org1')).resolves.toMatchObject({ lines: [] });
  });

  it('a subscription that renews on another day keeps its day', async () => {
    const t = setup();
    t.stripe.subscriptions.retrieve.mockResolvedValue({
      id: 'sub_1', status: 'active', customer: 'cus_1', default_payment_method: 'pm_1',
      items: { data: [{ ...item('si_plan', PLAN), current_period_end: startOf('2027-01-20').getTime() / 1000 }] },
    } as any);
    await expect(t.service.preview('org1')).resolves.toMatchObject({ renewsOn: '2027-01-20', to: '2027-01-19', days: 10, of: 31 });
  });

  it('with a live key that was not switched on, nothing is called', async () => {
    const t = setup({ env: LIVE });
    await expect(t.service.charge('org1', 34.05)).rejects.toThrow('ainda não está ligada');
    expect(t.stripe.subscriptions.retrieve).not.toHaveBeenCalled();
  });
});

describe('cancelling', () => {
  const withFria = () => setup({ today: '2027-01-20', items: [item('si_plan', PLAN), item('si_fria', FRIA)] });

  it('an add-on: out of the next renewal at once, usable until the 31st', async () => {
    const t = withFria();
    await expect(t.service.cancel('org1', 'addon', 'fria_engine', 'admin')).resolves.toEqual({ endsOn: '2027-01-31' });
    expect(t.stripe.subscriptionItems.del).toHaveBeenCalledWith('si_fria', { proration_behavior: 'none' }, { idempotencyKey: 'end-si_fria' });
    expect(t.licence.addons[0].expiresAt.toISOString()).toBe('2027-01-31T23:59:59.999Z');
    expect(t.events).toEqual([expect.objectContaining({ type: 'ADDON_STRIPE_REMOVED', metadata: expect.objectContaining({ price: 'price_si_fria', renewsOn: '2027-02-01' }) })]);
  });

  it('a module: out of the next renewal at once, switched off only after the 31st', async () => {
    const t = setup({ today: '2027-01-20', addons: [], modules: [{ module: 'dora', enabled: true, monthlyPrice: 59, annualPrice: 590 }], items: [item('si_plan', PLAN), item('si_dora', DORA)] });
    await t.service.cancel('org1', 'module', 'dora');
    expect(t.stripe.subscriptionItems.del).toHaveBeenCalledTimes(1);

    t.today.mockReturnValue('2027-01-31');
    await t.service.endModules();
    expect(t.licence.modules[0].enabled).toBe(true);

    t.today.mockReturnValue('2027-02-01');
    await t.service.endModules();
    expect(t.licence.modules[0].enabled).toBe(false);
    expect(t.entitlements.invalidate).toHaveBeenCalledWith('org1');
  });

  it('a module being cancelled is not offered to be charged again', async () => {
    const t = setup({ addons: [], modules: [{ module: 'dora', enabled: true, monthlyPrice: 59, annualPrice: 590 }], items: [item('si_plan', PLAN), item('si_dora', DORA)] });
    await t.service.cancel('org1', 'module', 'dora');
    await expect(t.service.preview('org1')).resolves.toMatchObject({ lines: [] });
  });

  it('the licence: the subscription ends at the renewal', async () => {
    const t = withFria();
    await expect(t.service.cancel('org1', 'licence', undefined)).resolves.toEqual({ endsOn: '2027-01-31' });
    expect(t.stripe.subscriptions.update).toHaveBeenCalledWith('sub_1', { cancel_at_period_end: true });
    expect(t.stripe.subscriptionItems.del).not.toHaveBeenCalled();
  });

  it('the only line of a subscription is not removed: that is cancelling the licence', async () => {
    const t = setup({ items: [item('si_fria', FRIA)] });
    await expect(t.service.cancel('org1', 'addon', 'fria_engine')).rejects.toThrow('cancele a licença');
    expect(t.stripe.subscriptionItems.del).not.toHaveBeenCalled();
  });

  it('can be undone while the paid month is running', async () => {
    const t = withFria();
    await t.service.cancel('org1', 'addon', 'fria_engine');
    await expect(t.service.keep('org1', 'addon', 'fria_engine')).resolves.toEqual({ kept: true });
    expect(t.stripe.subscriptionItems.create).toHaveBeenCalledWith(
      { subscription: 'sub_1', price: 'price_si_fria', quantity: 1, proration_behavior: 'none' }, { idempotencyKey: 'keep-ev1' },
    );
    expect(t.licence.addons[0].expiresAt).toBeNull();
    await expect(t.service.keep('org1', 'addon', 'fria_engine')).rejects.toThrow('Não há um cancelamento por desfazer');
  });

  const until = (iso: string) => [{ addonKey: 'fria_engine', enabled: true, price: 39, expiresAt: new Date(iso) }];

  it('an add-on valid until March: the date is kept aside and undoing gives it back', async () => {
    const t = setup({ today: '2027-01-20', addons: until('2027-03-15T23:59:59.999Z'), items: [item('si_plan', PLAN), item('si_fria', FRIA)] });
    await t.service.cancel('org1', 'addon', 'fria_engine');
    expect(t.licence.addons[0].expiresAt.toISOString()).toBe('2027-01-31T23:59:59.999Z');
    expect(t.events[0].metadata.previousExpiresAt).toBe('2027-03-15T23:59:59.999Z');
    await t.service.keep('org1', 'addon', 'fria_engine');
    expect(t.licence.addons[0].expiresAt.toISOString()).toBe('2027-03-15T23:59:59.999Z');
  });

  it('cancelling never gives an add-on more days than it had', async () => {
    const t = setup({ today: '2027-01-12', addons: until('2027-01-20T23:59:59.999Z'), items: [item('si_plan', PLAN), item('si_fria', FRIA)] });
    await t.service.cancel('org1', 'addon', 'fria_engine');
    expect(t.licence.addons[0].expiresAt.toISOString()).toBe('2027-01-20T23:59:59.999Z');
    expect(t.prisma.licenseAddon.update).not.toHaveBeenCalled();
    await expect(t.service.keep('org1', 'addon', 'fria_engine')).rejects.toThrow('acaba antes da renovação');
    expect(t.stripe.subscriptionItems.create).not.toHaveBeenCalled();
    expect(t.licence.addons[0].expiresAt.toISOString()).toBe('2027-01-20T23:59:59.999Z');
  });

  it('a line taken out because of the date does not come back with «Manter»', async () => {
    const events = [{ id: 'ev0', type: 'ADDON_STRIPE_REMOVED', metadata: { addonKey: 'fria_engine', subscription: 'sub_1', price: 'price_si_fria', renewsOn: '2027-02-01' } }];
    const t = setup({ events, addons: until('2027-01-20T23:59:59.999Z') });
    await expect(t.service.keep('org1', 'addon', 'fria_engine')).rejects.toThrow('acaba antes da renovação');
    expect(t.stripe.subscriptionItems.create).not.toHaveBeenCalled();
  });

  it('an add-on not charged yet: undoing gives the date back without touching Stripe', async () => {
    const t = setup({ addons: until('2027-03-15T23:59:59.999Z') });
    await t.service.cancel('org1', 'addon', 'fria_engine');
    expect(t.events).toEqual([expect.objectContaining({ type: 'ADDON_STRIPE_UNCHARGED' })]);
    await t.service.keep('org1', 'addon', 'fria_engine');
    expect(t.licence.addons[0].expiresAt.toISOString()).toBe('2027-03-15T23:59:59.999Z');
    expect(t.stripe.subscriptionItems.create).not.toHaveBeenCalled();
    await expect(t.service.keep('org1', 'addon', 'fria_engine')).rejects.toThrow('Não há um cancelamento por desfazer');
  });

  it('cannot be undone for free once the paid month is over', async () => {
    const t = withFria();
    await t.service.cancel('org1', 'addon', 'fria_engine');
    t.today.mockReturnValue('2027-02-03');
    await expect(t.service.keep('org1', 'addon', 'fria_engine')).rejects.toThrow('O período pago já acabou');
    expect(t.stripe.subscriptionItems.create).not.toHaveBeenCalled();
  });
});

describe('what the customer reads', () => {
  it('before paying for the first time: what is paid today and what each month will be', async () => {
    const t = setup({ licence: { stripeSubscriptionId: null, nextBillingDate: null } });
    await expect(t.service.summary('org1')).resolves.toMatchObject({
      enabled: true, subscribed: false, renewsOn: '2027-02-01', renewalTotal: 170.97,
      firstPayment: { from: '2027-01-10', to: '2027-01-31', days: 22, of: 31 },
    });
  });

  it('with a subscription: each item, its price, and the last day of what was cancelled', async () => {
    const t = setup({ addons: [{ addonKey: 'fria_engine', enabled: true, price: 39, expiresAt: new Date('2027-01-31T23:59:59.999Z') }] });
    await expect(t.service.summary('org1')).resolves.toMatchObject({
      subscribed: true, renewsOn: '2027-02-01', renewalTotal: 123, firstPayment: null,
      items: [
        { kind: 'plan', price: 100, endsOn: null },
        { kind: 'addon', key: 'fria_engine', price: 39, endsOn: '2027-01-31' },
      ],
    });
  });

  it.each([
    ['with a subscription', {}],
    ['before paying for the first time', { stripeSubscriptionId: null, nextBillingDate: null }],
  ])('%s, an add-on valid until after the renewal renews and is in the total', async (_name, licence) => {
    const t = setup({ licence, addons: [{ addonKey: 'fria_engine', enabled: true, price: 39, expiresAt: new Date('2027-03-15T23:59:59.999Z') }] });
    await expect(t.service.summary('org1')).resolves.toMatchObject({
      renewsOn: '2027-02-01', renewalTotal: 170.97, renewalNet: 139,
      items: [
        { kind: 'plan', endsOn: null },
        { kind: 'addon', key: 'fria_engine', price: 39, endsOn: null },
      ],
    });
  });

  it('before paying, an add-on that ends on the 20th is charged until the 20th and is not in what each month costs', async () => {
    const t = setup({ licence: { stripeSubscriptionId: null, nextBillingDate: null }, addons: [{ addonKey: 'fria_engine', enabled: true, price: 39, expiresAt: new Date('2027-01-20T23:59:59.999Z') }] });
    await expect(t.service.summary('org1')).resolves.toMatchObject({
      renewalTotal: 123, renewalNet: 100,
      firstPayment: {
        total: 104.31,
        lines: [
          { name: 'iComply: Plano Starter (mensal), de 10 a 31 de janeiro de 2027 (22 de 31 dias)', unitPrice: 70.97 },
          { name: 'iComply: FRIA Engine (mensal), de 10 a 20 de janeiro de 2027 (11 de 31 dias)', unitPrice: 13.84 },
        ],
      },
    });
  });

  it('with the licence cancelled, nothing renews', async () => {
    const t = setup({ events: [{ type: 'LICENCE_STRIPE_ENDING', metadata: { subscription: 'sub_1', endsOn: '2027-01-31' } }] });
    const summary: any = await t.service.summary('org1');
    expect(summary.licenceEndsOn).toBe('2027-01-31');
    expect(summary.items.every((i: any) => i.endsOn === '2027-01-31')).toBe(true);
    expect(summary.renewalTotal).toBe(0);
  });
});

describe('the checkout and its payment', () => {
  function payments(env = TEST, addons: any[] = []) {
    const row: any = {
      id: 'lic1', organizationId: 'org1', plan: 'STARTER', status: 'ACTIVE', billingCycle: 'MONTHLY', collectionMethod: 'STRIPE',
      stripeCustomerId: 'cus_1', stripeSubscriptionId: null, modules: [], addons,
    };
    const events: any[] = [];
    const prisma: any = {
      organization: { findUnique: jest.fn(async () => ({ id: 'org1', name: 'Cliente', country: 'PT', license: row })) },
      license: { findUnique: jest.fn(async () => row), findFirst: jest.fn(async () => row), update: jest.fn() },
      licenseInvoice: { findFirst: jest.fn(async () => null), update: jest.fn() },
      subscriptionEvent: {
        create: jest.fn(), count: jest.fn(async () => 0),
        findFirst: jest.fn(async ({ where }) => (where.type === 'STRIPE_CHECKOUT_RENEWS' ? null : {
          licenseId: 'lic1', license: row,
          metadata: { stripeInvoiceId: 'in_1', from: '2027-01-10', to: '2027-01-31', lines: [{ reference: 'ICY-ADDON-FRIA-M', name: 'linha', qty: 1, unitPrice: 27.68 }] },
        })),
      },
      stripeEvent: { create: jest.fn(), update: jest.fn() },
    };
    const licensing: any = {
      upsert: jest.fn(),
      priceList: jest.fn(async () => list),
      createInvoice: jest.fn(async () => ({ id: 'inv1', licenseId: 'lic1', totalAmount: 34.05 })),
      emitMoloni: jest.fn(), recordMoloniError: jest.fn(), restoreAfterPayment: jest.fn(),
    };
    const access: any = { invalidate: jest.fn() };
    const stripe = {
      webhooks: new StripeSdk('sk_test_x').webhooks,
      checkout: { sessions: { create: jest.fn(async () => ({ id: 'cs_1', url: 'https://pay.test' })) } },
    };
    const service = new StripePaymentsService(prisma, { get: (k: string, d?: string) => (env as any)[k] ?? d } as any, licensing, access, {} as any);
    jest.spyOn(service as any, 'client').mockReturnValue(stripe);
    const send = (type: string, object: any) => {
      const body = JSON.stringify({ id: `evt_${type}_${events.push(type)}`, type, livemode: env === LIVE, data: { object } });
      return service.handleWebhook(Buffer.from(body), stripe.webhooks.generateTestHeaderString({ payload: body, secret: 'whsec_test' }));
    };
    return { service, prisma, licensing, access, stripe, send };
  }

  /** What the checkout wrote down for the subscription to renew. */
  const renewing = (t: any) => (t.prisma.subscriptionEvent.create.mock.calls as any[][])
    .map((c) => c[0].data).find((e) => e.type === 'STRIPE_CHECKOUT_RENEWS')?.metadata;

  it('on the 10th: the days until the 1st are charged now and the subscription will renew on the 1st', async () => {
    const t = payments();
    await t.service.createCheckout('org1');
    const params: any = (t.stripe.checkout.sessions.create.mock.calls[0] as any[])[0];
    expect(params.mode).toBe('payment');
    expect(params.line_items).toEqual([
      { quantity: 1, price_data: { currency: 'eur', product_data: { name: 'iComply: Plano Starter (mensal), de 10 a 31 de janeiro de 2027 (22 de 31 dias), IVA 23 % incluído' }, unit_amount: 8729 } },
    ]);
    expect(params.subscription_data).toBeUndefined();
    expect(renewing(t)).toEqual({ checkoutSession: 'cs_1', renewsOn: '2027-02-01', items: [{ name: PLAN, amount: 12300, quantity: 1 }] });
    expect(params.metadata).toMatchObject({ partFrom: '2027-01-10', renewsOn: '2027-02-01' });
    expect(params.custom_text.submit.message).toBe(
      'Hoje paga só o período de 10 a 31 de janeiro de 2027 (22 de 31 dias). A partir de 1 de fevereiro de 2027 paga 123,00 € por mês, sempre no dia 1. Se cancelar, continua a usar até ao fim do mês já pago e não volta a ser cobrado.',
    );
  });

  it('on the 1st it is an ordinary checkout', async () => {
    jest.setSystemTime(new Date('2027-02-01T12:00:00Z'));
    const t = payments();
    await t.service.createCheckout('org1');
    const params: any = (t.stripe.checkout.sessions.create.mock.calls[0] as any[])[0];
    expect(params.line_items).toHaveLength(1);
    expect(params.subscription_data.billing_cycle_anchor).toBeUndefined();
    jest.setSystemTime(new Date('2027-01-10T12:00:00Z'));
  });

  it('with a live key that was not switched on, the checkout is as it was', async () => {
    const t = payments(LIVE);
    await t.service.createCheckout('org1');
    const params: any = (t.stripe.checkout.sessions.create.mock.calls[0] as any[])[0];
    expect(params.line_items).toHaveLength(1);
    expect(params.custom_text).toBeUndefined();
  });

  const fria = (iso: string) => [{ addonKey: 'fria_engine', enabled: true, price: 39, expiresAt: new Date(iso) }];
  const session = async (addons: any[]) => {
    const t = payments(TEST, addons);
    await t.service.createCheckout('org1');
    return { ...(t.stripe.checkout.sessions.create.mock.calls[0] as any[])[0], renews: renewing(t)?.items };
  };

  it('an add-on valid until the 20th: paid once, until the 20th, and not a line of the subscription', async () => {
    const params: any = await session(fria('2027-01-20T23:59:59.999Z'));
    expect(params.line_items.map((l: any) => [l.price_data.product_data.name, l.price_data.unit_amount, !!l.price_data.recurring])).toEqual([
      ['iComply: Plano Starter (mensal), de 10 a 31 de janeiro de 2027 (22 de 31 dias), IVA 23 % incluído', 8729, false],
      ['iComply: FRIA Engine (mensal), de 10 a 20 de janeiro de 2027 (11 de 31 dias), IVA 23 % incluído', 1702, false],
    ]);
    expect(params.renews.map((i: any) => [i.name, i.amount])).toEqual([[PLAN, 12300]]);
    expect(params.custom_text.submit.message).toContain('paga 123,00 € por mês');
    expect(params.metadata.untilEnd).toBe('fria_engine');
  });

  it('an add-on valid until March is a line of the subscription like the others', async () => {
    const params: any = await session(fria('2027-03-15T23:59:59.999Z'));
    expect(params.renews.map((i: any) => i.name)).toEqual([PLAN, FRIA]);
    expect(params.custom_text.submit.message).toContain('paga 170,97 € por mês');
    expect(params.metadata.untilEnd).toBeUndefined();
  });

  it('paying on the 1st with an add-on valid until the 20th: the plan as usual, the add-on once', async () => {
    jest.setSystemTime(new Date('2027-02-01T12:00:00Z'));
    try {
      const params: any = await session(fria('2027-02-20T23:59:59.999Z'));
      expect(params.line_items.map((l: any) => [l.price_data.product_data.name, !!l.price_data.recurring])).toEqual([
        [PLAN, true],
        ['iComply: FRIA Engine (mensal), de 1 a 20 de fevereiro de 2027 (20 de 28 dias), IVA 23 % incluído', false],
      ]);
      expect(params.subscription_data.billing_cycle_anchor).toBeUndefined();
      expect(params.metadata).toMatchObject({ partFrom: '2027-02-01', renewsOn: '2027-03-01', untilEnd: 'fria_engine' });
    } finally {
      jest.setSystemTime(new Date('2027-01-10T12:00:00Z'));
    }
  });

  it('the invoice of that first payment has the same lines, even if it is made after the add-on ended', async () => {
    const created: any[] = [];
    const prisma: any = {
      license: {
        findUnique: jest.fn(async () => ({
          id: 'lic1', plan: 'STARTER', billingCycle: 'MONTHLY', collectionMethod: 'STRIPE',
          organization: { country: 'PT' }, modules: [], addons: fria('2027-01-20T23:59:59.999Z'),
        })),
      },
      licenseInvoice: { create: jest.fn(async ({ data }) => { created.push(data); return { id: 'inv1', ...data }; }) },
    };
    const service = new LicensingService(prisma, { get: () => undefined } as any, {} as any);
    jest.spyOn(service, 'priceList').mockResolvedValue(list);
    jest.setSystemTime(new Date('2027-01-24T12:00:00Z'));
    try {
      const part = partUntil('2027-01-10', '2027-02-01', 'MONTHLY');
      await service.createInvoice('org1', { stripeInvoiceId: 'cs_1', periodStart: startOf('2027-01-10'), part }, 'stripe');
    } finally {
      jest.setSystemTime(new Date('2027-01-10T12:00:00Z'));
    }
    expect(created[0].lines).toEqual([
      expect.objectContaining({ name: 'iComply: Plano Starter (mensal), de 10 a 31 de janeiro de 2027 (22 de 31 dias)', unitPrice: 70.97 }),
      expect.objectContaining({ name: 'iComply: FRIA Engine (mensal), de 10 a 20 de janeiro de 2027 (11 de 31 dias)', unitPrice: 13.84 }),
    ]);
    expect(created[0].amount).toBe(84.81);
  });

  it('once paid, the add-on is written down as having no line in the subscription', async () => {
    const t = payments();
    await t.send('checkout.session.completed', {
      id: 'cs_1', payment_status: 'paid', customer: 'cus_1', subscription: 'sub_1', amount_total: 10431,
      metadata: { organizationId: 'org1', billingCycle: 'MONTHLY', partFrom: '2027-01-10', renewsOn: '2027-02-01', untilEnd: 'fria_engine' },
    });
    expect(t.prisma.subscriptionEvent.create).toHaveBeenCalledWith({
      data: { licenseId: 'lic1', type: 'ADDON_STRIPE_UNCHARGED', metadata: { addonKey: 'fria_engine', subscription: 'sub_1' } },
    });
  });

  it('the first payment is invoiced for its days and the next renewal is the 1st', async () => {
    const t = payments();
    await t.send('checkout.session.completed', {
      id: 'cs_1', payment_status: 'paid', customer: 'cus_1', subscription: 'sub_1', amount_total: 8729,
      metadata: { organizationId: 'org1', billingCycle: 'MONTHLY', partFrom: '2027-01-10', renewsOn: '2027-02-01' },
    });
    expect(t.licensing.upsert).toHaveBeenCalledWith('org1', expect.objectContaining({ nextBillingDate: startOf('2027-02-01') }));
    expect(t.licensing.createInvoice).toHaveBeenCalledWith('org1',
      expect.objectContaining({ stripeInvoiceId: 'cs_1', part: { from: '2027-01-10', to: '2027-01-31', renewsOn: '2027-02-01', days: 22, of: 31 } }), 'stripe');
  });

  it('a payment for something bought mid-month is invoiced with the lines that were charged', async () => {
    const t = payments();
    await t.send('invoice.payment_succeeded', { id: 'in_1', customer: 'cus_1', amount_paid: 3405, metadata: { icomply: 'part' } });
    expect(t.licensing.createInvoice).toHaveBeenCalledWith('org1',
      expect.objectContaining({ stripeInvoiceId: 'in_1', lines: [expect.objectContaining({ unitPrice: 27.68 })] }), 'stripe');
    expect(t.licensing.emitMoloni).toHaveBeenCalledWith('inv1', { paidNow: true });
  });

  it('its failure does not put the whole licence in arrears', async () => {
    const t = payments();
    await t.send('invoice.payment_failed', { id: 'in_1', customer: 'cus_1', metadata: { icomply: 'part' } });
    expect(t.prisma.license.update).not.toHaveBeenCalled();
    expect(t.access.invalidate).not.toHaveBeenCalled();
  });
});
