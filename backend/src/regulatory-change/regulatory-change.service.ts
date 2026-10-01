import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { date, oneOf, required, text, textList } from '../common/utils/input';

export const REG_CHANGE_STATUSES = [
  'DETECTED', 'UNDER_ANALYSIS', 'IMPACT_ASSESSED', 'IMPLEMENTATION_PLANNED', 'IMPLEMENTED', 'VERIFIED', 'NOT_APPLICABLE',
] as const;
export const REG_CHANGE_IMPACTS = ['NONE', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export const CALENDAR_EVENT_TYPES = ['DEADLINE', 'REPORTING', 'AUDIT', 'REVIEW', 'TRAINING', 'RENEWAL'] as const;
export const CALENDAR_RECURRENCES = ['NONE', 'MONTHLY', 'QUARTERLY', 'ANNUAL'] as const;
// The page sends PENDING; the column default is UPCOMING. Both are accepted.
export const CALENDAR_STATUSES = ['PENDING', 'UPCOMING', 'IN_PROGRESS', 'COMPLETED', 'OVERDUE', 'CANCELLED'] as const;

const frameworksOf = (v: unknown) => (v === null ? [] : textList(v, 'Frameworks', 50, 100));

@Injectable()
export class RegulatoryChangeService {
  constructor(private readonly prisma: PrismaService) {}

  async getDashboard(organizationId: string) {
    const [changes, calendarItems] = await Promise.all([
      (this.prisma as any).regulatoryChange.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      (this.prisma as any).complianceCalendarItem.findMany({
        where: { organizationId },
        orderBy: { eventDate: 'asc' },
      }),
    ]);

    const now = new Date();
    const upcoming30 = calendarItems.filter((i: any) => {
      const d = new Date(i.eventDate);
      return d >= now && d <= new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    });

    const overdue = calendarItems.filter((i: any) =>
      new Date(i.eventDate) < now && i.status !== 'COMPLETED' && i.status !== 'CANCELLED'
    );

    const byStatus = changes.reduce((acc: any, c: any) => {
      acc[c.status] = (acc[c.status] || 0) + 1;
      return acc;
    }, {});

    const critical = changes.filter((c: any) => c.impact === 'CRITICAL' || c.impact === 'HIGH');

    return {
      summary: {
        totalChanges: changes.length,
        openChanges: changes.filter((c: any) => !['IMPLEMENTED', 'VERIFIED', 'NOT_APPLICABLE'].includes(c.status)).length,
        upcomingDeadlines: upcoming30.length,
        overdueItems: overdue.length,
        criticalChanges: critical.length,
      },
      byStatus,
      recentChanges: changes.slice(0, 10),
      upcomingCalendar: upcoming30.slice(0, 10),
      overdueCalendar: overdue.slice(0, 5),
    };
  }

  // Regulatory Changes
  async listChanges(organizationId: string, status?: string, impact?: string) {
    const where: any = { organizationId };
    if (status) where.status = status;
    if (impact) where.impact = impact;
    return (this.prisma as any).regulatoryChange.findMany({ where, orderBy: { createdAt: 'desc' } });
  }

  /** A user referenced by the body must belong to the caller's organisation. */
  private async assertUserInOrg(organizationId: string, userId: unknown): Promise<string | null> {
    const id = text(userId, 100);
    if (!id) return null;
    const user = await this.prisma.user.findFirst({ where: { id, organizationId }, select: { id: true } });
    if (!user) throw new BadRequestException('Responsável inválido (não pertence à organização)');
    return user.id;
  }

  /** Only these fields are editable; referenceId, organisation, implementedAt and verifiedAt are not. */
  private async changeFields(organizationId: string, dto: any, isCreate: boolean) {
    const data: any = {};
    if (isCreate || dto?.title !== undefined) data.title = required(dto?.title, 'Título', 300);
    if (dto?.description !== undefined) data.description = text(dto.description);
    if (dto?.source !== undefined) data.source = text(dto.source, 300);
    if (dto?.jurisdiction !== undefined) data.jurisdiction = text(dto.jurisdiction, 100);
    if (dto?.frameworks !== undefined) data.frameworks = frameworksOf(dto.frameworks);
    if (dto?.status !== undefined) data.status = oneOf(dto.status, REG_CHANGE_STATUSES, 'Estado');
    if (dto?.impact !== undefined) data.impact = oneOf(dto.impact, REG_CHANGE_IMPACTS, 'Impacto');
    if (dto?.impactAnalysis !== undefined) data.impactAnalysis = text(dto.impactAnalysis);
    if (dto?.implementationPlan !== undefined) data.implementationPlan = text(dto.implementationPlan);
    if (dto?.effectiveDate !== undefined) data.effectiveDate = date(dto.effectiveDate, 'Data de entrada em vigor');
    if (dto?.deadlineDate !== undefined) data.deadlineDate = date(dto.deadlineDate, 'Data limite');
    if (dto?.responsibleId !== undefined) data.responsibleId = await this.assertUserInOrg(organizationId, dto.responsibleId);
    return data;
  }

  async createChange(organizationId: string, userId: string, dto: any) {
    const referenceId = 'REG-' + Date.now().toString().slice(-6);
    const fields = await this.changeFields(organizationId, dto, true);
    return (this.prisma as any).regulatoryChange.create({
      data: { responsibleId: userId, ...fields, organizationId, referenceId },
    });
  }

  async updateChange(organizationId: string, id: string, dto: any) {
    const change = await (this.prisma as any).regulatoryChange.findFirst({ where: { id, organizationId } });
    if (!change) throw new NotFoundException('Regulatory change not found');
    const data = await this.changeFields(organizationId, dto, false);
    if (data.status === 'IMPLEMENTED' && !change.implementedAt) data.implementedAt = new Date();
    if (data.status === 'VERIFIED' && !change.verifiedAt) data.verifiedAt = new Date();
    return (this.prisma as any).regulatoryChange.update({ where: { id }, data });
  }

  async removeChange(organizationId: string, id: string) {
    const change = await (this.prisma as any).regulatoryChange.findFirst({ where: { id, organizationId } });
    if (!change) throw new NotFoundException('Regulatory change not found');
    return (this.prisma as any).regulatoryChange.delete({ where: { id } });
  }

  // Compliance Calendar
  async listCalendar(organizationId: string, from?: string, to?: string) {
    const where: any = { organizationId };
    if (from || to) {
      where.eventDate = {};
      const gte = date(from, 'Data inicial');
      const lte = date(to, 'Data final');
      if (gte) where.eventDate.gte = gte;
      if (lte) where.eventDate.lte = lte;
    }
    return (this.prisma as any).complianceCalendarItem.findMany({ where, orderBy: { eventDate: 'asc' } });
  }

  private async calendarFields(organizationId: string, dto: any, isCreate: boolean) {
    const data: any = {};
    if (isCreate || dto?.title !== undefined) data.title = required(dto?.title, 'Título', 300);
    if (isCreate || dto?.eventType !== undefined) data.eventType = oneOf(dto?.eventType, CALENDAR_EVENT_TYPES, 'Tipo de evento');
    if (isCreate || dto?.eventDate !== undefined) {
      const eventDate = date(dto?.eventDate, 'Data do evento');
      if (!eventDate) throw new BadRequestException('Data do evento é obrigatória');
      data.eventDate = eventDate;
    }
    if (dto?.description !== undefined) data.description = text(dto.description);
    if (dto?.frameworks !== undefined) data.frameworks = frameworksOf(dto.frameworks);
    if (dto?.recurrence !== undefined) {
      data.recurrence = text(dto.recurrence, 20) === null ? null : oneOf(dto.recurrence, CALENDAR_RECURRENCES, 'Recorrência');
    }
    if (dto?.status !== undefined) data.status = oneOf(dto.status, CALENDAR_STATUSES, 'Estado');
    if (dto?.notes !== undefined) data.notes = text(dto.notes);
    if (dto?.responsibleId !== undefined) data.responsibleId = await this.assertUserInOrg(organizationId, dto.responsibleId);
    if (dto?.regulatoryChangeId !== undefined) {
      const changeId = text(dto.regulatoryChangeId, 100);
      if (!changeId) {
        data.regulatoryChangeId = null;
      } else {
        const change = await (this.prisma as any).regulatoryChange.findFirst({ where: { id: changeId, organizationId }, select: { id: true } });
        if (!change) throw new BadRequestException('Alteração regulamentar inválida (não pertence à organização)');
        data.regulatoryChangeId = change.id;
      }
    }
    return data;
  }

  async createCalendarItem(organizationId: string, userId: string, dto: any) {
    const fields = await this.calendarFields(organizationId, dto, true);
    return (this.prisma as any).complianceCalendarItem.create({
      data: { responsibleId: userId, ...fields, organizationId },
    });
  }

  async updateCalendarItem(organizationId: string, id: string, dto: any) {
    const item = await (this.prisma as any).complianceCalendarItem.findFirst({ where: { id, organizationId } });
    if (!item) throw new NotFoundException('Calendar item not found');
    const data = await this.calendarFields(organizationId, dto, false);
    if (data.status === 'COMPLETED' && !item.completedAt) data.completedAt = new Date();
    return (this.prisma as any).complianceCalendarItem.update({ where: { id }, data });
  }

  async removeCalendarItem(organizationId: string, id: string) {
    const item = await (this.prisma as any).complianceCalendarItem.findFirst({ where: { id, organizationId } });
    if (!item) throw new NotFoundException('Calendar item not found');
    return (this.prisma as any).complianceCalendarItem.delete({ where: { id } });
  }
}
