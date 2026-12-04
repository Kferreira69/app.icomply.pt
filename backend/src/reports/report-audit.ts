// The report of one audit: scope, findings by severity and status, and the corrective actions of each finding.
import type { PrismaService } from '../common/prisma/prisma.service';
import {
  AUDIT_STATUS_PT, AUDIT_TYPE_PT, CAPA_STATUS_PT, day, FINDING_STATUS_PT, Kpi, label, person, plural,
  REPORT_TITLE, ReportDoc, SEVERITY_PT, Section, Tone,
} from './report-model';

const SEVERITY_TONE: Record<string, Tone> = { CRITICAL: 'critical', MAJOR: 'serious', MINOR: 'warning', OBSERVATION: 'neutral' };
const SEVERITY_ORDER = Object.keys(SEVERITY_PT);
const col = (l: string, width: number) => ({ label: l, width });

export function loadAudit(prisma: PrismaService, organizationId: string, auditId: string) {
  return prisma.audit.findFirst({
    where: { id: auditId, OR: [{ organizationId }, { project: { organizationId } }] },
    include: {
      organization: { select: { name: true } },
      project: { select: { name: true } },
      participants: { include: { user: { select: { firstName: true, lastName: true } } } },
      findings: {
        include: {
          control: { select: { code: true, title: true } },
          capas: { include: { assignee: { select: { firstName: true, lastName: true } } } },
        },
        orderBy: { createdAt: 'asc' },
      },
    },
  });
}

export function buildAuditReport(audit: any, organization: string, now = new Date()): ReportDoc {
  const findings = [...(audit.findings ?? [])].sort(
    (a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity),
  );
  const open = findings.filter((f) => !['CLOSED', 'RESOLVED', 'ACCEPTED'].includes(f.status));
  const capas = findings.flatMap((f) => (f.capas ?? []).map((c: any) => ({ ...c, finding: f.title })));
  const withoutCapa = open.filter((f) => !f.capas?.length && f.severity !== 'OBSERVATION');

  const summary = [
    `Auditoria ${label(AUDIT_TYPE_PT, audit.type).toLowerCase()} «${audit.title}», no estado «${label(AUDIT_STATUS_PT, audit.status).toLowerCase()}».`,
    findings.length
      ? `${plural(findings.length, 'constatação registada', 'constatações registadas')}, ${open.length} por resolver e ${plural(capas.length, 'ação corretiva', 'ações corretivas')}.`
      : 'Não há constatações registadas nesta auditoria.',
  ];
  if (withoutCapa.length) summary.push(`${plural(withoutCapa.length, 'constatação por resolver não tem', 'constatações por resolver não têm')} ação corretiva associada.`);
  if (audit.summary) summary.push(audit.summary);

  const kpis: Kpi[] = [
    { label: 'Constatações', value: findings.length },
    { label: 'Por resolver', value: open.length, tone: open.length ? 'warning' : 'good' },
    { label: 'Críticas e maiores', value: findings.filter((f) => ['CRITICAL', 'MAJOR'].includes(f.severity)).length },
    { label: 'Ações corretivas', value: capas.length },
    { label: 'Sem ação corretiva', value: withoutCapa.length, tone: withoutCapa.length ? 'serious' : 'good' },
    { label: 'Pontuação', value: audit.score === null || audit.score === undefined ? '—' : `${Math.round(audit.score)}%` },
  ];

  const sections: Section[] = [
    {
      title: 'Identificação',
      blocks: [{
        kind: 'table',
        columns: [col('Campo', 1.2), col('Valor', 3.8)],
        rows: [
          ['Projeto', audit.project?.name ?? '—'],
          ['Âmbito', audit.scope ?? '—'],
          ['Objetivos', audit.objectives ?? '—'],
          ['Auditor principal', audit.leadAuditor ?? '—'],
          ['Participantes', (audit.participants ?? []).map((p: any) => person(p.user)).join(', ') || '—'],
          ['Início', day(audit.startDate)],
          ['Fim previsto', day(audit.endDate)],
          ['Concluída em', day(audit.completedAt)],
        ],
        empty: '—',
      }],
    },
    {
      title: 'Constatações',
      blocks: [
        {
          kind: 'bars',
          title: 'Por gravidade',
          bars: Object.entries(SEVERITY_PT).map(([k, name]) => ({ label: name, value: findings.filter((f) => f.severity === k).length, tone: SEVERITY_TONE[k] })),
          empty: 'Sem constatações.',
        },
        {
          kind: 'table',
          columns: [col('Constatação', 2.2), col('Descrição', 3.2), col('Controlo / requisito', 1.4), col('Gravidade', 1), col('Estado', 1), col('Prazo', 1)],
          rows: findings.map((f) => [
            f.title, f.description ?? '—', f.control ? `${f.control.code} ${f.control.title}` : f.requirement ?? '—',
            label(SEVERITY_PT, f.severity), label(FINDING_STATUS_PT, f.status), day(f.dueDate),
          ]),
          empty: 'Sem constatações registadas.',
        },
      ],
    },
    {
      title: 'Ações corretivas (CAPA)',
      blocks: [{
        kind: 'table',
        columns: [col('Ação', 2.4), col('Constatação', 2), col('Causa de origem', 2), col('Responsável', 1.3), col('Estado', 1.2), col('Prazo', 1)],
        rows: capas.map((c) => [c.title, c.finding, c.rootCause ?? '—', person(c.assignee), label(CAPA_STATUS_PT, c.status), day(c.dueDate)]),
        empty: 'Sem ações corretivas associadas.',
      }],
    },
  ];

  return {
    type: 'AUDIT_REPORT',
    title: REPORT_TITLE.AUDIT_REPORT,
    organization,
    generatedAt: now.toISOString(),
    filters: [{ label: 'Auditoria', value: audit.title }],
    summary,
    kpis,
    sections,
    notes: ['Os estados apresentados são os da data de emissão.'],
  };
}
