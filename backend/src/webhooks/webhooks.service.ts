import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../common/prisma/prisma.service';
import { boolStrict, required, text } from '../common/utils/input';
import { onDomainEvent } from '../common/events/domain-events';
import { isInternalHost, postPublic } from '../common/net/public-http';
import { LicensingService } from '../licensing/licensing.service';
import * as crypto from 'crypto';

export const API_ACCESS_ADDON_KEY = 'api_access';

// Minutes to wait before each new attempt; after the last one the delivery is given up.
export const RETRY_DELAYS_MIN = [1, 5, 30, 120, 720];
const DISABLE_AFTER_FAILED_DELIVERIES = 10;

export const WEBHOOK_EVENTS = [
  'risk.created',
  'risk.high',
  'risk.treatment_updated',
  'task.overdue',
  'task.completed',
  'capa.overdue',
  'capa.completed',
  'evidence.expiring',
  'evidence.approved',
  'audit.started',
  'audit.completed',
  'finding.created',
  'vendor.assessment_completed',
  'policy.approved',
  'dsar.received',
  'breach.reported',
  'incident.created',
  'incident.resolved',
];

const MAX_EVENTS = 50;
// Each event is sent to every active webhook one after the other: a bound on how many there can be.
const MAX_WEBHOOKS = 25;

