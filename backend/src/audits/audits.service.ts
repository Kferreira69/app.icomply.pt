import { emitDomainEvent } from '../common/events/domain-events';
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { CreateAuditDto } from './dto/create-audit.dto';
import { CreateFindingDto } from './dto/create-finding.dto';
import { AuditStatus, FindingSeverity } from '../generated/prisma/client';
import { date, oneOf, required, text } from '../common/utils/input';

const AUDIT_TYPES = ['INTERNAL', 'EXTERNAL', 'CERTIFICATION', 'SURVEILLANCE'] as const;
const AUDIT_STATUSES = ['PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const;
const FINDING_SEVERITIES = ['OBSERVATION', 'MINOR', 'MAJOR', 'CRITICAL'] as const;
const FINDING_STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'ACCEPTED', 'CLOSED'] as const;
const RAG_STATUSES = ['RED', 'AMBER', 'GREEN'] as const;

// Optional number that, when present, must lie in [min, max] ('' / null clear it).
const scoreOrNull = (v: unknown, min: number, max: number, label: string): number | null => {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new BadRequestException(`${label} deve estar entre ${min} e ${max}`);
  }
  return n;
};

const assertPeriod = (start?: Date | string | null, end?: Date | string | null) => {
  if (start && end && new Date(end) < new Date(start)) {
    throw new BadRequestException('A data de fim não pode ser anterior à data de início');
  }
};

@Injectable()
export class AuditsService {
  private readonly logger = new Logger(AuditsService.name);

  constructor(private prisma: PrismaService) {}

  async create(dto: CreateAuditDto, organizationId: string) {
    assertPeriod(dto.startDate, dto.endDate);
    // Optionally verify project belongs to org
    if (dto.projectId) {
      const project = await this.prisma.project.findFirst({
        where: { id: dto.projectId, organizationId },
      });
      if (!project) throw new NotFoundException('Project not found');
    }

    return this.prisma.audit.create({
      data: {
        ...(dto.projectId && { projectId: dto.projectId }),
        title: dto.title,
        type: dto.type,
        scope: dto.scope,
        objectives: dto.objectives,
        startDate: dto.startDate ? new Date(dto.startDate) : null,
        endDate: dto.endDate ? new Date(dto.endDate) : null,
        leadAuditor: dto.leadAuditor,
        organizationId,
      },
      include: { project: { select: { id: true, name: true } } },
    });
  }

  async findAll(organizationId: string, projectId?: string, status?: AuditStatus) {
    return this.prisma.audit.findMany({
      where: {
        organizationId,
        ...(projectId && { projectId }),
        ...(status && { status }),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        project: { select: { id: true, name: true } },
        _count: { select: { findings: true, participants: true } },
      },
    });
  }

  async findOne(id: string, organizationId: string) {
    const audit = await this.prisma.audit.findFirst({
      where: { id, organizationId },
      include: {
        project: { select: { id: true, name: true } },
        participants: { include: { user: { select: { id: true, firstName: true, lastName: true } } } },
        findings: {
          orderBy: [{ severity: 'desc' }, { createdAt: 'asc' }],
          include: { capas: { select: { id: true, status: true } } },
        },
      },
    });
    if (!audit) throw new NotFoundException('Audit not found');
    return audit;
  }

  // Only these fields can be changed from a request. Status goes through updateStatus (workflow),
  // organizationId / id / completedAt and the rest of the body are ignored.
  private async auditChanges(dto: any, organizationId: string) {
    const data: any = {};
    if (dto?.title !== undefined) data.title = required(dto.title, 'Título', 300);
    if (dto?.type !== undefined) data.type = oneOf(dto.type, AUDIT_TYPES, 'Tipo');
    if (dto?.scope !== undefined) data.scope = text(dto.scope);
    if (dto?.objectives !== undefined) data.objectives = text(dto.objectives);
    if (dto?.leadAuditor !== undefined) data.leadAuditor = text(dto.leadAuditor, 200);
    if (dto?.startDate !== undefined) data.startDate = date(dto.startDate, 'Data de início');
    if (dto?.endDate !== undefined) data.endDate = date(dto.endDate, 'Data de fim');
    if (dto?.summary !== undefined) data.summary = text(dto.summary);
    if (dto?.score !== undefined) data.score = scoreOrNull(dto.score, 0, 100, 'Pontuação');
    if (dto?.ragStatus !== undefined) {
      data.ragStatus = dto.ragStatus === null || dto.ragStatus === '' ? null : oneOf(dto.ragStatus, RAG_STATUSES, 'Estado RAG');
    }
    if (dto?.statusNarrative !== undefined) data.statusNarrative = text(dto.statusNarrative);
    if (dto?.projectId !== undefined) {
      const projectId = text(dto.projectId, 100);
      if (projectId) {
        const project = await this.prisma.project.findFirst({ where: { id: projectId, organizationId }, select: { id: true } });
        if (!project) throw new BadRequestException('Projeto inválido');
      }
      data.projectId = projectId;
    }
    return data;
  }

