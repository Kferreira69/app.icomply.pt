// The audit reports: the one of a single audit (scope, findings and the corrective actions of each), and the
// consolidated one of every audit, finding and CAPA in the account (part of the Advanced Reporting add-on).
import type { PrismaService } from '../common/prisma/prisma.service';
import { Ctx, DAY_MS, document, inPeriod, periodFilter } from './report-context';
import { register, Tr, translator } from './report-i18n';
import {
  AUDIT_STATUS_PT, AUDIT_TYPE_PT, Bar, CAPA_STATUS_PT, col, FINDING_STATUS_PT, goodWhenZero, Kpi, percent, person,
  REPORT_TITLE, ReportDoc, SEVERITY_PT, Section, Tone,
} from './report-model';
import { attentionBlock, CLOSED_FINDING, completedOn, countBars, isLateCapa, isOpenCapa, lacksAction } from './report-builders';
import { auditPeriod } from './report-data';

const SEVERITY_TONE: Record<string, Tone> = { CRITICAL: 'critical', MAJOR: 'serious', MINOR: 'warning', OBSERVATION: 'neutral' };
const SEVERITY_ORDER = Object.keys(SEVERITY_PT);
const NAME = { select: { firstName: true, lastName: true } } as const;

export function loadAudit(prisma: PrismaService, organizationId: string, auditId: string) {
  return prisma.audit.findFirst({
    where: { id: auditId, OR: [{ organizationId }, { project: { organizationId } }] },
    include: {
      organization: { select: { name: true } },
      project: { select: { name: true } },
      participants: { include: { user: NAME } },
      findings: {
        include: {
          control: { select: { code: true, title: true } },
          capas: { include: { assignee: NAME } },
        },
        orderBy: { createdAt: 'asc' },
      },
    },
  });
}

const severityBars = (findings: { severity: string }[], tr: Tr): Bar[] =>
  Object.entries(SEVERITY_PT).map(([k, name]) => ({ label: tr(name), value: findings.filter((f) => f.severity === k).length, tone: SEVERITY_TONE[k] }));