// Delivery URLs must be public http(s) endpoints, without credentials in the URL.
function assertPublicHttpUrl(raw: string): string {
  let u: URL;
  try { u = new URL(raw); } catch { throw new BadRequestException('URL do webhook inválido'); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new BadRequestException('O URL do webhook tem de ser http(s)');
  if (u.username || u.password) throw new BadRequestException('O URL do webhook não pode conter credenciais');
  if (isInternalHost(u.hostname)) {
    throw new BadRequestException('O URL do webhook não pode apontar para um endereço interno');
  }
  return u.toString();
}

@Injectable()
export class WebhooksService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WebhooksService.name);
  private unsubscribe?: () => void;

  constructor(private prisma: PrismaService, private licensing: LicensingService) {}

  onModuleInit() {
    this.unsubscribe = onDomainEvent((organizationId, event, data) => this.fire(organizationId, event, data));
  }

  onModuleDestroy() {
    this.unsubscribe?.();
  }

  /** Setting webhooks up is open to everyone; sending requires the API Access add-on. */
  async features(organizationId: string) {
    return { addon: await this.licensing.hasActiveAddon(organizationId, API_ACCESS_ADDON_KEY) };
  }

  // ── CRUD ──────────────────────────────────────────────────────

  /** The signing secret goes only to who can change webhooks. */
  async list(organizationId: string, canManage = false) {
    const webhooks = await (this.prisma as any).webhook.findMany({
      where: { organizationId },
      include: {
        deliveries: {
          orderBy: { deliveredAt: 'desc' },
          take: 5,
          select: { id: true, event: true, success: true, deliveredAt: true, statusCode: true, errorMsg: true, attempts: true, nextAttemptAt: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return canManage ? webhooks : webhooks.map(({ secret: _secret, ...webhook }: any) => webhook);
  }

  // Only name / url / secret / events / isActive can be written from a request. organizationId, createdById,
  // failureCount, lastTriggeredAt, id… are never taken from the body.
  private changes(dto: any, creating: boolean) {
    const data: any = {};
    if (creating || dto?.name !== undefined) data.name = required(dto?.name, 'Nome', 200);
    if (creating || dto?.url !== undefined) data.url = assertPublicHttpUrl(required(dto?.url, 'URL', 2000));
    if (dto?.events !== undefined) {
      if (!Array.isArray(dto.events)) throw new BadRequestException('events deve ser uma lista');
      if (dto.events.length > MAX_EVENTS) throw new BadRequestException(`No máximo ${MAX_EVENTS} eventos`);
      const bad = dto.events.filter((e: unknown) => !WEBHOOK_EVENTS.includes(e as string));
      if (bad.length) throw new BadRequestException(`Evento(s) inválido(s): ${bad.map(String).join(', ')}`);
      data.events = [...new Set<string>(dto.events)];
    }
    if (dto?.isActive !== undefined) data.isActive = boolStrict(dto.isActive, 'isActive');
    const secret = dto?.secret !== undefined ? text(dto.secret, 200) : null;
    if (secret) {
      if (secret.length < 8) throw new BadRequestException('O secret deve ter pelo menos 8 caracteres');
      data.secret = secret;
    }
    return data;
  }

  async create(organizationId: string, userId: string, dto: any) {
    const data = this.changes(dto, true);
    if ((await (this.prisma as any).webhook.count({ where: { organizationId } })) >= MAX_WEBHOOKS) {
      throw new BadRequestException(`No máximo ${MAX_WEBHOOKS} webhooks; elimine um que já não use`);
    }
    return (this.prisma as any).webhook.create({
      data: {
        ...data,
        organizationId,
        createdById: userId,
        secret: data.secret || crypto.randomBytes(16).toString('hex'),
        events: data.events ?? [],
        isActive: data.isActive ?? true,
      },
    });
  }

  async update(id: string, organizationId: string, dto: any) {
    const w = await (this.prisma as any).webhook.findFirst({ where: { id, organizationId } });
    if (!w) throw new NotFoundException('Webhook not found');
    const data = this.changes(dto, false);
    // Switching it on again is a fresh start: the count of events that never got through (which switched it off) restarts.
    if (data.isActive === true) data.failureCount = 0;
    return (this.prisma as any).webhook.update({ where: { id }, data });
  }

  async remove(id: string, organizationId: string) {
    const w = await (this.prisma as any).webhook.findFirst({ where: { id, organizationId } });
    if (!w) throw new NotFoundException('Webhook not found');
    await (this.prisma as any).webhook.deleteMany({ where: { id, organizationId } });
    return w;
  }

  async getEventList() {
    return WEBHOOK_EVENTS;
  }

  // ── Delivery ──────────────────────────────────────────────────

  /** Send an event to every active webhook of the organisation that asked for it. */
  async fire(organizationId: string, event: string, data: Record<string, unknown>) {
    const webhooks = await (this.prisma as any).webhook.findMany({
      where: { organizationId, isActive: true, events: { has: event } },
    });
    if (!webhooks.length || !(await this.features(organizationId)).addon) return;

    const payload = { event, timestamp: new Date().toISOString(), data };
    for (const webhook of webhooks) {
      // The next attempt is booked before sending, so a restart in the middle does not lose the event.
      const delivery = await (this.prisma as any).webhookDelivery.create({
        data: { webhookId: webhook.id, event, payload, success: false, attempts: 0, nextAttemptAt: this.minutesFromNow(RETRY_DELAYS_MIN[0]) },
      });
      await this.attempt(webhook, delivery);
    }
  }

  @Cron('* * * * *')
  async retryDue() {
    const due = await (this.prisma as any).webhookDelivery.findMany({
      where: { success: false, nextAttemptAt: { lte: new Date() } },
      include: { webhook: true },
      orderBy: { nextAttemptAt: 'asc' },
      take: 50,
    });
    for (const delivery of due) {
      // Claim it, so that a second instance does not send the same one.
      const claimed = await (this.prisma as any).webhookDelivery.updateMany({
        where: { id: delivery.id, nextAttemptAt: delivery.nextAttemptAt },
        data: { nextAttemptAt: this.minutesFromNow(10) },
      });
      if (!claimed.count) continue;
      const { webhook } = delivery;
      if (!webhook.isActive || !(await this.features(webhook.organizationId)).addon) {
        await (this.prisma as any).webhookDelivery.update({ where: { id: delivery.id }, data: { nextAttemptAt: null } });
        continue;
      }
      await this.attempt(webhook, delivery).catch((e) => this.logger.warn(`Webhook ${webhook.id}: ${e.message}`));
    }
  }

  private minutesFromNow(minutes: number) {
    return new Date(Date.now() + minutes * 60_000);
  }

  private async attempt(webhook: any, delivery: any) {
    const body = JSON.stringify({ id: delivery.id, ...delivery.payload });
    const timestamp = new Date().toISOString();
    // The signature covers the time of sending too, so an old message cannot be replayed as new.
    const signature = webhook.secret
      ? `sha256=${crypto.createHmac('sha256', webhook.secret).update(`${timestamp}.${body}`).digest('hex')}`
      : '';

    let statusCode: number | null = null;
    let errorMsg: string | null = null;
    try {
      statusCode = await postPublic(webhook.url, {
        'Content-Type': 'application/json',
        'User-Agent': 'iComply-Webhooks/1.0',
        'X-iComply-Event': delivery.event,
        'X-iComply-Delivery': delivery.id,
        'X-iComply-Timestamp': timestamp,
        'X-iComply-Signature': signature,
      }, body);
    } catch (err: any) {
      errorMsg = String(err?.message ?? err).slice(0, 300);
    }

    const success = statusCode !== null && statusCode >= 200 && statusCode < 300;
    const attempts = delivery.attempts + 1;
    const wait = success ? undefined : RETRY_DELAYS_MIN[attempts - 1];
    await (this.prisma as any).webhookDelivery.update({
      where: { id: delivery.id },
      data: {
        statusCode, success, errorMsg, attempts,
        deliveredAt: new Date(),
        nextAttemptAt: wait === undefined ? null : this.minutesFromNow(wait),
      },
    });

    const givenUp = !success && wait === undefined;
    await (this.prisma as any).webhook.update({
      where: { id: webhook.id },
      data: {
        lastTriggeredAt: new Date(),
        ...(success && { failureCount: 0 }),
        ...(givenUp && { failureCount: { increment: 1 } }),
        // Switched off after too many events that never got through.
        ...(givenUp && webhook.failureCount + 1 >= DISABLE_AFTER_FAILED_DELIVERIES && { isActive: false }),
      },
    });
  }
}
