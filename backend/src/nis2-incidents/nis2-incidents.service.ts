import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { MailService } from '../common/mail/mail.service';
import { date, oneOf, required, text, textList } from '../common/utils/input';
import { finalReportDue } from './nis2-deadlines';
import { createWithReference } from '../common/utils/reference';

export const NIS2_INCIDENT_SEVERITIES = ['SIGNIFICANT', 'MAJOR', 'CRITICAL'] as const;
const NIS2_SUBMISSION_TYPES = ['EARLY_WARNING', 'INITIAL_REPORT', 'FINAL_REPORT'] as const;
// Article 23 notifications are recorded in this order, each of them once.
const NIS2_STAGES = {
  EARLY_WARNING:  { field: 'earlyWarningAt',  status: 'EARLY_WARNING_SENT' },
  INITIAL_REPORT: { field: 'initialReportAt', status: 'INITIAL_REPORT_SENT' },
  FINAL_REPORT:   { field: 'finalReportAt',   status: 'FINAL_REPORT_SENT' },
} as const;
// The submission workflow moves DRAFT → *_SENT by itself (submitNotification); the only status
// a user may set by hand is closing the incident.
const NIS2_MANUAL_STATUSES = ['CLOSED'] as const;

// NIS2 Article 23 timeline:
// T+24h: Early warning to NCA
// T+72h: Initial notification to NCA
// T+1month: Final report to NCA

const NCA_CONTACTS: Record<string, { name: string; url: string; email?: string }> = {
  PT: { name: 'CNCS — Centro Nacional de Cibersegurança',       url: 'https://www.cncs.gov.pt',      email: 'incidentes@cncs.gov.pt' },
  DE: { name: 'BSI — Bundesamt für Sicherheit in der IT',       url: 'https://www.bsi.bund.de',      email: 'nis@bsi.bund.de' },
  FR: { name: 'ANSSI — Agence nationale de la sécurité',        url: 'https://www.anssi.gouv.fr',    email: 'nis@ssi.gouv.fr' },
  ES: { name: 'CCN-CERT — Centro Criptológico Nacional',        url: 'https://www.ccn-cert.cni.es',  email: 'incidentes@ccn.cni.es' },
  NL: { name: 'NCSC-NL — Nationaal Cyber Security Centrum',     url: 'https://www.ncsc.nl',          email: 'nis@ncsc.nl' },
  IT: { name: 'ACN — Agenzia per la Cybersicurezza Nazionale',  url: 'https://www.acn.gov.it' },
  BE: { name: 'CCB — Centre for Cybersecurity Belgium',         url: 'https://ccb.belgium.be' },
  PL: { name: 'CERT Polska / CSIRT GOV',                         url: 'https://cert.pl' },
  SE: { name: 'NCSC-SE — Swedish NCSC',                          url: 'https://www.ncsc.se' },
  EU: { name: 'ENISA — European Union Agency for Cybersecurity', url: 'https://www.enisa.europa.eu' },
};

@Injectable()
export class Nis2IncidentsService {
  constructor(private prisma: PrismaService, private mail: MailService) {}

  async list(organizationId: string) {
    return (this.prisma as any).nis2IncidentNotification.findMany({
      where: { organizationId },
      orderBy: { incidentDate: 'desc' },
      include: { responsible: { select: { id: true, firstName: true, lastName: true } } },
    });
  }

  private strList(v: unknown, label: string): string[] {
    return v === undefined || v === null ? [] : textList(v, label);
  }

  private requiredDate(v: unknown, label: string): Date {
    const d = date(v, label);
    if (!d) throw new BadRequestException(`${label} é obrigatória`);
    return d;
  }

  private async assertResponsible(organizationId: string, userId: unknown): Promise<string | null> {
    const id = text(userId, 100);
    if (!id) return null;
    const user = await this.prisma.user.findFirst({ where: { id, organizationId }, select: { id: true } });
    if (!user) throw new BadRequestException('Responsável inválido (não pertence à organização)');
    return user.id;
  }

