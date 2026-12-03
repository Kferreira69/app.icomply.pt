import { StripePaymentsService } from './stripe-payments.service';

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
  const prisma: any = {
    organization: { findUnique: jest.fn(async () => ({ id: 'org1', name: 'Cliente', country: 'PT', license: row })) },
    license: {
      findUnique: jest.fn(async () => row),
      findFirst: jest.fn(async () => row),
      update: jest.fn(async ({ data }) => Object.assign(row, data)),
    },
    licenseInvoice: { findFirst: jest.fn(async () => null), update: jest.fn() },
    subscriptionEvent: { create: jest.fn(), count: jest.fn(async () => 0) },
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
  const stripe = {
    webhooks: new StripeSdk('sk_test_x').webhooks,
    customers: { create: jest.fn(async () => ({ id: 'cus_new' })) },
    checkout: { sessions: { create: jest.fn(async () => ({ id: 'cs_1', url: 'https://pay.test' })) } },
    subscriptions: { cancel: jest.fn(async () => ({})) },
  };
  const service = new StripePaymentsService(
    prisma, { get: (k: string, d?: string) => env[k] ?? d } as any, licensing, access,
  );
  jest.spyOn(service as any, 'client').mockReturnValue(stripe);

  const send = (type: string, object: any, id = `evt_${type}`) => {
    const body = JSON.stringify({ id, type, livemode: false, data: { object } });
    const signature = stripe.webhooks.generateTestHeaderString({ payload: body, secret: SECRET });
    return service.handleWebhook(Buffer.from(body), signature);
  };
  return { service, prisma, licensing, access, stripe, row, send };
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
    const t = setup();
    expect(await t.service.createCheckout('org1')).toMatchObject({ url: 'https://pay.test' });
    const [params, options] = t.stripe.checkout.sessions.create.mock.calls[0] as any;
    expect(params.mode).toBe('subscription');
    expect(params.payment_method_types).toEqual(['card', 'sepa_debit']);
    expect(params.line_items[0].price_data).toMatchObject({ unit_amount: 12300, recurring: { interval: 'month' } });
    expect(params.success_url).toBe('https://front.test/settings/billing?success=1');
    expect(options.idempotencyKey).toMatch(/^checkout-lic1-/);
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