export function buildAuditReport(audit: any, organization: string, now = new Date(), tr: Tr = translator()): ReportDoc {
  const findings = [...(audit.findings ?? [])].sort(
    (a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity),
  );
  const open = findings.filter((f) => !CLOSED_FINDING.includes(f.status));
  const capas = findings.flatMap((f) => (f.capas ?? []).map((c: any) => ({ ...c, finding: f.title })));
  // A cancelled action stays in the list, with its state, and counts for nothing.
  const actions = capas.filter((c) => c.status !== 'CANCELLED');
  const withoutCapa = open.filter(lacksAction);
  const today = new Date(now);
  today.setUTCHours(0, 0, 0, 0);
  const due = (value: Date | string | null | undefined, late: boolean) => (late ? `${tr.day(value)} (${tr('em atraso')})` : tr.day(value));

  const summary = [
    tr('Auditoria «{title}». Tipo: {type}. Estado: {status}.', {
      title: audit.title, type: tr.label(AUDIT_TYPE_PT, audit.type), status: tr.label(AUDIT_STATUS_PT, audit.status),
    }),
    findings.length
      ? tr('Constatações registadas: {total}; por resolver: {open}; ações corretivas: {capas}.', { total: findings.length, open: open.length, capas: actions.length })
      : tr('Não há constatações registadas nesta auditoria.'),
  ];
  if (withoutCapa.length) summary.push(tr('Constatações por resolver sem ação corretiva associada: {n}.', { n: withoutCapa.length }));
  if (audit.summary) summary.push(audit.summary);

  const kpis: Kpi[] = [
    { label: tr('Constatações'), value: findings.length },
    { label: tr('Por resolver'), value: open.length, tone: goodWhenZero(open.length) },
    { label: tr('Críticas e maiores'), value: findings.filter((f) => ['CRITICAL', 'MAJOR'].includes(f.severity)).length },
    { label: tr('Ações corretivas'), value: actions.length },
    { label: tr('Sem ação corretiva'), value: withoutCapa.length, tone: goodWhenZero(withoutCapa.length, 'serious') },
    { label: tr('Pontuação'), value: audit.score === null || audit.score === undefined ? '—' : `${Math.round(audit.score)}%` },
  ];

  const sections: Section[] = [
    {
      title: tr('Identificação'),
      blocks: [{
        kind: 'table',
        columns: [col(tr('Campo'), 1.2), col(tr('Valor'), 3.8)],
        rows: [
          [tr('Projeto'), audit.project?.name ?? '—'],
          [tr('Âmbito'), audit.scope ?? '—'],
          [tr('Objetivos'), audit.objectives ?? '—'],
          [tr('Auditor principal'), audit.leadAuditor ?? '—'],
          [tr('Participantes'), (audit.participants ?? []).map((p: any) => person(p.user)).join(', ') || '—'],
          [tr('Início'), tr.day(audit.startDate)],
          [tr('Fim previsto'), tr.day(audit.endDate)],
          [tr('Concluída em'), tr.day(completedOn(audit))],
        ],
        empty: '—',
      }],
    },
    {
      title: tr('Constatações'),
      blocks: [
        { kind: 'bars', title: tr('Por gravidade'), bars: severityBars(findings, tr), empty: tr('Sem constatações.') },
        {
          kind: 'table',
          columns: [col(tr('Constatação'), 2), col(tr('Descrição'), 2.6), col(tr('Evidência'), 2), col(tr('Controlo / requisito'), 1.4), col(tr('Gravidade'), 1), col(tr('Estado'), 1), col(tr('Prazo'), 1.1)],
          rows: findings.map((f) => [
            f.title, f.description ?? '—', f.evidence || '—', f.control ? `${f.control.code} ${f.control.title}` : f.requirement ?? '—',
            tr.label(SEVERITY_PT, f.severity), tr.label(FINDING_STATUS_PT, f.status),
            due(f.dueDate, !!f.dueDate && !CLOSED_FINDING.includes(f.status) && new Date(f.dueDate) < today),
          ]),
          empty: tr('Sem constatações registadas.'),
        },
      ],
    },
    {
      title: tr('Ações corretivas (CAPA)'),
      blocks: [{
        kind: 'table',
        columns: [col(tr('Ação'), 2.4), col(tr('Constatação'), 2), col(tr('Causa de origem'), 2), col(tr('Responsável'), 1.3), col(tr('Estado'), 1.2), col(tr('Prazo'), 1.1)],
        rows: capas.map((c) => [c.title, c.finding, c.rootCause ?? '—', person(c.assignee), tr.label(CAPA_STATUS_PT, c.status), due(c.dueDate, isLateCapa(c, today))]),
        empty: tr('Sem ações corretivas associadas.'),
      }, ...(capas.length ? [{
        kind: 'table' as const,
        title: tr('O que foi feito em cada ação'),
        columns: [col(tr('Ação'), 2), col(tr('Ação corretiva'), 2.6), col(tr('Ação preventiva'), 2.6), col(tr('Evidência'), 2)],
        rows: capas.map((c) => [c.title, c.correctiveAction || '—', c.preventiveAction || '—', c.evidence || '—']),
        empty: tr('Sem ações corretivas associadas.'),
      }] : [])],
    },
  ];

  return {
    type: 'AUDIT_REPORT',
    lang: tr.lang,
    title: tr(REPORT_TITLE.AUDIT_REPORT),
    organization,
    generatedAt: now.toISOString(),
    filters: [{ label: tr('Auditoria'), value: audit.title }],
    summary,
    kpis,
    sections,
    notes: [tr('Os estados apresentados são os da data de emissão.')],
  };
}

// ── Consolidated: every audit, finding and CAPA ───────────────

/** Extra sections an add-on holder gets: how the numbers moved. */
export interface History {
  sections: Section[];
  notes: string[];
}

