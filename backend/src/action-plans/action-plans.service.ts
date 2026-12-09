import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { date, intBetween, oneOf, required, text } from '../common/utils/input';
import { queryEnum } from '../common/utils/query';

const PLAN_STATUSES = ['DRAFT', 'ACTIVE', 'COMPLETED', 'CANCELLED'] as const;
const TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'DONE', 'BLOCKED'] as const;
const MAX_TASKS_PER_PLAN = 200;

@Injectable()
export class ActionPlansService {
  constructor(private prisma: PrismaService) {}

  // Users referenced from a request (plan owner, task assignee) must belong to the caller's organisation.
  private async assertUsersInOrg(ids: (string | null | undefined)[], organizationId: string) {
    const unique = [...new Set(ids.filter((x): x is string => !!x))];
    if (!unique.length) return;
    const count = await this.prisma.user.count({ where: { id: { in: unique }, organizationId } });
    if (count !== unique.length) throw new BadRequestException('Responsável inválido');
  }

  // Only the fields below can be set from a request; organizationId, ownerId (on create), status
  // (on create), completedAt and the rest of the body are ignored.
  private taskChanges(dto: any, creating: boolean) {
    const data: any = {};
    if (creating || dto?.title !== undefined) data.title = required(dto?.title, 'Título', 300);
    if (dto?.description !== undefined) data.description = text(dto.description);
    if (dto?.assigneeId !== undefined) data.assigneeId = text(dto.assigneeId, 100);
    if (dto?.startDate !== undefined) data.startDate = date(dto.startDate, 'Data de início');
    if (dto?.dueDate !== undefined) data.dueDate = date(dto.dueDate, 'Prazo');
    if (dto?.sortOrder !== undefined && dto.sortOrder !== null && dto.sortOrder !== '') {
      data.sortOrder = intBetween(dto.sortOrder, 0, 100000, 'Ordem');
    }
    if (!creating) {
      if (dto?.status !== undefined) data.status = oneOf(dto.status, TASK_STATUSES, 'Estado');
      if (dto?.progress !== undefined) data.progress = intBetween(dto.progress, 0, 100, 'Progresso');
    }
    return data;
  }

  private planChanges(dto: any, creating: boolean) {
    const data: any = {};
    if (creating || dto?.title !== undefined) data.title = required(dto?.title, 'Título', 300);
    if (dto?.description !== undefined) data.description = text(dto.description);
    if (dto?.startDate !== undefined) data.startDate = date(dto.startDate, 'Data de início');
    if (dto?.endDate !== undefined) data.endDate = date(dto.endDate, 'Data de fim');
    if (creating) {
      if (dto?.entityType !== undefined) data.entityType = text(dto.entityType, 100);
      if (dto?.entityId !== undefined) data.entityId = text(dto.entityId, 100);
    } else {
      if (dto?.status !== undefined) data.status = oneOf(dto.status, PLAN_STATUSES, 'Estado');
      if (dto?.ownerId !== undefined) data.ownerId = required(dto.ownerId, 'Responsável', 100);
    }
    return data;
  }

  async create(organizationId: string, ownerId: string, dto: any) {
    const plan = this.planChanges(dto, true);
    let tasks: any[] = [];
    if (dto?.tasks !== undefined && dto?.tasks !== null) {
      if (!Array.isArray(dto.tasks)) throw new BadRequestException('Tarefas deve ser uma lista');
      if (dto.tasks.length > MAX_TASKS_PER_PLAN) {
        throw new BadRequestException(`No máximo ${MAX_TASKS_PER_PLAN} tarefas por plano`);
      }
      tasks = dto.tasks.map((t: any, i: number) => {
        const changes = this.taskChanges(t, true);
        return { ...changes, sortOrder: changes.sortOrder ?? i };
      });
    }
    await this.assertUsersInOrg(tasks.map(t => t.assigneeId), organizationId);

    return this.prisma.actionPlan.create({
      data: {
        ...plan,
        organizationId,
        ownerId,
        tasks: tasks.length ? { create: tasks } : undefined,
      },
      include: this.fullInclude(),
    });
  }

