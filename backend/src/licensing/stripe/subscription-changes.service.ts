import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/prisma/prisma.service';
import { BillingError, buildInvoiceLines, toCycle, type InvoiceLine, type PriceList } from '../billing-lines';
import { vatTreatment } from '../moloni/moloni.billing';
import { addonExpired } from '../addon-validity';
import { EntitlementsService } from '../entitlements.service';
import { LicensingService } from '../licensing.service';
import { stripeStatus } from './stripe.config';
import {
  addDays, alignedBilling, centsWithVat, dayOf, firstPayment as firstPaymentOf, nextFirst, partLines, partUntil, productName, startOf,
  type Day, type Part,
} from './billing-period';

const StripeSdk = require('stripe');

export type Kind = 'licence' | 'module' | 'addon';
const MODULE_ENDING = 'MODULE_STRIPE_ENDING';
const MODULE_KEPT = 'MODULE_STRIPE_KEPT';
const MODULE_ENDED = 'MODULE_STRIPE_ENDED';
const LICENCE_ENDING = 'LICENCE_STRIPE_ENDING';
const LICENCE_KEPT = 'LICENCE_STRIPE_KEPT';
export const PART_INVOICE = 'STRIPE_PART_INVOICE';
/** An add-on with an end date that has no line in the subscription: nothing to take out when the date comes. */
export const ADDON_UNCHARGED = 'ADDON_STRIPE_UNCHARGED';

const isExtra = (reference: string) => /^ICY-(MOD|ADDON|KYC)-/.test(reference);
const OVER = ['canceled', 'incomplete_expired'];

/** Something the customer pays for: the plan, a module or an add-on, with what happens at the next renewal. */
export interface ItemState {
  kind: 'plan' | 'module' | 'addon';
  key: string;
  name: string;
  price: number;
  /** Last day of use, when it will not be renewed. */
  endsOn: Day | null;
}

/**
 * What changes in a running subscription between two renewals: charging something bought in the middle of the period,
 * and cancelling something so that it is not renewed. Only the backoffice calls the methods that move money.
 */
