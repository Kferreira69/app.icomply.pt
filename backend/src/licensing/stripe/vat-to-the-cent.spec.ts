import { invoiceTotals } from '../billing-lines';
import { MoloniBilling } from '../moloni/moloni.billing';
import { centsWithVat, firstPayment, partUntil, startOf } from './billing-period';
import { StripePaymentsService } from './stripe-payments.service';
import { SubscriptionChangesService } from './subscription-changes.service';

/*
 * The case that showed the difference: a plan of 100 and an add-on of 32,50 bought on 10 January. The two lines of the
 * first payment are 70,97 and 23,06; with VAT rounded on each line they come to 115,65, on the subtotal to 115,66.
 */
const list: any = {
  plans: { STARTER: { label: 'Starter', monthlyPrice: 100, annualPrice: 1000, modules: [] } },
  modules: [],
  addons: [
    { key: 'fria_engine', label: 'FRIA Engine', monthlyPrice: 32.5, annualPrice: 325 },
    { key: 'dpia_wizard', label: 'DPIA Wizard', monthlyPrice: 23.06, annualPrice: 230.6 },
  ],
};
const env: Record<string, string> = { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_test' };
const config: any = { get: (k: string, d?: string) => env[k] ?? d };
const fria = (expiresAt: Date | null = null) => ({ addonKey: 'fria_engine', enabled: true, price: 32.5, expiresAt });
const dpia = (expiresAt: Date | null = null) => ({ addonKey: 'dpia_wizard', enabled: true, price: 23.06, expiresAt });
const cents = (amount: number) => Math.round(amount * 100);
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

function world(addons: any[], subscribed: boolean) {
  const licence: any = {
    id: 'lic1', organizationId: 'org1', plan: 'STARTER', status: 'ACTIVE', billingCycle: 'MONTHLY', collectionMethod: 'STRIPE',
    stripeCustomerId: 'cus_1', stripeSubscriptionId: subscribed ? 'sub_1' : null, nextBillingDate: subscribed ? startOf('2027-02-01') : null,
    modules: [], addons,
  };
  const prisma: any = {
    organization: { findUnique: jest.fn(async () => ({ id: 'org1', name: 'Cliente', country: 'PT', license: licence })) },
    license: { update: jest.fn() },
    licenseInvoice: { findFirst: jest.fn(async () => null) },
    subscriptionEvent: { findMany: jest.fn(async () => []), findFirst: jest.fn(async () => null), count: jest.fn(async () => 0), create: jest.fn() },
  };
  const stripe = {
    checkout: { sessions: { create: jest.fn(async () => ({ id: 'cs_1', url: 'https://pay.test' })) } },
    subscriptions: {
      retrieve: jest.fn(async () => ({
        id: 'sub_1', status: 'active', customer: 'cus_1',
        items: { data: [{ id: 'si_plan', current_period_end: startOf('2027-02-01').getTime() / 1000, price: { product: { name: 'iComply: Plano Starter (mensal), IVA 23 % incluído' } } }] },
      })),
    },
    subscriptionItems: { create: jest.fn(async () => ({ id: 'si_new' })) },
    products: { create: jest.fn(async () => ({ id: 'prod_1' })) },
    invoices: { create: jest.fn(async () => ({ id: 'in_1' })), finalizeInvoice: jest.fn(), pay: jest.fn(), voidInvoice: jest.fn() },
    invoiceItems: { create: jest.fn() },
  };
  const licensing: any = { priceList: async () => list };
  const payments = new StripePaymentsService(prisma, config, licensing, {} as any, {} as any);
  jest.spyOn(payments as any, 'client').mockReturnValue(stripe);
  const changes = new SubscriptionChangesService(prisma, config, licensing, { invalidate: jest.fn() } as any);
  jest.spyOn(changes as any, 'client').mockReturnValue(stripe);
  const checkout = async () => {
    await payments.createCheckout('org1');
    const items: any[] = (stripe.checkout.sessions.create.mock.calls[0] as any[])[0].line_items;
    // mid-month the session only has today's lines; what will renew is written down for the subscription
    const written: any[] = (prisma.subscriptionEvent.create.mock.calls as any[][]).map((c) => c[0].data);
    return {
      renews: written.find((e) => e.type === 'STRIPE_CHECKOUT_RENEWS').metadata.items.map((i: any) => i.amount),
      once: items.map((i) => i.price_data.unit_amount),
    };
  };
  return { licence, stripe, changes, checkout };
}

beforeAll(() => { jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] }).setSystemTime(new Date('2027-01-10T12:00:00Z')); });
afterAll(() => { jest.useRealTimers(); });

