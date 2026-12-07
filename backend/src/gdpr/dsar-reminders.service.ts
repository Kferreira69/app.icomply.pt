// ── DSAR deadline reminders (DSAR Workflows add-on) ──────────
// To the person in charge of the request, or to the administrators when nobody is. Nothing goes to the data subject.
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../common/prisma/prisma.service';
import { MailService } from '../common/mail/mail.service';
import { LicensingService } from '../licensing/licensing.service';
import { CLOSED_STATUSES, hasDsarAddon } from './dsar-common';
import { emailChannel } from '../notifications/delivery';

const DAYS = 86400000;
const ORDER = ['D7', 'D3', 'OVERDUE'];

/** The reminder that is due now, if it has not been sent yet: a week before, three days before, once overdue. */
export function dsarReminderDue(request: { dueAt: Date; reminderStage: string | null }, now: Date): string | null {
  const left = request.dueAt.getTime() - now.getTime();
  const stage = left <= 0 ? 'OVERDUE' : left <= 3 * DAYS ? 'D3' : left <= 7 * DAYS ? 'D7' : null;
  if (!stage) return null;
  return ORDER.indexOf(stage) > ORDER.indexOf(request.reminderStage ?? '') ? stage : null;
}

@Injectable()
export class DsarRemindersService {
  private readonly logger = new Logger(DsarRemindersService.name);

  constructor(
    private prisma: PrismaService,
    private mail: MailService,
    private licensing: LicensingService,
  ) {}

  @Cron('30 7 * * *')
  async remind(now = new Date()) {
    const at = now instanceof Date ? now : new Date();
    const requests = await (this.prisma as any).dataSubjectRequest.findMany({
      where: { status: { notIn: CLOSED_STATUSES }, dueAt: { lte: new Date(at.getTime() + 7 * DAYS) } },
      include: {
        handler: { select: { id: true, email: true, status: true, notificationSettings: true } },
        organization: {
          select: { isActive: true, users: { where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true, email: true, notificationSettings: true } } },
        },
      },
    });

    let sent = 0;
    const active = new Map<string, boolean>(); // one lookup per organisation
    for (const request of requests) {
      const stage = dsarReminderDue(request, at);
      if (!stage || !request.organization?.isActive) continue;
      if (!active.has(request.organizationId)) {
        active.set(request.organizationId, await hasDsarAddon(this.licensing, request.organizationId));
      }
      // left unmarked: the reminder goes out if the add-on is switched on again
      if (!active.get(request.organizationId)) continue;

      const when = request.dueAt.toLocaleDateString('pt-PT', { timeZone: 'Europe/Lisbon' });
      const reference = String(request.id).substring(0, 8).toUpperCase();
      const title = stage === 'OVERDUE' ? 'Pedido de titular fora de prazo' : 'Pedido de titular a aproximar-se do prazo';
      const handler = request.handler?.status === 'ACTIVE' ? request.handler : null;
      const recipients: Array<{ id: string; email: string | null; notificationSettings?: unknown }> = handler ? [handler] : request.organization.users;

      try {
        for (const person of recipients) {
          const channel = emailChannel(person.notificationSettings);
          await this.prisma.notification.create({
            data: {
              ...(channel === 'later' && person.email && { emailPending: true }),
              organizationId: request.organizationId,
              userId: person.id,
              type: 'SYSTEM',
              title,
              message: `Pedido ${reference}: prazo de resposta ${when}.`,
              entityType: 'DataSubjectRequest',
              entityId: request.id,
            },
          });
          if (person.email && channel === 'now') {
            // the email carries the reference only, not who the data subject is
            await this.mail.sendTicketEmail(person.email, `${title} — iComply`, {
              heading: title,
              facts: [['Pedido', reference], ['Prazo de resposta', when]],
              url: this.mail.appLink('/gdpr?tab=dsar'),
              cta: 'Abrir pedidos',
              footer: 'iComply Governance Operating System',
            }).catch((e) => this.logger.warn(`Reminder email failed: ${e?.message}`));
          }
        }
        await (this.prisma as any).dataSubjectRequest.update({ where: { id: request.id }, data: { reminderStage: stage } });
        sent++;
      } catch (e: any) {
        this.logger.error(`DSAR reminder failed for request ${request.id}: ${e?.message}`);
      }
    }
    return sent;
  }
}
