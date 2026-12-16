// ── Collecting the official sources and alerting ──────────────
// Collection runs only while some organisation has the add-on. It sends nothing about any customer: it reads
// public feeds at fixed addresses.

import { inForceWhere } from '../licensing/addon-validity';
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../common/prisma/prisma.service';
import { MailService } from '../common/mail/mail.service';
import { LicensingService } from '../licensing/licensing.service';
import { toItem } from './classify';
import { parseFeed } from './feed-parser';
import { FeedSource, REGULATORY_ADDON_KEY, SOURCES, sourceLabel } from './sources';
import { itemsFor, watchOf } from './watch';
import { emailChannel } from '../notifications/delivery';

const TIMEOUT_MS = 25_000;
const MAX_BYTES = 5_000_000;
/** "Update now" does nothing more often than this. */
export const MIN_MINUTES_BETWEEN_RUNS = 30;

const AT_ONCE = 6;

/** In the encoding the document declares; UTF-8 when it says nothing or something unknown. */
export function decode(bytes: ArrayBuffer): string {
  const head = new TextDecoder('latin1').decode(bytes.slice(0, 200));
  const declared = /encoding\s*=\s*["']([A-Za-z0-9_-]+)["']/.exec(head)?.[1];
  try {
    return new TextDecoder(declared ?? 'utf-8').decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

// reasons for the log and the source status; they never reach a person's screen
const unreadable = (reason: string) => new Error(reason);

@Injectable()
export class RegulatoryMonitorService {
  private readonly logger = new Logger(RegulatoryMonitorService.name);
  private running: Promise<number> | null = null;

  constructor(
    private prisma: PrismaService,
    private mail: MailService,
    private licensing: LicensingService,
  ) {}

  private get db() {
    return this.prisma as any;
  }

  /** The only way out to the network; the address always comes from SOURCES. */
  async download(url: string, page = false): Promise<string> {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'User-Agent': 'iComply-RegulatoryMonitor/1.0', Accept: page ? 'text/html' : 'application/rss+xml, application/atom+xml, application/xml, text/xml' },
    });
    if (res.status !== 200) throw unreadable(`HTTP ${res.status}`);
    if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) throw unreadable('resposta demasiado grande');
    const bytes = await res.arrayBuffer();
    if (bytes.byteLength > MAX_BYTES) throw unreadable('resposta demasiado grande');
    const body = decode(bytes);
    if (!page && !/<(rss|feed|rdf:RDF)[\s>]/.test(body.slice(0, 3000))) throw unreadable('a resposta não é um feed');
    return body;
  }

  /** New rows stored for one source. One address failing does not stop the others. */
  private async collectSource(source: FeedSource, now: Date): Promise<number> {
    const items = new Map<string, NonNullable<ReturnType<typeof toItem>>>();
    const errors: string[] = [];
    let answered = 0;
    for (const url of source.urls) {
      try {
        const body = await this.download(url, !!source.page);
        const entries = source.page ? source.page(body) : parseFeed(body);
        // a page that changed its layout would otherwise look like a day without news
        if (source.page && !entries.length) throw unreadable('não foi possível ler a página');
        for (const entry of entries) {
          const item = toItem(source, entry, now);
          if (item) items.set(item.id, item);
        }
        answered += 1;
      } catch (e: any) {
        errors.push(String(e?.message ?? e).slice(0, 200));
      }
    }
    const added: number = items.size
      ? (await this.db.regulatoryFeedItem.createMany({ data: [...items.values()], skipDuplicates: true })).count
      : 0;

    const status = {
      lastRunAt: now,
      lastError: errors.length ? errors.join('; ') : null,
      lastNewItems: added,
      ...(answered ? { lastSuccessAt: now } : {}),
    };
    await this.db.regulatorySourceStatus.upsert({
      where: { sourceKey: source.key },
      create: { sourceKey: source.key, ...status },
      update: status,
    });
    if (errors.length) this.logger.warn(`Regulatory source ${source.key}: ${status.lastError}`);
    return added;
  }

  /** Reads every source. Calls made while one is running share its result. */
  collect(now = new Date()): Promise<number> {
    if (!this.running) {
      this.running = (async () => {
        let added = 0;
        for (let i = 0; i < SOURCES.length; i += AT_ONCE) {
          const counts = await Promise.all(SOURCES.slice(i, i + AT_ONCE).map((source) =>
            this.collectSource(source, now).catch((e: any) => {
              this.logger.error(`Regulatory source ${source.key} failed: ${e?.message}`);
              return 0;
            })));
          added += counts.reduce((a, b) => a + b, 0);
        }
        return added;
      })().finally(() => { this.running = null; });
    }
    return this.running;
  }

  /** Starts a collection, without waiting for it, unless one was done in the last few minutes. */
  async collectIfDue(now = new Date()) {
    const last = await this.db.regulatorySourceStatus.findFirst({ orderBy: { lastRunAt: 'desc' } });
    if (last?.lastRunAt && now.getTime() - last.lastRunAt.getTime() < MIN_MINUTES_BETWEEN_RUNS * 60_000) {
      return { started: false };
    }
    void this.collect(now).catch((e: any) => this.logger.error(`Regulatory collection failed: ${e?.message}`));
    return { started: true };
  }

  private async anyoneSubscribed() {
    return (await this.db.licenseAddon.count({ where: { addonKey: REGULATORY_ADDON_KEY, ...inForceWhere() } })) > 0;
  }

  // three times a day: the Diário da República feed only holds the current day
  @Cron('10 7,13,19 * * *')
  async scheduledCollect() {
    if (!(await this.anyoneSubscribed())) return;
    const added = await this.collect();
    this.logger.log(`Regulatory sources read: ${added} new publications`);
  }

  /** One summary a day to the administrators of each organisation that asked for it. */
  @Cron('30 7 * * *')
  async alert(now = new Date()) {
    const at = now instanceof Date ? now : new Date();
    const watches: any[] = await this.db.regulatoryWatch.findMany({ where: { emailAlerts: true } });
    let sent = 0;
    for (const row of watches) {
      try {
        // left unmarked: the alert goes out if the add-on is switched on again
        if (!(await this.licensing.hasActiveAddon(row.organizationId, REGULATORY_ADDON_KEY))) continue;
        const org = await this.db.organization.findUnique({
          where: { id: row.organizationId },
          select: { isActive: true, users: { where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true, email: true, notificationSettings: true } } },
        });
        if (!org?.isActive || !org.users.length) continue;

        const watch = watchOf(row);
        const since = row.lastAlertAt ?? row.updatedAt;
        const items: any[] = await this.db.regulatoryFeedItem.findMany({
          where: { AND: [itemsFor(watch), { createdAt: { gt: since, lte: at } }] },
          orderBy: { publishedAt: 'desc' },
        });
        if (!items.length) continue;

        const title = 'Novas publicações regulatórias';
        const message = items.length === 1
          ? '1 publicação nova nos temas que acompanha'
          : `${items.length} publicações novas nos temas que acompanha`;
        for (const person of org.users) {
          const channel = emailChannel(person.notificationSettings);
          await this.db.notification.create({
            data: {
              organizationId: row.organizationId, userId: person.id, type: 'SYSTEM', title, message, entityType: 'RegulatoryFeed',
              ...(channel === 'later' && person.email && { emailPending: true }),
            },
          });
          if (person.email && channel === 'now') {
            await this.mail.sendTicketEmail(person.email, `${title} — iComply`, {
              heading: message,
              facts: items.slice(0, 15).map((i): [string, string] => [sourceLabel(i.source), i.title]),
              url: this.mail.appLink('/regulatory-feed'),
              cta: 'Ver publicações',
              footer: 'iComply Governance Operating System',
            }).catch((e) => this.logger.warn(`Regulatory alert email failed: ${e?.message}`));
          }
        }
        await this.db.regulatoryWatch.update({ where: { organizationId: row.organizationId }, data: { lastAlertAt: at } });
        sent += 1;
      } catch (e: any) {
        this.logger.error(`Regulatory alerts failed for organisation ${row.organizationId}: ${e?.message}`);
      }
    }
    return sent;
  }
}