describe('VAT to the cent', () => {
  it('a line with VAT is the same at Stripe and on the invoice, for every price up to 500 €', () => {
    const wrong: number[] = [];
    for (let c = 1; c <= 50_000; c++) {
      if (centsWithVat(c / 100, 23) !== cents(invoiceTotals([{ unitPrice: c / 100 }], 23).total)) wrong.push(c);
    }
    expect(wrong).toEqual([]);
  });

  it('first payment: screen, Stripe and invoice', async () => {
    const t = world([fria()], false);
    const invoice = invoiceTotals(firstPayment(t.licence, list, partUntil('2027-01-10', '2027-02-01', 'MONTHLY')).now, 23);
    expect(invoice.total).toBe(115.65);
    const summary: any = await t.changes.summary('org1');
    expect(summary.firstPayment.total).toBe(115.65);
    expect(sum((await t.checkout()).once)).toBe(11565);
  });

  it('first payment with an add-on that ends on the 20th', async () => {
    const t = world([fria(new Date('2027-01-20T23:59:59.999Z'))], false);
    const invoice = invoiceTotals(firstPayment(t.licence, list, partUntil('2027-01-10', '2027-02-01', 'MONTHLY')).now, 23);
    const summary: any = await t.changes.summary('org1');
    expect(cents(summary.firstPayment.total)).toBe(cents(invoice.total));
    expect(sum((await t.checkout()).once)).toBe(cents(invoice.total));
  });

  it('renewal: screen, Stripe and invoice', async () => {
    const invoice = invoiceTotals([{ unitPrice: 100 }, { unitPrice: 32.5 }, { unitPrice: 23.06 }], 23);
    const before = world([fria(), dpia()], false);
    expect(sum((await before.checkout()).renews)).toBe(cents(invoice.total));
    const running = world([fria(), dpia()], true);
    const summary: any = await running.changes.summary('org1');
    expect(cents(summary.renewalTotal)).toBe(cents(invoice.total));
  });

  it.each([
    ['cancelled', new Date('2027-01-31T23:59:59.999Z')],
    ['expired before the renewal', new Date('2027-01-20T23:59:59.999Z')],
  ])('renewal after an add-on was %s: what is left, to the cent', async (_name, ends) => {
    const t = world([fria(), dpia(ends)], true);
    const summary: any = await t.changes.summary('org1');
    expect(summary.renewalTotal).toBe(invoiceTotals([{ unitPrice: 100 }, { unitPrice: 32.5 }], 23).total);
  });

  it('«Cobrar e juntar»: screen, Stripe and invoice, and the new lines of the renewal', async () => {
    const t = world([fria(), dpia()], true);
    const preview = await t.changes.preview('org1');
    expect(preview.lines).toHaveLength(2);
    expect(preview.total).toBe(invoiceTotals(preview.lines, 23).total);
    await t.changes.charge('org1', preview.total);
    expect(sum((t.stripe.invoiceItems.create.mock.calls as any[][]).map((c) => c[0].amount))).toBe(cents(preview.total));
    expect((t.stripe.subscriptionItems.create.mock.calls as any[][]).map((c) => c[0].price_data.unit_amount))
      .toEqual(preview.renewal.map((l) => cents(invoiceTotals([l], 23).total)));
  });

  it('the payment written on the Moloni invoice-receipt is that same amount', async () => {
    const insert = jest.fn(async () => ({ document_id: 7 }));
    const client: any = {
      list: async (path: string) => (path === 'documentSets/getAll'
        ? [{ name: 'IC', document_set_id: 1 }]
        : [{ reference: 'A', product_id: 1 }, { reference: 'B', product_id: 2 }]),
      insert,
    };
    const billing = new MoloniBilling(client, { documentSetName: 'IC', status: 0, taxId23: 9, languageId: 1, defaultPaymentMethodId: 3 });
    const result = await billing.emit({
      customer: { moloniCustomerId: '5', name: 'Cliente' }, treatment: { kind: 'PT', rate: 23 }, notes: '', paidNow: true,
      lines: [{ reference: 'A', name: 'a', qty: 1, unitPrice: 70.97 }, { reference: 'B', name: 'b', qty: 1, unitPrice: 23.06 }],
    });
    expect(result.total).toBe(115.65);
    expect((insert.mock.calls[0] as any[])[1].payments[0].value).toBe(115.65);
  });

  it.each([25, 33.33, 32.5, 50, 99.99])('AI balance of %s €: what Stripe charges is what the invoice says', (amount) => {
    expect(centsWithVat(amount, 23)).toBe(cents(invoiceTotals([{ unitPrice: amount }], 23).total));
  });

  it.each([
    ['the same amount', 11565, true],
    ['one cent less', 11564, false],
    ['one cent more', 11566, false],
    ['no amount', undefined, false],
  ])('to Moloni only when Stripe charged %s → %s', async (_name, charged, sent) => {
    const licensing: any = { emitMoloni: jest.fn(), recordMoloniError: jest.fn() };
    const service: any = new StripePaymentsService({} as any, config, licensing, {} as any, {} as any);
    await service.emitIfMatches({ id: 'inv1', licenseId: 'lic1', totalAmount: 115.65 }, charged);
    expect(licensing.emitMoloni).toHaveBeenCalledTimes(sent ? 1 : 0);
    expect(licensing.recordMoloniError).toHaveBeenCalledTimes(sent ? 0 : 1);
  });
});