export async function consolidatedAudits(c: Ctx, history?: History): Promise<ReportDoc> {
  const { prisma, organizationId, tr, today, now, filters } = c;
  const { projectId, frameworkId } = filters;
  const scoped = !!(projectId || frameworkId);

  const audits = await prisma.audit.findMany({
    where: {
      AND: [
        { OR: [{ organizationId }, { project: { organizationId } }] },
        projectId ? { projectId } : {},
        frameworkId ? { project: { frameworkId } } : {},
        ...auditPeriod(c.from, c.to),
      ],
    },
    include: {
      project: { select: { name: true } },
      findings: { include: { capas: { select: { status: true } } }, orderBy: { createdAt: 'asc' } },
    },
    orderBy: { createdAt: 'desc' },
  });
  const capas = await prisma.capa.findMany({
    where: {
      createdBy: { organizationId },
      ...(scoped && { finding: { audit: { id: { in: audits.map((a) => a.id) } } } }),
      ...(c.to && { createdAt: { lte: c.to } }),
      ...(c.from && { OR: [{ status: { not: 'CLOSED' } }, { closedAt: null }, { closedAt: { gte: c.from } }] }),
    },
    include: { assignee: NAME, finding: { select: { title: true, severity: true, audit: { select: { title: true } } } } },
    orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
  });

  const findings = audits.flatMap((a) => a.findings.map((f) => ({ ...f, audit: a.title })));
  const open = findings.filter((f) => !CLOSED_FINDING.includes(f.status));
  const serious = open.filter((f) => ['CRITICAL', 'MAJOR'].includes(f.severity));
  const withoutCapa = open.filter(lacksAction);
  const lateFindings = open.filter((f) => f.dueDate && f.dueDate < today);
  const openCapas = capas.filter(isOpenCapa);
  const lateCapas = openCapas.filter((x) => isLateCapa(x, today));
  const closedCapas = capas.filter((x) => x.status === 'CLOSED');
  const closing = closedCapas.filter((x) => x.closedAt);
  const closingDays = closing.length
    ? Math.round(closing.reduce((s, x) => s + (x.closedAt!.getTime() - x.createdAt.getTime()), 0) / closing.length / DAY_MS)
    : null;
  const completed = audits.filter((a) => a.status === 'COMPLETED');
  const closureRate = percent(closedCapas.length, capas.filter((x) => x.status !== 'CANCELLED').length);
  const age = (f: { createdAt: Date }) => (now.getTime() - f.createdAt.getTime()) / DAY_MS;

  const summary = audits.length || capas.length
    ? [
        tr('Auditorias no âmbito: {total}; concluídas: {done}; em curso: {running}; planeadas: {planned}.', {
          total: audits.length, done: completed.length,
          running: audits.filter((a) => a.status === 'IN_PROGRESS').length, planned: audits.filter((a) => a.status === 'PLANNED').length,
        }),
        tr('Constatações por resolver: {open} de {total}; críticas ou maiores: {serious}; fora do prazo: {late}.', {
          open: open.length, total: findings.length, serious: serious.length, late: lateFindings.length,
        }),
        tr('Ações corretivas em aberto: {open}; em atraso: {late}; taxa de fecho: {rate}%.', { open: openCapas.length, late: lateCapas.length, rate: closureRate }),
        ...(withoutCapa.length ? [tr('Constatações por resolver sem ação corretiva associada: {n}.', { n: withoutCapa.length })] : []),
      ]
    : [tr('Não há auditorias nem ações corretivas no âmbito escolhido.')];

  const kpis: Kpi[] = [
    { label: tr('Auditorias'), value: audits.length },
    { label: tr('Constatações por resolver'), value: open.length, tone: goodWhenZero(open.length) },
    { label: tr('Críticas e maiores'), value: serious.length, tone: goodWhenZero(serious.length, 'serious') },
    { label: tr('CAPA em atraso'), value: lateCapas.length, tone: goodWhenZero(lateCapas.length, 'serious') },
    { label: tr('Taxa de fecho das CAPA'), value: capas.length ? `${closureRate}%` : '—' },
    { label: tr('Tempo médio de fecho'), value: closingDays === null ? '—' : tr('{n} dias', { n: closingDays }) },
  ];

  const sections: Section[] = [
    {
      title: tr('Pontos que pedem atenção'),
      blocks: [attentionBlock([
        ['Constatações críticas ou maiores por resolver', serious.length, 'Priorizar o tratamento'],
        ['Constatações fora do prazo', lateFindings.length, 'Reagendar ou concluir'],
        ['Constatações sem ação corretiva', withoutCapa.length, 'Associar ação corretiva'],
        ['CAPA em atraso', lateCapas.length, 'Fechar ou justificar o novo prazo'],
        ['CAPA a aguardar verificação', openCapas.filter((x) => x.status === 'PENDING_VERIFICATION').length, 'Verificar a eficácia e fechar'],
        ['Auditorias planeadas com a data de início ultrapassada', audits.filter((a) => a.status === 'PLANNED' && a.startDate && a.startDate < today).length, 'Iniciar ou replanear'],
      ], tr, 'Nada a assinalar.')],
    },
    {
      title: tr('Auditorias'),
      blocks: [
        { kind: 'bars', title: tr('Auditorias por estado'), bars: countBars(audits, 'status', AUDIT_STATUS_PT, tr), empty: tr('Sem auditorias.') },
        { kind: 'bars', title: tr('Auditorias por tipo'), bars: countBars(audits, 'type', AUDIT_TYPE_PT, tr), empty: tr('Sem auditorias.') },
        {
          kind: 'table',
          columns: [col(tr('Auditoria'), 2.6), col(tr('Tipo'), 1.1), col(tr('Estado'), 1.1), col(tr('Projeto'), 1.7), col(tr('Início'), 1), col(tr('Fim'), 1), col(tr('Constatações (por resolver)'), 1.2), col(tr('Pontuação'), 0.9)],
          rows: audits.map((a) => [
            a.title, tr.label(AUDIT_TYPE_PT, a.type), tr.label(AUDIT_STATUS_PT, a.status), a.project?.name ?? '—', tr.day(a.startDate), tr.day(completedOn(a) ?? a.endDate),
            `${a.findings.length} (${a.findings.filter((f) => !CLOSED_FINDING.includes(f.status)).length})`,
            a.score === null || a.score === undefined ? '—' : `${Math.round(a.score)}%`,
          ]),
          empty: tr('Sem auditorias.'),
        },
      ],
    },
    {
      title: tr('Constatações'),
      blocks: [
        { kind: 'bars', title: tr('Por resolver, por gravidade'), bars: open.length ? severityBars(open, tr) : [], empty: tr('Sem constatações por resolver.') },
        { kind: 'bars', title: tr('Todas, por estado'), bars: countBars(findings, 'status', FINDING_STATUS_PT, tr), empty: tr('Sem constatações.') },
        {
          kind: 'bars', title: tr('Antiguidade das que estão por resolver'),
          bars: open.length
            ? [
                { label: tr('Até 30 dias'), value: open.filter((f) => age(f) <= 30).length },
                { label: tr('De 31 a 90 dias'), value: open.filter((f) => age(f) > 30 && age(f) <= 90).length, tone: 'warning' },
                { label: tr('Mais de 90 dias'), value: open.filter((f) => age(f) > 90).length, tone: 'serious' },
              ]
            : [],
          empty: tr('Sem constatações por resolver.'),
        },
        {
          kind: 'table', title: tr('Constatações por resolver'),
          columns: [col(tr('Constatação'), 2.6), col(tr('Auditoria'), 2), col(tr('Gravidade'), 1), col(tr('Estado'), 1), col(tr('Prazo'), 1), col(tr('Ações corretivas'), 1)],
          rows: [...open]
            .sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity))
            .map((f) => [f.title, f.audit, tr.label(SEVERITY_PT, f.severity), tr.label(FINDING_STATUS_PT, f.status), tr.day(f.dueDate), f.capas.filter((x) => x.status !== 'CANCELLED').length]),
          empty: tr('Sem constatações por resolver.'),
        },
      ],
    },
    {
      title: tr('Ações corretivas (CAPA)'),
      blocks: [
        { kind: 'bars', title: tr('CAPA por estado'), bars: countBars(capas, 'status', CAPA_STATUS_PT, tr), empty: tr('Sem ações corretivas.') },
        {
          kind: 'table', title: tr('CAPA em aberto'),
          columns: [col(tr('Ação'), 2.4), col(tr('Origem'), 2.2), col(tr('Gravidade'), 0.9), col(tr('Responsável'), 1.3), col(tr('Estado'), 1.3), col(tr('Prazo'), 1)],
          rows: openCapas.map((x) => [
            x.title, x.finding ? `${x.finding.audit?.title ?? ''}: ${x.finding.title}` : '—', tr.label(SEVERITY_PT, x.finding?.severity),
            person(x.assignee), tr.label(CAPA_STATUS_PT, x.status), tr.day(x.dueDate),
          ]),
          empty: tr('Sem ações corretivas em aberto.'),
        },
        {
          kind: 'table', title: tr('CAPA fechadas no período'),
          columns: [col(tr('Ação'), 3), col(tr('Responsável'), 1.4), col(tr('Fechada em'), 1.1), col(tr('Dias até ao fecho'), 1)],
          rows: closing
            .filter((x) => inPeriod(c, x.closedAt))
            .map((x) => [x.title, person(x.assignee), tr.day(x.closedAt), Math.round((x.closedAt!.getTime() - x.createdAt.getTime()) / DAY_MS)]),
          empty: tr('Sem ações corretivas fechadas.'),
        },
      ],
    },
    ...(history?.sections ?? []),
  ];

  const [project, framework] = await Promise.all([
    projectId ? prisma.project.findFirst({ where: { id: projectId, organizationId }, select: { name: true } }) : null,
    frameworkId ? prisma.framework.findUnique({ where: { id: frameworkId }, select: { name: true } }) : null,
  ]);
  const header = [
    periodFilter(c),
    { label: tr('Projeto'), value: project?.name ?? tr('Todos') },
    { label: tr('Norma'), value: framework?.name ?? tr('Todas') },
  ];
  const notes = [...(history?.notes ?? []), ...(c.from || c.to ? [tr('O período aplica-se às datas de cada auditoria.')] : [])];
  return document(c, 'AUDIT_REPORT', { summary, kpis, sections }, header, notes, tr('Relatório Consolidado de Auditorias'));
}

