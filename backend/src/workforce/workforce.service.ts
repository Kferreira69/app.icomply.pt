import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { date, oneOf, text } from '../common/utils/input';

const STATUSES = ['NOT_ASSESSED', 'NON_COMPLIANT', 'PARTIAL', 'COMPLIANT', 'NOT_APPLICABLE'] as const;
const DONE = 'COMPLIANT';
const MAX_BULK = 200;

const WORKFORCE_CONTROLS = [
  // ISO 45001 — Occupational Health & Safety
  { controlCode: 'ISO45001-4.1', framework: 'ISO_45001', clauseTitle: 'Context of the organization', description: 'Determine external and internal issues relevant to OHS' },
  { controlCode: 'ISO45001-4.2', framework: 'ISO_45001', clauseTitle: 'Needs and expectations of workers', description: 'Determine interested parties\' needs and expectations' },
  { controlCode: 'ISO45001-5.1', framework: 'ISO_45001', clauseTitle: 'Leadership and worker participation', description: 'Management demonstrates OHS leadership and promotes worker participation' },
  { controlCode: 'ISO45001-5.2', framework: 'ISO_45001', clauseTitle: 'OHS Policy', description: 'Establish, implement and maintain an OHS policy' },
  { controlCode: 'ISO45001-6.1.1', framework: 'ISO_45001', clauseTitle: 'Hazard identification', description: 'Establish, implement and maintain processes for hazard identification' },
  { controlCode: 'ISO45001-6.1.2', framework: 'ISO_45001', clauseTitle: 'OHS risks assessment', description: 'Assess OHS risks and other risks related to the OHSMS' },
  { controlCode: 'ISO45001-6.2', framework: 'ISO_45001', clauseTitle: 'OHS objectives', description: 'Establish OHS objectives at relevant functions and levels' },
  { controlCode: 'ISO45001-7.2', framework: 'ISO_45001', clauseTitle: 'Competence', description: 'Determine and ensure competence of workers affecting OHS performance' },
  { controlCode: 'ISO45001-7.3', framework: 'ISO_45001', clauseTitle: 'OHS Awareness', description: 'Workers are aware of OHS policy, hazards and emergency procedures' },
  { controlCode: 'ISO45001-7.4', framework: 'ISO_45001', clauseTitle: 'Communication', description: 'Establish internal and external OHS communication processes' },
  { controlCode: 'ISO45001-8.1', framework: 'ISO_45001', clauseTitle: 'Operational planning and control', description: 'Plan, implement, control and maintain processes for OHS requirements' },
  { controlCode: 'ISO45001-8.2', framework: 'ISO_45001', clauseTitle: 'Emergency preparedness', description: 'Establish, implement and maintain processes for emergency preparedness' },
  { controlCode: 'ISO45001-9.1', framework: 'ISO_45001', clauseTitle: 'Monitoring and measurement', description: 'Monitor, measure, analyse and evaluate OHS performance' },
  { controlCode: 'ISO45001-9.2', framework: 'ISO_45001', clauseTitle: 'Internal audit', description: 'Conduct internal OHSMS audits at planned intervals' },
  { controlCode: 'ISO45001-10.2', framework: 'ISO_45001', clauseTitle: 'Incident investigation', description: 'Report, investigate and take action on workplace incidents' },
  // HR-GDPR
  { controlCode: 'HR-GDPR-1', framework: 'HR_GDPR', clauseTitle: 'Employee data processing lawfulness', description: 'Legal basis established for all HR data processing activities' },
  { controlCode: 'HR-GDPR-2', framework: 'HR_GDPR', clauseTitle: 'HR privacy notices', description: 'Employees informed about data processing via privacy notices' },
  { controlCode: 'HR-GDPR-3', framework: 'HR_GDPR', clauseTitle: 'Data minimisation in HR', description: 'Only necessary employee data is collected and processed' },
  { controlCode: 'HR-GDPR-4', framework: 'HR_GDPR', clauseTitle: 'Employee data retention', description: 'Retention periods defined for all employee data categories' },
  // Working Time & Discrimination
  { controlCode: 'WORKING-TIME-1', framework: 'WORKING_TIME', clauseTitle: 'Maximum working hours', description: 'Compliance with maximum weekly working hours requirements' },
  { controlCode: 'WORKING-TIME-2', framework: 'WORKING_TIME', clauseTitle: 'Rest periods', description: 'Mandatory rest periods and break times are observed' },
  { controlCode: 'WORKING-TIME-3', framework: 'WORKING_TIME', clauseTitle: 'Holiday entitlements', description: 'Annual leave entitlements meet or exceed legal minimums' },
  { controlCode: 'DISCRIMINATION-1', framework: 'DISCRIMINATION', clauseTitle: 'Equal opportunity policy', description: 'Equal opportunities policy established and communicated' },
  { controlCode: 'DISCRIMINATION-2', framework: 'DISCRIMINATION', clauseTitle: 'Non-discrimination in recruitment', description: 'Recruitment processes are free from discriminatory practices' },
  { controlCode: 'DISCRIMINATION-3', framework: 'DISCRIMINATION', clauseTitle: 'Pay equity', description: 'Pay equity analysis conducted and gender pay gap addressed' },
];

