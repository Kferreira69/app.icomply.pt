import { StripePaymentsService } from './stripe-payments.service';
import { startOf } from './billing-period';

const StripeSdk = require('stripe');

const SECRET = 'whsec_test';
const ENV: Record<string, string> = {
  STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: SECRET, FRONTEND_URL: 'https://front.test',
};

function setup(licence: any = {}, env: Record<string, string> = ENV) {
  const row = {
    id: 'lic1', organizationId: 'org1', plan: 'STARTER', status: 'ACTIVE', billingCycle: 'MONTHLY',
    collectionMethod: 'STRIPE', stripeCustomerId: 'cus_1', stripeSubscriptionId: null, pastDueSince: null,
    modules: [], addons: [], ...licence,
  };
  const events = new Map<string, any>();
  const logged: any[] = [];
  const prisma: any = {
    organization: { findUnique: jest.fn(async () => ({ id: 'org1', name: 'Cliente', country: 'PT', license: row })) },
    license: {
      findUnique: jest.fn(async () => row),
      findFirst: jest.fn(async () => row),
      update: jest.fn(async ({ data }) => Object.assign(row, data)),
    },
    licenseInvoice: { findFirst: jest.fn(async () => null), update: jest.fn() },
    subscriptionEvent: {
      create: jest.fn(async ({ data }) => { logged.push(data); return data; }),
      count: jest.fn(async () => 0),
      findFirst: jest.fn(async ({ where }) => logged.find((e) => e.type === where.type && e.metadata[where.metadata.path[0]] === where.metadata.equals) ?? null),
    },
    stripeEvent: {
      create: jest.fn(async ({ data }) => {
        if (events.has(data.id)) throw Object.assign(new Error('unique'), { code: 'P2002' });
        events.set(data.id, { ...data });
      }),
      findUnique: jest.fn(async ({ where }) => events.get(where.id)),
      update: jest.fn(async ({ where, data }) => Object.assign(events.get(where.id), data)),
      updateMany: jest.fn(async ({ where, data }) => {
        const e = events.get(where.id);
        if (!e?.error) return { count: 0 };
        Object.assign(e, data);
        return { count: 1 };
      }),
    },
  };
  const licensing: any = {
    upsert: jest.fn(async (_org, dto) => Object.assign(row, dto)),
    priceList: jest.fn(async () => ({
      plans: { STARTER: { name: 'Starter', monthlyPrice: 100, annualPrice: 1000, modules: [] } }, modules: [], addons: [],
    })),
    createInvoice: jest.fn(async () => ({ id: 'inv1', licenseId: 'lic1', totalAmount: 123 })),
    emitMoloni: jest.fn(),
    recordMoloniError: jest.fn(),
    restoreAfterPayment: jest.fn(),
  };
  const access: any = { invalidate: jest.fn() };
  const wallet: any = {
    config: jest.fn(async () => ({ enabled: true, packs: [25, 50, 100], validityMonths: 12 })),
    charges: jest.fn(async (_org: string, config: any) => config.enabled),
    credit: jest.fn(async () => ({ id: 'credit1', created: true })),
  };
  prisma.licenseInvoice.create = jest.fn(async ({ data }: any) => ({ id: 'inv_pack', ...data }));
  const stripe = {
    webhooks: new StripeSdk('sk_test_x').webhooks,
    customers: { create: jest.fn(async () => ({ id: 'cus_new' })) },
    checkout: { sessions: { create: jest.fn(async () => ({ id: 'cs_1', url: 'https://pay.test' })) } },
    subscriptions: {
      cancel: jest.fn(async () => ({})), create: jest.fn(async () => ({ id: 'sub_new' })), update: jest.fn(async () => ({})),
      retrieve: jest.fn(async (): Promise<any> => ({ status: 'active', pause_collection: { behavior: 'keep_as_draft' } })),
    },
    invoices: {
      list: jest.fn(async (): Promise<any> => ({ data: [] })), finalizeInvoice: jest.fn(async () => ({})),
      pay: jest.fn(async () => ({})), voidInvoice: jest.fn(async () => ({})),
    },
    paymentIntents: { retrieve: jest.fn(async (): Promise<any> => ({ id: 'pi_1', payment_method: 'pm_1' })) },
    products: { create: jest.fn(async () => ({ id: 'prod_1' })) },
  };
  const service = new StripePaymentsService(
    prisma, { get: (k: string, d?: string) => env[k] ?? d } as any, licensing, access, wallet,
  );
  jest.spyOn(service as any, 'client').mockReturnValue(stripe);

  const send = (type: string, object: any, id = `evt_${type}`) => {
    const body = JSON.stringify({ id, type, livemode: false, data: { object } });
    const signature = stripe.webhooks.generateTestHeaderString({ payload: body, secret: SECRET });
    return service.handleWebhook(Buffer.from(body), signature);
  };
  return { service, prisma, licensing, access, wallet, stripe, row, send, logged };
}

