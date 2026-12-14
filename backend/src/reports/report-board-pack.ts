// The document the management body is asked to approve. It is put together from the same figures and the same
// pieces as the other reports; the approvals are added when it is written, so the content approved never changes.
import type { ComplianceMetricsService } from '../common/services/compliance-metrics.service';
import type { Lang } from '../common/i18n/language';
import type { PrismaService } from '../common/prisma/prisma.service';
import { analyse, attentionBlock, completedOn, countBars, levelBars, riskColumns, riskMatrixBlock, riskRows } from './report-builders';
import { context, Ctx, document } from './report-context';
import './report-audit'; // some of its sentences are used here
import { loadDataset, ReportDataset } from './report-data';
import { policyStatus, vendorRisk } from './report-governance';
import { register, translator } from './report-i18n';
import {
  AUDIT_STATUS_PT, AUDIT_TYPE_PT, CAPA_STATUS_PT, col, goodWhenZero, Kpi, percent, person, ReportDoc, scoreTone, Section,
  SEVERITY_PT,
} from './report-model';
import { gdprStatus, incidentReport } from './report-privacy-incidents';

/** The sections a board pack can have, in the order they are written, and the modules each one shows. */
export const BOARD_SECTIONS = {
  compliance_overview: [],
  risk_summary: ['risks'],
  incident_overview: ['nis2', 'dora', 'itsm'],
  audit_results: ['audits'],
  vendor_risk: ['vendors'],
  policy_status: ['policies'],
  nis2_compliance: ['nis2'],
  dora_compliance: ['dora'],
  gdpr_summary: ['gdpr'],
  management_actions: ['governance'],
} as const satisfies Record<string, readonly string[]>;

export type BoardSection = keyof typeof BOARD_SECTIONS;

/** The sections asked for, or all of them when the pack names none that exists. */
export function boardSections(value: unknown): BoardSection[] {
  const all = Object.keys(BOARD_SECTIONS) as BoardSection[];
  const chosen = Array.isArray(value) ? all.filter((s) => value.includes(s)) : [];
  return chosen.length ? chosen : all;
}

export const boardModules = (value: unknown): string[] =>
  [...new Set(boardSections(value).flatMap((s) => BOARD_SECTIONS[s] as readonly string[]))];

const ACTION_PT: Record<string, string> = {
  APPROVAL: 'Aprovação', AWARENESS: 'Sensibilização', TRAINING: 'Formação', REVIEW: 'Revisão', SIGN_OFF: 'Assinatura',
};

export interface BoardPackSource {
  prisma: PrismaService;
  metrics: Pick<ComplianceMetricsService, 'getComplianceScore'>;
  organizationId: string;
  title: string;
  period: string;
  sections: unknown;
}

/** Said under a table that does not carry every row, so nobody approves a list thinking it is complete. */
const leftOut = (c: Ctx, shown: number, total: number) =>
  total > shown ? [{ kind: 'text' as const, text: c.tr('A tabela mostra {shown} de {total}.', { shown, total }) }] : [];

/** The pack in each language asked for, from one reading of the data. */
export async function boardDocuments<L extends Lang>(source: BoardPackSource, languages: readonly L[], now = new Date()) {
  const { prisma, organizationId } = source;
  const dataset = await loadDataset(prisma, organizationId, {}, () => source.metrics.getComplianceScore(organizationId), now);
  const out = {} as Record<L, ReportDoc>;
  for (const language of languages) {
    const c = await context(prisma, organizationId, {}, translator(language), now);
    out[language] = await write(c, source, dataset);
  }
  return out;
}