  async create(organizationId: string, userId: string, dto: any) {
    const incidentDate = date(dto?.incidentDate, 'Data do incidente') ?? new Date();
    const detectionDate = date(dto?.detectionDate, 'Data de deteção') ?? new Date();
    // Built field by field: nothing else in the body (organizationId, status, workflow timestamps…) is stored.
    const data = {
      title: required(dto?.title, 'Título', 300),
      description: text(dto?.description),
      severity: oneOf(dto?.severity, NIS2_INCIDENT_SEVERITIES, 'Gravidade'),
      incidentDate,
      detectionDate,
      affectedSystems: this.strList(dto?.affectedSystems, 'Sistemas afetados'),
      affectedServices: this.strList(dto?.affectedServices, 'Serviços afetados'),
      rootCause: text(dto?.rootCause),
      impactDescription: text(dto?.impactDescription),
      authorityName: text(dto?.authorityName, 200),
      authorityCountry: text(dto?.authorityCountry, 10)?.toUpperCase() ?? null,
    };
    // NIS2-INC-nnnnnn, not repeated inside the organisation (the reference is quoted to the authority).
    return createWithReference<any>(
      'NIS2-INC',
      async (ref) => !!(await (this.prisma as any).nis2IncidentNotification.findFirst({ where: { organizationId, incidentRef: ref }, select: { id: true } })),
      (incidentRef) => (this.prisma as any).nis2IncidentNotification.create({
        data: { ...data, organizationId, responsibleId: userId, incidentRef, status: 'DRAFT' },
      }),
    );
  }

  async get(id: string, organizationId: string) {
    const n = await (this.prisma as any).nis2IncidentNotification.findFirst({
      where: { id, organizationId },
      include: { responsible: { select: { id: true, firstName: true, lastName: true } } },
    });
    if (!n) throw new NotFoundException('Incident notification not found');
    // Calculate deadlines
    const detected = new Date(n.detectionDate);
    const deadlines = {
      earlyWarning: new Date(detected.getTime() + 24 * 3600000),
      initialReport: new Date(detected.getTime() + 72 * 3600000),
      finalReport: finalReportDue(detected, n.initialReportAt ? new Date(n.initialReportAt) : null),
    };
    const nca = NCA_CONTACTS[n.authorityCountry || 'EU'] || NCA_CONTACTS['EU'];
    return { ...n, deadlines, nca };
  }

  async update(id: string, organizationId: string, dto: any) {
    const n = await (this.prisma as any).nis2IncidentNotification.findFirst({ where: { id, organizationId } });
    if (!n) throw new NotFoundException('Not found');

    // Only these fields can be changed; everything else (organizationId, incidentRef, the
    // submission timestamps, status workflow…) is ignored.
    const data: any = {};
    if (dto?.title !== undefined) data.title = required(dto.title, 'Título', 300);
    if (dto?.description !== undefined) data.description = text(dto.description);
    if (dto?.severity !== undefined) data.severity = oneOf(dto.severity, NIS2_INCIDENT_SEVERITIES, 'Gravidade');
    if (dto?.incidentDate !== undefined) data.incidentDate = this.requiredDate(dto.incidentDate, 'Data do incidente');
    if (dto?.detectionDate !== undefined) data.detectionDate = this.requiredDate(dto.detectionDate, 'Data de deteção');
    if (dto?.affectedSystems !== undefined) data.affectedSystems = this.strList(dto.affectedSystems, 'Sistemas afetados');
    if (dto?.affectedServices !== undefined) data.affectedServices = this.strList(dto.affectedServices, 'Serviços afetados');
    if (dto?.rootCause !== undefined) data.rootCause = text(dto.rootCause);
    if (dto?.impactDescription !== undefined) data.impactDescription = text(dto.impactDescription);
    if (dto?.earlyWarningText !== undefined) data.earlyWarningText = text(dto.earlyWarningText, 20000);
    if (dto?.initialReportText !== undefined) data.initialReportText = text(dto.initialReportText, 20000);
    if (dto?.finalReportText !== undefined) data.finalReportText = text(dto.finalReportText, 20000);
    if (dto?.authorityName !== undefined) data.authorityName = text(dto.authorityName, 200);
    if (dto?.authorityCountry !== undefined) data.authorityCountry = text(dto.authorityCountry, 10)?.toUpperCase() ?? null;
    if (dto?.submissionRef !== undefined) data.submissionRef = text(dto.submissionRef, 200);
    if (dto?.status !== undefined) data.status = oneOf(dto.status, NIS2_MANUAL_STATUSES, 'Estado');
    if (dto?.responsibleId !== undefined) data.responsibleId = await this.assertResponsible(organizationId, dto.responsibleId);

    return (this.prisma as any).nis2IncidentNotification.update({ where: { id }, data });
  }

