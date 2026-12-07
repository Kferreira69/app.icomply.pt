// ── Review alerts (FRIA Engine add-on) ────────────────────────
// Art. 27(2): the assessment is kept up to date. One summary per person per day, to whoever follows it or to the
// administrators, 30 days before the review date and again once it has passed. References and dates only.
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../common/prisma/prisma.service';
import { MailService } from '../common/mail/mail.service';
import { LicensingService } from '../licensing/licensing.service';
import { dayOf, today } from '../vulnerabilities/vulnerability-rules';
import { FRIA_ADDON_KEY, friaRef, REVIEW_NOTICE_DAYS, reviewDue } from './fria-rules';
import { emailChannel } from '../notifications/delivery';

const STAGE_PT = { SOON: 'revisão a aproximar-se', OVERDUE: 'revisão em atraso' } as const;
const dayPt = (d: Date) => dayOf(d).split('-').reverse().join('/');

@Injectable()
export class FriaRemindersService {
  private readonly logger = new Logger(FriaRemindersService.name);

  constructor(
    private prisma: PrismaService,
    private mail: MailService,
    private licensing: LicensingService,
  ) {}

  @Cron('55 7 * * *')
  async remind(now = new Date()) {
    const at = now instanceof Date ? now : new Date();
    const horizon = new Date(Date.parse(`${today(at)}T23:59:59Z`) + REVIEW_NOTICE_DAYS * 86400000);
    const db = this.prisma as any;
    const rows: any[] = await db.fria.findMany({
      where: { status: 'APPROVED', nextReviewAt: { lte: horizon } },
      include: { owner: { select: { id: true, email: true, status: true, notificationSettings: true } } },
      orderBy: { nextReviewAt: 'asc' },
    });

    const byOrg = new Map<string, any[]>();
    for (const row of rows) {
      const stage = reviewDue(row, at);
      if (!stage) continue;
      byOrg.set(row.organizationId, [...(byOrg.get(row.organizationId) ?? []), { ...row, stage }]);
    }

    let sent = 0;
    for (const [organizationId, items] of byOrg) {
      try {
        // left unmarked: the alert goes out if the add-on is switched on again
        if (!(await this.licensing.hasActiveAddon(organizationId, FRIA_ADDON_KEY))) continue;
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

        const title = 'Avaliações de direitos fundamentais a rever';
        for (const { person, items: mine } of perPerson.values()) {
          const channel = emailChannel(person.notificationSettings);
          await db.notification.create({
            data: {
              ...(channel === 'later' && person.email && { emailPending: true }),
              organizationId,
              userId: person.id,
              type: 'SYSTEM',
              title,
              message: mine.map((i) => `${friaRef(i.number)}: ${STAGE_PT[i.stage as keyof typeof STAGE_PT]}`).join(', '),
              entityType: 'Fria',
            },
          });
          if (person.email && channel === 'now') {
            await this.mail.sendTicketEmail(person.email, `${title} — iComply`, {
              heading: title,
              facts: mine.slice(0, 15).map((i): [string, string] => [
                friaRef(i.number), `${STAGE_PT[i.stage as keyof typeof STAGE_PT]} · ${dayPt(i.nextReviewAt)}`,
              ]),
              url: this.mail.appLink('/fria'),
              cta: 'Abrir avaliações',
              footer: 'iComply Governance Operating System',
            }).catch((e) => this.logger.warn(`Reminder email failed: ${e?.message}`));
          }
        }

        for (const stage of ['SOON', 'OVERDUE']) {
          const ids = items.filter((i) => i.stage === stage).map((i) => i.id);
          if (ids.length) await db.fria.updateMany({ where: { id: { in: ids } }, data: { reminderStage: stage } });
        }
        sent += items.length;
      } catch (e: any) {
        this.logger.error(`FRIA review alerts failed for organisation ${organizationId}: ${e?.message}`);
      }
    }
    return sent;
  }
}
