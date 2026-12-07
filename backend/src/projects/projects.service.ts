import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { date, oneOf, required, text } from '../common/utils/input';
import { pageWindow, queryEnum } from '../common/utils/query';

const PROJECT_STATUSES = ['DRAFT', 'ACTIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED'] as const;
const RAG_STATUSES = ['RED', 'AMBER', 'GREEN'] as const;
const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

const assertPeriod = (start?: Date | null, end?: Date | null) => {
  if (start && end && end < start) throw new BadRequestException('A data-alvo não pode ser anterior à data de início');
};

@Injectable()
export class ProjectsService {
  private readonly logger = new Logger(ProjectsService.name);

  constructor(private prisma: PrismaService) {}

  // The DTO classes are whitelisted by the ValidationPipe, but the data passed to Prisma is still built field
  // by field: organizationId / id / complianceScore / completedAt can never come from the body, and the
  // referenced framework / diagnostic run must exist (diagnostic runs: in the caller's organisation).
  private async projectChanges(dto: Partial<CreateProjectDto> | undefined, organizationId: string, creating: boolean) {
    const data: any = {};
    if (creating || dto?.name !== undefined) data.name = required(dto?.name, 'Nome', 300);
    if (dto?.description !== undefined) data.description = text(dto.description);
    if (dto?.status !== undefined) data.status = oneOf(dto.status, PROJECT_STATUSES, 'Estado');
    if (dto?.startDate !== undefined) data.startDate = date(dto.startDate, 'Data de início');
    if (dto?.targetDate !== undefined) data.targetDate = date(dto.targetDate, 'Data-alvo');
    if (dto?.ragStatus !== undefined) data.ragStatus = dto.ragStatus === null || (dto.ragStatus as unknown) === '' ? null : oneOf(dto.ragStatus, RAG_STATUSES, 'Estado RAG');
    if (dto?.statusNarrative !== undefined) data.statusNarrative = text(dto.statusNarrative);
    if (creating || dto?.frameworkId !== undefined) {
      const frameworkId = required(dto?.frameworkId, 'Framework', 100);
      const framework = await this.prisma.framework.findUnique({ where: { id: frameworkId }, select: { id: true } });
      if (!framework) throw new BadRequestException('Framework inválida');
      data.frameworkId = frameworkId;
    }
    if (dto?.templateId !== undefined) {
      const templateId = text(dto.templateId, 100);
      if (templateId) {
        const template = await this.prisma.template.findUnique({ where: { id: templateId }, select: { id: true } });
        if (!template) throw new BadRequestException('Template inválido');
      }
      data.templateId = templateId;
    }
    if (dto?.diagnosticRunId !== undefined) {
      const diagnosticRunId = text(dto.diagnosticRunId, 100);
      if (diagnosticRunId) {
        const run = await this.prisma.diagnosticRun.findFirst({ where: { id: diagnosticRunId, organizationId }, select: { id: true } });
        if (!run) throw new BadRequestException('Diagnóstico inválido');
      }
      data.diagnosticRunId = diagnosticRunId;
    }
    return data;
  }

  async create(dto: CreateProjectDto, organizationId: string) {
    const data = await this.projectChanges(dto, organizationId, true);
    assertPeriod(data.startDate, data.targetDate);
    const project = await this.prisma.project.create({
      data: { ...data, organizationId },
      include: { framework: true, template: true },
    });

    // If a template is specified, generate tasks from it. The project is already saved: a template that cannot
    // be expanded must not turn the request into an error (the user would create the project twice).
    if (data.templateId) {
      try {
        await this.generateTasksFromTemplate(project.id, data.templateId, organizationId);
      } catch (e) {
        this.logger.error(`Tarefas do modelo ${data.templateId} não criadas no projeto ${project.id}: ${(e as Error).message}`);
      }
    }

    return project;
  }

