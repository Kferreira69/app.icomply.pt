// Reminders of the two deadlines the law sets (Lei n.º 93/2021): acknowledging the report within 7 days and telling
// the reporter what was done within 3 months. A reference and a date, to who has the case.
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../common/prisma/prisma.service';
import { WhistleblowAlertsService } from './whistleblow-alerts.service';
import { WhistleblowChannelService } from './whistleblow-channel.service';

const DAY = 86_400_000;

/** Days ahead of each reminder, the furthest first. Once past the date, one more. */
export const REMINDERS = { ack: [2], resolution: [14, 3] };

/** The reminder that is due now, if it has not been sent: `D<days>` ahead of the date, then `OVERDUE`. */
export function reminderDue(deadline: Date, sent: string | null, ahead: number[], now: Date): string | null {
  const left = deadline.getTime() - now.getTime();
  const stages = [...ahead.map((days) => `D${days}`), 'OVERDUE'];
  const due = left < 0 ? 'OVERDUE' : [...ahead].reverse().find((days) => left <= days * DAY);
  if (due === undefined) return null;
  const stage = due === 'OVERDUE' ? due : `D${due}`;
  return stages.indexOf(stage) > stages.indexOf(sent ?? '') ? stage : null;
}

const OPEN = ['RECEIVED', 'ACKNOWLEDGED', 'UNDER_INVESTIGATION'] as const;

// What each reminder says, before the date and once past it.
const WORDS = {
  ack: {
    label: 'Acusar a receção até',
    ahead: 'Denúncia por acusar a receção: o prazo está a acabar',
    overdue: 'Denúncia por acusar a receção, fora de prazo',
  },
  resolution: {
    label: 'Informar o denunciante até',
    ahead: 'Denúncia a aproximar-se do prazo de resposta ao denunciante',
    overdue: 'Denúncia fora do prazo de resposta ao denunciante',
  },
};

@Injectable()
export class WhistleblowRemindersService {
  private readonly logger = new Logger(WhistleblowRemindersService.name);

  constructor(
    private prisma: PrismaService,
    private channel: WhistleblowChannelService,
    private alerts: WhistleblowAlertsService,
  ) {}

  @Cron('40 7 * * *')
  async remind(now = new Date()) {
    const at = now instanceof Date ? now : new Date();
    const within = (days: number) => ({ lte: new Date(at.getTime() + days * DAY) });
    const reports = await this.prisma.whistleblowReport.findMany({
      where: {
        status: { in: [...OPEN] },
        organization: { isActive: true },
        OR: [
          { status: 'RECEIVED', ackDeadline: within(REMINDERS.ack[0]) },
          { resolutionDeadline: within(REMINDERS.resolution[0]) },
        ],
      },
      select: {
        id: true,
        organizationId: true,
        referenceCode: true,
        status: true,
        ackDeadline: true,
        resolutionDeadline: true,
        ackReminderStage: true,
        resolutionReminderStage: true,
      },
    });

    let sent = 0;
    for (const report of reports) {
      try {
        const ack = report.status === 'RECEIVED'
          ? reminderDue(report.ackDeadline, report.ackReminderStage, REMINDERS.ack, at)
          : null;
        if (ack) {
          await this.send(report, report.ackDeadline, WORDS.ack, ack);
          await this.mark(report.id, { ackReminderStage: ack });
          sent++;
        }
        const resolution = reminderDue(report.resolutionDeadline, report.resolutionReminderStage, REMINDERS.resolution, at);
        if (resolution) {
          await this.send(report, report.resolutionDeadline, WORDS.resolution, resolution);
          await this.mark(report.id, { resolutionReminderStage: resolution });
          sent++;
        }
      } catch (e: any) {
        this.logger.error(`Whistleblowing reminder failed for report ${report.id}: ${e?.message}`);
      }
    }
    return sent;
  }

  private async send(
    report: { id: string; organizationId: string; referenceCode: string },
    deadline: Date,
    words: typeof WORDS.ack,
    stage: string,
  ) {
    const date = deadline.toLocaleDateString('pt-PT', {
      timeZone: 'Europe/Lisbon', day: '2-digit', month: '2-digit', year: 'numeric',
    });
    await this.alerts.send(report.organizationId, await this.channel.watchers(report.organizationId, report.id), {
      title: stage === 'OVERDUE' ? words.overdue : words.ahead,
      message: `Referência ${report.referenceCode}. ${words.label} ${date}.`,
      facts: [['Referência', report.referenceCode], [words.label, date]],
      reportId: report.id,
    });
  }

  private mark(id: string, data: { ackReminderStage?: string; resolutionReminderStage?: string }) {
    return this.prisma.whistleblowReport.update({ where: { id }, data, select: { id: true } });
  }
}
