import { emitDomainEvent } from '../common/events/domain-events';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { date, oneOf, required, text } from '../common/utils/input';
import { queryEnum } from '../common/utils/query';
import { createWithReference } from '../common/utils/reference';

export const QUALITY_CONTROL_STATUSES = ['NOT_ASSESSED', 'PARTIAL', 'IMPLEMENTED', 'NOT_APPLICABLE'] as const;
export const CAPA_TYPES = ['CORRECTIVE', 'PREVENTIVE'] as const;
export const CAPA_STATUSES = ['OPEN', 'IN_PROGRESS', 'PENDING_VERIFICATION', 'CLOSED', 'OVERDUE', 'CANCELLED'] as const;
export const CAPA_SOURCE_TYPES = ['AUDIT', 'INCIDENT', 'CUSTOMER_COMPLAINT', 'INTERNAL', 'RISK', 'OTHER'] as const;
export const NC_CATEGORIES = ['PRODUCT', 'PROCESS', 'SUPPLIER', 'SYSTEM'] as const;
export const NC_SEVERITIES = ['MINOR', 'MAJOR', 'CRITICAL'] as const;
export const NC_STATUSES = ['OPEN', 'INVESTIGATING', 'CORRECTED', 'CLOSED'] as const;

const ISO9001_CONTROLS = [
  { controlCode: 'ISO9001-4.1', clauseNumber: '4.1', title: 'Understanding the organization', description: 'Determine external and internal issues relevant to quality objectives' },
  { controlCode: 'ISO9001-4.2', clauseNumber: '4.2', title: 'Interested parties', description: 'Determine interested parties and their requirements' },
  { controlCode: 'ISO9001-4.4', clauseNumber: '4.4', title: 'QMS processes', description: 'Establish, implement, maintain and improve QMS processes' },
  { controlCode: 'ISO9001-5.1', clauseNumber: '5.1', title: 'Leadership and commitment', description: 'Management demonstrates leadership and commitment to QMS' },
  { controlCode: 'ISO9001-5.2', clauseNumber: '5.2', title: 'Quality policy', description: 'Establish, implement and communicate the quality policy' },
  { controlCode: 'ISO9001-6.1', clauseNumber: '6.1', title: 'Risks and opportunities', description: 'Determine risks and opportunities relevant to QMS' },
  { controlCode: 'ISO9001-6.2', clauseNumber: '6.2', title: 'Quality objectives', description: 'Establish quality objectives at relevant levels and functions' },
  { controlCode: 'ISO9001-7.1', clauseNumber: '7.1', title: 'Resources', description: 'Determine and provide necessary resources for QMS' },
  { controlCode: 'ISO9001-7.2', clauseNumber: '7.2', title: 'Competence', description: 'Determine competence of persons affecting quality performance' },
  { controlCode: 'ISO9001-7.5', clauseNumber: '7.5', title: 'Documented information', description: 'Maintain and retain documented information required by QMS' },
  { controlCode: 'ISO9001-8.1', clauseNumber: '8.1', title: 'Operational planning and control', description: 'Plan, implement and control processes to meet requirements' },
  { controlCode: 'ISO9001-8.2', clauseNumber: '8.2', title: 'Customer requirements', description: 'Determine, review and communicate customer requirements' },
  { controlCode: 'ISO9001-8.4', clauseNumber: '8.4', title: 'Externally provided processes', description: 'Control externally provided products and services' },
  { controlCode: 'ISO9001-8.5', clauseNumber: '8.5', title: 'Production and service provision', description: 'Implement production and service provision under controlled conditions' },
  { controlCode: 'ISO9001-8.6', clauseNumber: '8.6', title: 'Release of products/services', description: 'Implement planned arrangements for product/service release' },
  { controlCode: 'ISO9001-8.7', clauseNumber: '8.7', title: 'Nonconforming outputs', description: 'Ensure nonconforming outputs are identified and controlled' },
  { controlCode: 'ISO9001-9.1', clauseNumber: '9.1', title: 'Monitoring and measurement', description: 'Monitor, measure, analyse and evaluate QMS performance' },
  { controlCode: 'ISO9001-9.2', clauseNumber: '9.2', title: 'Internal audit', description: 'Conduct internal audits at planned intervals' },
  { controlCode: 'ISO9001-9.3', clauseNumber: '9.3', title: 'Management review', description: 'Top management reviews the QMS at planned intervals' },
  { controlCode: 'ISO9001-10.1', clauseNumber: '10.1', title: 'Continual improvement', description: 'Determine and select opportunities for improvement' },
  { controlCode: 'ISO9001-10.2', clauseNumber: '10.2', title: 'Nonconformity and corrective action', description: 'React to nonconformities and take corrective action' },
];