async function write(c: Ctx, source: BoardPackSource, d: ReportDataset): Promise<ReportDoc> {
  const { tr } = c;
  const f = analyse(d);
  const chosen = boardSections(source.sections);
  const coverage = percent(f.validEvidence.length, d.evidence.length);
  const openFindings = f.openFindings.length;

  const summary = [
    tr('O índice de conformidade da organização é de {score}%.', { score: d.complianceScore }),
    `${tr.n(f.openRisks.length, 'Há {n} risco em aberto.', 'Há {n} riscos em aberto.')} ${tr.n(f.highRisks.length, 'Crítico ou alto: {n}.', 'Críticos ou altos: {n}.')}`,
    tr('Constatações de auditoria por resolver: {findings}. CAPA em aberto: {capas}, das quais em atraso: {late}.', {
      findings: openFindings, capas: f.openCapas.length, late: f.overdueCapas.length,
    }),
  ];

  const kpis: Kpi[] = [
    { label: tr('Índice de conformidade'), value: `${d.complianceScore}%`, tone: scoreTone(d.complianceScore) },
    { label: tr('Riscos críticos/altos'), value: f.highRisks.length, tone: goodWhenZero(f.highRisks.length, 'serious') },
    { label: tr('CAPA em atraso'), value: f.overdueCapas.length, tone: goodWhenZero(f.overdueCapas.length) },
    { label: tr('Constatações em aberto'), value: openFindings, tone: goodWhenZero(openFindings) },
    { label: tr('Evidências válidas'), value: d.evidence.length ? `${coverage}%` : '—' },
    { label: tr('Auditorias concluídas'), value: `${f.completedAudits.length}/${d.audits.length}` },
  ];

  // The summary, the figures and the points needing attention of one of the other reports.
  const digest = (title: string, report: ReportDoc): Section => ({
    title,
    blocks: [
      ...report.summary.map((text) => ({ kind: 'text' as const, text })),
      {
        kind: 'table',
        columns: [col(tr('Indicador'), 4), col(tr('Número'), 1)],
        rows: report.kpis.map((k) => [k.label, k.value]),
        empty: '—',
      },
      ...(report.sections.find((s) => s.title === tr('Pontos que pedem atenção'))?.blocks ?? []),
    ],
  });
  let incidents: Promise<ReportDoc> | undefined;
  const incidentDoc = () => (incidents ??= incidentReport(c));
  const partOfIncidents = async (title: string, part: 'nis2' | 'dora', name: string): Promise<Section> => ({
    title,
    blocks: (await incidentReport(c, [part])).sections.find((s) => s.title === tr(name))?.blocks ?? [],
  });

  const writers: Record<BoardSection, () => Promise<Section>> = {
    compliance_overview: async () => ({
      title: tr('Visão geral de conformidade'),
      blocks: [
        {
          kind: 'table', title: tr('Progresso por projeto'),
          columns: [col(tr('Projeto'), 3), col(tr('Norma'), 2), col(tr('Progresso'), 1), col(tr('Data alvo'), 1.2)],
          rows: d.projects.map((p) => [p.name, p.framework?.name ?? '—', `${Math.round(p.complianceScore ?? 0)}%`, tr.day(p.targetDate)]),
          empty: tr('Sem projetos no âmbito.'),
        },
        attentionBlock([
          ['Riscos críticos ou altos sem plano de tratamento', f.highWithoutPlan.length, 'Definir o plano e o responsável'],
          ['Tarefas atrasadas', f.overdueTasks.length, 'Reagendar ou concluir'],
          ['Evidências expiradas', f.expiredEvidence.length, 'Renovar a evidência'],
          ['CAPA em atraso', f.overdueCapas.length, 'Fechar ou justificar o novo prazo'],
          ['Constatações de auditoria por resolver', openFindings, 'Tratar e fechar'],
          ['Constatações sem ação corretiva', f.findingsWithoutCapa.length, 'Associar ação corretiva'],
        ], tr, 'Nada a assinalar: sem atrasos, expirações ou riscos altos sem plano.'),
      ],
    }),
    risk_summary: async () => ({
      title: tr('Riscos'),
      blocks: [
        { kind: 'bars', title: tr('Riscos em aberto por nível'), bars: levelBars(f.openRisks, tr), empty: tr('Sem riscos em aberto.') },
        riskMatrixBlock(f.openRisks, tr),
        { kind: 'table', title: tr('Os 10 riscos em aberto mais elevados'), columns: riskColumns(tr), rows: riskRows(f.openRisks.slice(0, 10), tr), empty: tr('Sem riscos em aberto.') },
      ],
    }),
    incident_overview: async () => {
      const report = await incidentDoc();
      return {
        title: tr('Incidentes e ações corretivas'),
        blocks: [
          ...digest('', report).blocks,
          {
            kind: 'table', title: tr('CAPA em aberto'),
            columns: [col(tr('Ação'), 3.2), col(tr('Responsável'), 1.6), col(tr('Prazo'), 1), col(tr('Estado'), 1.4)],
            rows: f.openCapas.slice(0, 20).map((k) => [k.title, person(k.assignee), tr.day(k.dueDate), tr.label(CAPA_STATUS_PT, k.status)]),
            empty: tr('Sem CAPA em aberto.'),
          },
          ...leftOut(c, 20, f.openCapas.length),
        ],
      };
    },
    audit_results: async () => ({
      title: tr('Resultados de auditorias'),
      blocks: [
        {
          kind: 'table', title: tr('Auditorias'),
          columns: [col(tr('Auditoria'), 3), col(tr('Tipo'), 1.4), col(tr('Estado'), 1.2), col(tr('Concluída em'), 1.1), col(tr('Constatações'), 1)],
          rows: d.audits.slice(0, 15).map((a) => [a.title, tr.label(AUDIT_TYPE_PT, a.type), tr.label(AUDIT_STATUS_PT, a.status), tr.day(completedOn(a)), a.findings?.length ?? 0]),
          empty: tr('Sem auditorias registadas.'),
        },
        ...leftOut(c, 15, d.audits.length),
        { kind: 'bars', title: tr('Constatações por resolver, por gravidade'), bars: countBars(f.openFindings, 'severity', SEVERITY_PT, tr), empty: tr('Sem constatações por resolver.') },
      ],
    }),
    vendor_risk: async () => digest(tr('Risco de fornecedores'), await vendorRisk(c)),
    policy_status: async () => digest(tr('Estado das políticas'), await policyStatus(c)),
    nis2_compliance: () => partOfIncidents(tr('Notificações NIS2'), 'nis2', 'NIS2'),
    dora_compliance: () => partOfIncidents(tr('Incidentes DORA'), 'dora', 'DORA'),
    gdpr_summary: async () => digest(tr('Resumo RGPD'), await gdprStatus(c)),
    management_actions: async () => {
      const where = { member: { organizationId: c.organizationId } };
      const [actions, total] = await Promise.all([
        c.prisma.managementBodyAction.findMany({
          where,
          include: { member: { select: { name: true } } },
          orderBy: { createdAt: 'desc' },
          take: 30,
        }),
        c.prisma.managementBodyAction.count({ where }),
      ]);
      return {
        title: tr('Ações do órgão de gestão'),
        blocks: [{
          kind: 'table',
          columns: [col(tr('Ação'), 3), col(tr('Tipo'), 1.2), col(tr('Pessoa'), 1.6), col(tr('Norma'), 1), col(tr('Tomada de conhecimento'), 1.3)],
          rows: actions.map((a) => [a.title, tr.label(ACTION_PT, a.type), a.member.name, a.framework ?? '—', tr.day(a.acknowledgedAt)]),
          empty: tr('Sem ações registadas.'),
        }, ...leftOut(c, actions.length, total)],
      };
    },
  };

  const sections: Section[] = [];
  for (const key of chosen) sections.push(await writers[key]());

  const filters = source.period ? [{ label: tr('Período'), value: source.period }] : [];
  return { ...document(c, 'CUSTOM_REPORT', { summary, kpis, sections }, filters, [], source.title), type: 'BOARD_PACK' };
}

