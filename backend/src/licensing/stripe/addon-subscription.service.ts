import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/prisma/prisma.service';
import { MailService } from '../../common/mail/mail.service';
import { buildInvoiceLines, type PriceList } from '../billing-lines';
import { addonExpired, addonInForce } from '../addon-validity';
import { LicensingService } from '../licensing.service';
import { stripeStatus } from './stripe.config';
import { alignedBilling, dayOf } from './billing-period';

const StripeSdk = require('stripe');

const REMOVING = 'ADDON_STRIPE_REMOVING';
const REMOVED = 'ADDON_STRIPE_REMOVED';
const RESTORED = 'ADDON_STRIPE_RESTORED';
const UNCHARGED = 'ADDON_STRIPE_UNCHARGED';
const PROBLEM = 'ADDON_STRIPE_ERROR';
/** The same problem is told to the platform's administrators once a day, not at every run. */
const TELL_AGAIN_MS = 24 * 3_600_000;

/**
 * Keeps a running Stripe subscription in line with the end dates of the add-ons: the line of an add-on whose date
 * has passed is taken out, and put back if the date is extended or removed. Never with proration: nothing is
 * charged or refunded for the period under way, only the next renewals change.
 *
 * What was done is kept in subscriptionEvent, which is also what makes a run safe to repeat.
 */
