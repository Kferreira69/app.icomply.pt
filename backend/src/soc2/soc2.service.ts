import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { date, oneOf, required, text } from '../common/utils/input';

// One vocabulary: NOT_ASSESSED / NON_COMPLIANT / PARTIAL / COMPLIANT / NOT_APPLICABLE. Older records and imports
// say NOT_STARTED / PLANNED / IN_PROGRESS / IMPLEMENTED / VERIFIED: they are still accepted, read as the
// equivalent state (soc2Status) and written as that state.
export const SOC2_STATUSES = [
  'NOT_STARTED', 'NOT_ASSESSED', 'PLANNED', 'IN_PROGRESS', 'PARTIAL',
  'IMPLEMENTED', 'COMPLIANT', 'VERIFIED', 'NON_COMPLIANT', 'NOT_APPLICABLE',
] as const;
export const SOC2_DONE_STATUSES = ['IMPLEMENTED', 'COMPLIANT', 'VERIFIED'];
const LEGACY_STATUS: Record<string, string> = {
  IMPLEMENTED: 'COMPLIANT', VERIFIED: 'COMPLIANT',
  NOT_STARTED: 'NOT_ASSESSED', PLANNED: 'NOT_ASSESSED', IN_PROGRESS: 'NOT_ASSESSED',
};
/** The state in the current vocabulary, whatever the record was saved with. */
export const soc2Status = (status: string): string => LEGACY_STATUS[status] ?? status;

type Tally = { total: number; applicable: number; compliant: number; partial: number; score: number };
const emptyTally = (): Tally => ({ total: 0, applicable: 0, compliant: 0, partial: 0, score: 0 });
/** Compliant counts fully, partial counts half, not applicable criteria are left out of the denominator. */
function tallyOf(statuses: string[]): Tally {
  const t = emptyTally();
  for (const status of statuses) {
    t.total += 1;
    if (status === 'NOT_APPLICABLE') continue;
    t.applicable += 1;
    if (status === 'COMPLIANT') t.compliant += 1;
    else if (status === 'PARTIAL') t.partial += 1;
  }
  t.score = t.applicable > 0 ? Math.round(((t.compliant + 0.5 * t.partial) / t.applicable) * 100) : 0;
  return t;
}
const MAX_BULK = 200;

