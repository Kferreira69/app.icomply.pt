import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { boolStrict, required, text } from '../common/utils/input';
import * as crypto from 'crypto';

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
];

const MAX_EVENTS = 50;

// Delivery URLs must be public http(s) endpoints, without credentials in the URL.
function assertPublicHttpUrl(raw: string): string {
  let u: URL;
  try { u = new URL(raw); } catch { throw new BadRequestException('URL do webhook inválido'); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new BadRequestException('O URL do webhook tem de ser http(s)');
  if (u.username || u.password) throw new BadRequestException('O URL do webhook não pode conter credenciais');
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const privateV4 = /^(0\.|10\.|127\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;
  const isPrivateV6 = host.includes(':') && /^(::1?$|f[cd][0-9a-f]{2}:|fe[89ab][0-9a-f]:|::ffff:)/.test(host);
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')
    || privateV4.test(host) || isPrivateV6) {
    throw new BadRequestException('O URL do webhook não pode apontar para um endereço interno');
  }
  return u.toString();
}

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

  constructor(private prisma: PrismaService) {}

  // ── CRUD ──────────────────────────────────────────────────────

  async list(organizationId: string) {
    return (this.prisma as any).webhook.findMany({
      where: { organizationId },
      include: {
        deliveries: { orderBy: { deliveredAt: 'desc' }, take: 5, select: { id: true, event: true, success: true, deliveredAt: true, statusCode: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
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

  /** Fire an event to all active webhooks subscribed to it */
  async fire(organizationId: string, event: string, payload: Record<string, any>) {
    const webhooks = await (this.prisma as any).webhook.findMany({
      where: { organizationId, isActive: true, events: { has: event } },
    });

    for (const wh of webhooks) {
      this.deliver(wh, event, payload).catch(e => this.logger.warn(`Webhook ${wh.id} error: ${e.message}`));
    }
  }

  private async deliver(wh: any, event: string, payload: Record<string, any>) {
    const body = JSON.stringify({ event, timestamp: new Date().toISOString(), data: payload });
    const signature = wh.secret
      ? `sha256=${crypto.createHmac('sha256', wh.secret).update(body).digest('hex')}`
      : undefined;

    let statusCode: number | null = null;
    let success = false;
    let errorMsg: string | undefined;

    try {
      const res = await fetch(wh.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-iComply-Event': event,
          'X-iComply-Signature': signature || '',
          'X-iComply-Timestamp': new Date().toISOString(),
          'User-Agent': 'iComply-Webhooks/1.0',
        },
        body,
        signal: AbortSignal.timeout(10000), // 10s timeout
      });
      statusCode = res.status;
      success = res.status >= 200 && res.status < 300;
    } catch (err: any) {
      errorMsg = err.message;
    }

    // Log delivery
    await (this.prisma as any).webhookDelivery.create({
      data: { webhookId: wh.id, event, payload, statusCode, success, errorMsg },
    });

    // Update failure count and lastTriggeredAt
    await (this.prisma as any).webhook.update({
      where: { id: wh.id },
      data: {
        lastTriggeredAt: new Date(),
        failureCount: success ? 0 : { increment: 1 },
        // Auto-disable after 10 consecutive failures
        ...((!success && wh.failureCount >= 9) && { isActive: false }),
      },
    });
  }
}