const checkout = (payment_status: string) => ({
  id: 'cs_1', payment_status, customer: 'cus_1', subscription: 'sub_1', amount_total: 12300,
  metadata: { organizationId: 'org1', billingCycle: 'MONTHLY' },
});

describe('Stripe webhook', () => {
  it('refuses a wrong signature, and says so when Stripe is not configured', async () => {
    const t = setup();
    await expect(t.service.handleWebhook(Buffer.from('{}'), 't=1,v1=bad')).rejects.toMatchObject({ status: 400 });
    await expect(t.service.handleWebhook(undefined, 'x')).rejects.toMatchObject({ status: 400 });
    await expect(setup({}, {}).service.handleWebhook(Buffer.from('{}'), 'x')).rejects.toMatchObject({ status: 503 });
  });

  it('a paid checkout activates, invoices once and sends to Moloni', async () => {
    const t = setup();
    await t.send('checkout.session.completed', checkout('paid'));
    expect(await t.send('checkout.session.completed', checkout('paid'))).toMatchObject({ duplicate: true });
    expect(t.licensing.createInvoice).toHaveBeenCalledTimes(1);
    expect(t.licensing.createInvoice).toHaveBeenCalledWith('org1', expect.objectContaining({ stripeInvoiceId: 'cs_1' }), 'stripe');
    expect(t.licensing.emitMoloni).toHaveBeenCalledWith('inv1', { paidNow: true });
    expect(t.row.stripeSubscriptionId).toBe('sub_1');
  });

  it('does not change plan or modules when the customer pays', async () => {
    const t = setup();
    await t.send('checkout.session.completed', checkout('paid'));
    const dto = t.licensing.upsert.mock.calls[0][1];
    expect(dto.plan).toBeUndefined();
    expect(dto.modules).toBeUndefined();
  });

  it('SEPA not yet confirmed: nothing is activated or invoiced', async () => {
    const t = setup({ status: 'TRIAL' });
    await t.send('checkout.session.completed', checkout('unpaid'));
    expect(t.licensing.upsert).not.toHaveBeenCalled();
    expect(t.licensing.createInvoice).not.toHaveBeenCalled();
    expect(t.row).toMatchObject({ status: 'TRIAL', stripeSubscriptionId: 'sub_1' });
    await t.send('checkout.session.async_payment_succeeded', checkout('paid'));
    expect(t.licensing.createInvoice).toHaveBeenCalledTimes(1);
  });

  it('SEPA refused: the subscription is cancelled so that the customer can try again', async () => {
    const t = setup({ stripeSubscriptionId: 'sub_1' });
    await t.send('checkout.session.async_payment_failed', checkout('unpaid'));
    expect(t.row.stripeSubscriptionId).toBeNull();
    expect(t.stripe.subscriptions.cancel).toHaveBeenCalledWith('sub_1');
  });

  it('does not send to Moloni when the amount charged differs from the invoice', async () => {
    const t = setup();
    await t.send('checkout.session.completed', { ...checkout('paid'), amount_total: 9999 });
    expect(t.licensing.emitMoloni).not.toHaveBeenCalled();
    expect(t.licensing.recordMoloniError).toHaveBeenCalled();
  });

  it('a failed renewal starts the deadlines once, from the first failure', async () => {
    const t = setup({ stripeSubscriptionId: 'sub_1' });
    const failed = { id: 'in_1', customer: 'cus_1', subscription: 'sub_1', billing_reason: 'subscription_cycle' };
    await t.send('invoice.payment_failed', failed, 'evt_1');
    const first = t.row.pastDueSince;
    expect(t.row.status).toBe('PAST_DUE');
    await t.send('invoice.payment_failed', failed, 'evt_2');
    expect(t.row.pastDueSince).toBe(first);
    expect(t.access.invalidate).toHaveBeenCalledWith('org1');
  });

  it('a first payment that fails, or another subscription, restricts nothing', async () => {
    const t = setup({ stripeSubscriptionId: 'sub_1' });
    await t.send('invoice.payment_failed', { customer: 'cus_1', subscription: 'sub_1', billing_reason: 'subscription_create' }, 'a');
    await t.send('invoice.payment_failed', { customer: 'cus_1', subscription: 'sub_old', billing_reason: 'subscription_cycle' }, 'b');
    await t.send('customer.subscription.deleted', { id: 'sub_old', customer: 'cus_1' }, 'c');
    expect(t.row).toMatchObject({ status: 'ACTIVE', pastDueSince: null });
  });

  it('an event that failed is processed again when Stripe resends it', async () => {
    const t = setup();
    t.licensing.upsert.mockRejectedValueOnce(new Error('database away'));
    await expect(t.send('checkout.session.completed', checkout('paid'))).rejects.toThrow('database away');
    await expect(t.send('checkout.session.completed', checkout('paid'))).resolves.toEqual({ received: true });
    expect(t.licensing.createInvoice).toHaveBeenCalledTimes(1);
  });
});