const SOC2_CRITERIA = [
  // CC — Common Criteria (Security)
  { criterionCode: 'CC1.1', category: 'CC', title: 'COSO Principle 1 — Demonstrates Commitment to Integrity and Ethical Values', description: 'The entity demonstrates a commitment to integrity and ethical values.' },
  { criterionCode: 'CC1.2', category: 'CC', title: 'COSO Principle 2 — Exercises Oversight Responsibility', description: 'Board of directors demonstrates independence from management.' },
  { criterionCode: 'CC1.3', category: 'CC', title: 'COSO Principle 3 — Establishes Structure, Authority, and Responsibility', description: 'Management establishes structure, reporting lines, and authorities.' },
  { criterionCode: 'CC1.4', category: 'CC', title: 'COSO Principle 4 — Demonstrates Commitment to Competence', description: 'The entity demonstrates a commitment to attract, develop, and retain competent individuals.' },
  { criterionCode: 'CC1.5', category: 'CC', title: 'COSO Principle 5 — Enforces Accountability', description: 'The entity holds individuals accountable for their internal control responsibilities.' },
  { criterionCode: 'CC2.1', category: 'CC', title: 'COSO Principle 13 — Uses Relevant Information', description: 'The entity obtains or generates relevant, quality information to support the functioning of internal controls.' },
  { criterionCode: 'CC2.2', category: 'CC', title: 'COSO Principle 14 — Communicates Internally', description: 'The entity internally communicates information necessary to support the functioning of internal controls.' },
  { criterionCode: 'CC2.3', category: 'CC', title: 'COSO Principle 15 — Communicates Externally', description: 'The entity communicates with external parties regarding matters affecting the functioning of internal controls.' },
  { criterionCode: 'CC6.1', category: 'CC', title: 'Logical and Physical Access Controls — Restricts Logical Access', description: 'The entity implements logical access security software, infrastructure, and architectures.' },
  { criterionCode: 'CC6.2', category: 'CC', title: 'Logical and Physical Access Controls — Prior to Issuing Credentials', description: 'New internal and external users, including employees, are registered and authorized.' },
  { criterionCode: 'CC6.3', category: 'CC', title: 'Logical and Physical Access Controls — Removes Access', description: 'Access to system components is removed when access is no longer authorized.' },
  { criterionCode: 'CC6.6', category: 'CC', title: 'Logical and Physical Access Controls — Restricts Access to Threats', description: 'The entity implements controls to restrict access from outside its boundaries.' },
  { criterionCode: 'CC6.7', category: 'CC', title: 'Logical and Physical Access Controls — Restricts Transmission', description: 'The entity restricts the transmission, movement, and removal of information.' },
  { criterionCode: 'CC7.1', category: 'CC', title: 'System Operations — Detects and Monitors', description: 'The entity uses detection and monitoring procedures to identify changes to configurations.' },
  { criterionCode: 'CC7.2', category: 'CC', title: 'System Operations — Monitors System Components', description: 'The entity monitors system components to detect anomalies that indicate malicious acts.' },
  { criterionCode: 'CC7.4', category: 'CC', title: 'System Operations — Responds to Security Incidents', description: 'The entity responds to identified security incidents by executing a defined incident response program.' },
  { criterionCode: 'CC8.1', category: 'CC', title: 'Change Management — Authorizes Changes', description: 'The entity authorizes, designs, develops, configures, documents, and implements changes to infrastructure.' },
  { criterionCode: 'CC9.1', category: 'CC', title: 'Risk Mitigation — Identifies, Selects, and Develops Risk Mitigation Activities', description: 'The entity identifies, selects, and develops risk mitigation activities.' },
  { criterionCode: 'CC9.2', category: 'CC', title: 'Risk Mitigation — Assesses and Manages Risks from Vendors', description: 'The entity assesses and manages risks associated with vendors and business partners.' },
  // A — Availability
  { criterionCode: 'A1.1', category: 'A', title: 'Availability — Current Processing Capacity', description: 'The entity maintains, monitors, and evaluates current processing capacity and use of system components.' },
  { criterionCode: 'A1.2', category: 'A', title: 'Availability — Environmental Threats', description: 'The entity authorizes, designs, develops, implements, operates, approves, and reviews procedures.' },
  { criterionCode: 'A1.3', category: 'A', title: 'Availability — Recovery Plan', description: 'The entity tests recovery plan procedures to ensure system recovery in the event of a disaster.' },
  // PI — Processing Integrity
  { criterionCode: 'PI1.1', category: 'PI', title: 'Processing Integrity — Complete, Accurate Processing', description: 'The entity obtains or generates, uses, and communicates relevant, quality information to support processing integrity.' },
  { criterionCode: 'PI1.2', category: 'PI', title: 'Processing Integrity — System Inputs Properly Authorized', description: 'The entity implements policies and procedures over system inputs, including controls over completeness and accuracy.' },
  { criterionCode: 'PI1.3', category: 'PI', title: 'Processing Integrity — System Processing Complete and Accurate', description: 'The entity implements policies and procedures to ensure processing is complete, valid, and accurate.' },
  // C — Confidentiality
  { criterionCode: 'C1.1', category: 'C', title: 'Confidentiality — Identifies and Maintains Confidential Information', description: 'The entity identifies and maintains confidential information to meet the entity\'s objectives.' },
  { criterionCode: 'C1.2', category: 'C', title: 'Confidentiality — Disposes of Confidential Information', description: 'The entity disposes of confidential information to meet the entity\'s objectives.' },
  // P — Privacy
  { criterionCode: 'P1.1', category: 'P', title: 'Privacy — Notice', description: 'The entity provides notice to data subjects about its privacy practices.' },
  { criterionCode: 'P2.1', category: 'P', title: 'Privacy — Choice and Consent', description: 'The entity communicates choices available regarding the collection, use, retention, disclosure, and disposal of personal information.' },
  { criterionCode: 'P3.1', category: 'P', title: 'Privacy — Collection', description: 'Personal information is collected consistent with the entity\'s objectives.' },
  { criterionCode: 'P4.1', category: 'P', title: 'Privacy — Use, Retention, and Disposal', description: 'Personal information is limited to the purposes identified in the notice.' },
  { criterionCode: 'P5.1', category: 'P', title: 'Privacy — Access', description: 'The entity grants identified and authenticated data subjects the ability to access their information.' },
  { criterionCode: 'P6.1', category: 'P', title: 'Privacy — Disclosure and Notification', description: 'Personal information is disclosed only for the purposes identified in the notice.' },
  { criterionCode: 'P7.1', category: 'P', title: 'Privacy — Quality', description: 'The entity collects and maintains accurate, up-to-date, complete, and relevant personal information.' },
  { criterionCode: 'P8.1', category: 'P', title: 'Privacy — Monitoring and Enforcement', description: 'The entity monitors compliance with its privacy policies and procedures.' },
];

@Injectable()
export class Soc2Service {
  constructor(private prisma: PrismaService) {}