@Injectable()
export class QualityService {
  constructor(private readonly prisma: PrismaService) {}

  async getDashboard(organizationId: string) {
    const db = this.prisma as any;
    const OPEN = ['OPEN', 'IN_PROGRESS', 'PENDING_VERIFICATION', 'OVERDUE'];
    const [controls, capas, openCapas, closedCapas, overdue] = await Promise.all([
      db.qualityControl.findMany({
        where: { organizationId },
        orderBy: { clauseNumber: 'asc' },
      }),
      // only the latest are listed; the totals below are counted on all of them
      db.capaRecord.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      db.capaRecord.count({ where: { organizationId, status: { in: OPEN } } }),
      db.capaRecord.count({ where: { organizationId, status: 'CLOSED' } }),
      db.capaRecord.count({ where: { organizationId, status: { in: OPEN }, dueDate: { lt: new Date() } } }),
    ]);

    if (controls.length === 0) {
      await this.seedControls(organizationId);
      return this.getDashboard(organizationId);
    }

    const totalControls = controls.length;
    const assessed = controls.filter((c: any) => c.status !== 'NOT_ASSESSED').length;
    const implemented = controls.filter((c: any) => c.status === 'IMPLEMENTED').length;

    return {
      summary: { totalControls, assessed, implemented, openCapas, closedCapas, overdue },
      controls,
      recentCapas: capas,
    };
  }

  /** A user referenced by the body must belong to the caller's organisation. */
  private async assertUserInOrg(organizationId: string, userId: unknown): Promise<string | null> {
    const id = text(userId, 100);
    if (!id) return null;
    const user = await this.prisma.user.findFirst({ where: { id, organizationId }, select: { id: true } });
    if (!user) throw new BadRequestException('Responsável inválido (não pertence à organização)');
    return user.id;
  }

  /** Only these fields are editable; code, organisation, verification and closing columns are not. */
  private async capaFields(organizationId: string, dto: any, isCreate: boolean) {
    const data: any = {};
    if (isCreate || dto?.type !== undefined) data.type = oneOf(dto?.type, CAPA_TYPES, 'Tipo');
    if (isCreate || dto?.title !== undefined) data.title = required(dto?.title, 'Título', 300);
    if (isCreate || dto?.description !== undefined) data.description = required(dto?.description, 'Descrição', 4000);
    if (dto?.status !== undefined) data.status = oneOf(dto.status, CAPA_STATUSES, 'Estado');
    if (dto?.rootCause !== undefined) data.rootCause = text(dto.rootCause);
    if (dto?.sourceType !== undefined) {
      data.sourceType = text(dto.sourceType, 50) === null ? null : oneOf(dto.sourceType, CAPA_SOURCE_TYPES, 'Origem');
    }
    if (dto?.sourceRef !== undefined) data.sourceRef = text(dto.sourceRef, 300);
    if (dto?.correctiveAction !== undefined) data.correctiveAction = text(dto.correctiveAction);
    if (dto?.preventiveAction !== undefined) data.preventiveAction = text(dto.preventiveAction);
    if (dto?.effectivenessCheck !== undefined) data.effectivenessCheck = text(dto.effectivenessCheck);
    if (dto?.notes !== undefined) data.notes = text(dto.notes);
    if (dto?.dueDate !== undefined) data.dueDate = date(dto.dueDate, 'Data limite');
    if (dto?.responsibleId !== undefined) data.responsibleId = await this.assertUserInOrg(organizationId, dto.responsibleId);
    return data;
  }

  // CAPA CRUD
  async createCapa(organizationId: string, userId: string, dto: any) {
    const fields = await this.capaFields(organizationId, dto, true);
    return createWithReference<any>(
      'CAPA',
      async (ref) => !!(await (this.prisma as any).capaRecord.findUnique({ where: { capaId: ref }, select: { id: true } })),
      (capaId) => (this.prisma as any).capaRecord.create({
        data: { responsibleId: userId, ...fields, organizationId, capaId },
      }),
    );
  }

  async listCapas(organizationId: string, type?: string, status?: string) {
    const where: any = { organizationId };
    const wantedType = queryEnum(type, CAPA_TYPES, 'Tipo');
    const wantedStatus = queryEnum(status, CAPA_STATUSES, 'Estado');
    if (wantedType) where.type = wantedType;
    if (wantedStatus) where.status = wantedStatus;
    return (this.prisma as any).capaRecord.findMany({ where, orderBy: { createdAt: 'desc' } });
  }

