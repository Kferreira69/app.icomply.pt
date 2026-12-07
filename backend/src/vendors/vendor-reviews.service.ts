// ── Internal reminders for periodic vendor reassessment ──────
// Nothing is sent to the vendor: the organisation's administrators decide whether to send a new questionnaire.
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../common/prisma/prisma.service';
import { MailService } from '../common/mail/mail.service';
import { LicensingService } from '../licensing/licensing.service';
import { hasVendorAddon } from './vendor-addon';
import { emailChannel } from '../notifications/delivery';

export const REMIND_DAYS_BEFORE = 14;
const DAYS = 86400000;

/** One reminder ahead of the date and another once it has passed. */
export function reminderDue(vendor: { nextReviewAt: Date; reviewRemindedAt: Date | null }, now: Date): 'soon' | 'overdue' | null {
  if (vendor.nextReviewAt.getTime() <= now.getTime()) {
    return !vendor.reviewRemindedAt || vendor.reviewRemindedAt < vendor.nextReviewAt ? 'overdue' : null;
  }
  const soon = vendor.nextReviewAt.getTime() - now.getTime() <= REMIND_DAYS_BEFORE * DAYS;
  return soon && !vendor.reviewRemindedAt ? 'soon' : null;
}

@Injectable()
export class VendorReviewsService {
  private readonly logger = new Logger(VendorReviewsService.name);

  constructor(
    private prisma: PrismaService,
    private mail: MailService,
    private licensing: LicensingService,
  ) {}

  @Cron('45 7 * * *')
  async remind(now = new Date()) {
    const at = now instanceof Date ? now : new Date();
    const vendors = await (this.prisma as any).vendor.findMany({
      where: {
        status: { notIn: ['INACTIVE', 'TERMINATED'] },
        nextReviewAt: { lte: new Date(at.getTime() + REMIND_DAYS_BEFORE * DAYS) },
      },
      include: {
        organization: {
          select: { isActive: true, users: { where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true, email: true, notificationSettings: true } } },
        },
      },
    });

    let sent = 0;
    const active = new Map<string, boolean>(); // one lookup per organisation
    for (const vendor of vendors) {
      const kind = reminderDue(vendor, at);
      if (!kind || !vendor.organization?.isActive) continue;
      if (!active.has(vendor.organizationId)) {
        active.set(vendor.organizationId, await hasVendorAddon(this.licensing, vendor.organizationId));
      }
      // left unmarked: the reminder goes out if the add-on is switched on again
      if (!active.get(vendor.organizationId)) continue;
      const when = vendor.nextReviewAt.toLocaleDateString('pt-PT', { timeZone: 'Europe/Lisbon' });
      const title = kind === 'overdue' ? 'Reavaliação de fornecedor em atraso' : 'Reavaliação de fornecedor a aproximar-se';

      try {
        for (const admin of vendor.organization.users) {
          const channel = emailChannel(admin.notificationSettings);
          await this.prisma.notification.create({
            data: {
              ...(channel === 'later' && admin.email && { emailPending: true }),
              organizationId: vendor.organizationId,
              userId: admin.id,
              type: 'SYSTEM',
              title,
              message: `"${vendor.name}": reavaliação marcada para ${when}.`,
              entityType: 'Vendor',
              entityId: vendor.id,
            },
          });
          if (admin.email && channel === 'now') {
            await this.mail.sendTicketEmail(admin.email, `${title} — iComply`, {
              heading: title,
              facts: [['Fornecedor', vendor.name], ['Data da reavaliação', when]],
              url: this.mail.appLink('/vendors'),
              cta: 'Abrir fornecedores',
              footer: 'iComply Governance Operating System',
            }).catch((e) => this.logger.warn(`Reminder email failed: ${e?.message}`));
          }
        }
        await (this.prisma as any).vendor.update({ where: { id: vendor.id }, data: { reviewRemindedAt: at } });
        sent++;
      } catch (e: any) {
        this.logger.error(`Reassessment reminder failed for vendor ${vendor.id}: ${e?.message}`);
      }
    }
    return sent;
  }
}
