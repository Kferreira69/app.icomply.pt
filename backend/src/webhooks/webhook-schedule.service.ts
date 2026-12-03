import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../common/prisma/prisma.service';
import { emitDomainEvent } from '../common/events/domain-events';

const DAY = 24 * 60 * 60 * 1000;
const NOTICE_DAYS = 30;

/**
 * Events that come from the calendar rather than from somebody's action. Each run looks only at what crossed
 * the line in the last 24 hours, so nothing is announced twice.
 */
@Injectable()
export class WebhookScheduleService {
  constructor(private prisma: PrismaService) {}

  @Cron('15 7 * * *')
  async announceDue(now = new Date()) {
    const subscribed = await (this.prisma as any).webhook.findMany({
      where: { isActive: true, events: { hasSome: ['task.overdue', 'capa.overdue', 'evidence.expiring'] } },
      select: { organizationId: true },
      distinct: ['organizationId'],
    });
    const since = new Date(now.getTime() - DAY);
    for (const { organizationId } of subscribed) {
      const tasks = await this.prisma.task.findMany({
        where: { project: { organizationId }, dueDate: { gte: since, lt: now }, status: { notIn: ['DONE', 'CANCELLED'] as any } },
        select: { id: true, title: true, status: true, dueDate: true },
      });
      for (const task of tasks) emitDomainEvent(organizationId, 'task.overdue', task);

      const capas = await this.prisma.capa.findMany({
        where: { createdBy: { organizationId }, dueDate: { gte: since, lt: now }, status: { not: 'CLOSED' as any } },
        select: { id: true, title: true, status: true, dueDate: true },
      });
      const records = await (this.prisma as any).capaRecord.findMany({
        where: { organizationId, dueDate: { gte: since, lt: now }, status: { not: 'CLOSED' } },
        select: { id: true, title: true, status: true, dueDate: true },
      });
      for (const capa of [...capas, ...records]) emitDomainEvent(organizationId, 'capa.overdue', capa);

      const evidences = await this.prisma.evidence.findMany({
        where: {
          uploadedBy: { organizationId },
          expiresAt: { gte: new Date(now.getTime() + (NOTICE_DAYS - 1) * DAY), lt: new Date(now.getTime() + NOTICE_DAYS * DAY) },
        },
        select: { id: true, title: true, status: true, expiresAt: true },
      });
      for (const evidence of evidences) emitDomainEvent(organizationId, 'evidence.expiring', evidence);
    }
  }
}