export interface Approval {
  name: string;
  email: string;
  role?: string | null;
  signedAt?: Date | string | null;
}

/** The pack with its approvals as they are now. */
export function withApprovals(doc: ReportDoc, approvals: Approval[], fixed?: { at: Date | string; reference: string }): ReportDoc {
  const tr = translator(doc.lang);
  return {
    ...doc,
    sections: [
      ...doc.sections,
      {
        title: tr('Aprovações'),
        blocks: [{
          kind: 'table',
          columns: [col(tr('Nome'), 2), col(tr('Função'), 1.5), col(tr('Email'), 2.4), col(tr('Assinatura'), 2.4)],
          rows: approvals.map((a) => [a.name, a.role || '—', a.email, a.signedAt ? tr('Assinado em {date}', { date: tr.moment(a.signedAt) }) : tr('Por assinar')]),
          empty: tr('Ainda não foi pedida a aprovação.'),
        }],
      },
    ],
    notes: [
      ...doc.notes,
      fixed
        ? tr('Conteúdo fixado em {date}, quando a aprovação foi pedida. Referência: {reference}.', { date: tr.moment(fixed.at), reference: fixed.reference })
        : tr('Rascunho: o conteúdo só fica fixado quando for pedida a aprovação.'),
      tr('A aprovação é registada na aplicação, com o utilizador de cada signatário, a data e a hora. Não é uma assinatura eletrónica qualificada.'),
    ],
  };
}

