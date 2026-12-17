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
/** What a checkout that only takes the days until the renewal agreed to renew, and the subscription made from it. */
const CHECKOUT_RENEWS = 'STRIPE_CHECKOUT_RENEWS';
const CHECKOUT_SUBSCRIPTION = 'STRIPE_CHECKOUT_SUBSCRIPTION';
/**
 * Common to every Checkout Session. Managed Payments makes Stripe the seller and the one who invoices; here Stripe only
 * takes the money, so it is switched off whatever the account default is.
 */
const CHECKOUT_OPTIONS = { allowed_payment_method_types: ['card', 'sepa_debit'], managed_payments: { enabled: false } };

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
      ...(aligned && { startSubscription: '1' }),
    };
    if (aligned && !once.length) throw new BadRequestException('Nada a cobrar');
    const euros = (cents: number) => `${(cents / 100).toFixed(2).replace('.', ',')} €`;
    const renewal = renews.reduce((sum, l) => sum + l.qty * centsWithVat(l.unitPrice, rate), 0);
    const oneTime = once.map((l) => ({ price_data: price(l, false), quantity: l.qty }));
    const common = {
      customer: customerId,
      ...CHECKOUT_OPTIONS,
      metadata,
      success_url: `${this.frontendUrl}/settings/billing?success=1`,
      cancel_url: `${this.frontendUrl}/settings/billing?cancelled=1`,
    };
    // Checkout does not take a subscription that starts later together with something to pay today. The days until the
    // renewal are a single payment that keeps the card, and the subscription is created when Stripe says it was made.
    const params = aligned ? {
      ...common,
      mode: 'payment',
      line_items: oneTime,
      payment_intent_data: { setup_future_usage: 'off_session', metadata },
      custom_text: { submit: { message:
        `Hoje paga só o período ${rangeText(aligned.from, aligned.to)} (${aligned.days} de ${aligned.of} dias). ` +
        `A partir de ${rangeText(aligned.renewsOn, aligned.renewsOn).replace('dia ', '')} paga ${euros(renewal)} por mês, sempre no dia 1. ` +
        'Se cancelar, continua a usar até ao fim do mês já pago e não volta a ser cobrado.',
      } },
    } : {
      ...common,
      mode: 'subscription',
      line_items: [...renews.map((l) => ({ price_data: price(l, true), quantity: l.qty })), ...oneTime],
      subscription_data: { metadata },
    };
    // pressing "pay" twice gives the same session; after a failed or cancelled attempt, a new one
    const attempts = await this.db.subscriptionEvent.count({
      where: { licenseId: licence.id, type: { in: ['PAYMENT_FAILED', 'CANCELLED'] } },
    });
    const key = createHash('sha256').update(JSON.stringify([params, attempts])).digest('hex').slice(0, 32);
    const session = await stripe.checkout.sessions.create(params, { idempotencyKey: `checkout-${licence.id}-${key}` });
    // written down before the customer can pay: the subscription is made from this
    if (aligned && !(await this.checkoutEvent(CHECKOUT_RENEWS, session.id))) {
      const items = renews.map((l) => ({ name: productName(l.name, rate), amount: centsWithVat(l.unitPrice, rate), quantity: l.qty }));
      await this.logEvent(licence.id, CHECKOUT_RENEWS, { checkoutSession: session.id, renewsOn: aligned.renewsOn, items });
    }

    return { sessionId: session.id, url: session.url };
  }

  private checkoutEvent(type: string, checkoutSession: string) {
    return this.db.subscriptionEvent.findFirst({ where: { type, metadata: { path: ['checkoutSession'], equals: checkoutSession } } });
  }

  private intentOf(session: any) {
    return this.ready().stripe.paymentIntents.retrieve(
      typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id,
    );
  }

  /**
   * A debit takes days to confirm and the 1st can come first: until the money of the first payment is in, Stripe keeps
   * the renewal as a draft and debits nothing.
   */
  private async holdRenewals(session: any, subscription: string) {
    await this.ready().stripe.subscriptions.update(subscription, { pause_collection: { behavior: 'keep_as_draft' } });
    // Stripe does not promise the order of its events: the money may be in already
    if ((await this.intentOf(session)).status === 'succeeded') await this.releaseRenewals(subscription);
  }

  private async heldRenewals(subscription: string): Promise<{ id: string }[]> {
    const drafts = await this.ready().stripe.invoices.list({ subscription, status: 'draft', limit: 20 });
    return drafts.data.filter((i: any) => i.billing_reason === 'subscription_cycle');
  }

  private async releaseRenewals(subscription: string) {
    const { stripe } = this.ready();
    const current = await stripe.subscriptions.retrieve(subscription);
    if (current.status === 'canceled') return;
    if (current.pause_collection) await stripe.subscriptions.update(subscription, { pause_collection: '' });
    for (const invoice of await this.heldRenewals(subscription)) {
      await stripe.invoices.finalizeInvoice(invoice.id, { auto_advance: true });
      // collected now instead of in an hour; if it cannot be, Stripe tries again as with any renewal
      await stripe.invoices.pay(invoice.id).catch((e: any) => this.logger.warn(`renewal ${invoice.id} not collected yet: ${e.message}`));
    }
  }

  /** Stripe does not delete the draft of a subscription: it is closed without ever trying to collect it. */
  private async voidHeldRenewals(subscription: string) {
    const { stripe } = this.ready();
    try {
      for (const invoice of await this.heldRenewals(subscription)) {
        await stripe.invoices.finalizeInvoice(invoice.id, { auto_advance: false });
        await stripe.invoices.voidInvoice(invoice.id);
      }
    } catch (e: any) {
      this.logger.error(`held renewals of ${subscription} not voided: ${e.message}`);
    }
  }

  /** A subscription made for a checkout whose first payment was then refused. */
  private async ofRefusedCheckout(subscription: string | undefined): Promise<boolean> {
    if (!subscription) return false;
    const made = await this.db.subscriptionEvent.findFirst({
      where: { type: CHECKOUT_SUBSCRIPTION, metadata: { path: ['subscription'], equals: subscription } },
    });
    return !!made && !!(await this.checkoutEvent('PAYMENT_FAILED', made.metadata.checkoutSession));
  }

  /** The subscription of a checkout. One that only took the days until the renewal has none yet: it is made here, once. */
  private async subscriptionFor(session: any, licence: any): Promise<string | null> {
    if (session.subscription || !session.metadata?.startSubscription) return session.subscription ?? null;
    const made = await this.checkoutEvent(CHECKOUT_SUBSCRIPTION, session.id);
    if (made) return made.metadata.subscription;
    const agreed = await this.checkoutEvent(CHECKOUT_RENEWS, session.id);
    if (!agreed) throw new Error('O pagamento do Stripe não tem registo do que se renova.');

    const { stripe } = this.ready();
    const intent = await this.intentOf(session);
    const method = typeof intent.payment_method === 'string' ? intent.payment_method : intent.payment_method?.id;
    if (!method) throw new Error('O pagamento do Stripe não guardou o meio de pagamento para as renovações.');

    const items = [];
    for (const [i, item] of (agreed.metadata.items as { name: string; amount: number; quantity: number }[]).entries()) {
      const product = await stripe.products.create({ name: item.name }, { idempotencyKey: `renews-${session.id}-${i}` });
      items.push({ quantity: item.quantity, price_data: { currency: 'eur', product: product.id, unit_amount: item.amount, recurring: { interval: 'month' } } });
    }
    let renewsOn: string = agreed.metadata.renewsOn;
    if (startOf(renewsOn) <= new Date()) {
      // the event arrived after the day it should renew on: Stripe only takes a date ahead, and a person has to look
      renewsOn = nextFirst(dayOf(new Date()));
      await this.licensing.recordMoloniError(licence.id, session.id,
        `o checkout só foi tratado depois de ${agreed.metadata.renewsOn}: a subscrição renova a ${renewsOn} e a renovação de ${agreed.metadata.renewsOn} não foi cobrada, rever.`);
    }
    const subscription = await stripe.subscriptions.create({
      customer: session.customer,
      items,
      default_payment_method: method,
      billing_cycle_anchor: Math.floor(startOf(renewsOn).getTime() / 1000),
      proration_behavior: 'none',
      metadata: session.metadata,
    }, { idempotencyKey: `subscription-${session.id}` });
    await this.logEvent(licence.id, CHECKOUT_SUBSCRIPTION, { checkoutSession: session.id, subscription: subscription.id });
    return subscription.id;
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
      ...CHECKOUT_OPTIONS,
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
        return this.onCheckoutPaid(obj, true);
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
    const ours = !!session.metadata.startSubscription;
    // the refusal can be handled before this event: there is nothing left to start
    if (ours && await this.checkoutEvent('PAYMENT_FAILED', session.id)) return;
    // the subscription is kept so that a second one cannot be started while this one is being collected
    const subscription = await this.subscriptionFor(session, licence);
    if (ours && subscription) await this.holdRenewals(session, subscription);
    await this.db.license.update({
      where: { id: licence.id },
      data: { stripeCustomerId: session.customer, stripeSubscriptionId: subscription },
    });
    await this.logEvent(licence.id, 'PAYMENT_PENDING', { checkoutSession: session.id });
  }

  private async onCheckoutFailed(session: any) {
    const { organizationId } = session.metadata || {};
    const licence = organizationId && await this.db.license.findUnique({ where: { organizationId } });
    if (!licence) return;
    const subscription: string | null = session.subscription
      ?? (session.metadata.startSubscription ? (await this.checkoutEvent(CHECKOUT_SUBSCRIPTION, session.id))?.metadata.subscription ?? null : null);
    if (subscription && licence.stripeSubscriptionId === subscription) {
      await this.db.license.update({ where: { id: licence.id }, data: { stripeSubscriptionId: null } });
    }
    await this.logEvent(licence.id, 'PAYMENT_FAILED', { checkoutSession: session.id });
    const s = this.status();
    if (s.ok && subscription) {
      await this.client(s.secretKey).subscriptions.cancel(subscription)
        .catch((e: any) => this.logger.error(`subscription ${subscription} not cancelled: ${e.message}`));
      if (session.metadata.startSubscription) await this.voidHeldRenewals(subscription);
    }
  }

  private async onCheckoutPaid(session: any, confirmedLater = false) {
    const { organizationId, billingCycle } = session.metadata || {};
    if (!organizationId) return;
    // before the check below: if this fails, the event comes again with the invoice already written
    if (confirmedLater && session.metadata.startSubscription) {
      const made = await this.checkoutEvent(CHECKOUT_SUBSCRIPTION, session.id);
      if (made) await this.releaseRenewals(made.metadata.subscription);
    }
    // one checkout, one invoice. Plan and modules stay as agreed: paying never changes them
    if (await this.db.licenseInvoice.findFirst({ where: { stripeInvoiceId: session.id } })) return;
    const licence = await this.db.license.findUnique({ where: { organizationId } });
    if (!licence) return;

    const subscription = await this.subscriptionFor(session, licence);
    const cycle = toCycle(billingCycle);
    // a first payment that only covered the days until the renewal says which days they were
    const { partFrom, renewsOn } = session.metadata;
    const part = partFrom && renewsOn ? partUntil(partFrom, renewsOn, cycle) : null;
    const start = part ? startOf(part.from) : new Date();
    await this.licensing.upsert(organizationId, {
      status: 'ACTIVE',
      stripeCustomerId: session.customer,
      stripeSubscriptionId: subscription,
      nextBillingDate: part ? startOf(part.renewsOn) : addPeriod(start, cycle),
    });
    await this.logEvent(licence.id, 'PAYMENT_SUCCEEDED', { checkoutSession: session.id });
    for (const addonKey of String(session.metadata.untilEnd || '').split(',').filter(Boolean)) {
      await this.logEvent(licence.id, ADDON_UNCHARGED, { addonKey, subscription });
    }
    await this.bill(organizationId, { stripeInvoiceId: session.id, periodStart: start, ...(part && { part }) }, session.amount_total);
  }

  private async onInvoicePaid(invoice: any) {
    if (invoice.metadata?.icomply === 'part') return this.onPartPaid(invoice);
    const licence = await this.licenceOfCustomer(invoice.customer);
    if (!licence) return;
    const subscription = subscriptionOf(invoice);
    // before the check of the current subscription: the customer may have bought again, and this still has to be refunded
    if (invoice.billing_reason === 'subscription_cycle' && await this.ofRefusedCheckout(subscription)) {
      return void await this.licensing.recordMoloniError(licence.id, invoice.id,
        `o Stripe cobrou ${(Number(invoice.amount_paid) / 100).toFixed(2)} € de renovação de uma compra cujo primeiro pagamento foi recusado: não foi enviada ao Moloni, rever e reembolsar.`);
    }
    if (licence.stripeSubscriptionId && subscription && subscription !== licence.stripeSubscriptionId) return;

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
    if (await this.ofRefusedCheckout(subscription)) return;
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