@Injectable()
export class AddonSubscriptionService {
  private readonly logger = new Logger(AddonSubscriptionService.name);
  private running = false;

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private licensing: LicensingService,
    private mail: MailService,
  ) {}

  private get db(): any { return this.prisma; }

  protected client(secretKey: string): any {
    return new StripeSdk(secretKey);
  }

  @Cron('*/15 * * * *')
  async scheduled() {
    await this.reconcile();
  }

  async reconcile(now = new Date()) {
    if (this.running) return;
    const s = stripeStatus((k) => this.config.get<string>(k));
    if (!s.ok || !alignedBilling((k) => this.config.get<string>(k))) return;
    this.running = true;
    try {
      const licences: any[] = await this.db.license.findMany({
        where: {
          stripeSubscriptionId: { not: null },
          OR: [
            { addons: { some: { expiresAt: { not: null } } } },
            { events: { some: { type: { in: [REMOVING, REMOVED] } } } },
          ],
        },
        include: {
          addons: true,
          organization: { select: { name: true } },
          events: { where: { type: { in: [REMOVING, REMOVED, RESTORED, UNCHARGED] } }, orderBy: { createdAt: 'asc' } },
        },
      });
      if (!licences.length) return;
      const stripe = this.client(s.secretKey);
      const list = await this.licensing.priceList();
      for (const licence of licences) {
        for (const addon of licence.addons) {
          const last = [...licence.events].reverse()
            .find((e: any) => e.metadata?.addonKey === addon.addonKey && e.metadata?.subscription === licence.stripeSubscriptionId);
          // what counts is whether the add-on will still be in force when the subscription renews
          const renewal = licence.nextBillingDate && new Date(licence.nextBillingDate) > now ? new Date(licence.nextBillingDate) : now;
          const ends = addon.enabled && addonExpired(addon, renewal);
          let action: 'remove' | 'restore' | null = null;
          if (ends && last?.type !== REMOVED) action = 'remove';
          else if (addonInForce(addon, renewal) && last?.type === REMOVED) action = 'restore';
          if (!action) continue;
          try {
            const needsAPerson = action === 'remove'
              ? await this.remove(stripe, licence, addon, last, list)
              : await this.restore(stripe, licence, addon, last);
            if (needsAPerson) await this.problem(licence, addon.addonKey, action, needsAPerson, now);
          } catch (e: any) {
            await this.problem(licence, addon.addonKey, action, String(e?.message ?? e), now);
          }
        }
      }
    } finally {
      this.running = false;
    }
  }

  private record(licence: any, type: string, metadata: Record<string, unknown>) {
    return this.db.subscriptionEvent.create({
      data: { licenseId: licence.id, type, metadata: { ...metadata, subscription: licence.stripeSubscriptionId } },
    });
  }

  /** The name the checkout gave this add-on's line, without the VAT mention. */
  private lineName(licence: any, addon: any, list: PriceList): string | null {
    const alone = { plan: 'CUSTOM', billingCycle: licence.billingCycle, modules: [], addons: [{ ...addon, enabled: true, expiresAt: null }] };
    return buildInvoiceLines(alone as any, list).lines[0]?.name ?? null;
  }

  /** Resolves with what a person has to look at, or null. */
  private async remove(stripe: any, licence: any, addon: any, last: any, list: PriceList): Promise<string | null> {
    const subscription = await stripe.subscriptions.retrieve(licence.stripeSubscriptionId, { expand: ['items.data.price.product'] });
    if (['canceled', 'incomplete_expired'].includes(subscription.status)) return null;
    const items: any[] = subscription.items?.data ?? [];

    // a previous run asked Stripe and stopped before writing the answer down
    if (last?.type === REMOVING && !items.some((i) => i.id === last.metadata.item)) {
      await this.record(licence, REMOVED, { addonKey: addon.addonKey, item: last.metadata.item, price: last.metadata.price, quantity: last.metadata.quantity });
      return null;
    }

    const name = this.lineName(licence, addon, list);
    if (!name) return 'o add-on não tem linha no catálogo atual: confirme no Stripe se está a ser cobrado';
    const found = items.filter((i) => {
      const product = i.price?.product?.name;
      return typeof product === 'string' && (product === name || product.startsWith(`${name}, IVA `));
    });
    // it was never put in the subscription (it ended before the first renewal, or was cancelled before being charged)
    if (!found.length && last?.type === UNCHARGED) return null;
    if (found.length !== 1) {
      return found.length
        ? `há ${found.length} linhas «${name}» na subscrição: retire a certa no Stripe`
        : `não encontrei a linha «${name}» na subscrição: confirme no Stripe se o add-on está a ser cobrado`;
    }
    if (items.length === 1) return `«${name}» é a única linha da subscrição: cancele a subscrição no Stripe se já não há nada a cobrar`;

    const [item] = found;
    const what = { addonKey: addon.addonKey, item: item.id, price: item.price.id, quantity: item.quantity ?? 1, ...(licence.nextBillingDate && { renewsOn: dayOf(new Date(licence.nextBillingDate)) }) };
    await this.record(licence, REMOVING, what);
    await stripe.subscriptionItems.del(item.id, { proration_behavior: 'none' }, { idempotencyKey: `addon-end-${item.id}` });
    await this.record(licence, REMOVED, what);
    this.logger.log(`licence ${licence.id}: ${addon.addonKey} taken out of the Stripe subscription`);
    return null;
  }

  private async restore(stripe: any, licence: any, addon: any, removed: any): Promise<string | null> {
    const { price, quantity, renewsOn } = removed.metadata;
    if (renewsOn && renewsOn <= dayOf(new Date())) return 'o período pago já acabou: cobre os dias até à renovação em «Subscrição Stripe»';
    const item = await stripe.subscriptionItems.create(
      { subscription: licence.stripeSubscriptionId, price, quantity: quantity ?? 1, proration_behavior: 'none' },
      { idempotencyKey: `addon-back-${removed.id}` },
    );
    await this.record(licence, RESTORED, { addonKey: addon.addonKey, item: item.id, price });
    this.logger.log(`licence ${licence.id}: ${addon.addonKey} put back in the Stripe subscription`);
    return null;
  }

  private async problem(licence: any, addonKey: string, action: string, message: string, now: Date) {
    this.logger.error(`licence ${licence.id}, ${addonKey}, ${action}: ${message}`);
    const recent: any[] = await this.db.subscriptionEvent.findMany({
      where: { licenseId: licence.id, type: PROBLEM, createdAt: { gt: new Date(now.getTime() - TELL_AGAIN_MS) } },
    });
    const text = message.slice(0, 500);
    if (recent.some((e) => e.metadata?.addonKey === addonKey && e.metadata?.action === action && e.metadata?.message === text)) return;
    await this.record(licence, PROBLEM, { addonKey, action, message: text });
    const admins: any[] = await this.db.user.findMany({ where: { role: 'SUPER_ADMIN', status: 'ACTIVE' }, select: { email: true } });
    const verb = action === 'remove' ? 'retirar da' : 'repor na';
    for (const { email } of admins) {
      await this.mail.sendNotification(email,
        `Stripe: não foi possível ${verb} subscrição o add-on ${addonKey}`,
        `Cliente: ${licence.organization?.name ?? licence.organizationId}. Subscrição ${licence.stripeSubscriptionId}. Motivo: ${text}`,
      ).catch((e: any) => this.logger.error(`alert to a platform administrator not sent: ${e?.message}`));
    }
  }
}
