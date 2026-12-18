// ── Check alerts (AI Labelling add-on) ────────────────────────
// What was published with a notice or a mark is checked from time to time. One summary per person per day, to
// whoever answers for the content or to the administrators, a week before the check and again once it is late.
// References and dates only.
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../common/prisma/prisma.service';
import { MailService } from '../common/mail/mail.service';
import { LicensingService } from '../licensing/licensing.service';
import { emailChannel } from '../notifications/delivery';
import { dayOf, today } from '../vulnerabilities/vulnerability-rules';
import { AI_LABELLING_ADDON_KEY, contentRef, REMINDER_DAYS } from './ai-labelling.rules';

const STAGE_PT = { SOON: 'verificação a aproximar-se', OVERDUE: 'verificação em atraso' } as const;
type Stage = keyof typeof STAGE_PT;
const dayPt = (d: Date) => dayOf(d).split('-').reverse().join('/');

/** The alert that is due, or null when it was already sent. */
export function checkStage(row: { nextCheckAt: Date | null; reminderStage: string | null }, now = new Date()): Stage | null {
  if (!row.nextCheckAt) return null;
  const left = (Date.parse(dayOf(row.nextCheckAt)) - Date.parse(today(now))) / 86400000;
  if (left < 0) return row.reminderStage === 'OVERDUE' ? null : 'OVERDUE';
  return left <= REMINDER_DAYS && !row.reminderStage ? 'SOON' : null;
}

@Injectable()
export class AiLabellingRemindersService {
  private readonly logger = new Logger(AiLabellingRemindersService.name);

  constructor(
    private prisma: PrismaService,
    private mail: MailService,
    private licensing: LicensingService,
  ) {}

  @Cron('5 8 * * *')
  async remind(now = new Date()) {
    const at = now instanceof Date ? now : new Date();
    const horizon = new Date(Date.parse(`${today(at)}T23:59:59Z`) + REMINDER_DAYS * 86400000);
    const db = this.prisma as any;
    const rows: any[] = await db.aiContentItem.findMany({
      // a date is only set while a version is published, even with a newer draft under way
      where: { nextCheckAt: { lte: horizon } },
      include: { owner: { select: { id: true, email: true, status: true, notificationSettings: true } } },
      orderBy: { nextCheckAt: 'asc' },
    });

    const byOrg = new Map<string, any[]>();
    for (const row of rows) {
      const stage = checkStage(row, at);
      if (!stage) continue;
      byOrg.set(row.organizationId, [...(byOrg.get(row.organizationId) ?? []), { ...row, stage }]);
    }

    let sent = 0;
    for (const [organizationId, items] of byOrg) {
      try {
        // left unmarked: the alert goes out if the add-on is switched on again
        if (!(await this.licensing.hasActiveAddon(organizationId, AI_LABELLING_ADDON_KEY))) continue;
        const org = await db.organization.findUnique({
          where: { id: organizationId },
          select: { isActive: true, users: { where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true, email: true, notificationSettings: true } } },
        });
        if (!org?.isActive) continue;

        const perPerson = new Map<string, { person: { id: string; email: string | null; notificationSettings?: unknown }; items: any[] }>();
        for (const item of items) {
          const owner = item.owner?.status === 'ACTIVE' ? item.owner : null;
          for (const person of owner ? [owner] : org.users) {
            const entry = perPerson.get(person.id) ?? { person, items: [] };
            entry.items.push(item);
            perPerson.set(person.id, entry);
          }
        }

        const title = 'Rótulos de IA a verificar';
        for (const { person, items: mine } of perPerson.values()) {
          const channel = emailChannel(person.notificationSettings);
          await db.notification.create({
            data: {
              ...(channel === 'later' && person.email && { emailPending: true }),
              organizationId,
              userId: person.id,
              type: 'SYSTEM',
              title,
              message: mine.map((i) => `${contentRef(i.number)}: ${STAGE_PT[i.stage as Stage]}`).join(', '),
              entityType: 'AiContentItem',
            },
          });
          if (person.email && channel === 'now') {
            await this.mail.sendTicketEmail(person.email, `${title} — iComply`, {
              heading: title,
              facts: mine.slice(0, 15).map((i): [string, string] => [
                contentRef(i.number), `${STAGE_PT[i.stage as Stage]} · ${dayPt(i.nextCheckAt)}`,
              ]),
              url: this.mail.appLink('/ai-labelling'),
              cta: 'Abrir a rotulagem de IA',
              footer: 'iComply Governance Operating System',
            }).catch((e) => this.logger.warn(`Reminder email failed: ${e?.message}`));
          }
        }

        for (const stage of ['SOON', 'OVERDUE']) {
          const ids = items.filter((i) => i.stage === stage).map((i) => i.id);
          if (ids.length) await db.aiContentItem.updateMany({ where: { id: { in: ids } }, data: { reminderStage: stage } });
        }
        sent += items.length;
      } catch (e: any) {
        this.logger.error(`AI labelling check alerts failed for organisation ${organizationId}: ${e?.message}`);
      }
    }
    return sent;
  }
}
