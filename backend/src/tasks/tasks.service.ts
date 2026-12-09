import { emitDomainEvent } from '../common/events/domain-events';
import { Injectable, Logger, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { TaskStatus, TaskPriority, NotificationType } from '../generated/prisma/client';
import { date, intBetween, num, oneOf, required, text, textList } from '../common/utils/input';
import { pageWindow, queryEnum, queryString } from '../common/utils/query';
import { activePeople } from '../common/utils/people';

const TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE', 'CANCELLED'] as const;
const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
const MAX_BULK_TASKS = 200;
const MAX_HOURS = 100_000;
const MAX_PARENT_DEPTH = 50;

// Hours are a non-negative amount within a sensible range (a Float column takes 1e308, a report does not).
const hours = (v: unknown, label: string): number | null => {
  const n = num(v, label);
  if (n !== null && (n < 0 || n > MAX_HOURS)) throw new BadRequestException(`${label} deve estar entre 0 e ${MAX_HOURS}`);
  return n;
};

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
  ) {}

  // The DTO classes are whitelisted by the ValidationPipe, but what reaches Prisma is built field by field:
  // id / createdById / completedAt / organisation can never come from the body, and every reference
  // (project, assignee, parent task) must belong to the caller's organisation.
  private async taskChanges(dto: Partial<CreateTaskDto & UpdateTaskDto>, organizationId: string, creating: boolean, currentId?: string) {
    const data: any = {};
    if (creating || dto?.title !== undefined) data.title = required(dto?.title, 'Título', 300);
    if (dto?.description !== undefined) data.description = text(dto.description);
    if (dto?.status !== undefined) data.status = oneOf(dto.status, TASK_STATUSES, 'Estado');
    if (dto?.priority !== undefined) data.priority = oneOf(dto.priority, TASK_PRIORITIES, 'Prioridade');
    if (dto?.startDate !== undefined) data.startDate = date(dto.startDate, 'Data de início');
    if (dto?.dueDate !== undefined) data.dueDate = date(dto.dueDate, 'Prazo');
    if (dto?.estimatedHours !== undefined) data.estimatedHours = hours(dto.estimatedHours, 'Horas estimadas');
    if (dto?.actualHours !== undefined) data.actualHours = hours(dto.actualHours, 'Horas reais');
    if (dto?.sortOrder !== undefined && dto.sortOrder !== null) {
      data.sortOrder = intBetween(dto.sortOrder, -1_000_000, 1_000_000, 'Ordem'); // an Int column: never past 32 bits
    }
    if (dto?.tags !== undefined) data.tags = textList(dto.tags, 'Tags', 50, 100);

    if (dto?.assigneeId !== undefined) {
      const assigneeId = text(dto.assigneeId, 100);
      if (assigneeId) {
        const user = await this.prisma.user.findFirst({ where: { id: assigneeId, organizationId }, select: { id: true } });
        if (!user) throw new BadRequestException('Responsável inválido');
      }
      data.assigneeId = assigneeId;
    }
    if (dto?.controlId !== undefined) {
      const controlId = text(dto.controlId, 100);
      if (controlId) {
        const control = await this.prisma.control.findUnique({ where: { id: controlId }, select: { id: true } });
        if (!control) throw new BadRequestException('Controlo inválido');
      }
      data.controlId = controlId;
    }
    if (dto?.parentId !== undefined) {
      const parentId = text(dto.parentId, 100);
      if (parentId) {
        if (parentId === currentId) throw new BadRequestException('Uma tarefa não pode ser subtarefa de si própria');
        const parent = await this.prisma.task.findFirst({ where: { id: parentId, project: { organizationId } }, select: { id: true, parentId: true } });
        if (!parent) throw new BadRequestException('Tarefa-mãe inválida');
        // Walking up from the new parent must never meet this task: A under B under A would drop both from the Gantt.
        if (currentId) {
          let up: string | null = parent.parentId ?? null;
          for (let depth = 0; up && depth < MAX_PARENT_DEPTH; depth++) {
            if (up === currentId) throw new BadRequestException('Uma tarefa não pode ser subtarefa de uma das suas subtarefas');
            const next: { parentId: string | null } | null = await this.prisma.task.findFirst({ where: { id: up }, select: { parentId: true } });
            up = next?.parentId ?? null;
          }
        }
      }
      data.parentId = parentId;
    }
    if (dto?.projectId !== undefined && !creating) {
      // moving a task to another project is only allowed inside the organisation
      const projectId = required(dto.projectId, 'Projeto', 100);
      const project = await this.prisma.project.findFirst({ where: { id: projectId, organizationId }, select: { id: true } });
      if (!project) throw new BadRequestException('Projeto inválido');
      data.projectId = projectId;
    }
    return data;
  }

  async create(dto: CreateTaskDto, createdById: string, organizationId: string) {
    // Verify project belongs to organization
    const project = await this.prisma.project.findFirst({
      where: { id: dto.projectId, organizationId },
    });
    if (!project) throw new NotFoundException('Project not found');

    const data = await this.taskChanges(dto, organizationId, true);
    const task = await this.prisma.task.create({
      data: {
        ...data,
        projectId: project.id,
        createdById,
      },
      include: {
        assignee: { select: { id: true, firstName: true, lastName: true, avatarUrl: true } },
        project: { select: { id: true, name: true } },
      },
    });

    // Notify assignee (if different from creator)
    if (task.assigneeId && task.assigneeId !== createdById) {
      const taskWithProject = task as typeof task & { project?: { name: string } | null };
      try {
        await this.notifications.create({
          organizationId,
          userId: task.assigneeId,
          type: NotificationType.TASK_ASSIGNED,
          title: 'Nova tarefa atribuída',
          message: `Foi-lhe atribuída a tarefa "${task.title}" no projecto "${taskWithProject.project?.name}".`,
          entityType: 'Task',
          entityId: task.id,
          sendEmail: false,
        });
      } catch (e) {
        // The task is saved: failing to notify must not turn the request into an error (the user would create it twice).
        this.logger.error(`Notificação da tarefa ${task.id} não criada: ${(e as Error).message}`);
      }
    }

    return task;
  }

  // Filters come from the query string: only plain strings (and known statuses / priorities) become part of the query.
  async findAll(
    organizationId: string,
    projectId?: unknown,
    assigneeId?: unknown,
    status?: unknown,
    priority?: unknown,
    overdue?: boolean,
    pageNumber: unknown = 1,
    pageSize: unknown = 50,
    search?: unknown,
  ) {
    const { page, limit, skip } = pageWindow(pageNumber, pageSize, { page: 1, limit: 50 });
    const wantedProject = queryString(projectId, 'Projeto', 100);
    const wantedAssignee = queryString(assigneeId, 'Responsável', 100);
    const wantedStatus = queryEnum(status, TASK_STATUSES, 'Estado');
    const wantedPriority = queryEnum(priority, TASK_PRIORITIES, 'Prioridade');
    const wantedText = queryString(search, 'Pesquisa', 200);
    const where: any = {
      project: { organizationId },
      ...(wantedProject && { projectId: wantedProject }),
      ...(wantedAssignee && { assigneeId: wantedAssignee }),
      ...(wantedStatus && { status: wantedStatus }),
      ...(wantedPriority && { priority: wantedPriority }),
      ...(overdue && {
        dueDate: { lt: new Date() },
        // an overdue task is one still open: an explicit status filter is kept only inside that set
        status: wantedStatus && !['DONE', 'CANCELLED'].includes(wantedStatus) ? wantedStatus : { notIn: ['DONE', 'CANCELLED'] },
      }),
      ...(wantedText && {
        title: { contains: wantedText, mode: 'insensitive' },
      }),
    };

    const [data, total] = await Promise.all([
      this.prisma.task.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ priority: 'desc' }, { dueDate: 'asc' }, { sortOrder: 'asc' }],
        include: {
          assignee: { select: { id: true, firstName: true, lastName: true, avatarUrl: true } },
          project: { select: { id: true, name: true } },
          control: { select: { id: true, code: true, title: true } },
          _count: { select: { subtasks: true, evidences: true, comments: true } },
        },
      }),
      this.prisma.task.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: string, organizationId: string) {
    const task = await this.prisma.task.findFirst({
      where: { id, project: { organizationId } },
      include: {
        assignee: { select: { id: true, firstName: true, lastName: true, avatarUrl: true } },
        createdBy: { select: { id: true, firstName: true, lastName: true } },
        project: { select: { id: true, name: true, frameworkId: true } },
        control: true,
        subtasks: { orderBy: { sortOrder: 'asc' } },
        evidences: { select: { id: true, title: true, status: true, fileName: true } },
        comments: {
          orderBy: { createdAt: 'asc' },
          include: { user: { select: { firstName: true, lastName: true, avatarUrl: true } } },
        },
      },
    });
    if (!task) throw new NotFoundException('Task not found');
    return task;
  }

  async update(id: string, organizationId: string, dto: UpdateTaskDto, userId: string) {
    const before = await this.findOne(id, organizationId);

    const updateData: any = await this.taskChanges(dto, organizationId, false, id);

    if (updateData.status === TaskStatus.DONE) {
      // Transition TO done — stamp completedAt; saving a task that is already done keeps its date
      updateData.completedAt = before.status === TaskStatus.DONE && before.completedAt ? before.completedAt : new Date();
    } else if (updateData.status !== undefined) {
      // Transition AWAY from done — clear completedAt
      updateData.completedAt = null;
    }

    const updated = await this.prisma.task.update({
      where: { id },
      data: updateData,
      include: {
        assignee: { select: { id: true, firstName: true, lastName: true } },
      },
    });
    if (updateData.status === TaskStatus.DONE && before?.status !== TaskStatus.DONE) {
      emitDomainEvent(organizationId, 'task.completed', { id, title: updated?.title, completedAt: updateData.completedAt });
    }
    return updated;
  }

  async addComment(taskId: string, organizationId: string, userId: string, content: string) {
    await this.findOne(taskId, organizationId);
    const body = required(typeof content === 'string' ? content : undefined, 'Comentário', 5000);
    return this.prisma.taskComment.create({
      data: { taskId, userId, content: body },
      include: {
        user: { select: { firstName: true, lastName: true, avatarUrl: true } },
      },
    });
  }

  async bulkUpdateStatus(ids: string[], status: TaskStatus, organizationId: string) {
    const newStatus = oneOf(status, TASK_STATUSES, 'Estado') as TaskStatus;
    const safeIds = this.bulkIds(ids);
    const completedAt = newStatus === TaskStatus.DONE ? new Date() : null;
    const finishing = newStatus === TaskStatus.DONE
      ? await this.prisma.task.findMany({
        where: { id: { in: safeIds }, project: { organizationId }, status: { not: TaskStatus.DONE } },
        select: { id: true, title: true },
      })
      : [];
    const result = await this.prisma.task.updateMany({
      where: {
        id: { in: safeIds },
        project: { organizationId },
        // a task that is already done keeps the date it was completed on
        ...(newStatus === TaskStatus.DONE && { status: { not: TaskStatus.DONE } }),
      },
      data: { status: newStatus, completedAt },
    });
    for (const task of finishing ?? []) emitDomainEvent(organizationId, 'task.completed', { ...task, completedAt });
    return result;
  }

  assignees(organizationId: string) {
    return activePeople(this.prisma, organizationId);
  }

  // One request for the whole selection: one call per task would hit the request rate limit.
  async bulkAssign(ids: string[], assigneeId: unknown, organizationId: string) {
    const safeIds = this.bulkIds(ids);
    // "No assignee" has to be asked for (null / ''): a request that forgets the field must not unassign everything.
    if (assigneeId === undefined) throw new BadRequestException('Responsável é obrigatório');
    const data = await this.taskChanges({ assigneeId: assigneeId ?? null } as any, organizationId, false);
    return this.prisma.task.updateMany({
      where: { id: { in: safeIds }, project: { organizationId } },
      data: { assigneeId: data.assigneeId },
    });
  }

  private bulkIds(ids: string[]) {
    if (!Array.isArray(ids) || ids.length === 0) throw new BadRequestException('Sem tarefas para atualizar');
    if (ids.length > MAX_BULK_TASKS) throw new BadRequestException(`No máximo ${MAX_BULK_TASKS} tarefas por pedido`);
    return [...new Set(ids.map(id => required(typeof id === 'string' ? id : undefined, 'Id da tarefa', 100)))];
  }

  // ─── Dependencies ────────────────────────────────────────────

  async addDependency(
    dependentTaskId: string,
    blockingTaskId: string,
    organizationId: string,
  ) {
    if (dependentTaskId === blockingTaskId) {
      throw new BadRequestException('A task cannot depend on itself');
    }

    // Verify both tasks belong to the organization
    const [dependentTask, blockingTask] = await Promise.all([
      this.prisma.task.findFirst({ where: { id: dependentTaskId, project: { organizationId } } }),
      this.prisma.task.findFirst({ where: { id: blockingTaskId, project: { organizationId } } }),
    ]);
    if (!dependentTask) throw new NotFoundException(`Task ${dependentTaskId} not found`);
    if (!blockingTask) throw new NotFoundException(`Task ${blockingTaskId} not found`);

    // Circular dependency check: would adding dependentTask→blockingTask create a cycle?
    // i.e. check if blockingTask already (directly or transitively) depends on dependentTask
    const wouldCycle = await this.hasPath(blockingTaskId, dependentTaskId);
    if (wouldCycle) {
      throw new BadRequestException('Adding this dependency would create a circular dependency');
    }

    try {
      return await this.prisma.taskDependency.create({
        data: { dependentTaskId, blockingTaskId },
        include: {
          dependentTask: { select: { id: true, title: true } },
          blockingTask: { select: { id: true, title: true } },
        },
      });
    } catch (e: any) {
      // The pair is unique: adding it twice (or two clicks at once) is a refusal, not a server error.
      if (e?.code === 'P2002') throw new ConflictException('Esta dependência já existe');
      throw e;
    }
  }

  /** BFS/DFS: does a path exist from `fromId` to `toId` in the dependency graph? */
  private async hasPath(fromId: string, toId: string): Promise<boolean> {
    const visited = new Set<string>();
    const queue = [fromId];
    while (queue.length > 0) {
      const current = queue.shift()!;
      if (current === toId) return true;
      if (visited.has(current)) continue;
      visited.add(current);
      const deps = await this.prisma.taskDependency.findMany({
        where: { dependentTaskId: current },
        select: { blockingTaskId: true },
      });
      for (const d of deps) queue.push(d.blockingTaskId);
    }
    return false;
  }

  async removeDependency(
    dependentTaskId: string,
    blockingTaskId: string,
    organizationId: string,
  ) {
    // Verify the dependent task belongs to the org (implicitly validates access)
    const task = await this.prisma.task.findFirst({
      where: { id: dependentTaskId, project: { organizationId } },
    });
    if (!task) throw new NotFoundException(`Task ${dependentTaskId} not found`);

    const dep = await this.prisma.taskDependency.findUnique({
      where: { dependentTaskId_blockingTaskId: { dependentTaskId, blockingTaskId } },
    });
    if (!dep) throw new NotFoundException('Dependency not found');

    await this.prisma.taskDependency.delete({
      where: { dependentTaskId_blockingTaskId: { dependentTaskId, blockingTaskId } },
    });
    return { deleted: true };
  }

  async getWithDependencies(id: string, organizationId: string) {
    const task = await this.prisma.task.findFirst({
      where: { id, project: { organizationId } },
      include: {
        assignee: { select: { id: true, firstName: true, lastName: true, avatarUrl: true } },
        createdBy: { select: { id: true, firstName: true, lastName: true } },
        project: { select: { id: true, name: true, frameworkId: true } },
        control: true,
        subtasks: { orderBy: { sortOrder: 'asc' } },
        evidences: { select: { id: true, title: true, status: true, fileName: true } },
        comments: {
          orderBy: { createdAt: 'asc' },
          include: { user: { select: { firstName: true, lastName: true, avatarUrl: true } } },
        },
        dependsOn: {
          include: {
            blockingTask: { select: { id: true, title: true, status: true, priority: true } },
          },
        },
        blockedFor: {
          include: {
            dependentTask: { select: { id: true, title: true, status: true, priority: true } },
          },
        },
      },
    });
    if (!task) throw new NotFoundException('Task not found');
    return task;
  }
}