  async findAll(organizationId: string, pageNumber: unknown = 1, pageSize: unknown = 20, status?: unknown) {
    const { page, limit, skip } = pageWindow(pageNumber, pageSize);
    const wantedStatus = queryEnum(status, PROJECT_STATUSES, 'Estado');
    const where: any = { organizationId, ...(wantedStatus && { status: wantedStatus }) };

    const [data, total] = await Promise.all([
      this.prisma.project.findMany({
        where,
        skip,
        take: limit,
        orderBy: { updatedAt: 'desc' },
        include: {
          framework: { select: { name: true, code: true } },
          _count: { select: { tasks: true, risks: true, evidences: true, audits: true } },
        },
      }),
      this.prisma.project.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: string, organizationId: string) {
    const project = await this.prisma.project.findFirst({
      where: { id, organizationId },
      include: {
        framework: true,
        template: true,
        _count: { select: { tasks: true, risks: true, evidences: true, audits: true } },
      },
    });
    if (!project) throw new NotFoundException('Project not found');

    // Calculate compliance score
    const [totalTasks, doneTasks] = await Promise.all([
      this.prisma.task.count({ where: { projectId: id } }),
      this.prisma.task.count({ where: { projectId: id, status: 'DONE' } }),
    ]);
    const complianceScore = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

    return { ...project, complianceScore };
  }

  async update(id: string, organizationId: string, dto: UpdateProjectDto) {
    const before = await this.findOne(id, organizationId);
    const data = await this.projectChanges(dto, organizationId, false);
    // Only when a date changes: an older project with bad dates can still have its other fields edited.
    if (data.startDate !== undefined || data.targetDate !== undefined) {
      assertPeriod(
        data.startDate !== undefined ? data.startDate : before.startDate,
        data.targetDate !== undefined ? data.targetDate : before.targetDate,
      );
    }
    return this.prisma.project.update({
      where: { id },
      data,
      include: { framework: true },
    });
  }

  async getStats(id: string, organizationId: string) {
    await this.findOne(id, organizationId);

    const [tasks, risks, evidence, audits, recentActivity] = await Promise.all([
      this.prisma.task.groupBy({
        by: ['status'],
        where: { projectId: id },
        _count: true,
      }),
      this.prisma.risk.groupBy({
        by: ['status'],
        where: { projectId: id },
        _count: true,
      }),
      this.prisma.evidence.groupBy({
        by: ['status'],
        where: { projectId: id },
        _count: true,
      }),
      this.prisma.audit.count({ where: { projectId: id } }),
      this.prisma.auditLog.findMany({
        where: { organizationId, metadata: { path: ['projectId'], equals: id } },
        take: 10,
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return { tasks, risks, evidence, audits, recentActivity };
  }

  async findForGantt(organizationId: string) {
    const projects = await this.prisma.project.findMany({
      where: { organizationId },
      include: {
        framework: { select: { name: true, code: true } },
        tasks: {
          where: { parentId: null },
          select: {
            id: true,
            title: true,
            startDate: true,
            dueDate: true,
            status: true,
            priority: true,
            completedAt: true,
            createdAt: true,
            assignee: { select: { firstName: true, lastName: true } },
          },
          orderBy: { sortOrder: 'asc' },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    // Attach complianceScore to each project
    return Promise.all(
      projects.map(async (p) => {
        const [total, done] = await Promise.all([
          this.prisma.task.count({ where: { projectId: p.id } }),
          this.prisma.task.count({ where: { projectId: p.id, status: 'DONE' } }),
        ]);
        return { ...p, complianceScore: total > 0 ? Math.round((done / total) * 100) : 0 };
      }),
    );
  }

  private async generateTasksFromTemplate(
    projectId: string,
    templateId: string,
    organizationId: string,
  ) {
    const template = await this.prisma.template.findUnique({ where: { id: templateId } });
    if (!template || !template.content) return;

    const content = template.content as any;
    if (!content.tasks || !Array.isArray(content.tasks)) return;

    // Get a default admin user for creator
    const admin = await this.prisma.user.findFirst({
      where: { organizationId, role: { in: ['ADMIN', 'COMPLIANCE_MANAGER'] } },
    });

    if (!admin) return;

    // The template is content kept in the database: only well-formed entries become tasks.
    const entries = content.tasks
      .filter((t: any) => t && typeof t.title === 'string' && t.title.trim())
      .slice(0, 500);
    if (!entries.length) return;
    await this.prisma.task.createMany({
      data: entries.map((t: any, idx: number) => ({
        projectId,
        title: t.title.trim().slice(0, 300),
        description: typeof t.description === 'string' ? t.description : undefined,
        priority: TASK_PRIORITIES.includes(t.priority) ? t.priority : 'MEDIUM',
        dueDate: Number.isFinite(Number(t.dueDaysFromNow)) && Number(t.dueDaysFromNow) > 0
          ? new Date(Date.now() + Number(t.dueDaysFromNow) * 24 * 3600 * 1000)
          : null,
        sortOrder: idx,
        createdById: admin.id,
        tags: Array.isArray(t.tags) ? t.tags.filter((x: unknown) => typeof x === 'string').slice(0, 50) : [],
      })),
    });
  }
}
