// Tells the administrators that a data subject request arrived through the public form, in the application and by
// email. Both carry a reference, the kind of request and the deadline: never who asked nor what was written.
// Email follows what each person chose on the notifications screen, as the deadline reminders do.
import { Logger } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { MailService } from '../common/mail/mail.service';
import { emailChannel } from '../notifications/delivery';
import { DSAR_TYPE_PT } from '../reports/report-privacy-incidents';

const logger = new Logger('DsarAlerts');

export interface ReceivedRequest {
  id: string;
  organizationId: string;
  requestType: string;
  dueAt: Date;
}

/** Never throws: the request is already recorded. */
export async function alertDsarReceived(prisma: PrismaService, mail: MailService, request: ReceivedRequest): Promise<void> {
  try {
    const org = await prisma.organization.findUnique({
      where: { id: request.organizationId },
      select: {
        isActive: true,
        users: {
          where: { role: { in: ['ADMIN', 'SUPER_ADMIN'] }, status: 'ACTIVE' },
          select: { id: true, email: true, notificationSettings: true },
        },
      },
    });
    if (!org?.isActive || !org.users.length) {
      logger.warn(`Nobody to alert of a data subject request in organisation ${request.organizationId}`);
      return;
    }

    const reference = request.id.substring(0, 8).toUpperCase();
    const due = request.dueAt.toLocaleDateString('pt-PT', { timeZone: 'Europe/Lisbon' });
    const title = 'Novo pedido de titular de dados';

    for (const person of org.users) {
      const channel = emailChannel(person.notificationSettings);
      const notice = await prisma.notification.create({
        data: {
          ...(channel === 'later' && person.email && { emailPending: true }),
          organizationId: request.organizationId,
          userId: person.id,
          type: 'SYSTEM',
          title,
          message: `Pedido ${reference}: prazo de resposta ${due}.`,
          entityType: 'DataSubjectRequest',
          entityId: request.id,
        },
      });
      if (!person.email || channel !== 'now') continue;
      try {
        await mail.sendTicketEmail(person.email, `${title} — iComply`, {
          heading: title,
          facts: [['Pedido', reference], ['Tipo', DSAR_TYPE_PT[request.requestType] ?? request.requestType], ['Prazo de resposta', due]],
          url: mail.appLink('/gdpr?tab=dsar'),
          cta: 'Abrir pedidos',
          footer: 'iComply Governance Operating System. Os dados do titular só se consultam na plataforma.',
        });
        // without a mail provider nothing left, so nothing is marked as sent
        if (mail.getMode() !== 'stub') await prisma.notification.update({ where: { id: notice.id }, data: { emailSent: true } });
      } catch (e: any) {
        logger.warn(`Data subject request alert email failed: ${e?.message}`);
      }
    }
  } catch (e: any) {
    logger.error(`Data subject request alert failed for organisation ${request.organizationId}: ${e?.message}`);
  }
}