describe('online payment', () => {
  it('charges the agreed licence with VAT included and returns to the frontend', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] }).setSystemTime(new Date('2027-02-01T12:00:00Z'));
    try {
      const t = setup();
      expect(await t.service.createCheckout('org1')).toMatchObject({ url: 'https://pay.test' });
      const [params, options] = t.stripe.checkout.sessions.create.mock.calls[0] as any;
      expect(params.mode).toBe('subscription');
      expect(params.line_items[0].price_data).toMatchObject({ unit_amount: 12300, recurring: { interval: 'month' } });
      expect(params.success_url).toBe('https://front.test/settings/billing?success=1');
      expect(options.idempotencyKey).toMatch(/^checkout-lic1-/);
    } finally {
      jest.useRealTimers();
    }
  });

  // parameters the Stripe API refuses or needs, seen against the real test mode
  it.each(['2027-02-01T12:00:00Z', '2027-01-10T12:00:00Z'])('every session is one Stripe accepts (%s)', async (now) => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] }).setSystemTime(new Date(now));
    try {
      const t = setup();
      await t.service.createCheckout('org1');
      await t.service.createAiPackCheckout('org1', 50);
      for (const [params] of t.stripe.checkout.sessions.create.mock.calls as any[][]) {
        expect(params.payment_method_types).toBeUndefined();
        expect(params.allowed_payment_method_types).toEqual(['card', 'sepa_debit']);
        expect(params.managed_payments).toEqual({ enabled: false });
        const oneTime = params.line_items.some((l: any) => !l.price_data.recurring);
        if (oneTime) expect(params.subscription_data?.proration_behavior).toBeUndefined();
      }
    } finally {
      jest.useRealTimers();
    }
  });

  it.each([
    ['transfer customers', { collectionMethod: 'BANK_TRANSFER' }],
    ['licences with nothing chosen', { collectionMethod: null }],
    ['licences that already have a subscription', { stripeSubscriptionId: 'sub_1' }],
    ['suspended licences', { status: 'SUSPENDED' }],
  ])('refuses %s', async (_name, licence) => {
    const t = setup(licence);
    await expect(t.service.createCheckout('org1')).rejects.toMatchObject({ status: 400 });
    expect(t.stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it('refuses a period already invoiced by transfer', async () => {
    const t = setup();
    t.prisma.licenseInvoice.findFirst.mockResolvedValueOnce({ status: 'PAID', periodEnd: new Date('2027-01-31') });
    await expect(t.service.createCheckout('org1')).rejects.toMatchObject({ status: 400 });
  });

  it('does nothing without keys', async () => {
    const t = setup({}, {});
    await expect(t.service.createCheckout('org1')).rejects.toMatchObject({ status: 400 });
    expect(await t.service.paymentOptions('org1')).toMatchObject({ canPay: false });
  });
});

describe('a checkout that only takes the days until the 1st', () => {
  const session = (payment_status: string) => ({
    id: 'cs_1', payment_status, customer: 'cus_1', subscription: null, payment_intent: 'pi_1', amount_total: 12300,
    metadata: { organizationId: 'org1', billingCycle: 'MONTHLY', partFrom: '2027-01-10', renewsOn: '2027-02-01', startSubscription: '1' },
  });
  const opened = async () => {
    const t = setup();
    await t.service.createCheckout('org1');
    return t;
  };

  beforeEach(() => { jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] }).setSystemTime(new Date('2027-01-10T12:00:00Z')); });
  afterEach(() => { jest.useRealTimers(); });

  it('is a single payment that keeps the card, and writes down what will renew', async () => {
    const t = await opened();
    const [params] = t.stripe.checkout.sessions.create.mock.calls[0] as any;
    expect(params.mode).toBe('payment');
    expect(params.subscription_data).toBeUndefined();
    expect(params.payment_intent_data.setup_future_usage).toBe('off_session');
    expect(params.line_items.every((l: any) => !l.price_data.recurring)).toBe(true);
    expect(params.metadata.startSubscription).toBe('1');
    expect(t.logged).toEqual([{
      licenseId: 'lic1', type: 'STRIPE_CHECKOUT_RENEWS',
      metadata: { checkoutSession: 'cs_1', renewsOn: '2027-02-01', items: [expect.objectContaining({ amount: 12300, quantity: 1 })] },
    }]);
    // the same session again, from a second click: written down once
    await t.service.createCheckout('org1');
    expect(t.logged).toHaveLength(1);
  });

  it('once paid, the subscription is created anchored to the 1st, with the card that paid', async () => {
    const t = await opened();
    await t.send('checkout.session.completed', session('paid'));
    expect(t.stripe.subscriptions.create).toHaveBeenCalledWith({
      customer: 'cus_1', default_payment_method: 'pm_1', proration_behavior: 'none',
      billing_cycle_anchor: startOf('2027-02-01').getTime() / 1000,
      items: [{ quantity: 1, price_data: { currency: 'eur', product: 'prod_1', unit_amount: 12300, recurring: { interval: 'month' } } }],
      metadata: session('paid').metadata,
    }, { idempotencyKey: 'subscription-cs_1' });
    expect(t.row.stripeSubscriptionId).toBe('sub_new');
    expect(t.licensing.emitMoloni).toHaveBeenCalledWith('inv1', { paidNow: true });
  });

  it('a debit not yet confirmed already has its subscription, and confirming it does not make another', async () => {
    const t = await opened();
    await t.send('checkout.session.completed', session('unpaid'));
    expect(t.row.stripeSubscriptionId).toBe('sub_new');
    expect(t.licensing.createInvoice).not.toHaveBeenCalled();
    await t.send('checkout.session.async_payment_succeeded', session('paid'));
    expect(t.stripe.subscriptions.create).toHaveBeenCalledTimes(1);
    expect(t.licensing.createInvoice).toHaveBeenCalledTimes(1);
    expect(t.row.stripeSubscriptionId).toBe('sub_new');
  });

  it('a debit that is refused cancels that subscription', async () => {
    const t = await opened();
    await t.send('checkout.session.completed', session('unpaid'));
    await t.send('checkout.session.async_payment_failed', session('unpaid'));
    expect(t.stripe.subscriptions.cancel).toHaveBeenCalledWith('sub_new');
    expect(t.row.stripeSubscriptionId).toBeNull();
  });

  describe('a debit that confirms after the 1st', () => {
    const paused = { pause_collection: { behavior: 'keep_as_draft' } };
    const held = { data: [{ id: 'in_feb', billing_reason: 'subscription_cycle' }, { id: 'in_other', billing_reason: 'manual' }] };
    const waiting = async () => {
      const t = await opened();
      await t.send('checkout.session.completed', session('unpaid'));
      t.stripe.subscriptions.update.mockClear();
      t.stripe.invoices.list.mockResolvedValue(held);
      return t;
    };
    const renewal = { id: 'in_feb', customer: 'cus_1', subscription: 'sub_new', billing_reason: 'subscription_cycle', amount_paid: 16298 };

    it('the renewal is held from the moment the subscription exists', async () => {
      const t = await opened();
      await t.send('checkout.session.completed', session('unpaid'));
      expect(t.stripe.subscriptions.update).toHaveBeenCalledWith('sub_new', paused);
      expect(t.stripe.invoices.finalizeInvoice).not.toHaveBeenCalled();
      expect(t.stripe.invoices.pay).not.toHaveBeenCalled();
    });

    it('a card holds nothing', async () => {
      const t = await opened();
      await t.send('checkout.session.completed', session('paid'));
      expect(t.stripe.subscriptions.update).not.toHaveBeenCalled();
      expect(t.stripe.invoices.list).not.toHaveBeenCalled();
    });

    it('a pause that fails leaves the event for Stripe to send again, with the same subscription', async () => {
      const t = await opened();
      t.stripe.subscriptions.update.mockRejectedValueOnce(new Error('stripe away'));
      await expect(t.send('checkout.session.completed', session('unpaid'))).rejects.toThrow('stripe away');
      await t.send('checkout.session.completed', session('unpaid'));
      expect(t.stripe.subscriptions.update).toHaveBeenCalledTimes(2);
      expect(t.stripe.subscriptions.create).toHaveBeenCalledTimes(1);
    });

    it('when the money comes in, the held renewal is released and collected', async () => {
      const t = await waiting();
      await t.send('checkout.session.async_payment_succeeded', session('paid'));
      expect(t.stripe.subscriptions.update).toHaveBeenCalledWith('sub_new', { pause_collection: '' });
      expect(t.stripe.invoices.finalizeInvoice.mock.calls).toEqual([['in_feb', { auto_advance: true }]]);
      expect(t.stripe.invoices.pay.mock.calls).toEqual([['in_feb']]);
      expect(t.licensing.createInvoice).toHaveBeenCalledTimes(1);
    });

    it('a renewal that cannot be collected at once does not hold back the first invoice', async () => {
      const t = await waiting();
      t.stripe.invoices.pay.mockRejectedValueOnce(new Error('bank away'));
      await t.send('checkout.session.async_payment_succeeded', session('paid'));
      expect(t.licensing.createInvoice).toHaveBeenCalledTimes(1);
    });

    it('a release that fails is tried again, even with the first invoice already written', async () => {
      const t = await waiting();
      t.stripe.invoices.finalizeInvoice.mockRejectedValueOnce(new Error('stripe away'));
      await expect(t.send('checkout.session.async_payment_succeeded', session('paid'))).rejects.toThrow('stripe away');
      t.prisma.licenseInvoice.findFirst.mockResolvedValue({ id: 'inv1' });
      t.stripe.subscriptions.retrieve.mockResolvedValue({ status: 'active', pause_collection: null });
      await t.send('checkout.session.async_payment_succeeded', session('paid'));
      expect(t.stripe.invoices.pay).toHaveBeenCalledWith('in_feb');
    });

    it('the money came in before the "waiting" event was handled: nothing stays held', async () => {
      const t = await opened();
      t.stripe.paymentIntents.retrieve.mockResolvedValue({ id: 'pi_1', payment_method: 'pm_1', status: 'succeeded' });
      await t.send('checkout.session.completed', session('unpaid'));
      expect(t.stripe.subscriptions.update.mock.calls).toEqual([['sub_new', paused], ['sub_new', { pause_collection: '' }]]);
    });

    it('a refused debit closes the held renewal without trying to collect it', async () => {
      const t = await waiting();
      await t.send('checkout.session.async_payment_failed', session('unpaid'));
      expect(t.stripe.subscriptions.cancel).toHaveBeenCalledWith('sub_new');
      expect(t.stripe.invoices.finalizeInvoice.mock.calls).toEqual([['in_feb', { auto_advance: false }]]);
      expect(t.stripe.invoices.voidInvoice.mock.calls).toEqual([['in_feb']]);
      expect(t.stripe.invoices.pay).not.toHaveBeenCalled();
      expect(t.stripe.subscriptions.update).not.toHaveBeenCalled();
    });

    it('a held renewal that cannot be closed does not stop the refusal from being recorded', async () => {
      const t = await waiting();
      t.stripe.invoices.voidInvoice.mockRejectedValueOnce(new Error('stripe away'));
      await expect(t.send('checkout.session.async_payment_failed', session('unpaid'))).resolves.toEqual({ received: true });
      expect(t.row.stripeSubscriptionId).toBeNull();
    });

    it('the refusal handled first: the "waiting" event starts nothing', async () => {
      const t = await opened();
      await t.send('checkout.session.async_payment_failed', session('unpaid'));
      await t.send('checkout.session.completed', session('unpaid'));
      expect(t.stripe.subscriptions.create).not.toHaveBeenCalled();
      expect(t.row.stripeSubscriptionId).toBeNull();
    });

    it('a renewal collected after the first payment was refused does not go to Moloni', async () => {
      const t = await waiting();
      await t.send('checkout.session.async_payment_failed', session('unpaid'));
      await t.send('invoice.payment_succeeded', renewal);
      expect(t.licensing.createInvoice).not.toHaveBeenCalled();
      expect(t.licensing.emitMoloni).not.toHaveBeenCalled();
      expect(t.licensing.restoreAfterPayment).not.toHaveBeenCalled();
      expect(t.licensing.recordMoloniError).toHaveBeenCalledWith('lic1', 'in_feb', expect.stringContaining('162.98 € de renovação'));
    });

    it('the same when the customer has bought again before that renewal arrives', async () => {
      const t = await waiting();
      await t.send('checkout.session.async_payment_failed', session('unpaid'));
      t.row.stripeSubscriptionId = 'sub_again';
      await t.send('invoice.payment_succeeded', renewal);
      expect(t.licensing.createInvoice).not.toHaveBeenCalled();
      expect(t.licensing.emitMoloni).not.toHaveBeenCalled();
      expect(t.licensing.restoreAfterPayment).not.toHaveBeenCalled();
      expect(t.licensing.recordMoloniError).toHaveBeenCalledTimes(1);
      expect(t.licensing.recordMoloniError).toHaveBeenCalledWith('lic1', 'in_feb', expect.stringContaining('162.98 € de renovação'));
      expect(t.row.stripeSubscriptionId).toBe('sub_again');
    });

    it('a renewal of another subscription, from no refused purchase, is still left alone', async () => {
      const t = await waiting();
      t.row.stripeSubscriptionId = 'sub_again';
      await t.send('invoice.payment_succeeded', renewal);
      expect(t.licensing.createInvoice).not.toHaveBeenCalled();
      expect(t.licensing.restoreAfterPayment).not.toHaveBeenCalled();
      expect(t.licensing.recordMoloniError).not.toHaveBeenCalled();
    });

    it('a renewal refused after the first payment was refused does not put the licence in arrears', async () => {
      const t = await waiting();
      await t.send('checkout.session.async_payment_failed', session('unpaid'));
      await t.send('invoice.payment_failed', renewal);
      expect(t.row.status).toBe('ACTIVE');
    });

    it('the renewal of a purchase that was confirmed is invoiced as always', async () => {
      const t = await waiting();
      await t.send('checkout.session.async_payment_succeeded', session('paid'));
      t.licensing.createInvoice.mockClear();
      await t.send('invoice.payment_succeeded', renewal);
      expect(t.licensing.createInvoice).toHaveBeenCalledWith('org1', expect.objectContaining({ stripeInvoiceId: 'in_feb' }), 'stripe');
    });
  });

  it('a failure while creating the subscription leaves the event for Stripe to send again', async () => {
    const t = await opened();
    t.stripe.subscriptions.create.mockRejectedValueOnce(new Error('stripe away'));
    await expect(t.send('checkout.session.completed', session('paid'))).rejects.toThrow('stripe away');
    expect(t.licensing.createInvoice).not.toHaveBeenCalled();
    await expect(t.send('checkout.session.completed', session('paid'))).resolves.toEqual({ received: true });
    expect(t.licensing.createInvoice).toHaveBeenCalledTimes(1);
  });

  it('without the card, or without the record of what renews, nothing is activated', async () => {
    const t = await opened();
    t.stripe.paymentIntents.retrieve.mockResolvedValueOnce({ id: 'pi_1', payment_method: null });
    await expect(t.send('checkout.session.completed', session('paid'), 'a')).rejects.toThrow('meio de pagamento');
    await expect(t.send('checkout.session.completed', { ...session('paid'), id: 'cs_other' }, 'b')).rejects.toThrow('o que se renova');
    expect(t.stripe.subscriptions.create).not.toHaveBeenCalled();
    expect(t.licensing.upsert).not.toHaveBeenCalled();
  });

  it('handled only after the 1st: it renews on the next one and is left for a person', async () => {
    const t = await opened();
    jest.setSystemTime(new Date('2027-02-02T12:00:00Z'));
    await t.send('checkout.session.completed', session('paid'));
    expect((t.stripe.subscriptions.create.mock.calls[0] as any[])[0].billing_cycle_anchor).toBe(startOf('2027-03-01').getTime() / 1000);
    expect(t.licensing.recordMoloniError).toHaveBeenCalledWith('lic1', 'cs_1', expect.stringContaining('a renovação de 2027-02-01 não foi cobrada'));
  });
});