  async findAll(organizationId: string, status?: unknown) {
    const wantedStatus = queryEnum(status, PLAN_STATUSES, 'Estado'); // from the query string: a plain, known status or a 400
    return this.prisma.actionPlan.findMany({
      where: { organizationId, ...(wantedStatus ? { status: wantedStatus } : {}) },
      include: {
        owner: { select: { id: true, firstName: true, lastName: true, avatarUrl: true } },
        _count: { select: { tasks: true } },
        tasks: { select: { status: true, progress: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string, organizationId: string) {
    const plan = await this.prisma.actionPlan.findFirst({
      where: { id, organizationId },
      include: this.fullInclude(),
    });
    if (!plan) throw new NotFoundException('Action plan not found');
    return plan;
  }

  async update(id: string, organizationId: string, dto: any) {
    await this.findOne(id, organizationId);
    const data = this.planChanges(dto, false);
    await this.assertUsersInOrg([data.ownerId], organizationId);
    return this.prisma.actionPlan.update({
      where: { id },
      data,
      include: this.fullInclude(),
    });
  }

  async remove(id: string, organizationId: string) {
    await this.findOne(id, organizationId);
    await this.prisma.actionPlan.delete({ where: { id } });
    return { success: true };
  }

  async createTask(planId: string, organizationId: string, dto: any) {
    await this.findOne(planId, organizationId);
    const data = this.taskChanges(dto, true);
    await this.assertUsersInOrg([data.assigneeId], organizationId);
    const count = await this.prisma.actionTask.count({ where: { actionPlanId: planId } });
    return this.prisma.actionTask.create({
      data: { ...data, sortOrder: data.sortOrder ?? count, actionPlanId: planId },
      include: { assignee: { select: { id: true, firstName: true, lastName: true, avatarUrl: true } } },
    });
  }

  // With `planId` (the nested route) the task must also belong to that plan.
  async updateTask(taskId: string, organizationId: string, dto: any, planId?: string) {
    const task = await this.prisma.actionTask.findFirst({
      where: { id: taskId, ...(planId && { actionPlanId: planId }), plan: { organizationId } },
    });
    if (!task) throw new NotFoundException('Task not found');

    const data = this.taskChanges(dto, false);
    await this.assertUsersInOrg([data.assigneeId], organizationId);
    const completedAt = data.status === 'DONE' && task.status !== 'DONE' ? new Date() :
                        data.status && data.status !== 'DONE' ? null : undefined;

    return this.prisma.actionTask.update({
      where: { id: taskId },
      data: {
        ...data,
        ...(completedAt !== undefined ? { completedAt } : {}),
      },
      include: { assignee: { select: { id: true, firstName: true, lastName: true, avatarUrl: true } } },
    });
  }

  async removeTask(taskId: string, organizationId: string, planId?: string) {
    const task = await this.prisma.actionTask.findFirst({
      where: { id: taskId, ...(planId && { actionPlanId: planId }), plan: { organizationId } },
    });
    if (!task) throw new NotFoundException('Task not found');
    await this.prisma.actionTask.delete({ where: { id: taskId } });
    return { success: true };
  }

  async getSummary(organizationId: string) {
    const [total, byStatus, overdueTasks] = await Promise.all([
      this.prisma.actionPlan.count({ where: { organizationId } }),
      this.prisma.actionPlan.groupBy({ by: ['status'], where: { organizationId }, _count: { id: true } }),
      this.prisma.actionTask.count({
        where: {
          plan: { organizationId },
          status: { not: 'DONE' },
          dueDate: { lt: new Date() },
        },
      }),
    ]);
    return {
      total,
      byStatus: Object.fromEntries(byStatus.map(r => [r.status, r._count.id])),
      overdueTasks,
    };
  }

  private fullInclude() {
    return {
      owner: { select: { id: true, firstName: true, lastName: true, avatarUrl: true } },
      tasks: {
        include: { assignee: { select: { id: true, firstName: true, lastName: true, avatarUrl: true } } },
        orderBy: { sortOrder: 'asc' as const },
      },
    };
  }
}
