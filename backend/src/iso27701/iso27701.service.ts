import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { boolStrict, date, oneOf, required, text } from '../common/utils/input';

export const ISO_27701_STATUSES = ['NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IMPLEMENTED', 'VERIFIED', 'NOT_APPLICABLE'] as const;
const DONE_STATUSES = ['IMPLEMENTED', 'VERIFIED'];
const MAX_BULK = 200;

const ISO_27701_CONTROLS = [
  // Annex A — PIMS-specific controls for PII controllers
  { controlCode: 'A.7.2.1', clause: 'Annex A', title: 'Identify and document purpose', description: 'The organization shall identify and document the specific purposes for which PII will be processed.', applicableTo: 'CONTROLLER' },
  { controlCode: 'A.7.2.2', clause: 'Annex A', title: 'Identify lawful basis', description: 'The organization shall determine and document the lawful basis for the processing of PII for each purpose.', applicableTo: 'CONTROLLER' },
  { controlCode: 'A.7.2.3', clause: 'Annex A', title: 'Determine when and how consent is obtained', description: 'The organization shall determine, document and implement a process for obtaining consent.', applicableTo: 'CONTROLLER' },
  { controlCode: 'A.7.2.4', clause: 'Annex A', title: 'Obtain and record consent', description: 'The organization shall obtain and keep records of PII principals consent where processing is based on consent.', applicableTo: 'CONTROLLER' },
  { controlCode: 'A.7.2.5', clause: 'Annex A', title: 'Privacy impact assessment', description: 'The organization shall conduct privacy impact assessments when required by applicable law.', applicableTo: 'CONTROLLER' },
  { controlCode: 'A.7.2.6', clause: 'Annex A', title: 'Data minimization', description: 'The organization shall limit the processing of PII to that which is adequate, relevant and necessary.', applicableTo: 'CONTROLLER' },
  { controlCode: 'A.7.2.7', clause: 'Annex A', title: 'Accuracy and quality', description: 'The organization shall ensure that PII processed is accurate and up-to-date.', applicableTo: 'CONTROLLER' },
  { controlCode: 'A.7.2.8', clause: 'Annex A', title: 'PII minimization objectives', description: 'The organization shall establish specific objectives for PII minimization.', applicableTo: 'CONTROLLER' },
  { controlCode: 'A.7.3.1', clause: 'Annex A', title: 'Limit processing to purposes', description: 'Ensure PII is not processed beyond identified purposes unless PII principal consents.', applicableTo: 'CONTROLLER' },
  { controlCode: 'A.7.3.2', clause: 'Annex A', title: 'Compatible use', description: 'Determine whether the use of PII for new purposes is compatible with the original purpose.', applicableTo: 'CONTROLLER' },
  { controlCode: 'A.7.4.1', clause: 'Annex A', title: 'Information to PII principals', description: 'Provide PII principals with information about how their data is processed (privacy notices).', applicableTo: 'CONTROLLER' },
  { controlCode: 'A.7.4.2', clause: 'Annex A', title: 'Providing information', description: 'Ensure privacy notices are clear, concise and accessible.', applicableTo: 'CONTROLLER' },
  { controlCode: 'A.7.5.1', clause: 'Annex A', title: 'Access, rectification and erasure', description: 'Provide PII principals with the ability to access, correct or delete their PII.', applicableTo: 'CONTROLLER' },
  { controlCode: 'A.7.5.2', clause: 'Annex A', title: 'Complaints and inquiries', description: 'Handle complaints and inquiries from PII principals about the processing of their PII.', applicableTo: 'CONTROLLER' },
  { controlCode: 'A.7.5.3', clause: 'Annex A', title: 'Right to data portability', description: 'Provide PII principals with their data in portable format when legally required.', applicableTo: 'CONTROLLER' },
  { controlCode: 'A.7.5.4', clause: 'Annex A', title: 'Right to object', description: 'Provide mechanisms for PII principals to object to processing of their PII.', applicableTo: 'CONTROLLER' },
  // Annex B — PIMS-specific controls for PII processors
  { controlCode: 'B.8.2.1', clause: 'Annex B', title: 'Customer agreement', description: 'Process PII only in accordance with agreements with PII controllers.', applicableTo: 'PROCESSOR' },
  { controlCode: 'B.8.2.2', clause: 'Annex B', title: 'Organization purposes', description: 'Ensure PII is not processed for unauthorized organizational purposes.', applicableTo: 'PROCESSOR' },
  { controlCode: 'B.8.2.3', clause: 'Annex B', title: 'Marketing and advertising', description: 'Do not use PII for marketing without explicit authorization from PII controller.', applicableTo: 'PROCESSOR' },
  { controlCode: 'B.8.2.4', clause: 'Annex B', title: 'Infringing instruction', description: 'Notify controller if instructions would infringe applicable legislation.', applicableTo: 'PROCESSOR' },
  { controlCode: 'B.8.2.5', clause: 'Annex B', title: 'Customer obligations', description: 'Document customer obligations related to PII processing in contracts.', applicableTo: 'PROCESSOR' },
  { controlCode: 'B.8.2.6', clause: 'Annex B', title: 'Sub-processors', description: 'Obtain authorization before engaging sub-processors and ensure same obligations apply.', applicableTo: 'PROCESSOR' },
  { controlCode: 'B.8.3.1', clause: 'Annex B', title: 'Disclosure to third parties', description: 'Disclose PII only with explicit authorization from PII controller.', applicableTo: 'PROCESSOR' },
  { controlCode: 'B.8.4.1', clause: 'Annex B', title: 'Return, transfer, or disposal', description: 'Return or securely dispose of PII per controller instructions.', applicableTo: 'PROCESSOR' },
  { controlCode: 'B.8.5.1', clause: 'Annex B', title: 'PII processing agreement', description: 'Establish documented agreements covering all required PII processing obligations.', applicableTo: 'PROCESSOR' },
];