describe('prepaid AI packs', () => {
  const pack = (payment_status: string, amount_total = 6150) => ({
    id: 'cs_pack', payment_status, customer: 'cus_1', amount_total,
    metadata: { kind: 'ai_pack', organizationId: 'org1', amountEur: '50', taxRate: '23' },
  });

  it('sells only the packs on sale, as a single payment with VAT on top', async () => {
    const t = setup();
    await expect(t.service.createAiPackCheckout('org1', 37)).rejects.toMatchObject({ status: 400 });
    await expect(t.service.createAiPackCheckout('org1', '50')).rejects.toMatchObject({ status: 400 });
    expect(t.stripe.checkout.sessions.create).not.toHaveBeenCalled();

    await expect(t.service.createAiPackCheckout('org1', 50)).resolves.toEqual({ sessionId: 'cs_1', url: 'https://pay.test' });
    const [params] = (t.stripe.checkout.sessions.create as jest.Mock).mock.calls[0];
    expect(params.mode).toBe('payment');
    expect(params.line_items).toHaveLength(1);
    expect(params.line_items[0].price_data.unit_amount).toBe(6150);
    expect(params.line_items[0].price_data.recurring).toBeUndefined();
    expect(params.metadata).toEqual({ kind: 'ai_pack', organizationId: 'org1', amountEur: '50', taxRate: '23' });
  });

  it('sells nothing while the charging is switched off', async () => {
    const t = setup();
    t.wallet.config.mockResolvedValue({ enabled: false, packs: [25, 50, 100], validityMonths: 12 });
    await expect(t.service.createAiPackCheckout('org1', 50)).rejects.toMatchObject({ status: 400 });
    expect(t.stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it('a paid pack adds the amount without VAT, invoices it and leaves the subscription alone', async () => {
    const t = setup();
    await t.send('checkout.session.completed', pack('paid'));
    expect(t.wallet.credit).toHaveBeenCalledWith('org1', { kind: 'PACK', amount: 50, stripeSessionId: 'cs_pack' });
    expect(t.prisma.licenseInvoice.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        amount: 50, taxRate: 23, taxAmount: 11.5, totalAmount: 61.5, status: 'PAID', stripeInvoiceId: 'cs_pack',
        lines: [{ reference: 'ICY-IA-PACK', name: 'iComply: Pack pré-pago de IA de 50 €', qty: 1, unitPrice: 50 }],
      }),
    });
    expect(t.licensing.emitMoloni).toHaveBeenCalledWith('inv_pack', { paidNow: true });
    expect(t.licensing.upsert).not.toHaveBeenCalled();
    expect(t.licensing.createInvoice).not.toHaveBeenCalled();
    expect(t.prisma.license.update).not.toHaveBeenCalled();
  });

  it('a transfer still being collected adds nothing until the money is in', async () => {
    const t = setup();
    await t.send('checkout.session.completed', pack('unpaid'));
    expect(t.wallet.credit).not.toHaveBeenCalled();
    expect(t.prisma.license.update).not.toHaveBeenCalled();
    await t.send('checkout.session.async_payment_succeeded', pack('paid'));
    expect(t.wallet.credit).toHaveBeenCalledTimes(1);
  });

  it('a transfer that fails adds nothing and cancels nothing', async () => {
    const t = setup();
    await t.send('checkout.session.async_payment_failed', pack('unpaid'));
    expect(t.wallet.credit).not.toHaveBeenCalled();
    expect(t.stripe.subscriptions.cancel).not.toHaveBeenCalled();
    expect(t.prisma.subscriptionEvent.create).toHaveBeenCalledWith({ data: { licenseId: expect.any(String), type: 'AI_PACK_FAILED', metadata: { checkoutSession: 'cs_pack' } } });
  });

  it('a second event about the same session does not invoice twice', async () => {
    const t = setup();
    t.prisma.licenseInvoice.findFirst.mockResolvedValue({ id: 'inv_pack' });
    await t.send('checkout.session.completed', pack('paid'));
    expect(t.prisma.licenseInvoice.create).not.toHaveBeenCalled();
    expect(t.licensing.emitMoloni).not.toHaveBeenCalled();
  });

  it('a charge that does not match the invoice is not sent to Moloni', async () => {
    const t = setup();
    await t.send('checkout.session.completed', pack('paid', 5000));
    expect(t.wallet.credit).toHaveBeenCalledTimes(1);
    expect(t.licensing.emitMoloni).not.toHaveBeenCalled();
    expect(t.licensing.recordMoloniError).toHaveBeenCalled();
  });
});