  async updateCapa(organizationId: string, id: string, dto: any) {
    const capa = await (this.prisma as any).capaRecord.findFirst({ where: { id, organizationId } });
    if (!capa) throw new NotFoundException('CAPA not found');
    const data = await this.capaFields(organizationId, dto, false);
    if (data.status === 'CLOSED') {
      if (capa.status !== 'CLOSED' || !capa.closedAt) data.closedAt = new Date();
    } else if (data.status) {
      data.closedAt = null; // reopened
    }
    if (data.status === 'PENDING_VERIFICATION' && !capa.verifiedAt) data.verifiedAt = null;
    const updated = await (this.prisma as any).capaRecord.update({ where: { id }, data });
    if (data.status === 'CLOSED' && capa.status !== 'CLOSED') {
      emitDomainEvent(organizationId, 'capa.completed', { id, title: updated?.title, closedAt: updated?.closedAt });
    }
    return updated;
  }

  async removeCapa(organizationId: string, id: string) {
    const capa = await (this.prisma as any).capaRecord.findFirst({ where: { id, organizationId } });
    if (!capa) throw new NotFoundException('CAPA not found');
    return (this.prisma as any).capaRecord.delete({ where: { id } });
  }

  // Non-Conformances
  async listNCs(organizationId: string) {
    return (this.prisma as any).nonConformance.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
    });
  }

  private ncFields(dto: any, isCreate: boolean) {
    const data: any = {};
    if (isCreate || dto?.title !== undefined) data.title = required(dto?.title, 'Título', 300);
    if (isCreate || dto?.category !== undefined) data.category = oneOf(dto?.category, NC_CATEGORIES, 'Categoria');
    if (isCreate || dto?.severity !== undefined) data.severity = oneOf(dto?.severity, NC_SEVERITIES, 'Gravidade');
    // `description` is a required column; the page lets it be left empty, so default to ''.
    if (isCreate || dto?.description !== undefined) data.description = text(dto?.description) ?? '';
    if (dto?.status !== undefined) data.status = oneOf(dto.status, NC_STATUSES, 'Estado');
    if (dto?.rootCause !== undefined) data.rootCause = text(dto.rootCause);
    if (dto?.correctiveAction !== undefined) data.correctiveAction = text(dto.correctiveAction);
    if (dto?.responsiblePerson !== undefined) data.responsiblePerson = text(dto.responsiblePerson, 200);
    if (dto?.detectedAt !== undefined) data.detectedAt = date(dto.detectedAt, 'Data de deteção');
    if (dto?.closedAt !== undefined) data.closedAt = date(dto.closedAt, 'Data de fecho');
    return data;
  }

  async createNC(organizationId: string, dto: any) {
    const data = this.ncFields(dto, true);
    return createWithReference<any>(
      'NC',
      async (ref) => !!(await (this.prisma as any).nonConformance.findUnique({ where: { ncId: ref }, select: { id: true } })),
      (ncId) => (this.prisma as any).nonConformance.create({
        data: { ...data, organizationId, ncId },
      }),
    );
  }

  async updateNC(organizationId: string, id: string, dto: any) {
    const nc = await (this.prisma as any).nonConformance.findFirst({ where: { id, organizationId } });
    if (!nc) throw new NotFoundException('Non-conformance not found');
    const data = this.ncFields(dto, false);
    if (data.status === 'CLOSED' && !nc.closedAt && !data.closedAt) data.closedAt = new Date();
    // reopened: it is not closed any more (unless the form sends a closing date of its own)
    if (data.status && data.status !== 'CLOSED' && data.closedAt === undefined && nc.closedAt) data.closedAt = null;
    return (this.prisma as any).nonConformance.update({ where: { id }, data });
  }

  // Controls
  async updateControl(organizationId: string, id: string, dto: any) {
    const control = await (this.prisma as any).qualityControl.findFirst({ where: { id, organizationId } });
    if (!control) throw new NotFoundException('Control not found');
    const data: any = {};
    if (dto?.status !== undefined) {
      data.status = oneOf(dto.status, QUALITY_CONTROL_STATUSES, 'Estado');
      data.completedAt = data.status === 'IMPLEMENTED' ? control.completedAt ?? new Date() : null;
    }
    if (dto?.evidence !== undefined) data.evidence = text(dto.evidence);
    if (dto?.notes !== undefined) data.notes = text(dto.notes);
    if (dto?.targetDate !== undefined) data.targetDate = date(dto.targetDate, 'Data-alvo');
    if (dto?.responsibleId !== undefined) data.responsibleId = await this.assertUserInOrg(organizationId, dto.responsibleId);
    return (this.prisma as any).qualityControl.update({ where: { id }, data });
  }

  private async seedControls(organizationId: string) {
    for (const c of ISO9001_CONTROLS) {
      await (this.prisma as any).qualityControl.upsert({
        where: { organizationId_controlCode: { organizationId, controlCode: c.controlCode } },
        create: { organizationId, ...c, status: 'NOT_ASSESSED' },
        update: {},
      });
    }
  }
}
