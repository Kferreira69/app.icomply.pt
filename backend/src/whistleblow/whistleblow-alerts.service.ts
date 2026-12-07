// Alerts of the whistleblowing channel, in the application and by email. They carry a reference and a date at most:
// this service is never given what was reported nor who reported it, and nothing about the request. They are not
// subject to the notification preferences: the law counts the days (Lei n.º 93/2021).
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { MailService } from '../common/mail/mail.service';

export interface ChannelAlert {
  title: string;
  message: string;
  facts?: Array<[string, string]>;
  cta?: string;
  reportId?: string;
}

@Injectable()
export class WhistleblowAlertsService {
  private readonly logger = new Logger(WhistleblowAlertsService.name);

  constructor(
    private prisma: PrismaService,
    private mail: MailService,
  ) {}

  failed(organizationId: string, error: any) {
    this.logger.error(`Whistleblowing alert failed for organisation ${organizationId}: ${error?.message}`);
  }

  /** Never throws: whatever caused the alert has already happened. */
  async send(organizationId: string, people: Array<{ id: string; email: string }>, alert: ChannelAlert): Promise<void> {
    try {
      if (!people.length) {
        this.logger.warn(`Nobody to alert in organisation ${organizationId}`);
        return;
      }

      // All the in-app alerts first: they do not wait for the mail server.
      const notices = await this.prisma.notification.createManyAndReturn({
        data: people.map((person) => ({
          organizationId,
          userId: person.id,
          type: 'SYSTEM' as const,
          title: alert.title,
          message: alert.message,
          entityType: 'WhistleblowReport',
          entityId: alert.reportId,
        })),
        select: { id: true, userId: true },
      });

      const delivered = await Promise.all(people.map(async (person) => {
        try {
          await this.mail.sendTicketEmail(person.email, `${alert.title} — iComply`, {
            heading: alert.title,
            facts: alert.facts ?? [],
            url: this.mail.appLink('/denuncias'),
            cta: alert.cta ?? 'Abrir denúncias',
            footer: 'iComply Governance Operating System. O conteúdo das denúncias só se consulta na plataforma.',
          });
          return person.id;
        } catch (e: any) {
          this.logger.warn(`Whistleblowing alert email failed: ${e?.message}`);
          return null;
        }
      }));

      // Without a mail provider nothing left, so nothing is marked as sent.
      const sent = new Set(delivered.filter(Boolean));
      const ids = notices.filter((n) => sent.has(n.userId)).map((n) => n.id);
      if (ids.length && this.mail.getMode() !== 'stub') {
        await this.prisma.notification.updateMany({ where: { id: { in: ids } }, data: { emailSent: true } });
      }
    } catch (e: any) {
      this.failed(organizationId, e);
    }
  }
}