  async submitNotification(id: string, organizationId: string, rawType: 'EARLY_WARNING' | 'INITIAL_REPORT' | 'FINAL_REPORT') {
    const type = oneOf(rawType, NIS2_SUBMISSION_TYPES, 'Tipo de notificação');
    const incident = await this.get(id, organizationId);
    const { field } = NIS2_STAGES[type];
    if (incident[field]) throw new ConflictException('Esta notificação já está registada neste incidente');
    if (type !== 'EARLY_WARNING' && !incident.earlyWarningAt) throw new ConflictException('Registe primeiro o alerta precoce');
    if (type === 'FINAL_REPORT' && !incident.initialReportAt) throw new ConflictException('Registe primeiro o relatório inicial');

    // The status is the furthest stage on record, so filling a gap never moves it back.
    const reached = NIS2_SUBMISSION_TYPES.filter(t => t === type || incident[NIS2_STAGES[t].field]);
    const now = new Date();
    // The notice is recorded once: the write only happens while the stage is still empty, so two clicks (or two
    // people) at the same time cannot both register it, nor overwrite the time of the first.
    const model = (this.prisma as any).nis2IncidentNotification;
    const { count } = await model.updateMany({
      where: { id, organizationId, [field]: null },
      data: {
        [field]: now,
        status: incident.status === 'CLOSED' ? 'CLOSED' : NIS2_STAGES[reached[reached.length - 1]].status,
        submittedAt: type === 'FINAL_REPORT' ? now : undefined,
      },
    });
    if (!count) throw new ConflictException('Esta notificação já está registada neste incidente');
    return model.findFirst({ where: { id, organizationId } });
  }

  async generateReport(id: string, organizationId: string, type: string): Promise<string> {
    const reportType = oneOf(type, NIS2_SUBMISSION_TYPES, 'Tipo de notificação');
    const n = await this.get(id, organizationId);
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { name: true, vatNumber: true, country: true },
    });
    const templates: Record<string, string> = {
      EARLY_WARNING: `
NIS2 EARLY WARNING — Article 23(1) — CONFIDENTIAL

Reference: ${n.incidentRef}
Organisation: ${org?.name ?? 'N/A'}
VAT: ${org?.vatNumber || 'N/A'}
Country: ${org?.country || 'PT'}
Date of Incident: ${new Date(n.incidentDate).toISOString().split('T')[0]}
Date of Detection: ${new Date(n.detectionDate).toISOString().split('T')[0]}
Submitted to: ${n.nca?.name}

INCIDENT DETAILS:
Title: ${n.title}
Severity: ${n.severity}

DESCRIPTION:
${n.description || 'To be completed'}

AFFECTED SYSTEMS: ${(n.affectedSystems || []).join(', ') || 'Under investigation'}
AFFECTED SERVICES: ${(n.affectedServices || []).join(', ') || 'Under investigation'}

STATUS: Early warning submitted within 24 hours of detection.
This is a preliminary notification. A full initial report will follow within 72 hours.

Responsible Contact: ${n.responsible ? `${n.responsible.firstName} ${n.responsible.lastName}` : 'N/A'}
`,
      INITIAL_REPORT: `
NIS2 INITIAL NOTIFICATION — Article 23(3) — CONFIDENTIAL

Reference: ${n.incidentRef}
Organisation: ${org?.name}
Submitted to: ${n.nca?.name}

INCIDENT DESCRIPTION:
${n.description || 'See attached technical details'}

INITIAL IMPACT ASSESSMENT:
${n.impactDescription || 'Assessment ongoing'}

ROOT CAUSE (preliminary):
${n.rootCause || 'Under investigation'}

AFFECTED SYSTEMS: ${(n.affectedSystems || []).join(', ')}
AFFECTED SERVICES: ${(n.affectedServices || []).join(', ')}

CONTAINMENT MEASURES:
[To be completed by responsible team]

NOTE: This is the initial notification. A final report will follow within one month.
`,
      FINAL_REPORT: `
NIS2 FINAL REPORT — Article 23(4) — CONFIDENTIAL

Reference: ${n.incidentRef}
Organisation: ${org?.name}
Submitted to: ${n.nca?.name}

INCIDENT SUMMARY:
${n.description || 'N/A'}

CONFIRMED ROOT CAUSE:
${n.rootCause || 'N/A'}

FULL IMPACT ASSESSMENT:
${n.impactDescription || 'N/A'}

REMEDIATION ACTIONS TAKEN:
[Complete with all corrective actions]

PREVENTIVE MEASURES IMPLEMENTED:
[Complete with all preventive measures]

LESSONS LEARNED:
[Complete with lessons learned for future incidents]

This report constitutes the final notification as required by NIS2 Article 23(4).
`,
    };
    return templates[reportType];
  }

  getNcaList() {
    return Object.entries(NCA_CONTACTS).map(([code, info]) => ({ code, ...info }));
  }
}