register({
  'em atraso': ['overdue', 'atrasada', 'en retard'],
  'O que foi feito em cada ação': ['What was done in each action', 'Qué se hizo en cada acción', 'Ce qui a été fait pour chaque action'],
  'Ação corretiva': ['Corrective action', 'Acción correctiva', 'Action corrective'],
  'Ação preventiva': ['Preventive action', 'Acción preventiva', 'Action préventive'],
  'O período aplica-se às datas de cada auditoria.': ['The period applies to the dates of each audit.', 'El periodo se aplica a las fechas de cada auditoría.', 'La période s’applique aux dates de chaque audit.'],
  'Auditoria «{title}». Tipo: {type}. Estado: {status}.': ['Audit “{title}”. Type: {type}. Status: {status}.', 'Auditoría «{title}». Tipo: {type}. Estado: {status}.', 'Audit « {title} ». Type : {type}. État : {status}.'],
  'Constatações registadas: {total}; por resolver: {open}; ações corretivas: {capas}.': ['Findings recorded: {total}; open: {open}; corrective actions: {capas}.', 'Hallazgos registrados: {total}; sin resolver: {open}; acciones correctivas: {capas}.', 'Constats enregistrés : {total} ; à résoudre : {open} ; actions correctives : {capas}.'],
  'Não há constatações registadas nesta auditoria.': ['No findings are recorded for this audit.', 'No hay hallazgos registrados en esta auditoría.', 'Aucun constat n’est enregistré pour cet audit.'],
  'Constatações por resolver sem ação corretiva associada: {n}.': ['Open findings with no corrective action: {n}.', 'Hallazgos sin resolver sin acción correctiva asociada: {n}.', 'Constats ouverts sans action corrective associée : {n}.'],
  'Constatações': ['Findings', 'Hallazgos', 'Constats'],
  'Críticas e maiores': ['Critical and major', 'Críticos y mayores', 'Critiques et majeurs'],
  'Ações corretivas': ['Corrective actions', 'Acciones correctivas', 'Actions correctives'],
  'Sem ação corretiva': ['No corrective action', 'Sin acción correctiva', 'Sans action corrective'],
  'Pontuação': ['Score', 'Puntuación', 'Score'],
  'Identificação': ['Identification', 'Identificación', 'Identification'],
  'Campo': ['Field', 'Campo', 'Champ'],
  'Valor': ['Value', 'Valor', 'Valeur'],
  'Projeto': ['Project', 'Proyecto', 'Projet'],
  'Âmbito': ['Scope', 'Alcance', 'Périmètre'],
  'Objetivos': ['Objectives', 'Objetivos', 'Objectifs'],
  'Auditor principal': ['Lead auditor', 'Auditor principal', 'Auditeur principal'],
  'Participantes': ['Participants', 'Participantes', 'Participants'],
  'Início': ['Start', 'Inicio', 'Début'],
  'Fim previsto': ['Planned end', 'Fin previsto', 'Fin prévue'],
  'Por gravidade': ['By severity', 'Por gravedad', 'Par gravité'],
  'Sem constatações.': ['No findings.', 'Sin hallazgos.', 'Aucun constat.'],
  'Constatação': ['Finding', 'Hallazgo', 'Constat'],
  'Descrição': ['Description', 'Descripción', 'Description'],
  'Controlo / requisito': ['Control / requirement', 'Control / requisito', 'Contrôle / exigence'],
  'Gravidade': ['Severity', 'Gravedad', 'Gravité'],
  'Estado': ['Status', 'Estado', 'État'],
  'Sem constatações registadas.': ['No findings recorded.', 'Sin hallazgos registrados.', 'Aucun constat enregistré.'],
  'Ações corretivas (CAPA)': ['Corrective actions (CAPA)', 'Acciones correctivas (CAPA)', 'Actions correctives (CAPA)'],
  'Ação': ['Action', 'Acción', 'Action'],
  'Causa de origem': ['Root cause', 'Causa raíz', 'Cause racine'],
  'Responsável': ['Owner', 'Responsable', 'Responsable'],
  'Sem ações corretivas associadas.': ['No corrective actions linked.', 'Sin acciones correctivas asociadas.', 'Aucune action corrective associée.'],
  'Auditoria': ['Audit', 'Auditoría', 'Audit'],
  'Relatório Consolidado de Auditorias': ['Consolidated Audit Report', 'Informe Consolidado de Auditorías', 'Rapport Consolidé des Audits'],
  'Auditorias no âmbito: {total}; concluídas: {done}; em curso: {running}; planeadas: {planned}.': ['Audits in scope: {total}; completed: {done}; in progress: {running}; planned: {planned}.', 'Auditorías en el alcance: {total}; finalizadas: {done}; en curso: {running}; planificadas: {planned}.', 'Audits dans le périmètre : {total} ; terminés : {done} ; en cours : {running} ; planifiés : {planned}.'],
  'Constatações por resolver: {open} de {total}; críticas ou maiores: {serious}; fora do prazo: {late}.': ['Open findings: {open} of {total}; critical or major: {serious}; past due: {late}.', 'Hallazgos sin resolver: {open} de {total}; críticos o mayores: {serious}; fuera de plazo: {late}.', 'Constats à résoudre : {open} sur {total} ; critiques ou majeurs : {serious} ; hors délai : {late}.'],
  'Ações corretivas em aberto: {open}; em atraso: {late}; taxa de fecho: {rate}%.': ['Open corrective actions: {open}; overdue: {late}; closure rate: {rate}%.', 'Acciones correctivas abiertas: {open}; atrasadas: {late}; tasa de cierre: {rate}%.', 'Actions correctives ouvertes : {open} ; en retard : {late} ; taux de clôture : {rate} %.'],
  'Não há auditorias nem ações corretivas no âmbito escolhido.': ['No audits or corrective actions in the chosen scope.', 'No hay auditorías ni acciones correctivas en el alcance elegido.', 'Aucun audit ni action corrective dans le périmètre choisi.'],
  'Auditorias': ['Audits', 'Auditorías', 'Audits'],
  'Constatações por resolver': ['Open findings', 'Hallazgos sin resolver', 'Constats à résoudre'],
  'CAPA em atraso': ['Overdue CAPA', 'CAPA atrasadas', 'CAPA en retard'],
  'Taxa de fecho das CAPA': ['CAPA closure rate', 'Tasa de cierre de CAPA', 'Taux de clôture des CAPA'],
  'Tempo médio de fecho': ['Average time to close', 'Tiempo medio de cierre', 'Délai moyen de clôture'],
  '{n} dias': ['{n} days', '{n} días', '{n} jours'],
  'Constatações críticas ou maiores por resolver': ['Open critical or major findings', 'Hallazgos críticos o mayores sin resolver', 'Constats critiques ou majeurs à résoudre'],
  'Priorizar o tratamento': ['Handle them first', 'Priorizar su tratamiento', 'Les traiter en priorité'],
  'Constatações fora do prazo': ['Findings past due', 'Hallazgos fuera de plazo', 'Constats hors délai'],
  'Reagendar ou concluir': ['Reschedule or complete', 'Reprogramar o finalizar', 'Replanifier ou terminer'],
  'Constatações sem ação corretiva': ['Findings with no corrective action', 'Hallazgos sin acción correctiva', 'Constats sans action corrective'],
  'Associar ação corretiva': ['Link a corrective action', 'Asociar una acción correctiva', 'Associer une action corrective'],
  'CAPA a aguardar verificação': ['CAPA awaiting verification', 'CAPA pendientes de verificación', 'CAPA en attente de vérification'],
  'Verificar a eficácia e fechar': ['Check effectiveness and close', 'Verificar la eficacia y cerrar', 'Vérifier l’efficacité et clore'],
  'Auditorias planeadas com a data de início ultrapassada': ['Planned audits past their start date', 'Auditorías planificadas con la fecha de inicio superada', 'Audits planifiés dont la date de début est dépassée'],
  'Iniciar ou replanear': ['Start or replan', 'Iniciar o replanificar', 'Démarrer ou replanifier'],
  'Nada a assinalar.': ['Nothing to report.', 'Nada que señalar.', 'Rien à signaler.'],
  'Auditorias por estado': ['Audits by status', 'Auditorías por estado', 'Audits par état'],
  'Auditorias por tipo': ['Audits by type', 'Auditorías por tipo', 'Audits par type'],
  'Sem auditorias.': ['No audits.', 'Sin auditorías.', 'Aucun audit.'],
  'Tipo': ['Type', 'Tipo', 'Type'],
  'Fim': ['End', 'Fin', 'Fin'],
  'Constatações (por resolver)': ['Findings (open)', 'Hallazgos (sin resolver)', 'Constats (à résoudre)'],
  'Por resolver, por gravidade': ['Open, by severity', 'Sin resolver, por gravedad', 'À résoudre, par gravité'],
  'Sem constatações por resolver.': ['No open findings.', 'Sin hallazgos por resolver.', 'Aucun constat à résoudre.'],
  'Todas, por estado': ['All, by status', 'Todos, por estado', 'Tous, par état'],
  'Antiguidade das que estão por resolver': ['Age of the open ones', 'Antigüedad de los que están sin resolver', 'Ancienneté des constats à résoudre'],
  'Até 30 dias': ['Up to 30 days', 'Hasta 30 días', 'Jusqu’à 30 jours'],
  'De 31 a 90 dias': ['31 to 90 days', 'De 31 a 90 días', 'De 31 à 90 jours'],
  'Mais de 90 dias': ['Over 90 days', 'Más de 90 días', 'Plus de 90 jours'],
  'CAPA por estado': ['CAPA by status', 'CAPA por estado', 'CAPA par état'],
  'Sem ações corretivas.': ['No corrective actions.', 'Sin acciones correctivas.', 'Aucune action corrective.'],
  'CAPA em aberto': ['Open CAPA', 'CAPA abiertas', 'CAPA ouvertes'],
  'Origem': ['Source', 'Origen', 'Origine'],
  'Sem ações corretivas em aberto.': ['No open corrective actions.', 'Sin acciones correctivas abiertas.', 'Aucune action corrective ouverte.'],
  'CAPA fechadas no período': ['CAPA closed in the period', 'CAPA cerradas en el periodo', 'CAPA closes sur la période'],
  'Fechada em': ['Closed on', 'Cerrada el', 'Close le'],
  'Dias até ao fecho': ['Days to close', 'Días hasta el cierre', 'Jours avant clôture'],
  'Sem ações corretivas fechadas.': ['No closed corrective actions.', 'Sin acciones correctivas cerradas.', 'Aucune action corrective close.'],
});