  async initOrganization(orgId: string) {
    const db = this.prisma as any;

    // createMany + skipDuplicates: two first visits at the same time cannot trip the unique key.
    await db.soc2Criterion.createMany({
      data: SOC2_CRITERIA.map((criterion) => ({
        ...criterion,
        organizationId: orgId,
        status: 'NOT_ASSESSED',
      })),
      skipDuplicates: true,
    });
  }

  async getDashboard(orgId: string) {
    const db = this.prisma as any;

    const total = await db.soc2Criterion.count({
      where: { organizationId: orgId },
    });

    if (total === 0) {
      await this.initOrganization(orgId);
    }

    const stored = await db.soc2Criterion.findMany({
      where: { organizationId: orgId },
      orderBy: [{ category: 'asc' }, { criterionCode: 'asc' }],
    });
    // The page and the numbers speak the same vocabulary, whatever each record was saved with.
    const criteria = stored.map((c: any) => ({ ...c, status: soc2Status(c.status) }));

    const byStatus: Record<string, number> = {};
    const byCategory: Record<string, number> = { CC: 0, A: 0, PI: 0, C: 0, P: 0 };
    const categoryStatuses: Record<string, string[]> = { CC: [], A: [], PI: [], C: [], P: [] };

    for (const c of criteria) {
      byStatus[c.status] = (byStatus[c.status] || 0) + 1;
      byCategory[c.category] = (byCategory[c.category] || 0) + 1;
      (categoryStatuses[c.category] ??= []).push(c.status);
    }

    const overall = tallyOf(criteria.map((c: any) => c.status));
    const categories: Record<string, Tally> = {};
    for (const [category, statuses] of Object.entries(categoryStatuses)) categories[category] = tallyOf(statuses);

    return {
      total: criteria.length,
      applicable: overall.applicable,
      compliant: overall.compliant,
      partial: overall.partial,
      byCategory,
      categories,
      byStatus,
      score: overall.score,
      criteria,
    };
  }

  private async assertResponsible(orgId: string, userId: unknown): Promise<string | null> {
    const id = text(userId, 100);
    if (!id) return null;
    const user = await this.prisma.user.findFirst({ where: { id, organizationId: orgId }, select: { id: true } });
    if (!user) throw new BadRequestException('Responsável inválido (não pertence à organização)');
    return user.id;
  }

  /** Only these fields can be changed; everything else in the body (organizationId, code, category…) is ignored. */
  private async criterionChanges(orgId: string, dto: any, current?: { completedAt: Date | null }) {
    const data: any = {};
    if (dto?.status !== undefined) {
      data.status = soc2Status(oneOf(dto.status, SOC2_STATUSES, 'Estado'));
      data.completedAt = data.status === 'COMPLIANT' ? current?.completedAt ?? new Date() : null;
    }
    if (dto?.evidence !== undefined) data.evidence = text(dto.evidence);
    if (dto?.notes !== undefined) data.notes = text(dto.notes);
    if (dto?.targetDate !== undefined) data.targetDate = date(dto.targetDate, 'Data-alvo');
    if (dto?.responsibleId !== undefined) data.responsibleId = await this.assertResponsible(orgId, dto.responsibleId);
    return data;
  }

  private async applyChanges(orgId: string, criterionCode: string, data: any) {
    const db = this.prisma as any;
    const where = { organizationId_criterionCode: { organizationId: orgId, criterionCode } };
    const existing = await db.soc2Criterion.findFirst({ where: { organizationId: orgId, criterionCode } });
    if (!existing) throw new NotFoundException('Criterion not found');
    if (data.status !== undefined) {
      data.completedAt = data.status === 'COMPLIANT' ? existing.completedAt ?? new Date() : null;
    }
    return db.soc2Criterion.update({ where, data });
  }

  async updateCriterion(orgId: string, criterionCode: string, dto: any) {
    const data = await this.criterionChanges(orgId, dto);
    return this.applyChanges(orgId, required(criterionCode, 'Código', 100), data);
  }

  async bulkUpdate(
    orgId: string,
    updates: { criterionCode: string; status: string }[],
  ) {
    if (!Array.isArray(updates) || updates.length === 0) throw new BadRequestException('Sem alterações para aplicar');
    if (updates.length > MAX_BULK) throw new BadRequestException(`No máximo ${MAX_BULK} alterações por pedido`);
    // Validate everything before touching anything.
    const prepared = await Promise.all(updates.map(async (u) => ({
      code: required(u?.criterionCode, 'Código', 100),
      data: await this.criterionChanges(orgId, { status: u?.status }),
    })));
    return Promise.all(prepared.map(({ code, data }) => this.applyChanges(orgId, code, data)));
  }
}
