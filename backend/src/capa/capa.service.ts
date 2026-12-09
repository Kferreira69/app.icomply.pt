import { emitDomainEvent } from '../common/events/domain-events';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { PermissionsService } from '../permissions/permissions.service';
import { CreateCapaDto } from './dto/create-capa.dto';
import { CapaStatus } from '../generated/prisma/client';
import { date, oneOf, required, text } from '../common/utils/input';
import { queryEnum } from '../common/utils/query';

export const CAPA_STATUS_VALUES = ['OPEN', 'IN_PROGRESS', 'PENDING_VERIFICATION', 'CLOSED', 'OVERDUE', 'CANCELLED'] as const;
export const CAPA_RAG_VALUES = ['RED', 'AMBER', 'GREEN'] as const;

@Injectable()
export class CapaService {
  constructor(
    private prisma: PrismaService,
    private permissions: PermissionsService,
  ) {}

  /** People and findings the forms can choose from. Findings only for whoever can also read audits. */
  async options(userId: string, organizationId: string) {
    const perms = await this.permissions.getUserPermissions(userId);
    const [assignees, findings] = await Promise.all([
      this.prisma.user.findMany({
        where: { organizationId, status: 'ACTIVE', role: { not: 'SUPPORT' } },
        select: { id: true, firstName: true, lastName: true },
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      }),
      (perms.audits ?? 0) >= 1
        ? this.prisma.finding.findMany({
            where: { audit: { organizationId } },
            select: { id: true, title: true, audit: { select: { title: true } } },
            orderBy: { createdAt: 'desc' },
            take: 500,
          })
        : [],
    ]);
    return { assignees, findings };
  }

  /** The assignee must be a user of the caller's organisation. */
  private async assertAssignee(organizationId: string, userId: unknown): Promise<string | null> {
    const id = text(userId, 100);
    if (!id) return null;
    const user = await this.prisma.user.findFirst({ where: { id, organizationId }, select: { id: true } });
    if (!user) throw new BadRequestException('Responsável inválido (não pertence à organização)');
    return user.id;
  }

  /** The finding must belong to an audit of the caller's organisation. */
  private async assertFinding(organizationId: string, findingId: unknown): Promise<string | null> {
    const id = text(findingId, 100);
    if (!id) return null;
    const finding = await this.prisma.finding.findFirst({ where: { id, audit: { organizationId } }, select: { id: true } });
    if (!finding) throw new BadRequestException('Constatação inválida (não pertence à organização)');
    return finding.id;
  }

  /** Only these fields can be written; createdById, closedAt and verifiedAt are set by the service. */
  private async fields(organizationId: string, dto: any, isCreate: boolean) {
    const data: any = {};
    if (isCreate || dto?.title !== undefined) data.title = required(dto?.title, 'Título', 300);
    if (isCreate || dto?.description !== undefined) data.description = required(dto?.description, 'Descrição', 4000);
    if (dto?.rootCause !== undefined) data.rootCause = text(dto.rootCause);
    if (dto?.correctiveAction !== undefined) data.correctiveAction = text(dto.correctiveAction);
    if (dto?.preventiveAction !== undefined) data.preventiveAction = text(dto.preventiveAction);
    if (dto?.evidence !== undefined) data.evidence = text(dto.evidence);
    if (dto?.statusNarrative !== undefined) data.statusNarrative = text(dto.statusNarrative);
    if (dto?.dueDate !== undefined) data.dueDate = date(dto.dueDate, 'Data limite');
    // New CAPAs always start OPEN; the status only moves through updates (which stamp closedAt / verifiedAt).
    if (!isCreate && dto?.status !== undefined) data.status = oneOf(dto.status, CAPA_STATUS_VALUES, 'Estado');
    if (dto?.ragStatus !== undefined) {
      data.ragStatus = text(dto.ragStatus, 20) === null ? null : oneOf(dto.ragStatus, CAPA_RAG_VALUES, 'RAG');
    }
    if (dto?.assigneeId !== undefined) data.assigneeId = await this.assertAssignee(organizationId, dto.assigneeId);
    if (dto?.findingId !== undefined) data.findingId = await this.assertFinding(organizationId, dto.findingId);
    return data;
  }

  async create(dto: CreateCapaDto, createdById: string, organizationId: string) {
    const data = await this.fields(organizationId, dto, true);
    return this.prisma.capa.create({
      data: { ...data, createdById },
      include: {
        finding: { select: { id: true, title: true, severity: true } },
        assignee: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  }

  async findAll(organizationId: string, status?: CapaStatus, overdue?: boolean) {
    const now = new Date();
    // An invalid or nested status from the query string is a 400, not a database error or a filter.
    const wanted = queryEnum(status, CAPA_STATUS_VALUES, 'Estado');
    return this.prisma.capa.findMany({
      where: {
        createdBy: { organizationId },
        // "overdue" and a chosen status both apply: the one used to replace the other
        ...(wanted && { status: wanted }),
        ...(overdue && {
          dueDate: { lt: now },
          ...(wanted ? {} : { status: { notIn: ['CLOSED', 'CANCELLED'] } }),
        }),
      },
      orderBy: [{ status: 'asc' }, { dueDate: 'asc' }],
      include: {
        finding: { select: { id: true, title: true, severity: true } },
        assignee: { select: { id: true, firstName: true, lastName: true } },
        createdBy: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  }

  async findOne(id: string, organizationId: string) {
    const capa = await this.prisma.capa.findFirst({
      where: { id, createdBy: { organizationId } },
      include: {
        finding: { include: { audit: { select: { id: true, title: true } } } },
        assignee: { select: { id: true, firstName: true, lastName: true } },
        createdBy: { select: { id: true, firstName: true, lastName: true } },
      },
    });
    if (!capa) throw new NotFoundException('CAPA not found');
    return capa;
  }

  async update(id: string, organizationId: string, body: any) {
    const before = await this.findOne(id, organizationId);
    const updateData = await this.fields(organizationId, body, false);
    // The form sends the status on every save: only entering a state dates it, and a reopened CAPA is not closed.
    if (updateData.status === 'CLOSED') {
      if (before.status !== 'CLOSED' || !before.closedAt) updateData.closedAt = new Date();
    } else if (updateData.status) {
      updateData.closedAt = null;
    }
    if (updateData.status === 'PENDING_VERIFICATION' && (before.status !== 'PENDING_VERIFICATION' || !before.verifiedAt)) {
      updateData.verifiedAt = new Date();
    }

    const updated = await this.prisma.capa.update({
      where: { id },
      data: updateData,
      include: {
        assignee: { select: { id: true, firstName: true, lastName: true } },
      },
    });
    if (updateData.status === 'CLOSED' && before?.status !== 'CLOSED') {
      emitDomainEvent(organizationId, 'capa.completed', { id, title: updated?.title, closedAt: updateData.closedAt });
    }
    return updated;
  }
}