  async update(id: string, data: any, organizationId: string) {
    const before = await this.findOne(id, organizationId);
    const changes = await this.auditChanges(data, organizationId);
    // Only when a date changes: an older record with bad dates can still have its other fields edited.
    if (changes.startDate !== undefined || changes.endDate !== undefined) {
      assertPeriod(
        changes.startDate !== undefined ? changes.startDate : before.startDate,
        changes.endDate !== undefined ? changes.endDate : before.endDate,
      );
    }
    return this.prisma.audit.update({ where: { id }, data: changes });
  }

  async updateStatus(id: string, status: AuditStatus, organizationId: string, summary?: string, score?: number) {
    const before = await this.findOne(id, organizationId);
    const newStatus = oneOf(status, AUDIT_STATUSES, 'Estado');
    const newSummary = summary !== undefined ? text(summary) : null;
    const newScore = score !== undefined ? scoreOrNull(score, 0, 100, 'Pontuação') : undefined;
    const updated = await this.prisma.audit.update({
      where: { id },
      data: {
        status: newStatus,
        ...(newSummary && { summary: newSummary }),
        ...(newScore !== undefined && { score: newScore }),
        // A reopened audit is not completed; saving a completed one again keeps its date.
        ...(newStatus !== 'COMPLETED'
          ? { completedAt: null }
          : (before.status !== 'COMPLETED' || !before.completedAt) && { completedAt: new Date() }),
      },
    });
    const event = newStatus === 'IN_PROGRESS' ? 'audit.started' : newStatus === 'COMPLETED' ? 'audit.completed' : null;
    if (event && before?.status !== newStatus) {
      emitDomainEvent(organizationId, event, { id, title: updated?.title, status: newStatus, score: updated?.score });
    }
    return updated;
  }

  async listFindings(organizationId: string, auditId?: string, status?: string) {
    return this.prisma.finding.findMany({
      where: {
        audit: { organizationId },
        ...(auditId && { auditId }),
        ...(status && { status: status as any }),
      },
      orderBy: [{ severity: 'desc' }, { createdAt: 'asc' }],
      include: {
        audit: { select: { id: true, title: true } },
      },
    });
  }

  // Findings are children of an audit: the audit is checked against the organisation by the callers;
  // only the fields below can be set (auditId / status workflow columns come from the server).
  private async findingChanges(dto: any, creating: boolean) {
    const data: any = {};
    if (creating || dto?.title !== undefined) data.title = required(dto?.title, 'Título', 300);
    // The column is required but the form lets it be blank.
    if (creating || dto?.description !== undefined) data.description = text(dto?.description) ?? '';
    if (dto?.severity !== undefined) data.severity = oneOf(dto.severity, FINDING_SEVERITIES, 'Severidade');
    if (!creating && dto?.status !== undefined) data.status = oneOf(dto.status, FINDING_STATUSES, 'Estado');
    if (dto?.evidence !== undefined) data.evidence = text(dto.evidence);
    if (dto?.requirement !== undefined) data.requirement = text(dto.requirement);
    if (dto?.dueDate !== undefined) data.dueDate = date(dto.dueDate, 'Prazo');
    if (dto?.controlId !== undefined) {
      const controlId = text(dto.controlId, 100);
      if (controlId) {
        const control = await this.prisma.control.findUnique({ where: { id: controlId }, select: { id: true } });
        if (!control) throw new BadRequestException('Controlo inválido');
      }
      data.controlId = controlId;
    }
    return data;
  }

  async createFinding(auditId: string, dto: CreateFindingDto, organizationId: string, userId?: string) {
    await this.findOne(auditId, organizationId);
    const changes = await this.findingChanges(dto, true);
    const finding = await this.prisma.finding.create({
      data: { ...changes, auditId },
    });
    emitDomainEvent(organizationId, 'finding.created', {
      id: finding.id, auditId, title: finding.title, severity: finding.severity, dueDate: finding.dueDate,
    });

    // Auto-create CAPA for MAJOR and CRITICAL findings
    if (['MAJOR', 'CRITICAL'].includes(changes.severity as string) && userId) {
      try {
        await this.prisma.capa.create({
          data: {
            title:       `[Auto] ${finding.title}`,
            description: `CAPA criado automaticamente a partir de finding de auditoria.\n\nFinding: ${finding.description || ''}`,
            dueDate:     finding.dueDate,
            createdById: userId,
            findingId:   finding.id,
          },
        });
      } catch (e) {
        // Non-blocking: the finding is saved even if the CAPA is not.
        this.logger.error(`CAPA automática não criada para a constatação ${finding.id}: ${(e as Error).message}`);
      }
    }

    return finding;
  }

  async updateFinding(id: string, dto: Partial<CreateFindingDto> & { status?: string }, organizationId: string) {
    const finding = await this.prisma.finding.findFirst({
      where: { id, audit: { organizationId } },
    });
    if (!finding) throw new NotFoundException('Finding not found');
    return this.prisma.finding.update({ where: { id }, data: await this.findingChanges(dto, false) });
  }
}