@Injectable()
export class SubscriptionChangesService {
  private readonly logger = new Logger(SubscriptionChangesService.name);

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private licensing: LicensingService,
    private entitlements: EntitlementsService,
  ) {}

  private get db(): any { return this.prisma; }
  private get = (k: string) => this.config.get<string>(k);

  protected client(secretKey: string): any {
    return new StripeSdk(secretKey);
  }

  protected today(): Day {
    return dayOf(new Date());
  }

  private stripe() {
    const s = stripeStatus(this.get);
    if ('reason' in s) throw new BadRequestException(s.reason);
    if (!alignedBilling(this.get)) throw new BadRequestException('A renovação ao dia 1 ainda não está ligada neste ambiente.');
    return this.client(s.secretKey);
  }

  private async organisation(organizationId: string) {
    const org = await this.db.organization.findUnique({
      where: { id: organizationId },
      include: { license: { include: { modules: true, addons: true } } },
    });
    if (!org?.license) throw new NotFoundException('License not found');
    return org;
  }

  private async subscriptionOf(stripe: any, licence: any) {
    if (!licence.stripeSubscriptionId) throw new BadRequestException('Este cliente ainda não tem uma subscrição no Stripe.');
    const subscription = await stripe.subscriptions.retrieve(licence.stripeSubscriptionId, { expand: ['items.data.price.product'] });
    if (OVER.includes(subscription.status)) throw new BadRequestException('A subscrição deste cliente já terminou no Stripe.');
    const items: any[] = subscription.items?.data ?? [];
    const end = items[0]?.current_period_end ?? subscription.current_period_end;
    if (!end) throw new BadRequestException('O Stripe não disse quando é a próxima renovação.');
    return { subscription, items, renewsOn: dayOf(new Date(end * 1000)) };
  }

  private itemNamed(items: any[], lineName: string) {
    return items.filter((i) => {
      const product = i.price?.product?.name;
      return typeof product === 'string' && (product === lineName || product.startsWith(`${lineName}, IVA `));
    });
  }

  /** The line this module or add-on has on an invoice, whatever its state now. */
  private lineFor(licence: any, list: PriceList, kind: Kind, key: string): InvoiceLine | null {
    const module = kind === 'module' && licence.modules.find((m: any) => m.module === key);
    const addon = kind === 'addon' && licence.addons.find((a: any) => a.addonKey === key);
    if (!module && !addon) return null;
    const alone = {
      plan: 'CUSTOM', billingCycle: licence.billingCycle,
      modules: module ? [{ ...module, enabled: true }] : [],
      addons: addon ? [{ ...addon, enabled: true, expiresAt: null }] : [],
    };
    return buildInvoiceLines(alone as any, list).lines[0] ?? null;
  }

  private rateFor(org: any): number {
    const t = vatTreatment(org.country, org.vatNumber);
    return t.kind === 'REVIEW' ? 23 : t.rate;
  }

  private events(licenseId: string) {
    return this.db.subscriptionEvent.findMany({
      where: { licenseId, type: { in: [MODULE_ENDING, MODULE_KEPT, MODULE_ENDED, LICENCE_ENDING, LICENCE_KEPT] } },
      orderBy: { createdAt: 'asc' },
    });
  }

  private lastFor(events: any[], subscription: string | null, key: string | null) {
    return [...events].reverse().find((e) => e.metadata?.subscription === subscription && (e.metadata?.module ?? null) === key);
  }

  private record(licence: any, type: string, metadata: Record<string, unknown>, actorId?: string) {
    return this.db.subscriptionEvent.create({
      data: { licenseId: licence.id, type, createdById: actorId, metadata: { ...metadata, subscription: licence.stripeSubscriptionId } },
    });
  }

  // ── What the customer is told ────────────────────────────────

  /** Everything the screens need to explain buying, renewing and cancelling. No call to Stripe. */
  async summary(organizationId: string) {
    const enabled = alignedBilling(this.get);
    const org = await this.organisation(organizationId);
    const licence = org.license;
    const list = await this.licensing.priceList();
    let built: ReturnType<typeof buildInvoiceLines>;
    try {
      built = buildInvoiceLines(licence, list);
    } catch (e) {
      if (e instanceof BillingError) return { enabled: false as const };
      throw e;
    }
    const rate = this.rateFor(org);
    const cycle = built.cycle;
    const today = this.today();
    const subscribed = !!licence.stripeSubscriptionId;
    const next = licence.nextBillingDate ? dayOf(new Date(licence.nextBillingDate)) : null;
    const renewsOn = subscribed ? next : cycle === 'MONTHLY' ? nextFirst(today) : null;

    const events = await this.events(licence.id);
    const licenceLast = this.lastFor(events, licence.stripeSubscriptionId, null);
    const licenceEndsOn: Day | null = licenceLast?.type === LICENCE_ENDING ? licenceLast.metadata.endsOn : null;

    const items: ItemState[] = [];
    const add = (kind: ItemState['kind'], key: string, line: InvoiceLine | null, endsOn: Day | null) => {
      if (line) items.push({ kind, key, name: line.name, price: line.unitPrice, endsOn: endsOn ?? licenceEndsOn });
    };
    const planLine = built.lines.find((l) => l.reference.startsWith('ICY-PLANO-')) ?? null;
    add('plan', licence.plan, planLine, null);
    for (const m of licence.modules) {
      if (!m.enabled) continue;
      const line = this.lineFor(licence, list, 'module', m.module);
      if (!line || !built.lines.some((l) => l.reference === line.reference)) continue; // included in the plan
      const last = this.lastFor(events, licence.stripeSubscriptionId, m.module);
      add('module', m.module, line, last?.type === MODULE_ENDING ? last.metadata.endsOn : null);
    }
    for (const a of licence.addons) {
      const line = this.lineFor(licence, list, 'addon', a.addonKey);
      if (!line || !built.lines.some((l) => l.reference === line.reference)) continue; // off or past its date
      // a date after the renewal is not a cancellation: it renews once more and is charged
      const ends = !!renewsOn && addonExpired(a, startOf(renewsOn));
      add('addon', a.addonKey, line, ends ? dayOf(new Date(a.expiresAt)) : null);
    }

    const renewing = items.filter((i) => !i.endsOn);
    const continuing = renewing.reduce((s, i) => s + centsWithVat(i.price, rate), 0);
    let firstPayment: (Part & { total: number; lines: InvoiceLine[] }) | null = null;
    if (enabled && !subscribed && cycle === 'MONTHLY' && built.lines.length) {
      const part = partUntil(today, nextFirst(today), cycle);
      const first = firstPaymentOf(licence, list, part);
      const lines = part.days === part.of && !first.untilEnd.length ? built.lines : first.now;
      firstPayment = { ...part, lines, total: lines.reduce((s, l) => s + centsWithVat(l.unitPrice, rate), 0) / 100 };
    }

    return {
      enabled: enabled && licence.collectionMethod === 'STRIPE',
      subscribed, cycle, rate, renewsOn, licenceEndsOn, items, firstPayment,
      renewalTotal: continuing / 100,
      renewalNet: renewing.reduce((s, i) => s + Math.round(i.price * 100), 0) / 100,
    };
  }

  // ── Bought in the middle of the period ───────────────────────

  /** Modules and add-ons of the licence that the subscription does not charge yet, and what they cost until the renewal. */
  async pending(organizationId: string) {
    const stripe = this.stripe();
    const org = await this.organisation(organizationId);
    const licence = org.license;
    const { subscription, items, renewsOn } = await this.subscriptionOf(stripe, licence);
    const list = await this.licensing.priceList();
    const cycle = toCycle(licence.billingCycle);
    const events = await this.events(licence.id);
    const ending = new Set(licence.modules
      .filter((m: any) => this.lastFor(events, licence.stripeSubscriptionId, m.module)?.type === MODULE_ENDING)
      .map((m: any) => this.lineFor(licence, list, 'module', m.module)?.reference));

    // only what will still be in force when the subscription renews
    const atRenewal = buildInvoiceLines(licence, list, startOf(renewsOn)).lines;
    const missing = atRenewal.filter((l) => isExtra(l.reference) && !ending.has(l.reference) && !this.itemNamed(items, l.name).length);
    const rate = this.rateFor(org);
    const part = partUntil(this.today(), renewsOn, cycle);
    const lines = partLines(missing, part);
    return {
      org, subscription, cycle, rate, part, missing, lines,
      total: lines.reduce((s, l) => s + centsWithVat(l.unitPrice, rate), 0) / 100,
    };
  }

  async preview(organizationId: string) {
    const { part, lines, missing, total, rate } = await this.pending(organizationId);
    return { ...part, rate, total, lines, renewal: missing };
  }

  /**
   * Charges the days left until the renewal and adds the items to the subscription. `expectedTotal` is the amount the
   * person confirmed on screen: if it is no longer that, nothing happens.
   */
  async charge(organizationId: string, expectedTotal: number, actorId?: string) {
    const stripe = this.stripe();
    const { org, subscription, cycle, rate, part, missing, lines, total } = await this.pending(organizationId);
    const licence = org.license;
    if (!missing.length) throw new BadRequestException('Não há nada por cobrar nesta subscrição.');
    if (Math.round(Number(expectedTotal) * 100) !== Math.round(total * 100)) {
      throw new BadRequestException('O valor mudou desde que abriu o ecrã. Atualize e confirme de novo.');
    }
    const customer = typeof subscription.customer === 'string' ? subscription.customer : subscription.customer?.id;
    const base = `part-${subscription.id}-${part.from}-${missing.map((l) => l.reference).sort().join('.')}`;
    const attempts = await this.db.subscriptionEvent.count({ where: { licenseId: licence.id, type: PART_INVOICE } });
    const key = (step: string) => ({ idempotencyKey: `${base}-${attempts}-${step}` });

    let invoiceId: string | null = null;
    if (lines.length) {
      const invoice = await stripe.invoices.create({
        customer, currency: 'eur', auto_advance: false, pending_invoice_items_behavior: 'exclude',
        metadata: { icomply: 'part', organizationId },
      }, key('invoice'));
      invoiceId = invoice.id;
      for (const l of lines) {
        await stripe.invoiceItems.create({
          customer, invoice: invoice.id, currency: 'eur', amount: centsWithVat(l.unitPrice, rate), description: productName(l.name, rate),
        }, key(l.reference));
      }
      await stripe.invoices.finalizeInvoice(invoice.id);
      // written down before the money moves: the webhook builds the Moloni invoice from these lines
      await this.record(licence, PART_INVOICE, { stripeInvoiceId: invoice.id, lines, from: part.from, to: part.to }, actorId);
      try {
        const method = typeof subscription.default_payment_method === 'string' ? subscription.default_payment_method : subscription.default_payment_method?.id;
        await stripe.invoices.pay(invoice.id, method ? { payment_method: method } : {});
      } catch (e: any) {
        this.logger.warn(`licence ${licence.id}: part payment refused: ${e?.message}`);
        await stripe.invoices.voidInvoice(invoice.id).catch(() => undefined);
        throw new BadRequestException('O Stripe não conseguiu cobrar o cliente. Nada foi alterado.');
      }
    }

    for (const l of missing) {
      try {
        const product = await stripe.products.create({ name: productName(l.name, rate) }, key(`product-${l.reference}`));
        await stripe.subscriptionItems.create({
          subscription: subscription.id, quantity: l.qty, proration_behavior: 'none',
          price_data: {
            currency: 'eur', product: product.id, unit_amount: centsWithVat(l.unitPrice, rate),
            recurring: { interval: cycle === 'ANNUAL' ? 'year' : 'month' },
          },
        }, key(`item-${l.reference}`));
      } catch (e: any) {
        this.logger.error(`licence ${licence.id}: charged ${invoiceId} but ${l.reference} not added: ${e?.message}`);
        throw new BadRequestException('O valor foi cobrado, mas o Stripe não juntou o artigo à subscrição. Não repita: junte-o à mão no Stripe.');
      }
    }
    return { charged: total, renewsOn: part.renewsOn, stripeInvoiceId: invoiceId };
  }

  // ── Not renewing ─────────────────────────────────────────────

  /** Cancels at the renewal: it can be used until the day before and is not charged again. Nothing is refunded. */
  async cancel(organizationId: string, kind: Kind, key: string | undefined, actorId?: string) {
    const stripe = this.stripe();
    const org = await this.organisation(organizationId);
    const licence = org.license;
    const { subscription, items, renewsOn } = await this.subscriptionOf(stripe, licence);
    const endsOn = addDays(renewsOn, -1);

    if (kind === 'licence') {
      await stripe.subscriptions.update(subscription.id, { cancel_at_period_end: true });
      await this.record(licence, LICENCE_ENDING, { endsOn }, actorId);
      return { endsOn };
    }
    if ((kind !== 'module' && kind !== 'addon') || !key) throw new BadRequestException('Indique o módulo ou o add-on a cancelar.');
    const line = this.lineFor(licence, await this.licensing.priceList(), kind, key);
    if (!line) throw new BadRequestException('Este módulo ou add-on não tem cobrança nesta licença.');
    const found = this.itemNamed(items, line.name);
    if (found.length > 1) throw new BadRequestException('Há mais do que uma linha com este nome na subscrição: retire a certa no Stripe.');
    if (found.length === 1 && items.length === 1) {
      throw new BadRequestException('É a única linha da subscrição: cancele a licença em vez do artigo.');
    }
    const item = found[0];
    if (item) {
      await stripe.subscriptionItems.del(item.id, { proration_behavior: 'none' }, { idempotencyKey: `end-${item.id}` });
    }
    const what = item ? { item: item.id, price: item.price.id, quantity: item.quantity ?? 1 } : {};
    if (kind === 'addon') {
      // the last instant of the last day of use, in Lisbon; a date that comes sooner stays as it is
      const last = new Date(startOf(renewsOn).getTime() - 1);
      const had = licence.addons.find((a: any) => a.addonKey === key)?.expiresAt;
      const previous = had ? new Date(had) : null;
      const shorten = !previous || previous > last;
      if (shorten) {
        await this.db.licenseAddon.update({
          where: { licenseId_addonKey: { licenseId: licence.id, addonKey: key } },
          data: { expiresAt: last },
        });
      }
      // the date it had is written down, so that undoing the cancellation gives it back
      const before = { addonKey: key, renewsOn, previousExpiresAt: previous?.toISOString() ?? null };
      if (item) await this.record(licence, 'ADDON_STRIPE_REMOVED', { ...before, ...what }, actorId);
      else if (shorten) await this.record(licence, ADDON_UNCHARGED, before, actorId);
    } else {
      await this.record(licence, MODULE_ENDING, { module: key, endsOn, renewsOn, ...what }, actorId);
    }
    this.entitlements.invalidate(organizationId);
    return { endsOn };
  }

  /** Undoes a cancellation, while the period already paid is still running. */
  async keep(organizationId: string, kind: Kind, key: string | undefined, actorId?: string) {
    const stripe = this.stripe();
    const org = await this.organisation(organizationId);
    const licence = org.license;
    const { subscription, renewsOn } = await this.subscriptionOf(stripe, licence);

    if (kind === 'licence') {
      await stripe.subscriptions.update(subscription.id, { cancel_at_period_end: false });
      await this.record(licence, LICENCE_KEPT, {}, actorId);
      return { kept: true };
    }
    if ((kind !== 'module' && kind !== 'addon') || !key) throw new BadRequestException('Indique o módulo ou o add-on a manter.');
    const removed = kind === 'addon'
      ? await this.db.subscriptionEvent.findFirst({
          where: { licenseId: licence.id, type: { in: ['ADDON_STRIPE_REMOVED', 'ADDON_STRIPE_RESTORED', ADDON_UNCHARGED] }, metadata: { path: ['addonKey'], equals: key } },
          orderBy: { createdAt: 'desc' },
        })
      : this.lastFor(await this.events(licence.id), licence.stripeSubscriptionId, key);
    const uncharged = removed?.type === ADDON_UNCHARGED && 'previousExpiresAt' in (removed.metadata ?? {});
    const cancelled = removed?.metadata?.subscription === subscription.id
      && (uncharged || ([MODULE_ENDING, 'ADDON_STRIPE_REMOVED'].includes(removed.type) && removed.metadata.price));
    if (!cancelled) throw new BadRequestException('Não há um cancelamento por desfazer neste artigo.');
    if (removed.metadata.renewsOn && removed.metadata.renewsOn <= this.today()) {
      throw new BadRequestException('O período pago já acabou: volte a ligar o artigo e cobre os dias até à renovação.');
    }
    // the date the add-on had before it was cancelled; a line taken out because of its date still has that date
    let restored: Date | null = null;
    if (kind === 'addon') {
      const had = 'previousExpiresAt' in removed.metadata
        ? removed.metadata.previousExpiresAt
        : licence.addons.find((a: any) => a.addonKey === key)?.expiresAt;
      restored = had ? new Date(had) : null;
      if (addonExpired({ expiresAt: restored }, startOf(renewsOn))) {
        throw new BadRequestException('A validade deste add-on acaba antes da renovação. Para continuar a renovar, mude ou retire a data em «Válido até».');
      }
    }
    if (uncharged) {
      await this.db.licenseAddon.update({
        where: { licenseId_addonKey: { licenseId: licence.id, addonKey: key } },
        data: { expiresAt: restored },
      });
      await this.record(licence, ADDON_UNCHARGED, { addonKey: key }, actorId);
      this.entitlements.invalidate(organizationId);
      return { kept: true };
    }
    const item = await stripe.subscriptionItems.create(
      { subscription: subscription.id, price: removed.metadata.price, quantity: removed.metadata.quantity ?? 1, proration_behavior: 'none' },
      { idempotencyKey: `keep-${removed.id}` },
    );
    if (kind === 'addon') {
      await this.db.licenseAddon.update({
        where: { licenseId_addonKey: { licenseId: licence.id, addonKey: key } },
        data: { expiresAt: restored },
      });
      await this.record(licence, 'ADDON_STRIPE_RESTORED', { addonKey: key, item: item.id, price: removed.metadata.price }, actorId);
    } else {
      await this.record(licence, MODULE_KEPT, { module: key, item: item.id }, actorId);
    }
    this.entitlements.invalidate(organizationId);
    return { kept: true };
  }

  // ── When the paid period is over ─────────────────────────────

  /** A cancelled module is switched off once its last day of use has passed. */
  @Cron('*/15 * * * *')
  async endModules() {
    if (!alignedBilling(this.get)) return;
    const due: any[] = await this.db.subscriptionEvent.findMany({ where: { type: MODULE_ENDING }, distinct: ['licenseId'], select: { licenseId: true } });
    const today = this.today();
    for (const { licenseId } of due) {
      const events: any[] = await this.events(licenseId);
      const licence = await this.db.license.findUnique({ where: { id: licenseId }, include: { modules: true } });
      if (!licence) continue;
      for (const m of licence.modules) {
        if (!m.enabled) continue;
        const last = [...events].reverse().find((e) => e.metadata?.module === m.module);
        if (last?.type !== MODULE_ENDING || last.metadata.endsOn >= today) continue;
        await this.db.licenseModule.update({ where: { licenseId_module: { licenseId, module: m.module } }, data: { enabled: false } });
        await this.db.subscriptionEvent.create({ data: { licenseId, type: MODULE_ENDED, metadata: { module: m.module, subscription: last.metadata.subscription } } });
        this.entitlements.invalidate(licence.organizationId);
        this.logger.log(`licence ${licenseId}: module ${m.module} ended`);
      }
    }
  }
}