@Injectable()
export class Iso27701Service {
  constructor(private prisma: PrismaService) {}

  async initOrganization(orgId: string) {
    const db = this.prisma as any;

    // createMany + skipDuplicates: two first visits at the same time cannot trip the unique key.
    await db.iso27701Control.createMany({
      data: ISO_27701_CONTROLS.map((control) => ({
        ...control,
        organizationId: orgId,
        status: 'NOT_STARTED',
      })),
      skipDuplicates: true,
    });
  }

  async getDashboard(orgId: string) {
    const db = this.prisma as any;

    const total = await db.iso27701Control.count({
      where: { organizationId: orgId },
    });

    if (total === 0) {
      await this.initOrganization(orgId);
    }

    const controls = await db.iso27701Control.findMany({
      where: { organizationId: orgId },
      orderBy: [{ clause: 'asc' }, { controlCode: 'asc' }],
    });

    const byStatus: Record<string, number> = {};
    const byApplicableTo: Record<string, number> = {};

    for (const c of controls) {
      byStatus[c.status] = (byStatus[c.status] || 0) + 1;
      byApplicableTo[c.applicableTo] = (byApplicableTo[c.applicableTo] || 0) + 1;
    }

    // As in the SOC 2 and SoA scores: a verified control is implemented too, and a control that does not
    // apply to the organisation is out of the count.
    const implemented = DONE_STATUSES.reduce((sum, status) => sum + (byStatus[status] || 0), 0);
    const applicable = controls.filter((c: any) => c.status !== 'NOT_APPLICABLE' && c.applicable !== false).length;
    const score = applicable > 0
      ? Math.round((implemented / applicable) * 100)
      : 0;

    return {
      total: controls.length,
      byStatus,
      byApplicableTo,
      score,
      controls,
    };
  }

  /** Only these fields can be changed; everything else in the body (organizationId, code, clause…) is ignored. */
  private controlChanges(dto: any) {
    const data: any = {};
    if (dto?.status !== undefined) data.status = oneOf(dto.status, ISO_27701_STATUSES, 'Estado');
    if (dto?.applicable !== undefined) data.applicable = boolStrict(dto.applicable, 'Aplicável');
    if (dto?.justification !== undefined) data.justification = text(dto.justification);
    if (dto?.implementationNotes !== undefined) data.implementationNotes = text(dto.implementationNotes);
    if (dto?.owner !== undefined) data.owner = text(dto.owner, 200);
    if (dto?.targetDate !== undefined) data.targetDate = date(dto.targetDate, 'Data-alvo');
    // A control that is not applicable is out of the score: the two columns must say the same.
    if (data.status === 'NOT_APPLICABLE' && data.applicable === undefined) data.applicable = false;
    return data;
  }

  private async applyChanges(orgId: string, controlCode: string, data: any) {
    const db = this.prisma as any;
    const existing = await db.iso27701Control.findFirst({ where: { organizationId: orgId, controlCode } });
    if (!existing) throw new NotFoundException('Control not found');
    if (data.status !== undefined) {
      data.completedAt = DONE_STATUSES.includes(data.status) ? existing.completedAt ?? new Date() : null;
    }
    return db.iso27701Control.update({
      where: { organizationId_controlCode: { organizationId: orgId, controlCode } },
      data,
    });
  }

  async updateControl(orgId: string, controlCode: string, dto: any) {
    const data = this.controlChanges(dto);
    return this.applyChanges(orgId, required(controlCode, 'Código', 100), data);
  }

  async bulkUpdateStatus(
    orgId: string,
    updates: { controlCode: string; status: string }[],
  ) {
    if (!Array.isArray(updates) || updates.length === 0) throw new BadRequestException('Sem alterações para aplicar');
    if (updates.length > MAX_BULK) throw new BadRequestException(`No máximo ${MAX_BULK} alterações por pedido`);
    // Validate everything before touching anything.
    const prepared = updates.map((u) => {
      const data = this.controlChanges({ status: u?.status });
      if (data.status === undefined) throw new BadRequestException('Estado é obrigatório');
      return { code: required(u?.controlCode, 'Código', 100), data };
    });
    // All or nothing: a code that does not exist must not leave the others half applied.
    const db = this.prisma as any;
    const codes = [...new Set(prepared.map((p) => p.code))];
    const rows: { id: string; controlCode: string; completedAt: Date | null }[] = await db.iso27701Control.findMany({
      where: { organizationId: orgId, controlCode: { in: codes } },
      select: { id: true, controlCode: true, completedAt: true },
    });
    const byCode = new Map(rows.map((r) => [r.controlCode, r]));
    if (codes.some((c) => !byCode.has(c))) throw new NotFoundException('Control not found');
    return this.prisma.$transaction(
      prepared.map(({ code, data }) => db.iso27701Control.update({
        where: { id: byCode.get(code)!.id },
        data: { ...data, completedAt: DONE_STATUSES.includes(data.status) ? byCode.get(code)!.completedAt ?? new Date() : null },
      })),
    );
  }
}
