import { AddonSubscriptionService } from './addon-subscription.service';

const ENV: Record<string, string> = { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_test' };
const past = new Date(Date.now() - 60_000);
const future = new Date(Date.now() + 86_400_000);
const list: any = {
  plans: {}, modules: [],
  addons: [{ key: 'fria_engine', label: 'FRIA Engine', monthlyPrice: 39, annualPrice: 390 }],
};
const item = (id: string, name: string) => ({ id, quantity: 1, price: { id: `price_${id}`, product: { name } } });
const FRIA = 'iComply: FRIA Engine (mensal), IVA 23 % incluído';

function setup(opts: { addon?: any; events?: any[]; items?: any[]; env?: Record<string, string>; status?: string } = {}) {
  const events: any[] = opts.events ?? [];
  let items: any[] = opts.items ?? [item('si_plan', 'iComply: Plano Starter (mensal), IVA 23 % incluído'), item('si_fria', FRIA)];
  const addon = opts.addon ?? { addonKey: 'fria_engine', enabled: true, price: 39, expiresAt: past };
  const prisma: any = {
    license: {
      findMany: jest.fn(async () => [{
        id: 'lic1', organizationId: 'org1', billingCycle: 'MONTHLY', stripeSubscriptionId: 'sub_1',
        organization: { name: 'Cliente' }, addons: [addon],
        events: events.filter((e) => e.type !== 'ADDON_STRIPE_ERROR'),
      }]),
    },
    subscriptionEvent: {
      create: jest.fn(async ({ data }) => { const e = { id: `ev${events.length + 1}`, ...data }; events.push(e); return e; }),
      findMany: jest.fn(async () => events.filter((e) => e.type === 'ADDON_STRIPE_ERROR')),
    },
    user: { findMany: jest.fn(async () => [{ email: 'admin@example.test' }]) },
  };
  const stripe = {
    subscriptions: { retrieve: jest.fn(async () => ({ status: opts.status ?? 'active', items: { data: items } })) },
    subscriptionItems: {
      del: jest.fn(async (id: string) => { items = items.filter((i) => i.id !== id); return { id, deleted: true }; }),
      create: jest.fn(async () => ({ id: 'si_back' })),
    },
  };
  const env = opts.env ?? ENV;
  const mail: any = { sendNotification: jest.fn(async () => undefined) };
  const service = new AddonSubscriptionService(
    prisma, { get: (k: string) => env[k] } as any, { priceList: async () => list } as any, mail,
  );
  jest.spyOn(service as any, 'client').mockReturnValue(stripe);
  return { service, prisma, stripe, mail, events, addon };
}

const types = (events: any[]) => events.map((e) => e.type);

describe('add-on end dates and the Stripe subscription', () => {
  it('takes the line of an add-on past its date out, without proration, and writes it down', async () => {
    const { service, stripe, events, mail } = setup();
    await service.reconcile();
    expect(stripe.subscriptionItems.del).toHaveBeenCalledTimes(1);
    expect(stripe.subscriptionItems.del).toHaveBeenCalledWith('si_fria', { proration_behavior: 'none' }, { idempotencyKey: 'addon-end-si_fria' });
    expect(types(events)).toEqual(['ADDON_STRIPE_REMOVING', 'ADDON_STRIPE_REMOVED']);
    expect(events[1]).toMatchObject({ licenseId: 'lic1', metadata: { addonKey: 'fria_engine', price: 'price_si_fria', subscription: 'sub_1' } });
    expect(mail.sendNotification).not.toHaveBeenCalled();
  });

  it('does nothing the second time', async () => {
    const { service, stripe } = setup();
    await service.reconcile();
    await service.reconcile();
    expect(stripe.subscriptionItems.del).toHaveBeenCalledTimes(1);
    expect(stripe.subscriptions.retrieve).toHaveBeenCalledTimes(1);
  });

  it('finishes writing down a removal that was cut short', async () => {
    const events = [{ type: 'ADDON_STRIPE_REMOVING', metadata: { addonKey: 'fria_engine', subscription: 'sub_1', item: 'si_fria', price: 'price_si_fria', quantity: 1 } }];
    const t = setup({ events, items: [item('si_plan', 'iComply: Plano Starter (mensal)')] });
    await t.service.reconcile();
    expect(t.stripe.subscriptionItems.del).not.toHaveBeenCalled();
    expect(types(t.events)).toEqual(['ADDON_STRIPE_REMOVING', 'ADDON_STRIPE_REMOVED']);
  });

  it.each([
    ['no end date', null],
    ['a date ahead', future],
  ])('leaves an add-on with %s alone', async (_name, expiresAt) => {
    const { service, stripe } = setup({ addon: { addonKey: 'fria_engine', enabled: true, price: 39, expiresAt } });
    await service.reconcile();
    expect(stripe.subscriptions.retrieve).not.toHaveBeenCalled();
    expect(stripe.subscriptionItems.del).not.toHaveBeenCalled();
    expect(stripe.subscriptionItems.create).not.toHaveBeenCalled();
  });

  it('leaves an add-on that is switched off alone', async () => {
    const { service, stripe } = setup({ addon: { addonKey: 'fria_engine', enabled: false, price: 39, expiresAt: past } });
    await service.reconcile();
    expect(stripe.subscriptions.retrieve).not.toHaveBeenCalled();
  });

  it.each([
    ['the date is extended', future],
    ['the date is removed', null],
  ])('puts the same price back when %s, once', async (_name, expiresAt) => {
    const t = setup();
    await t.service.reconcile();
    t.addon.expiresAt = expiresAt;
    await t.service.reconcile();
    await t.service.reconcile();
    expect(t.stripe.subscriptionItems.create).toHaveBeenCalledTimes(1);
    expect(t.stripe.subscriptionItems.create).toHaveBeenCalledWith(
      { subscription: 'sub_1', price: 'price_si_fria', quantity: 1, proration_behavior: 'none' },
      { idempotencyKey: 'addon-back-ev2' },
    );
    expect(types(t.events)).toEqual(['ADDON_STRIPE_REMOVING', 'ADDON_STRIPE_REMOVED', 'ADDON_STRIPE_RESTORED']);
  });

  it('tells the platform administrators when Stripe refuses, once a day', async () => {
    const t = setup();
    t.stripe.subscriptionItems.del.mockRejectedValue(new Error('card_error'));
    await t.service.reconcile();
    await t.service.reconcile();
    expect(t.mail.sendNotification).toHaveBeenCalledTimes(1);
    expect(t.mail.sendNotification).toHaveBeenCalledWith('admin@example.test', expect.stringContaining('retirar'), expect.stringContaining('card_error'));
    expect(t.events.filter((e) => e.type === 'ADDON_STRIPE_ERROR')).toHaveLength(1);
    expect(types(t.events)).not.toContain('ADDON_STRIPE_REMOVED');
  });

  it('tells them when the price cannot be put back', async () => {
    const t = setup();
    await t.service.reconcile();
    t.addon.expiresAt = null;
    t.stripe.subscriptionItems.create.mockRejectedValue(new Error('price is archived'));
    await t.service.reconcile();
    expect(t.mail.sendNotification).toHaveBeenCalledWith('admin@example.test', expect.stringContaining('repor'), expect.stringContaining('price is archived'));
    expect(types(t.events)).not.toContain('ADDON_STRIPE_RESTORED');
  });

  it('an add-on that was never in the subscription ends without asking anybody', async () => {
    const events = [{ type: 'ADDON_STRIPE_UNCHARGED', metadata: { addonKey: 'fria_engine', subscription: 'sub_1' } }];
    const t = setup({ events, items: [item('si_plan', 'outra coisa')] });
    await t.service.reconcile();
    expect(t.stripe.subscriptionItems.del).not.toHaveBeenCalled();
    expect(t.mail.sendNotification).not.toHaveBeenCalled();
  });

  it('if it was put in the subscription later, it is taken out like any other', async () => {
    const events = [{ type: 'ADDON_STRIPE_UNCHARGED', metadata: { addonKey: 'fria_engine', subscription: 'sub_1' } }];
    const t = setup({ events });
    await t.service.reconcile();
    expect(t.stripe.subscriptionItems.del).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the line is not there', [item('si_plan', 'outra coisa'), item('si_x', 'mais outra')], 'não encontrei'],
    ['two lines have that name', [item('si_a', FRIA), item('si_b', FRIA)], 'há 2 linhas'],
    ['it is the only line', [item('si_fria', FRIA)], 'é a única linha'],
  ])('touches nothing and asks for a person when %s', async (_name, items, message) => {
    const t = setup({ items });
    await t.service.reconcile();
    expect(t.stripe.subscriptionItems.del).not.toHaveBeenCalled();
    expect(t.mail.sendNotification).toHaveBeenCalledWith('admin@example.test', expect.any(String), expect.stringContaining(message));
  });

  it('does nothing to a subscription that has ended', async () => {
    const t = setup({ status: 'canceled' });
    await t.service.reconcile();
    expect(t.stripe.subscriptionItems.del).not.toHaveBeenCalled();
    expect(t.events).toEqual([]);
  });

  it('does nothing where Stripe is not configured', async () => {
    const t = setup({ env: {} });
    await t.service.reconcile();
    expect(t.prisma.license.findMany).not.toHaveBeenCalled();
  });
});
