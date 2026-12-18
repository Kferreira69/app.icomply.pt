import {
  BadRequestException, ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { BillingError, addPeriod, buildInvoiceLines, invoiceTotals, toCycle } from '../billing-lines';
import { vatTreatment } from '../moloni/moloni.billing';
import { collectionOf } from '../collection';
import { LicensingService } from '../licensing.service';
import { LicenceAccessService } from '../licence-access.service';
import { AiWalletService } from '../../ai-billing/ai-wallet.service';
import { stripeStatus } from './stripe.config';
import { alignedBilling, centsWithVat, dayOf, firstPayment, nextFirst, partUntil, productName, startOf, addDays, rangeText } from './billing-period';
import { ADDON_UNCHARGED, PART_INVOICE } from './subscription-changes.service';

// loaded at start-up on purpose: if the package is missing the application must fail, not ignore payments
const StripeSdk = require('stripe');

const CLAIM_STALE_MS = 5 * 60_000;
const LIVE_STATUSES = ['ACTIVE', 'TRIAL', 'PAST_DUE'];
/** Marks the Stripe sessions that buy an AI pack: they never touch the subscription. */
const AI_PACK = 'ai_pack';

/** The subscription of a Stripe invoice, in the old and in the current shape of the webhook payload. */
const subscriptionOf = (invoice: any): string | undefined => {
  const s = invoice.subscription ?? invoice.parent?.subscription_details?.subscription;
  return typeof s === 'string' ? s : s?.id;
};

/**
 * Payments through Stripe. Stripe only takes the money: the certified invoice is Moloni's.
 * What the customer pays is always the licence as agreed in the backoffice, never a plan chosen at checkout.
 */
@Injectable()
export class StripePaymentsService {
  private readonly logger = new Logger(StripePaymentsService.name);

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private licensing: LicensingService,
    private access: LicenceAccessService,
    private wallet: AiWalletService,
  ) {}

  private get db(): any { return this.prisma; }
  private status() { return stripeStatus((k) => this.config.get<string>(k)); }
  private get frontendUrl() { return this.config.get<string>('FRONTEND_URL', 'https://app.icomply.pt'); }

  protected client(secretKey: string): any {
    return new StripeSdk(secretKey);
  }

  private ready() {
    const s = this.status();
    if ('reason' in s) throw new BadRequestException(s.reason);
    return { ...s, stripe: this.client(s.secretKey) };
  }

  // ── Paying ───────────────────────────────────────────────────

  /** Why this licence cannot be paid online now, or null. Guards against charging the same period twice. */
  private async refusal(licence: any): Promise<string | null> {
    if (licence.collectionMethod !== 'STRIPE') return 'A sua licença não está definida para pagamento online. Contacte-nos.';
    if (licence.stripeSubscriptionId) return 'Já existe uma subscrição: use «Gerir pagamento».';
    if (!['ACTIVE', 'TRIAL'].includes(licence.status)) return 'A licença não está ativa: contacte-nos antes de pagar.';
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const other = await this.db.licenseInvoice.findFirst({
      where: { licenseId: licence.id, status: { not: 'CANCELLED' }, stripeInvoiceId: null, periodEnd: { gte: today } },
      orderBy: { periodEnd: 'desc' },
    });
    if (!other) return null;
    const until = other.periodEnd.toLocaleDateString('pt-PT', { timeZone: 'UTC' });
    return other.status === 'PAID'
      ? `O período até ${until} já está pago por transferência.`
      : `Há uma fatura por transferência em aberto (período até ${until}). Contacte-nos.`;
  }

  /** What the billing page offers. */
  async paymentOptions(organizationId: string) {
    const licence = await this.db.license.findUnique({ where: { organizationId } });
    if (!licence) return { method: null, canPay: false, reason: null, hasSubscription: false, portal: false };
    const s = this.status();
    const reason = 'reason' in s ? s.reason : await this.refusal(licence);
    return {
      method: collectionOf(licence),
      canPay: !reason,
      // only said to whoever is meant to pay online
      reason: licence.collectionMethod === 'STRIPE' ? reason : null,
      hasSubscription: !!licence.stripeSubscriptionId,
      portal: s.ok && !!licence.stripeCustomerId,
    };
  }

  async createCheckout(organizationId: string) {
    const { stripe } = this.ready();
    const org = await this.db.organization.findUnique({
      where: { id: organizationId },
      include: { license: { include: { modules: true, addons: true } } },
    });
    const licence = org?.license;
    if (!licence) throw new NotFoundException('License not found');
    const refusal = await this.refusal(licence);
    if (refusal) throw new BadRequestException(refusal);

    // Stripe charges exactly the lines the invoice will have, with VAT included
    let built: ReturnType<typeof buildInvoiceLines>;
    const priceList = await this.licensing.priceList();
    try {
      built = buildInvoiceLines(licence, priceList);
    } catch (e: any) {
      if (e instanceof BillingError) throw new BadRequestException(e.message);
      throw e;
    }
    const { lines, subtotal, cycle } = built;
    if (!(subtotal > 0)) throw new BadRequestException('Nada a cobrar');
    const treatment = vatTreatment(org.country, org.vatNumber);
    const rate = treatment.kind === 'REVIEW' ? 23 : treatment.rate;

    let customerId = licence.stripeCustomerId;
    if (!customerId) {
      const customer = await stripe.customers.create(
        {
          email: licence.contactEmail || org.billingEmail || undefined,
          name: org.legalName || org.name,
          metadata: { organizationId },
        },
        { idempotencyKey: `customer-${licence.id}` },
      );
      customerId = customer.id;
      await this.db.license.update({ where: { id: licence.id }, data: { stripeCustomerId: customerId } });
    }

    // monthly subscriptions renew on the 1st: today only the days until then are charged
    const today = dayOf(new Date());
    const part = cycle === 'MONTHLY' && alignedBilling((k) => this.config.get<string>(k)) ? partUntil(today, nextFirst(today), cycle) : null;
    const aligned = part && part.days < part.of ? part : null;
    // an add-on that ends before the renewal is paid once, until its last day, and is not part of the subscription
    const first = part ? firstPayment(licence, priceList, part) : null;
    const renews = first ? first.renews : lines;
    if (!renews.length) throw new BadRequestException('Tudo o que tem para pagar termina antes da renovação, por isso não há uma subscrição para criar. Fale connosco.');
    const once = first ? (aligned ? first.now : first.once) : [];
    const price = (l: { name: string; unitPrice: number }, recurring: boolean) => ({
      currency: 'eur',
      product_data: { name: productName(l.name, rate) },
      unit_amount: centsWithVat(l.unitPrice, rate),
      ...(recurring && { recurring: { interval: cycle === 'ANNUAL' ? 'year' : 'month' } }),
    });

    const metadata = {
      organizationId, planKey: licence.plan, billingCycle: cycle,
      ...(part && (aligned || first?.untilEnd.length) && { partFrom: part.from, renewsOn: part.renewsOn }),
      ...(first?.untilEnd.length && { untilEnd: first.untilEnd.join(',') }),
    };
    const euros = (cents: number) => `${(cents / 100).toFixed(2).replace('.', ',')} €`;
    const renewal = renews.reduce((sum, l) => sum + l.qty * centsWithVat(l.unitPrice, rate), 0);
    const params = {
      customer: customerId,
      payment_method_types: ['card', 'sepa_debit'],
      mode: 'subscription',
      line_items: [
        ...renews.map((l) => ({ price_data: price(l, true), quantity: l.qty })),
        ...once.map((l) => ({ price_data: price(l, false), quantity: l.qty })),
      ],
      metadata,
      subscription_data: {
        metadata,
        ...(aligned && { billing_cycle_anchor: Math.floor(startOf(aligned.renewsOn).getTime() / 1000), proration_behavior: 'none' }),
      },
      ...(aligned && {
        custom_text: { submit: { message:
          `Hoje paga só o período ${rangeText(aligned.from, aligned.to)} (${aligned.days} de ${aligned.of} dias). ` +
          `A partir de ${rangeText(aligned.renewsOn, aligned.renewsOn).replace('dia ', '')} paga ${euros(renewal)} por mês, sempre no dia 1. ` +
          'Se cancelar, continua a usar até ao fim do mês já pago e não volta a ser cobrado.',
        } },
      }),
      success_url: `${this.frontendUrl}/settings/billing?success=1`,
      cancel_url: `${this.frontendUrl}/settings/billing?cancelled=1`,
    };
    // pressing "pay" twice gives the same session; after a failed or cancelled attempt, a new one
    const attempts = await this.db.subscriptionEvent.count({
      where: { licenseId: licence.id, type: { in: ['PAYMENT_FAILED', 'CANCELLED'] } },
    });
    const key = createHash('sha256').update(JSON.stringify([params, attempts])).digest('hex').slice(0, 32);
    const session = await stripe.checkout.sessions.create(params, { idempotencyKey: `checkout-${licence.id}-${key}` });

    return { sessionId: session.id, url: session.url };
  }

  // ── Prepaid AI packs ─────────────────────────────────────────

  async createAiPackCheckout(organizationId: string, amount: unknown) {
    const config = await this.wallet.config();
    if (!(await this.wallet.charges(organizationId, config))) throw new BadRequestException('A compra de packs de IA não está disponível.');
    if (typeof amount !== 'number' || !config.packs.includes(amount)) throw new BadRequestException('Escolha um dos packs disponíveis.');
    const { stripe } = this.ready();

    const org = await this.db.organization.findUnique({ where: { id: organizationId }, include: { license: true } });
    const licence = org?.license;
    if (!licence) throw new NotFoundException('License not found');
    const treatment = vatTreatment(org.country, org.vatNumber);
    const rate = treatment.kind === 'REVIEW' ? 23 : treatment.rate;

    let customerId = licence.stripeCustomerId;
    if (!customerId) {
      const customer = await stripe.customers.create(
        {
          email: licence.contactEmail || org.billingEmail || undefined,
          name: org.legalName || org.name,
          metadata: { organizationId },
        },
        { idempotencyKey: `customer-${licence.id}` },
      );
      customerId = customer.id;
      await this.db.license.update({ where: { id: licence.id }, data: { stripeCustomerId: customerId } });
    }

    const metadata = { kind: AI_PACK, organizationId, amountEur: String(amount), taxRate: String(rate) };
    const name = `iComply: Pack de IA de ${amount} € (válido ${config.validityMonths} meses)`;
    const params = {
      customer: customerId,
      payment_method_types: ['card', 'sepa_debit'],
      mode: 'payment',
      line_items: [{
        price_data: {
          currency: 'eur',
          product_data: { name: rate ? `${name}, IVA ${rate} % incluído` : name },
          unit_amount: centsWithVat(amount, rate),
        },
        quantity: 1,
      }],
      metadata,
      payment_intent_data: { metadata },
      success_url: `${this.frontendUrl}/settings/ai-usage?pack=success`,
      cancel_url: `${this.frontendUrl}/settings/ai-usage?pack=cancelled`,
    };
    // a double click gets the same session; a minute later it is a new purchase
    const key = createHash('sha256').update(JSON.stringify([params, Math.floor(Date.now() / 60_000)])).digest('hex').slice(0, 32);
    const session = await stripe.checkout.sessions.create(params, { idempotencyKey: `ai-pack-${licence.id}-${key}` });
    return { sessionId: session.id, url: session.url };
  }

  private async onAiPackEvent(type: string, session: any) {
    const { organizationId } = session.metadata;
    const paid = type === 'checkout.session.async_payment_succeeded'
      || (type === 'checkout.session.completed' && session.payment_status === 'paid');
    if (!paid) {
      // SEPA confirms days later: the balance waits for the money
      const licence = organizationId && await this.db.license.findUnique({ where: { organizationId } });
      if (licence) {
        await this.logEvent(licence.id, type === 'checkout.session.async_payment_failed' ? 'AI_PACK_FAILED' : 'AI_PACK_PENDING', { checkoutSession: session.id });
      }
      return;
    }

    const amount = Number(session.metadata.amountEur);
    if (!organizationId || !(amount > 0)) {
      // sending the event again would not fix it: it is left for a person
      this.logger.error(`AI pack session ${session.id} has no organisation or amount: nothing was credited`);
      return;
    }
    await this.wallet.credit(organizationId, { kind: 'PACK', amount, stripeSessionId: session.id });

    if (await this.db.licenseInvoice.findFirst({ where: { stripeInvoiceId: session.id } })) return;
    const licence = await this.db.license.findUnique({ where: { organizationId } });
    if (!licence) {
      this.logger.error(`AI pack paid by organisation ${organizationId}, which has no licence: no invoice created (session ${session.id})`);
      return;
    }
    const taxRate = Number(session.metadata.taxRate);
    const { taxAmount, total } = invoiceTotals([{ unitPrice: amount }], taxRate);
    const invoice = await this.db.licenseInvoice.create({
      data: {
        licenseId: licence.id,
        amount,
        taxRate,
        taxAmount,
        totalAmount: total,
        currency: 'EUR',
        status: 'PAID',
        paidAt: new Date(),
        description: `iComply: Pack pré-pago de IA de ${amount} €`,
        lines: [{ reference: 'ICY-IA-PACK', name: `iComply: Pack pré-pago de IA de ${amount} €`, qty: 1, unitPrice: amount }],
        stripeInvoiceId: session.id,
      },
    });
    await this.logEvent(licence.id, 'AI_PACK_PAID', { checkoutSession: session.id, amount });
    await this.emitIfMatches(invoice, session.amount_total);
  }

  async portalUrl(organizationId: string) {
    const { stripe } = this.ready();
    const licence = await this.db.license.findUnique({ where: { organizationId } });
    if (!licence?.stripeCustomerId) throw new NotFoundException('Não há pagamentos online nesta licença.');
    const session = await stripe.billingPortal.sessions.create({
      customer: licence.stripeCustomerId,
      return_url: `${this.frontendUrl}/settings/billing`,
    });
    return { url: session.url };
  }

  // ── Webhook ──────────────────────────────────────────────────

  async handleWebhook(rawBody: Buffer | undefined, signature: string) {
    const s = this.status();
    // an error, not a silent success: Stripe keeps the event and sends it again
    if (!s.ok) throw new ServiceUnavailableException('Stripe not configured');
    if (!rawBody || !signature) throw new BadRequestException('Webhook error: missing body or signature');

    let event: any;
    try {
      event = this.client(s.secretKey).webhooks.constructEvent(rawBody, signature, s.webhookSecret);
    } catch (e: any) {
      throw new BadRequestException(`Webhook error: ${e.message}`);
    }
    if (!!event.livemode !== (s.mode === 'live')) return { received: true, ignored: 'livemode' };

    const claim = await this.claim(event);
    if (claim === 'done') return { received: true, duplicate: true };
    if (claim === 'busy') throw new ConflictException('Event already being processed');

    try {
      await this.process(event.type, event.data.object);
    } catch (e: any) {
      await this.db.stripeEvent.update({ where: { id: event.id }, data: { error: String(e.message).slice(0, 1500) } });
      this.logger.error(`Stripe ${event.type} ${event.id}: ${e.message}`);
      throw e;
    }
    await this.db.stripeEvent.update({ where: { id: event.id }, data: { processedAt: new Date(), error: null } });
    return { received: true };
  }

  /** Each Stripe event is applied once, even when Stripe sends it again or twice at the same time. */
  private async claim(event: { id: string; type: string; livemode?: boolean }): Promise<'run' | 'done' | 'busy'> {
    try {
      await this.db.stripeEvent.create({ data: { id: event.id, type: event.type, livemode: !!event.livemode } });
      return 'run';
    } catch (e: any) {
      if (e.code !== 'P2002') throw e;
    }
    const row = await this.db.stripeEvent.findUnique({ where: { id: event.id } });
    if (row?.processedAt) return 'done';
    // taken over after an error, or after a process that stopped halfway
    const taken = await this.db.stripeEvent.updateMany({
      where: {
        id: event.id, processedAt: null,
        OR: [{ error: { not: null } }, { claimedAt: { lt: new Date(Date.now() - CLAIM_STALE_MS) } }],
      },
      data: { claimedAt: new Date(), error: null },
    });
    return taken.count ? 'run' : 'busy';
  }

  private async process(type: string, obj: any) {
    if (type.startsWith('checkout.session.') && obj.metadata?.kind === AI_PACK) {
      return ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed'].includes(type)
        ? this.onAiPackEvent(type, obj)
        : undefined;
    }
    switch (type) {
      case 'checkout.session.completed':
        // SEPA only confirms days later: nothing changes until the money is in
        return obj.payment_status === 'unpaid' ? this.onPaymentPending(obj) : this.onCheckoutPaid(obj);
      case 'checkout.session.async_payment_succeeded':
        return this.onCheckoutPaid(obj);
      case 'checkout.session.async_payment_failed':
        return this.onCheckoutFailed(obj);
      case 'invoice.payment_succeeded':
        return this.onInvoicePaid(obj);
      case 'invoice.payment_failed':
        return this.onInvoiceFailed(obj);
      case 'customer.subscription.deleted':
        return this.onSubscriptionDeleted(obj);
    }
  }

  private licenceOfCustomer(customer: unknown) {
    return typeof customer === 'string' && customer
      ? this.db.license.findFirst({ where: { stripeCustomerId: customer } })
      : null;
  }

  private logEvent(licenseId: string, type: string, metadata: Record<string, unknown>) {
    return this.db.subscriptionEvent.create({ data: { licenseId, type, metadata } });
  }

  private async onPaymentPending(session: any) {
    const { organizationId } = session.metadata || {};
    const licence = organizationId && await this.db.license.findUnique({ where: { organizationId } });
    if (!licence) return;
    // the subscription is kept so that a second one cannot be started while this one is being collected
    await this.db.license.update({
      where: { id: licence.id },
      data: { stripeCustomerId: session.customer, stripeSubscriptionId: session.subscription ?? null },
    });
    await this.logEvent(licence.id, 'PAYMENT_PENDING', { checkoutSession: session.id });
  }

  private async onCheckoutFailed(session: any) {
    const { organizationId } = session.metadata || {};
    const licence = organizationId && await this.db.license.findUnique({ where: { organizationId } });
    if (!licence) return;
    if (session.subscription && licence.stripeSubscriptionId === session.subscription) {
      await this.db.license.update({ where: { id: licence.id }, data: { stripeSubscriptionId: null } });
    }
    await this.logEvent(licence.id, 'PAYMENT_FAILED', { checkoutSession: session.id });
    const s = this.status();
    if (s.ok && session.subscription) {
      await this.client(s.secretKey).subscriptions.cancel(session.subscription)
        .catch((e: any) => this.logger.error(`subscription ${session.subscription} not cancelled: ${e.message}`));
    }
  }

  private async onCheckoutPaid(session: any) {
    const { organizationId, billingCycle } = session.metadata || {};
    if (!organizationId) return;
    // one checkout, one invoice. Plan and modules stay as agreed: paying never changes them
    if (await this.db.licenseInvoice.findFirst({ where: { stripeInvoiceId: session.id } })) return;
    const licence = await this.db.license.findUnique({ where: { organizationId } });
    if (!licence) return;

    const cycle = toCycle(billingCycle);
    // a first payment that only covered the days until the renewal says which days they were
    const { partFrom, renewsOn } = session.metadata;
    const part = partFrom && renewsOn ? partUntil(partFrom, renewsOn, cycle) : null;
    const start = part ? startOf(part.from) : new Date();
    await this.licensing.upsert(organizationId, {
      status: 'ACTIVE',
      stripeCustomerId: session.customer,
      stripeSubscriptionId: session.subscription ?? null,
      nextBillingDate: part ? startOf(part.renewsOn) : addPeriod(start, cycle),
    });
    await this.logEvent(licence.id, 'PAYMENT_SUCCEEDED', { checkoutSession: session.id });
    for (const addonKey of String(session.metadata.untilEnd || '').split(',').filter(Boolean)) {
      await this.logEvent(licence.id, ADDON_UNCHARGED, { addonKey, subscription: session.subscription ?? null });
    }
    await this.bill(organizationId, { stripeInvoiceId: session.id, periodStart: start, ...(part && { part }) }, session.amount_total);
  }

  private async onInvoicePaid(invoice: any) {
    if (invoice.metadata?.icomply === 'part') return this.onPartPaid(invoice);
    const licence = await this.licenceOfCustomer(invoice.customer);
    const subscription = subscriptionOf(invoice);
    if (!licence || (licence.stripeSubscriptionId && subscription && subscription !== licence.stripeSubscriptionId)) return;

    // the first charge is handled by the checkout events
    if (invoice.billing_reason === 'subscription_create') return;
    await this.licensing.restoreAfterPayment(licence.id);
    if (invoice.billing_reason !== 'subscription_cycle') return;

    if (await this.db.licenseInvoice.findFirst({ where: { stripeInvoiceId: invoice.id } })) return;
    const period = invoice.lines?.data?.[0]?.period;
    const start = period?.start ? new Date(period.start * 1000) : new Date();
    await this.db.license.update({
      where: { id: licence.id },
      data: { nextBillingDate: period?.end ? new Date(period.end * 1000) : addPeriod(start, toCycle(licence.billingCycle)) },
    });
    await this.logEvent(licence.id, 'RENEWED', { stripeInvoiceId: invoice.id });
    await this.bill(licence.organizationId, { stripeInvoiceId: invoice.id, periodStart: start }, invoice.amount_paid);
  }

  /** Something bought between two renewals: the invoice has the lines and the days that were charged. */
  private async onPartPaid(invoice: any) {
    if (await this.db.licenseInvoice.findFirst({ where: { stripeInvoiceId: invoice.id } })) return;
    const written = await this.db.subscriptionEvent.findFirst({
      where: { type: PART_INVOICE, metadata: { path: ['stripeInvoiceId'], equals: invoice.id } },
      include: { license: true },
    });
    if (!written) throw new Error('O pagamento do Stripe não tem registo das linhas cobradas.');
    const { lines, from, to } = written.metadata;
    await this.logEvent(written.licenseId, 'PAYMENT_SUCCEEDED', { stripeInvoiceId: invoice.id });
    await this.bill(written.license.organizationId, {
      stripeInvoiceId: invoice.id, periodStart: startOf(from), lines, periodEnd: startOf(addDays(to, 0)),
    }, invoice.amount_paid);
  }

  private async onInvoiceFailed(invoice: any) {
    const licence = await this.licenceOfCustomer(invoice.customer);
    if (licence && invoice.metadata?.icomply === 'part') {
      // refused at the moment of charging, or a debit returned later: it does not put the whole licence in arrears
      return void await this.logEvent(licence.id, 'PAYMENT_FAILED', { stripeInvoiceId: invoice.id });
    }
    const subscription = subscriptionOf(invoice);
    if (!licence || (licence.stripeSubscriptionId && subscription && subscription !== licence.stripeSubscriptionId)) return;

    await this.logEvent(licence.id, 'PAYMENT_FAILED', { stripeInvoiceId: invoice.id });
    // a first payment that fails never opened anything; a failed renewal starts the 14 and 30 day deadlines
    if (invoice.billing_reason === 'subscription_create' || !LIVE_STATUSES.includes(licence.status)) return;
    await this.db.license.update({
      where: { id: licence.id },
      data: { status: 'PAST_DUE', pastDueSince: licence.pastDueSince ?? new Date() },
    });
    this.access.invalidate(licence.organizationId);
  }

  private async onSubscriptionDeleted(subscription: any) {
    const licence = await this.licenceOfCustomer(subscription.customer);
    if (!licence || licence.stripeSubscriptionId !== subscription.id) return;
    await this.db.license.update({
      where: { id: licence.id },
      data: { status: 'CANCELLED', cancelledAt: new Date(), stripeSubscriptionId: null },
    });
    await this.logEvent(licence.id, 'CANCELLED', { reason: 'stripe_subscription_deleted', subscription: subscription.id });
    this.access.invalidate(licence.organizationId);
  }

  /** The invoice of a Stripe payment. It only goes to Moloni when the amount charged is the amount invoiced. */
  private async bill(organizationId: string, dto: { stripeInvoiceId: string; periodStart: Date; [more: string]: unknown }, chargedCents: number | undefined) {
    let invoice: any;
    try {
      invoice = await this.licensing.createInvoice(organizationId, dto, 'stripe');
    } catch (e: any) {
      const licence = await this.db.license.findUnique({ where: { organizationId } });
      if (licence) await this.licensing.recordMoloniError(licence.id, dto.stripeInvoiceId, `pagamento Stripe sem fatura: ${e.message}`);
      return;
    }
    await this.db.licenseInvoice.update({ where: { id: invoice.id }, data: { status: 'PAID', paidAt: new Date() } });
    await this.emitIfMatches(invoice, chargedCents);
  }

  private async emitIfMatches(invoice: any, chargedCents: number | undefined) {
    const charged = typeof chargedCents === 'number' ? chargedCents / 100 : undefined;
    // to the cent: both sides round the VAT the same way, so any difference is a line that does not belong
    if (chargedCents === undefined || chargedCents !== Math.round(Number(invoice.totalAmount) * 100)) {
      await this.licensing.recordMoloniError(invoice.licenseId, invoice.id,
        `o Stripe cobrou ${charged?.toFixed(2) ?? '?'} € e a fatura calculada é ${Number(invoice.totalAmount).toFixed(2)} €: não foi enviada ao Moloni, rever.`);
      return;
    }
    await this.licensing.emitMoloni(invoice.id, { paidNow: true });
  }
}
