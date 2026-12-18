// Reminders of the two deadlines the law sets (Lei n.º 93/2021): acknowledging the report within 7 days and telling
// the reporter what was done within 3 months. A reference and a date, to who has the case.
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../common/prisma/prisma.service';
import { WhistleblowAlertsService } from './whistleblow-alerts.service';
import { WhistleblowChannelService } from './whistleblow-channel.service';

const DAY = 86_400_000;

/** Days ahead of each reminder, the furthest first. */
export const REMINDERS = { ack: [4, 2, 1], resolution: [30, 14, 7, 3, 1] };
/** Past the date: every day for a week, then once a week, until it is dealt with. */
export const DAILY_FOR = 7;
/** Days late from which the administrators hear of it too. */
export const ESCALATE_AFTER = 7;

const daysLate = (deadline: Date, now: Date) => Math.floor((now.getTime() - deadline.getTime()) / DAY);

/**
 * The reminder that is due now, if it has not been sent: `D<days>` ahead of the date, `O<days late>` past it. What was
 * sent is kept with the date it was about, so a deadline that was moved starts again.
 */
export function reminderDue(deadline: Date, sent: string | null, ahead: number[], now: Date): string | null {
  const date = deadline.toISOString().slice(0, 10);
  const [code, about] = (sent ?? '').split('@');
  const last = about === date ? code : '';
  const left = deadline.getTime() - now.getTime();

  if (left < 0) {
    const late = daysLate(deadline, now);
    const step = late < DAILY_FOR ? late : late - (late % DAILY_FOR);
    return !last.startsWith('O') || step > Number(last.slice(1)) ? `O${step}@${date}` : null;
  }
  const due = [...ahead].reverse().find((days) => left <= days * DAY);
  if (due === undefined) return null;
  return !last.startsWith('D') || due < Number(last.slice(1)) ? `D${due}@${date}` : null;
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
    const reports = await this.prisma.whistleblowReport.findMany({
      where: { status: { in: [...OPEN] }, organization: { isActive: true } },
      select: {
        id: true,
        organizationId: true,
        referenceCode: true,
        status: true,
        ackDeadline: true,
        resolutionDeadline: true,
        deadlineExtended: true,
        extendedUntil: true,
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
        // An extended deadline is the one that counts.
        const answerBy = (report.deadlineExtended && report.extendedUntil) || report.resolutionDeadline;
        const resolution = reminderDue(answerBy, report.resolutionReminderStage, REMINDERS.resolution, at);
        if (resolution) {
          await this.send(report, answerBy, WORDS.resolution, resolution);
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
    const late = stage.startsWith('O') ? Number(stage.slice(1).split('@')[0]) : null;
    const people = await this.channel.watchers(report.organizationId, report.id);
    if (late !== null && late >= ESCALATE_AFTER) {
      const known = new Set(people.map((p) => p.id));
      people.push(...(await this.channel.administrators(report.organizationId)).filter((p) => !known.has(p.id)));
    }
    await this.alerts.send(report.organizationId, people, {
      title: late !== null ? words.overdue : words.ahead,
      message: `Referência ${report.referenceCode}. ${words.label} ${date}.`,
      facts: [['Referência', report.referenceCode], [words.label, date]],
      reportId: report.id,
    });
  }

  private mark(id: string, data: { ackReminderStage?: string; resolutionReminderStage?: string }) {
    return this.prisma.whistleblowReport.update({ where: { id }, data, select: { id: true } });
  }
}