@Injectable()
export class WorkforceService {
  constructor(private readonly prisma: PrismaService) {}

  async getDashboard(organizationId: string) {
    const controls = await (this.prisma as any).workforceCompliance.findMany({
      where: { organizationId },
      orderBy: [{ framework: 'asc' }, { controlCode: 'asc' }],
    });

    if (controls.length === 0) {
      await this.seedControls(organizationId);
      return this.getDashboard(organizationId);
    }

    const total = controls.length;
    const compliant = controls.filter((c: any) => c.status === 'COMPLIANT').length;
    const partial = controls.filter((c: any) => c.status === 'PARTIAL').length;
    const notApplicable = controls.filter((c: any) => c.status === 'NOT_APPLICABLE').length;
    const nonCompliant = total - compliant - partial - notApplicable;

    const applicable = controls.filter((c: any) => c.status !== 'NOT_APPLICABLE');
    const overallScore = applicable.length > 0
      ? Math.round(((compliant + partial * 0.5) / applicable.length) * 100)
      : 0;

    const byFramework = controls.reduce((acc: any, c: any) => {
      if (!acc[c.framework]) acc[c.framework] = [];
      acc[c.framework].push(c);
      return acc;
    }, {});

    return {
      summary: { total, compliant, partial, nonCompliant, notApplicable },
      overallScore,
      byFramework,
    };
  }

  private async assertResponsible(organizationId: string, userId: unknown): Promise<string | null> {
    const id = text(userId, 100);
    if (!id) return null;
    const user = await this.prisma.user.findFirst({ where: { id, organizationId }, select: { id: true } });
    if (!user) throw new BadRequestException('Responsável inválido (não pertence à organização)');
    return user.id;
  }

  /** Only these fields can be changed; everything else in the body (organizationId, ids, codes…) is ignored. */
  private async controlChanges(organizationId: string, dto: any, current?: { completedAt: Date | null }) {
    const data: any = {};
    if (dto?.status !== undefined) {
      data.status = oneOf(dto.status, STATUSES, 'Estado');
      data.completedAt = data.status === DONE ? current?.completedAt ?? new Date() : null;
    }
    if (dto?.evidence !== undefined) data.evidence = text(dto.evidence);
    if (dto?.notes !== undefined) data.notes = text(dto.notes);
    if (dto?.targetDate !== undefined) data.targetDate = date(dto.targetDate, 'Data-alvo');
    if (dto?.responsibleId !== undefined) data.responsibleId = await this.assertResponsible(organizationId, dto.responsibleId);
    return data;
  }

  async updateControl(organizationId: string, id: string, dto: any) {
    const control = await (this.prisma as any).workforceCompliance.findFirst({ where: { id, organizationId } });
    if (!control) throw new NotFoundException('Control not found');
    const data = await this.controlChanges(organizationId, dto, control);
    return (this.prisma as any).workforceCompliance.update({ where: { id }, data });
  }

  async bulkUpdate(organizationId: string, updates: { id: string; status: string; evidence?: string; notes?: string }[]) {
    if (!Array.isArray(updates) || updates.length === 0) throw new BadRequestException('Sem alterações para aplicar');
    if (updates.length > MAX_BULK) throw new BadRequestException(`No máximo ${MAX_BULK} alterações por pedido`);
    const ids = updates.map(u => {
      const id = text(u?.id, 100);
      if (!id) throw new BadRequestException('Cada alteração precisa de id');
      return id;
    });
    // A control that is already done keeps the date it was completed on: saving it again is not completing it again.
    const current = await (this.prisma as any).workforceCompliance.findMany({ where: { id: { in: ids }, organizationId }, select: { id: true, completedAt: true } });
    const completed = new Map<string, Date | null>(current.map((c: any) => [c.id, c.completedAt]));
    const prepared = await Promise.all(updates.map(async (u, i) => ({
      id: ids[i],
      data: await this.controlChanges(organizationId, u, { completedAt: completed.get(ids[i]) ?? null }),
    })));
    // all together or none: half a batch applied would leave the assessment in a state nobody chose
    const results = await this.prisma.$transaction(
      prepared.map(({ id, data }) =>
        (this.prisma as any).workforceCompliance.updateMany({ where: { id, organizationId }, data }),
      ),
    );
    return { updated: (results as any[]).reduce((sum: number, r: any) => sum + r.count, 0) };
  }

  private async seedControls(organizationId: string) {
    for (const c of WORKFORCE_CONTROLS) {
      await (this.prisma as any).workforceCompliance.upsert({
        where: { organizationId_controlCode: { organizationId, controlCode: c.controlCode } },
        create: { organizationId, ...c, status: 'NOT_ASSESSED' },
        update: {},
      });
    }
  }
}