register({
  'A tabela mostra {shown} de {total}.': ['The table shows {shown} of {total}.', 'La tabla muestra {shown} de {total}.', 'Le tableau présente {shown} sur {total}.'],
  'Constatações de auditoria por resolver: {findings}. CAPA em aberto: {capas}, das quais em atraso: {late}.': ['Unresolved audit findings: {findings}. Open CAPA: {capas}, of which overdue: {late}.', 'Hallazgos de auditoría sin resolver: {findings}. CAPA abiertas: {capas}, de ellas atrasadas: {late}.', 'Constats d’audit non résolus : {findings}. CAPA ouvertes : {capas}, dont en retard : {late}.'],
  'Constatações em aberto': ['Open findings', 'Hallazgos abiertos', 'Constats ouverts'],
  'Visão geral de conformidade': ['Compliance overview', 'Visión general de cumplimiento', 'Vue d’ensemble de la conformité'],
  'Incidentes e ações corretivas': ['Incidents and corrective actions', 'Incidentes y acciones correctivas', 'Incidents et actions correctives'],
  'Resultados de auditorias': ['Audit results', 'Resultados de auditorías', 'Résultats d’audits'],
  'Constatações por resolver, por gravidade': ['Unresolved findings by severity', 'Hallazgos sin resolver por gravedad', 'Constats non résolus par gravité'],
  'Risco de fornecedores': ['Vendor risk', 'Riesgo de proveedores', 'Risque fournisseurs'],
  'Estado das políticas': ['Policy status', 'Estado de las políticas', 'État des politiques'],
  'Notificações NIS2': ['NIS2 notifications', 'Notificaciones NIS2', 'Notifications NIS2'],
  'Incidentes DORA': ['DORA incidents', 'Incidentes DORA', 'Incidents DORA'],
  'Resumo RGPD': ['GDPR summary', 'Resumen RGPD', 'Synthèse RGPD'],
  'Ações do órgão de gestão': ['Management body actions', 'Acciones del órgano de dirección', 'Actions de l’organe de direction'],
  'Tomada de conhecimento': ['Acknowledged', 'Conocimiento', 'Prise de connaissance'],
  'Sem ações registadas.': ['No actions recorded.', 'Sin acciones registradas.', 'Aucune action enregistrée.'],
  'Aprovação': ['Approval', 'Aprobación', 'Approbation'],
  'Sensibilização': ['Awareness', 'Sensibilización', 'Sensibilisation'],
  'Formação': ['Training', 'Formación', 'Formation'],
  'Revisão': ['Review', 'Revisión', 'Revue'],
  'Assinatura': ['Signature', 'Firma', 'Signature'],
  'Aprovações': ['Approvals', 'Aprobaciones', 'Approbations'],
  'Nome': ['Name', 'Nombre', 'Nom'],
  'Função': ['Role', 'Función', 'Fonction'],
  'Email': ['Email', 'Correo', 'E-mail'],
  'Assinado em {date}': ['Signed on {date}', 'Firmado el {date}', 'Signé le {date}'],
  'Por assinar': ['Not signed yet', 'Pendiente de firma', 'À signer'],
  'Ainda não foi pedida a aprovação.': ['Approval has not been requested yet.', 'Todavía no se ha solicitado la aprobación.', 'L’approbation n’a pas encore été demandée.'],
  'Conteúdo fixado em {date}, quando a aprovação foi pedida. Referência: {reference}.': ['Content fixed on {date}, when approval was requested. Reference: {reference}.', 'Contenido fijado el {date}, al solicitar la aprobación. Referencia: {reference}.', 'Contenu figé le {date}, à la demande d’approbation. Référence : {reference}.'],
  'Rascunho: o conteúdo só fica fixado quando for pedida a aprovação.': ['Draft: the content is only fixed when approval is requested.', 'Borrador: el contenido solo se fija al solicitar la aprobación.', 'Brouillon : le contenu n’est figé qu’à la demande d’approbation.'],
  'A aprovação é registada na aplicação, com o utilizador de cada signatário, a data e a hora. Não é uma assinatura eletrónica qualificada.': ['Approval is recorded in the application, with the account of each signatory, the date and the time. It is not a qualified electronic signature.', 'La aprobación se registra en la aplicación, con el usuario de cada firmante, la fecha y la hora. No es una firma electrónica cualificada.', 'L’approbation est enregistrée dans l’application, avec le compte de chaque signataire, la date et l’heure. Il ne s’agit pas d’une signature électronique qualifiée.'],
});
