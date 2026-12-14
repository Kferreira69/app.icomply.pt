// Turns a dataset into the content of the four everyday reports. Pure functions: no database, no file format.
import type { Lang } from '../common/i18n/language';
import type { ReportDataset } from './report-data';
import { register, Tr, translator } from './report-i18n';
import {
  AUDIT_STATUS_PT, AUDIT_TYPE_PT, Bar, Block, CAPA_STATUS_PT, col, Content, EVIDENCE_STATUS_PT, goodWhenZero, IMPACT,
  IMPACT_PT, Kpi, LEVEL_TONE, LIKELIHOOD, LIKELIHOOD_PT, percent, person, PRIORITY_PT, PROJECT_STATUS_PT, REPORT_TITLE,
  ReportDoc, RISK_LEVEL_PT, RISK_STATUS_PT, riskLevel, scoreTone, Section, TASK_STATUS_PT, TREATMENT_PT,
} from './report-model';

const DAY_MS = 86_400_000;
export const LEVELS = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const;
export const CLOSED_FINDING = ['CLOSED', 'RESOLVED', 'ACCEPTED'];

export const isOpenCapa = (c: { status: string }) => !['CLOSED', 'CANCELLED'].includes(c.status);

/** One rule for every report: marked as overdue, or open past its date. */
export const isLateCapa = (c: { status: string; dueDate?: Date | string | null }, today: Date) =>
  isOpenCapa(c) && (c.status === 'OVERDUE' || (!!c.dueDate && new Date(c.dueDate) < today));

/** An open finding that asks for action and has none; a cancelled action does not count. */
export const lacksAction = (f: { status: string; severity: string; capas?: { status?: string }[] }) =>
  !CLOSED_FINDING.includes(f.status) && f.severity !== 'OBSERVATION' && !(f.capas ?? []).some((c) => c.status !== 'CANCELLED');

/** The date an audit was completed, only while it is completed. */
export const completedOn = (a: { status: string; completedAt?: Date | string | null }) =>
  a.status === 'COMPLETED' ? a.completedAt : null;

/** Everything the reports and the page count, worked out once so that no two places disagree. */
export function analyse(d: ReportDataset) {
  const today = new Date(d.now);
  today.setUTCHours(0, 0, 0, 0);
  const in30 = new Date(today.getTime() + 30 * DAY_MS);

  const openRisks = d.risks.filter((r) => !['CLOSED', 'ACCEPTED'].includes(r.status));
  const highRisks = openRisks.filter((r) => ['CRITICAL', 'HIGH'].includes(riskLevel(r.inherentScore)));
  const highWithoutPlan = highRisks.filter((r) => !r.treatmentPlan && !r.mitigationPlan);

  const activeTasks = d.tasks.filter((t) => t.status !== 'CANCELLED');
  const doneTasks = activeTasks.filter((t) => t.status === 'DONE');
  const openTasks = activeTasks.filter((t) => t.status !== 'DONE');
  const overdueTasks = openTasks.filter((t) => t.dueDate && new Date(t.dueDate) < today);

  // An approved evidence past its expiry date no longer proves anything, whatever its status says.
  const isExpired = (e: any) => e.status === 'EXPIRED' || (!!e.expiresAt && new Date(e.expiresAt) < today);
  const expiredEvidence = d.evidence.filter(isExpired);
  const validEvidence = d.evidence.filter((e) => e.status === 'APPROVED' && !isExpired(e));
  const expiringEvidence = d.evidence.filter(
    (e) => !isExpired(e) && e.expiresAt && new Date(e.expiresAt) <= in30,
  );
  const pendingEvidence = d.evidence.filter((e) => e.status === 'PENDING' && !isExpired(e));
  const rejectedEvidence = d.evidence.filter((e) => e.status === 'REJECTED');
  const tasksWithoutEvidence = openTasks.filter((t) => !t._count?.evidences);

  const completedAudits = d.audits.filter((a) => a.status === 'COMPLETED');
  const openFindings = d.audits.flatMap((a) =>
    (a.findings ?? []).filter((f: any) => !CLOSED_FINDING.includes(f.status)),
  );
  const findingsWithoutCapa = d.audits.flatMap((a) => (a.findings ?? []).filter(lacksAction));
  const openCapas = d.capas.filter(isOpenCapa);
  const overdueCapas = openCapas.filter((c) => isLateCapa(c, today));

  return {
    today, isExpired,
    openRisks, highRisks, highWithoutPlan,
    activeTasks, doneTasks, openTasks, overdueTasks,
    expiredEvidence, validEvidence, expiringEvidence, pendingEvidence, rejectedEvidence, tasksWithoutEvidence,
    completedAudits, openFindings, findingsWithoutCapa, openCapas, overdueCapas,
  };
}

type Facts = ReturnType<typeof analyse>;

export const levelBars = (risks: any[], tr: Tr): Bar[] =>
  LEVELS.map((l) => ({
    label: tr(RISK_LEVEL_PT[l]),
    value: risks.filter((r) => riskLevel(r.inherentScore) === l).length,
    tone: LEVEL_TONE[l],
  }));

/** One bar per stored value that occurs, in the order of the map of names. */
export const countBars = (items: any[], key: string, names: Record<string, string>, tr: Tr): Bar[] =>
  Object.entries(names)
    .map(([k, name]) => ({ label: tr(name), value: items.filter((i) => i[key] === k).length }))
    .filter((b) => b.value > 0);

export const groupBars = (items: any[], of: (i: any) => string): Bar[] => {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(of(item), (counts.get(of(item)) ?? 0) + 1);
  return [...counts].map(([name, value]) => ({ label: name, value })).sort((a, b) => b.value - a.value).slice(0, 12);
};

/** What happened between the two dates of the filter; nothing without a period. */
export function activity(d: { from?: Date; to?: Date }, counts: [string, any[], string][], tr: Tr): Section | null {
  if (!d.from && !d.to) return null;
  const within = (v: unknown) => {
    if (!v) return false;
    const t = new Date(v as string);
    return (!d.from || t >= d.from) && (!d.to || t <= d.to);
  };
  const rows = counts.map(([name, items, field]) => [tr(name), items.filter((i) => within(i[field])).length]);
  return {
    title: tr('Atividade no período'),
    blocks: [{ kind: 'table', columns: [col(tr('Indicador'), 4), col(tr('Número'), 1)], rows, empty: tr('Sem atividade no período.') }],
  };
}

/** Whether a part of the application goes into this report. */
type Has = (area: string) => boolean;

/** What happened in the period, in the areas the report is about. */
function periodActivity(d: ReportDataset, tr: Tr, has: Has) {
  const rows: [string, string, any[], string][] = [
    ['risks', 'Riscos registados', d.risks, 'createdAt'],
    ['risks', 'Riscos fechados', d.risks.filter((r) => r.status === 'CLOSED'), 'closedAt'],
    ['tasks', 'Tarefas criadas', d.tasks, 'createdAt'],
    ['tasks', 'Tarefas concluídas', d.tasks.filter((t) => t.status === 'DONE'), 'completedAt'],
    ['evidence', 'Evidências submetidas', d.evidence, 'createdAt'],
    // by the date of the audit, not of the day it was marked as completed in the application
    ['audits', 'Auditorias concluídas', d.audits.filter((a) => a.status === 'COMPLETED').map((a) => ({ ended: a.endDate ?? a.completedAt })), 'ended'],
    ['capa', 'CAPA abertas no período', d.capas, 'createdAt'],
    ['capa', 'CAPA fechadas', d.capas.filter((c) => c.status === 'CLOSED'), 'closedAt'],
  ];
  return activity(d, rows.filter(([area]) => has(area)).map(([, label, items, date]) => [label, items, date]), tr);
}

export const riskRows = (risks: any[], tr: Tr) =>
  risks.map((r) => [
    r.title,
    r.category ?? '—',
    tr(RISK_LEVEL_PT[riskLevel(r.inherentScore)]),
    `${r.inherentScore}${r.residualScore ? ` / ${r.residualScore}` : ''}`,
    person(r.owner) !== '—' ? person(r.owner) : r.treatmentOwnerName ?? '—',
    tr.label(RISK_STATUS_PT, r.status),
    tr.label(TREATMENT_PT, r.treatmentType),
  ]);
export const riskColumns = (tr: Tr) => [
  col(tr('Risco'), 3.2), col(tr('Categoria'), 1.4), col(tr('Nível'), 0.9), col(tr('Inerente / residual'), 1.1),
  col(tr('Responsável'), 1.5), col(tr('Estado'), 1.2), col(tr('Tratamento'), 1.1),
];

export const riskMatrixBlock = (openRisks: any[], tr: Tr): Block => ({
  kind: 'matrix',
  title: tr('Mapa de calor dos riscos em aberto'),
  rowAxis: tr('Probabilidade'),
  colAxis: tr('Impacto'),
  // 5×5: probability on the rows (highest first), impact on the columns.
  rows: [...LIKELIHOOD_PT].reverse().map((name) => tr(name)),
  cols: IMPACT_PT.map((name) => tr(name)),
  cells: [...LIKELIHOOD].reverse().map((likelihood, r) =>
    IMPACT.map((impact, c) => ({
      value: openRisks.filter((x) => x.likelihood === likelihood && x.impact === impact).length,
      tone: LEVEL_TONE[riskLevel((5 - r) * (c + 1))],
    })),
  ),
});

/** The situations that ask for action, with only the ones that occur. */
export const attentionBlock = (rows: [string, number, string][], tr: Tr, empty: string): Block => ({
  kind: 'table',
  columns: [col(tr('Situação'), 3), col(tr('Número'), 0.8), col(tr('O que fazer'), 2.4)],
  rows: rows.filter(([, n]) => n > 0).map(([what, n, action]) => [tr(what), n, tr(action)]),
  empty: tr(empty),
});

// ── Compliance summary ────────────────────────────────────────

function complianceSummary(d: ReportDataset, f: Facts, tr: Tr, has: Has): Content {
  const coverage = percent(f.validEvidence.length, d.evidence.length);
  const completion = percent(f.doneTasks.length, f.activeTasks.length);
  const summary: string[] = [];

  if (!d.projects.length && !d.risks.length && !d.tasks.length && !d.evidence.length) {
    summary.push(tr('Não há dados para os filtros escolhidos: sem projetos, riscos, tarefas ou evidências registados.'));
  } else {
    const index = d.scoreIsOfProjects
      ? tr('O progresso médio dos projetos filtrados é de {score}%.', { score: d.complianceScore })
      : tr('O índice de conformidade da organização é de {score}%.', { score: d.complianceScore });
    summary.push(has('projects') ? `${index} ${tr.n(d.projects.length, '{n} projeto no âmbito.', '{n} projetos no âmbito.')}` : index);
    if (has('risks')) {
      summary.push(
        `${tr.n(f.openRisks.length, 'Há {n} risco em aberto.', 'Há {n} riscos em aberto.')} ${tr.n(f.highRisks.length, 'Crítico ou alto: {n}.', 'Críticos ou altos: {n}.')}`,
      );
    }
    if (f.activeTasks.length) {
      summary.push(tr('{pct}% das tarefas estão concluídas ({done} de {total}). Atrasadas: {late}.', {
        pct: completion, done: f.doneTasks.length, total: f.activeTasks.length, late: f.overdueTasks.length,
      }));
    }
    if (d.evidence.length) {
      summary.push(tr('{pct}% das evidências estão aprovadas e válidas ({done} de {total}).', {
        pct: coverage, done: f.validEvidence.length, total: d.evidence.length,
      }));
    }
  }

  const only = <T>(rows: [string, T][]) => rows.filter(([area]) => has(area)).map(([, row]) => row);
  const kpis: Kpi[] = [
    { label: tr(d.scoreIsOfProjects ? 'Progresso médio' : 'Índice de conformidade'), value: `${d.complianceScore}%`, tone: scoreTone(d.complianceScore) },
    ...only<Kpi>([
      ['risks', { label: tr('Riscos críticos/altos'), value: f.highRisks.length, tone: goodWhenZero(f.highRisks.length, 'serious') }],
      ['tasks', { label: tr('Tarefas atrasadas'), value: f.overdueTasks.length, tone: goodWhenZero(f.overdueTasks.length) }],
      ['evidence', { label: tr('Evidências válidas'), value: d.evidence.length ? `${coverage}%` : '—' }],
      ['audits', { label: tr('Auditorias concluídas'), value: `${f.completedAudits.length}/${d.audits.length}` }],
      ['capa', { label: tr('CAPA em aberto'), value: f.openCapas.length, tone: f.overdueCapas.length ? 'warning' : 'neutral' }],
    ]),
  ];

  const sections: Section[] = [
    {
      title: tr('Pontos que pedem atenção'),
      blocks: [attentionBlock(only<[string, number, string]>([
        ['risks', ['Riscos críticos ou altos sem plano de tratamento', f.highWithoutPlan.length, 'Definir o plano e o responsável']],
        ['tasks', ['Tarefas atrasadas', f.overdueTasks.length, 'Reagendar ou concluir']],
        ['evidence', ['Evidências expiradas', f.expiredEvidence.length, 'Renovar a evidência']],
        ['evidence', ['Evidências a expirar em 30 dias', f.expiringEvidence.length, 'Preparar a renovação']],
        ['evidence', ['Evidências por rever', f.pendingEvidence.length, 'Aprovar ou rejeitar']],
        ['capa', ['CAPA em atraso', f.overdueCapas.length, 'Fechar ou justificar o novo prazo']],
        ['audits', ['Constatações de auditoria por resolver', f.openFindings.length, 'Tratar e fechar']],
        ['audits', ['Constatações sem ação corretiva', f.findingsWithoutCapa.length, 'Associar ação corretiva']],
      ]), tr, 'Nada a assinalar: sem atrasos, expirações ou riscos altos sem plano.')],
    },
  ];

  const period = periodActivity(d, tr, has);
  if (period) sections.push(period);

  const parts: [string[], Section][] = [
    [['projects'], {
      title: tr('Projetos'),
      blocks: [
        { kind: 'bars', title: tr('Progresso por projeto'), suffix: '%', max: 100, bars: d.projects.slice(0, 15).map((p) => ({ label: p.name, value: Math.round(p.complianceScore ?? 0) })), empty: tr('Sem projetos no âmbito.') },
        {
          kind: 'table',
          columns: [col(tr('Projeto'), 3), col(tr('Norma'), 2), col(tr('Estado'), 1.1), col(tr('Progresso'), 1), ...(has('tasks') ? [col(tr('Tarefas concluídas'), 1.3)] : []), col(tr('Data alvo'), 1.1)],
          rows: d.projects.map((p) => {
            const tasks = f.activeTasks.filter((t) => t.projectId === p.id);
            return [
              p.name, p.framework?.name ?? '—', tr.label(PROJECT_STATUS_PT, p.status), `${Math.round(p.complianceScore ?? 0)}%`,
              ...(has('tasks') ? [`${tasks.filter((t) => t.status === 'DONE').length}/${tasks.length}`] : []), tr.day(p.targetDate),
            ];
          }),
          empty: tr('Sem projetos no âmbito.'),
        },
      ],
    }],
    [['risks'], {
      title: tr('Riscos'),
      blocks: [
        { kind: 'bars', title: tr('Riscos em aberto por nível'), bars: levelBars(f.openRisks, tr), empty: tr('Sem riscos em aberto.') },
        { kind: 'table', title: tr('Os 10 riscos em aberto mais elevados'), columns: riskColumns(tr), rows: riskRows(f.openRisks.slice(0, 10), tr), empty: tr('Sem riscos em aberto.') },
      ],
    }],
    [['tasks', 'evidence'], {
      title: tr(has('tasks') && has('evidence') ? 'Tarefas e evidências' : has('tasks') ? 'Tarefas' : 'Evidências'),
      blocks: only<Block>([
        ['tasks', { kind: 'bars', title: tr('Tarefas por estado'), bars: countBars(d.tasks, 'status', TASK_STATUS_PT, tr), empty: tr('Sem tarefas.') }],
        ['evidence', { kind: 'bars', title: tr('Evidências por estado'), bars: countBars(d.evidence, 'status', EVIDENCE_STATUS_PT, tr), empty: tr('Sem evidências.') }],
      ]),
    }],
    [['audits', 'capa'], {
      title: tr(has('audits') && has('capa') ? 'Auditorias e ações corretivas' : has('audits') ? 'Auditorias' : 'CAPA em aberto'),
      blocks: only<Block>([
        ['audits', {
          kind: 'table',
          title: tr('Auditorias'),
          columns: [col(tr('Auditoria'), 3), col(tr('Tipo'), 1.2), col(tr('Estado'), 1.1), col(tr('Concluída em'), 1.2), col(tr('Constatações'), 1), col(tr('Por resolver'), 1)],
          rows: d.audits.map((a) => [
            a.title, tr.label(AUDIT_TYPE_PT, a.type), tr.label(AUDIT_STATUS_PT, a.status), tr.day(completedOn(a)),
            (a.findings ?? []).length,
            (a.findings ?? []).filter((x: any) => !CLOSED_FINDING.includes(x.status)).length,
          ]),
          empty: tr('Sem auditorias registadas.'),
        }],
        ['capa', {
          kind: 'table',
          title: tr('CAPA em aberto'),
          columns: [col(tr('Ação'), 3.4), col(tr('Responsável'), 1.6), col(tr('Estado'), 1.4), col(tr('Prazo'), 1.1)],
          rows: f.openCapas.map((c) => [c.title, person(c.assignee), tr.label(CAPA_STATUS_PT, c.status), tr.day(c.dueDate)]),
          empty: tr('Sem CAPA em aberto.'),
        }],
      ]),
    }],
  ];
  sections.push(...parts.filter(([areas]) => areas.some(has)).map(([, section]) => section));

  return { summary, kpis, sections };
}

// ── Risk register ─────────────────────────────────────────────

function riskRegister(d: ReportDataset, f: Facts, tr: Tr): Content {
  const withoutOwner = f.openRisks.filter((r) => !r.owner && !r.treatmentOwnerName);
  const summary = d.risks.length
    ? [
        `${tr.n(d.risks.length, 'O registo tem {n} risco.', 'O registo tem {n} riscos.')} ${tr('Em aberto: {n}.', { n: f.openRisks.length })}`,
        tr('Riscos em aberto críticos ou altos: {high}, dos quais {noPlan} sem plano de tratamento.', { high: f.highRisks.length, noPlan: f.highWithoutPlan.length }),
        tr('Riscos em aberto sem responsável: {n}.', { n: withoutOwner.length }),
      ]
    : [tr('Não há riscos registados para os filtros escolhidos.')];

  const sections: Section[] = [
    {
      title: tr('Distribuição'),
      blocks: [
        riskMatrixBlock(f.openRisks, tr),
        { kind: 'bars', title: tr('Riscos em aberto por nível'), bars: levelBars(f.openRisks, tr), empty: tr('Sem riscos em aberto.') },
        { kind: 'bars', title: tr('Riscos em aberto por categoria'), bars: groupBars(f.openRisks, (r) => r.category || tr('Sem categoria')), empty: tr('Sem riscos em aberto.') },
        { kind: 'bars', title: tr('Riscos por estado'), bars: countBars(d.risks, 'status', RISK_STATUS_PT, tr), empty: tr('Sem riscos.') },
      ],
    },
    {
      title: tr('Plano de tratamento dos riscos críticos e altos'),
      blocks: [{
        kind: 'table',
        columns: [col(tr('Risco'), 2.4), col(tr('Nível'), 0.8), col(tr('Plano de tratamento'), 3.6), col(tr('Responsável'), 1.4), col(tr('Prazo'), 1)],
        rows: f.highRisks.map((r) => [
          r.title, tr(RISK_LEVEL_PT[riskLevel(r.inherentScore)]), r.treatmentPlan || r.mitigationPlan || tr('Sem plano definido'),
          person(r.owner) !== '—' ? person(r.owner) : r.treatmentOwnerName ?? '—', tr.day(r.treatmentDueDate),
        ]),
        empty: tr('Sem riscos críticos ou altos em aberto.'),
      }],
    },
    {
      title: tr('Registo completo'),
      blocks: [{ kind: 'table', columns: riskColumns(tr), rows: riskRows(d.risks, tr), empty: tr('Sem riscos registados.') }],
    },
  ];
  const period = periodActivity(d, tr, (area) => area === 'risks');
  if (period) sections.unshift(period);

  const kpis: Kpi[] = [
    { label: tr('Riscos no registo'), value: d.risks.length },
    { label: tr('Em aberto'), value: f.openRisks.length },
    { label: tr('Críticos'), value: f.openRisks.filter((r) => riskLevel(r.inherentScore) === 'CRITICAL').length, tone: 'critical' },
    { label: tr('Altos'), value: f.openRisks.filter((r) => riskLevel(r.inherentScore) === 'HIGH').length, tone: 'serious' },
    { label: tr('Altos sem plano'), value: f.highWithoutPlan.length, tone: goodWhenZero(f.highWithoutPlan.length) },
    { label: tr('Sem responsável'), value: withoutOwner.length, tone: goodWhenZero(withoutOwner.length) },
  ];
  return { summary, kpis, sections };
}

// ── Task status ───────────────────────────────────────────────

function taskStatus(d: ReportDataset, f: Facts, tr: Tr): Content {
  const completion = percent(f.doneTasks.length, f.activeTasks.length);
  const unassigned = f.openTasks.filter((t) => !t.assignee);
  const summary = d.tasks.length
    ? [
        tr('{pct}% das tarefas estão concluídas ({done} de {total}).', { pct: completion, done: f.doneTasks.length, total: f.activeTasks.length }),
        tr('Tarefas atrasadas: {late}. Tarefas em aberto sem responsável: {unassigned}.', { late: f.overdueTasks.length, unassigned: unassigned.length }),
      ]
    : [tr('Não há tarefas para os filtros escolhidos.')];

  const group = (of: (t: any) => string) => {
    const map = new Map<string, any[]>();
    for (const t of f.activeTasks) map.set(of(t), [...(map.get(of(t)) ?? []), t]);
    const late = new Set(f.overdueTasks.map((t) => t.id));
    return [...map]
      .map(([name, items]) => {
        const done = items.filter((t) => t.status === 'DONE').length;
        return [name, items.length, items.length - done, items.filter((t) => late.has(t.id)).length, `${percent(done, items.length)}%`];
      })
      .sort((a, b) => (b[2] as number) - (a[2] as number));
  };
  const groupColumns = (first: string) => [col(first, 3), col(tr('Total'), 0.8), col(tr('Em aberto'), 1), col(tr('Atrasadas'), 1), col(tr('Concluídas (%)'), 1.2)];

  const taskColumns = [col(tr('Tarefa'), 3.2), col(tr('Projeto'), 2), col(tr('Responsável'), 1.5), col(tr('Estado'), 1.1), col(tr('Prioridade'), 1), col(tr('Prazo'), 1.1)];
  const taskRows = (tasks: any[]) =>
    tasks.map((t) => [t.title, t.project?.name ?? '—', person(t.assignee), tr.label(TASK_STATUS_PT, t.status), tr.label(PRIORITY_PT, t.priority), tr.day(t.dueDate)]);

  const sections: Section[] = [
    {
      title: tr('Distribuição'),
      blocks: [
        { kind: 'bars', title: tr('Tarefas por estado'), bars: countBars(d.tasks, 'status', TASK_STATUS_PT, tr), empty: tr('Sem tarefas.') },
        { kind: 'bars', title: tr('Tarefas em aberto por prioridade'), bars: countBars(f.openTasks, 'priority', PRIORITY_PT, tr), empty: tr('Sem tarefas em aberto.') },
        { kind: 'table', title: tr('Por responsável'), columns: groupColumns(tr('Responsável')), rows: group((t) => (t.assignee ? person(t.assignee) : tr('Sem responsável'))), empty: tr('Sem tarefas.') },
        { kind: 'table', title: tr('Por projeto'), columns: groupColumns(tr('Projeto')), rows: group((t) => t.project?.name ?? '—'), empty: tr('Sem tarefas.') },
      ],
    },
    { title: tr('Tarefas atrasadas'), blocks: [{ kind: 'table', columns: taskColumns, rows: taskRows(f.overdueTasks), empty: tr('Sem tarefas atrasadas.') }] },
    { title: tr('Lista completa'), blocks: [{ kind: 'table', columns: taskColumns, rows: taskRows(d.tasks), empty: tr('Sem tarefas.') }] },
  ];
  const period = periodActivity(d, tr, (area) => area === 'tasks');
  if (period) sections.unshift(period);

  const kpis: Kpi[] = [
    { label: tr('Tarefas'), value: d.tasks.length },
    { label: tr('Em aberto'), value: f.openTasks.length },
    { label: tr('Concluídas'), value: f.doneTasks.length, tone: 'good' },
    { label: tr('Taxa de conclusão'), value: f.activeTasks.length ? `${completion}%` : '—' },
    { label: tr('Atrasadas'), value: f.overdueTasks.length, tone: goodWhenZero(f.overdueTasks.length, 'critical') },
    { label: tr('Sem responsável'), value: unassigned.length, tone: goodWhenZero(unassigned.length) },
  ];
  return { summary, kpis, sections };
}

// ── Evidence gaps ─────────────────────────────────────────────

function evidenceGap(d: ReportDataset, f: Facts, tr: Tr, has: Has): Content {
  const coverage = percent(f.validEvidence.length, d.evidence.length);
  const emptyProjects = d.projects.filter((p) => !d.evidence.some((e) => e.projectId === p.id));
  const summary = d.evidence.length || f.openTasks.length
    ? [
        d.evidence.length
          ? tr('{pct}% das evidências estão aprovadas e válidas ({done} de {total}).', { pct: coverage, done: f.validEvidence.length, total: d.evidence.length })
          : tr('Ainda não há evidências submetidas.'),
        tr('Evidências expiradas: {expired}. A expirar em 30 dias: {expiring}. Rejeitadas: {rejected}.', {
          expired: f.expiredEvidence.length, expiring: f.expiringEvidence.length, rejected: f.rejectedEvidence.length,
        }),
        ...(has('tasks') ? [tr('Tarefas em aberto sem qualquer evidência: {n}.', { n: f.tasksWithoutEvidence.length })] : []),
      ]
    : [tr('Não há evidências nem tarefas para os filtros escolhidos.')];

  const columns = [col(tr('Evidência'), 3.2), col(tr('Projeto'), 2), col(tr('Estado'), 1.1), col(tr('Expira em'), 1.1), col(tr('Submetida por'), 1.5)];
  const rows = (items: any[]) =>
    items.map((e) => [e.title, e.project?.name ?? '—', f.isExpired(e) ? tr('Expirada') : tr.label(EVIDENCE_STATUS_PT, e.status), tr.day(e.expiresAt), person(e.uploadedBy)]);
  const section = (title: string, items: any[], empty: string): Section => ({
    title: tr(title), blocks: [{ kind: 'table', columns, rows: rows(items), empty: tr(empty) }],
  });

  const sections: Section[] = [
    {
      title: tr('Cobertura'),
      blocks: [
        { kind: 'bars', title: tr('Evidências por estado'), bars: countBars(d.evidence.map((e) => ({ state: f.isExpired(e) ? 'EXPIRED' : e.status })), 'state', EVIDENCE_STATUS_PT, tr), empty: tr('Sem evidências.') },
        ...(has('projects') ? [{
          kind: 'table' as const, title: tr('Projetos sem nenhuma evidência'),
          columns: [col(tr('Projeto'), 3), col(tr('Norma'), 2), col(tr('Estado'), 1)],
          rows: emptyProjects.map((p) => [p.name, p.framework?.name ?? '—', tr.label(PROJECT_STATUS_PT, p.status)]),
          empty: tr(d.projects.length ? 'Todos os projetos têm pelo menos uma evidência.' : 'Sem projetos no âmbito.'),
        }] : []),
      ],
    },
    ...(has('tasks') ? [{
      title: tr('Tarefas em aberto sem evidência'),
      blocks: [{
        kind: 'table' as const,
        columns: [col(tr('Tarefa'), 3.2), col(tr('Projeto'), 2), col(tr('Responsável'), 1.5), col(tr('Prazo'), 1.1)],
        rows: f.tasksWithoutEvidence.map((t) => [t.title, t.project?.name ?? '—', person(t.assignee), tr.day(t.dueDate)]),
        empty: tr('Todas as tarefas em aberto têm evidência associada.'),
      }],
    }] : []),
    section('Evidências expiradas', f.expiredEvidence, 'Sem evidências expiradas.'),
    section('A expirar nos próximos 30 dias', f.expiringEvidence, 'Nenhuma evidência a expirar em 30 dias.'),
    section('Rejeitadas', f.rejectedEvidence, 'Sem evidências rejeitadas.'),
    section('Por rever', f.pendingEvidence, 'Sem evidências por rever.'),
    section('Todas as evidências', d.evidence, 'Sem evidências.'),
  ];
  const period = periodActivity(d, tr, (area) => area === 'evidence' || (area === 'tasks' && has('tasks')));
  if (period) sections.unshift(period);

  const kpis: Kpi[] = [
    { label: tr('Evidências'), value: d.evidence.length },
    { label: tr('Aprovadas e válidas'), value: f.validEvidence.length, tone: 'good' },
    { label: tr('Por rever'), value: f.pendingEvidence.length, tone: f.pendingEvidence.length ? 'warning' : 'neutral' },
    { label: tr('Expiradas'), value: f.expiredEvidence.length, tone: goodWhenZero(f.expiredEvidence.length, 'critical') },
    { label: tr('A expirar (30 dias)'), value: f.expiringEvidence.length, tone: goodWhenZero(f.expiringEvidence.length) },
    ...(has('tasks') ? [{ label: tr('Tarefas sem evidência'), value: f.tasksWithoutEvidence.length, tone: goodWhenZero(f.tasksWithoutEvidence.length, 'serious') }] : []),
  ];
  return { summary, kpis, sections };
}

// ── Entry point ───────────────────────────────────────────────

const BUILDERS = {
  COMPLIANCE_SUMMARY: complianceSummary,
  RISK_REGISTER: riskRegister,
  TASK_STATUS: taskStatus,
  EVIDENCE_GAP: evidenceGap,
};
export type BasicKind = keyof typeof BUILDERS;
export const isBasicKind = (kind: string): kind is BasicKind => Object.prototype.hasOwnProperty.call(BUILDERS, kind);

/** The period asked for, as it is written at the top of every report. */
export function periodText(d: { from?: Date; to?: Date; filters: { to?: string } }, tr: Tr): string {
  if (!d.from && !d.to) return tr('Todo o histórico');
  return tr('{from} a {to}', {
    from: d.from ? tr.day(d.from) : tr('início'),
    to: d.to ? tr.day(d.filters.to + 'T12:00:00Z') : tr('hoje'),
  });
}

export function filterList(d: ReportDataset, tr: Tr): { label: string; value: string }[] {
  return [
    { label: tr('Período'), value: periodText(d, tr) },
    { label: tr('Projeto'), value: d.projectName ?? tr('Todos') },
    { label: tr('Norma'), value: d.frameworkName ?? tr('Todas') },
  ];
}

/** The dataset without the parts that do not go into the report, so that nothing of them can be written. */
function only(d: ReportDataset, has: Has): ReportDataset {
  return {
    ...d,
    projects: has('projects') ? d.projects : [],
    risks: has('risks') ? d.risks : [],
    tasks: has('tasks') ? d.tasks : [],
    evidence: has('evidence') ? d.evidence : [],
    audits: has('audits') ? d.audits : [],
    capas: has('capa') ? d.capas : [],
  };
}

/** `areas` are the parts that go into the report; without them, all of it. */
export function buildReport(kind: BasicKind, dataset: ReportDataset, lang: Lang = 'pt', areas?: readonly string[]): ReportDoc {
  const tr = translator(lang);
  const has: Has = (area) => !areas || areas.includes(area);
  const d = only(dataset, has);
  const content = BUILDERS[kind](d, analyse(d), tr, has);
  const notes = [tr('Os estados apresentados são os da data de emissão.')];
  if (d.from || d.to) notes.push(tr('O período considera os registos que existiam nesse intervalo; a secção «Atividade no período» conta o que foi criado ou concluído nele.'));
  if (d.scoreIsOfProjects) notes.push(tr('Com filtro de projeto ou norma, o índice é a média do progresso dos projetos no âmbito e ficam de fora os registos sem projeto.'));
  notes.push(tr('Níveis de risco pela pontuação inerente (probabilidade × impacto): crítico a partir de 20, alto de 12 a 19, médio de 6 a 11, baixo até 5.'));
  return {
    type: kind,
    lang,
    title: tr(REPORT_TITLE[kind]),
    organization: d.organization,
    generatedAt: d.now.toISOString(),
    filters: filterList(d, tr),
    ...content,
    notes,
  };
}

/** Numbers and chart series of the page, from the same rules as the files. */
export function overview(d: ReportDataset) {
  const f = analyse(d);
  return {
    generatedAt: d.now,
    complianceScore: d.complianceScore,
    scoreIsOfProjects: d.scoreIsOfProjects,
    projects: {
      total: d.projects.length,
      list: d.projects.map((p) => ({ id: p.id, name: p.name, framework: p.framework?.name ?? null, status: p.status, complianceScore: p.complianceScore ?? 0 })),
    },
    tasks: Object.fromEntries(Object.keys(TASK_STATUS_PT).map((s) => [s, d.tasks.filter((t) => t.status === s).length])),
    risks: Object.fromEntries(LEVELS.map((l) => [l, f.openRisks.filter((r) => riskLevel(r.inherentScore) === l).length])),
    // Open risks by probability (rows, rare first) and impact (columns, negligible first).
    riskMatrix: LIKELIHOOD.map((likelihood) =>
      IMPACT.map((impact) => f.openRisks.filter((r) => r.likelihood === likelihood && r.impact === impact).length),
    ),
    evidence: {
      PENDING: f.pendingEvidence.length,
      APPROVED: f.validEvidence.length,
      REJECTED: f.rejectedEvidence.length,
      EXPIRED: f.expiredEvidence.length,
    },
    totals: { risks: d.risks.length, openRisks: f.openRisks.length, tasks: d.tasks.length, evidence: d.evidence.length },
    overdueTasks: f.overdueTasks.length,
    highRisks: f.highRisks.length,
    auditsCompleted: f.completedAudits.length,
    totalAudits: d.audits.length,
    openCapas: f.openCapas.length,
    overdueCapas: f.overdueCapas.length,
    totalCapas: d.capas.length,
  };
}

register({
  'Tratar e fechar': ['Address and close', 'Tratar y cerrar', 'Traiter et clore'],
  'Constatações sem ação corretiva': ['Findings with no corrective action', 'Hallazgos sin acción correctiva', 'Constats sans action corrective'],
  'Atividade no período': ['Activity in the period', 'Actividad en el periodo', 'Activité sur la période'],
  'Indicador': ['Indicator', 'Indicador', 'Indicateur'],
  'Número': ['Number', 'Número', 'Nombre'],
  'Sem atividade no período.': ['No activity in the period.', 'Sin actividad en el periodo.', 'Aucune activité sur la période.'],
  'Riscos registados': ['Risks recorded', 'Riesgos registrados', 'Risques enregistrés'],
  'Riscos fechados': ['Risks closed', 'Riesgos cerrados', 'Risques clos'],
  'Tarefas criadas': ['Tasks created', 'Tareas creadas', 'Tâches créées'],
  'Tarefas concluídas': ['Tasks completed', 'Tareas finalizadas', 'Tâches terminées'],
  'Evidências submetidas': ['Evidence submitted', 'Evidencias presentadas', 'Preuves déposées'],
  'Auditorias concluídas': ['Completed audits', 'Auditorías finalizadas', 'Audits terminés'],
  'CAPA abertas no período': ['CAPA opened in the period', 'CAPA abiertas en el periodo', 'CAPA ouvertes sur la période'],
  'CAPA fechadas': ['CAPA closed', 'CAPA cerradas', 'CAPA fermées'],
  'Risco': ['Risk', 'Riesgo', 'Risque'],
  'Categoria': ['Category', 'Categoría', 'Catégorie'],
  'Nível': ['Level', 'Nivel', 'Niveau'],
  'Inerente / residual': ['Inherent / residual', 'Inherente / residual', 'Inhérent / résiduel'],
  'Responsável': ['Owner', 'Responsable', 'Responsable'],
  'Estado': ['Status', 'Estado', 'État'],
  'Tratamento': ['Treatment', 'Tratamiento', 'Traitement'],
  'Mapa de calor dos riscos em aberto': ['Heat map of open risks', 'Mapa de calor de los riesgos abiertos', 'Carte de chaleur des risques ouverts'],
  'Probabilidade': ['Likelihood', 'Probabilidad', 'Probabilité'],
  'Impacto': ['Impact', 'Impacto', 'Impact'],
  'Situação': ['Situation', 'Situación', 'Situation'],
  'O que fazer': ['What to do', 'Qué hacer', 'Que faire'],
  'Não há dados para os filtros escolhidos: sem projetos, riscos, tarefas ou evidências registados.': ['There is no data for the chosen filters: no projects, risks, tasks or evidence recorded.', 'No hay datos para los filtros elegidos: sin proyectos, riesgos, tareas ni evidencias registrados.', 'Aucune donnée pour les filtres choisis : aucun projet, risque, tâche ou preuve enregistré.'],
  'O progresso médio dos projetos filtrados é de {score}%.': ['The average progress of the filtered projects is {score}%.', 'El avance medio de los proyectos filtrados es del {score}%.', 'L’avancement moyen des projets filtrés est de {score} %.'],
  'O índice de conformidade da organização é de {score}%.': ['The compliance index of the organisation is {score}%.', 'El índice de cumplimiento de la organización es del {score}%.', 'L’indice de conformité de l’organisation est de {score} %.'],
  '{n} projeto no âmbito.': ['{n} project in scope.', '{n} proyecto en el alcance.', '{n} projet dans le périmètre.'],
  '{n} projetos no âmbito.': ['{n} projects in scope.', '{n} proyectos en el alcance.', '{n} projets dans le périmètre.'],
  'Há {n} risco em aberto.': ['There is {n} open risk.', 'Hay {n} riesgo abierto.', 'Il y a {n} risque ouvert.'],
  'Há {n} riscos em aberto.': ['There are {n} open risks.', 'Hay {n} riesgos abiertos.', 'Il y a {n} risques ouverts.'],
  'Crítico ou alto: {n}.': ['Critical or high: {n}.', 'Crítico o alto: {n}.', 'Critique ou élevé : {n}.'],
  'Críticos ou altos: {n}.': ['Critical or high: {n}.', 'Críticos o altos: {n}.', 'Critiques ou élevés : {n}.'],
  '{pct}% das tarefas estão concluídas ({done} de {total}). Atrasadas: {late}.': ['{pct}% of the tasks are completed ({done} of {total}). Overdue: {late}.', 'El {pct}% de las tareas están finalizadas ({done} de {total}). Atrasadas: {late}.', '{pct} % des tâches sont terminées ({done} sur {total}). En retard : {late}.'],
  '{pct}% das evidências estão aprovadas e válidas ({done} de {total}).': ['{pct}% of the evidence is approved and valid ({done} of {total}).', 'El {pct}% de las evidencias están aprobadas y vigentes ({done} de {total}).', '{pct} % des preuves sont approuvées et valides ({done} sur {total}).'],
  'Progresso médio': ['Average progress', 'Avance medio', 'Avancement moyen'],
  'Índice de conformidade': ['Compliance index', 'Índice de cumplimiento', 'Indice de conformité'],
  'Riscos críticos/altos': ['Critical/high risks', 'Riesgos críticos/altos', 'Risques critiques/élevés'],
  'Tarefas atrasadas': ['Overdue tasks', 'Tareas atrasadas', 'Tâches en retard'],
  'Evidências válidas': ['Valid evidence', 'Evidencias válidas', 'Preuves valides'],
  'CAPA em aberto': ['Open CAPA', 'CAPA abiertas', 'CAPA ouvertes'],
  'Pontos que pedem atenção': ['Points needing attention', 'Puntos que requieren atención', 'Points à surveiller'],
  'Riscos críticos ou altos sem plano de tratamento': ['Critical or high risks without a treatment plan', 'Riesgos críticos o altos sin plan de tratamiento', 'Risques critiques ou élevés sans plan de traitement'],
  'Definir o plano e o responsável': ['Define the plan and the owner', 'Definir el plan y el responsable', 'Définir le plan et le responsable'],
  'Reagendar ou concluir': ['Reschedule or complete', 'Reprogramar o finalizar', 'Replanifier ou terminer'],
  'Evidências expiradas': ['Expired evidence', 'Evidencias caducadas', 'Preuves expirées'],
  'Renovar a evidência': ['Renew the evidence', 'Renovar la evidencia', 'Renouveler la preuve'],
  'Evidências a expirar em 30 dias': ['Evidence expiring within 30 days', 'Evidencias que caducan en 30 días', 'Preuves expirant sous 30 jours'],
  'Preparar a renovação': ['Prepare the renewal', 'Preparar la renovación', 'Préparer le renouvellement'],
  'Evidências por rever': ['Evidence awaiting review', 'Evidencias por revisar', 'Preuves à examiner'],
  'Aprovar ou rejeitar': ['Approve or reject', 'Aprobar o rechazar', 'Approuver ou rejeter'],
  'CAPA em atraso': ['Overdue CAPA', 'CAPA atrasadas', 'CAPA en retard'],
  'Fechar ou justificar o novo prazo': ['Close or justify the new date', 'Cerrar o justificar el nuevo plazo', 'Clore ou justifier la nouvelle échéance'],
  'Constatações de auditoria por resolver': ['Unresolved audit findings', 'Hallazgos de auditoría sin resolver', 'Constats d’audit non résolus'],
  'Associar ação corretiva': ['Link a corrective action', 'Asociar una acción correctiva', 'Associer une action corrective'],
  'Nada a assinalar: sem atrasos, expirações ou riscos altos sem plano.': ['Nothing to report: no delays, expiries or high risks without a plan.', 'Nada que señalar: sin retrasos, caducidades ni riesgos altos sin plan.', 'Rien à signaler : ni retard, ni expiration, ni risque élevé sans plan.'],
  'Projetos': ['Projects', 'Proyectos', 'Projets'],
  'Progresso por projeto': ['Progress by project', 'Avance por proyecto', 'Avancement par projet'],
  'Sem projetos no âmbito.': ['No projects in scope.', 'Sin proyectos en el alcance.', 'Aucun projet dans le périmètre.'],
  'Projeto': ['Project', 'Proyecto', 'Projet'],
  'Norma': ['Standard', 'Norma', 'Norme'],
  'Progresso': ['Progress', 'Avance', 'Avancement'],
  'Data alvo': ['Target date', 'Fecha objetivo', 'Date cible'],
  'Riscos': ['Risks', 'Riesgos', 'Risques'],
  'Riscos em aberto por nível': ['Open risks by level', 'Riesgos abiertos por nivel', 'Risques ouverts par niveau'],
  'Sem riscos em aberto.': ['No open risks.', 'Sin riesgos abiertos.', 'Aucun risque ouvert.'],
  'Os 10 riscos em aberto mais elevados': ['The 10 highest open risks', 'Los 10 riesgos abiertos más altos', 'Les 10 risques ouverts les plus élevés'],
  'Tarefas e evidências': ['Tasks and evidence', 'Tareas y evidencias', 'Tâches et preuves'],
  'Tarefas por estado': ['Tasks by status', 'Tareas por estado', 'Tâches par état'],
  'Sem tarefas.': ['No tasks.', 'Sin tareas.', 'Aucune tâche.'],
  'Evidências por estado': ['Evidence by status', 'Evidencias por estado', 'Preuves par état'],
  'Sem evidências.': ['No evidence.', 'Sin evidencias.', 'Aucune preuve.'],
  'Auditorias e ações corretivas': ['Audits and corrective actions', 'Auditorías y acciones correctivas', 'Audits et actions correctives'],
  'Auditorias': ['Audits', 'Auditorías', 'Audits'],
  'Auditoria': ['Audit', 'Auditoría', 'Audit'],
  'Tipo': ['Type', 'Tipo', 'Type'],
  'Concluída em': ['Completed on', 'Finalizada el', 'Terminée le'],
  'Constatações': ['Findings', 'Hallazgos', 'Constats'],
  'Por resolver': ['Open', 'Sin resolver', 'À résoudre'],
  'Sem auditorias registadas.': ['No audits recorded.', 'Sin auditorías registradas.', 'Aucun audit enregistré.'],
  'Ação': ['Action', 'Acción', 'Action'],
  'Prazo': ['Due', 'Plazo', 'Échéance'],
  'Sem CAPA em aberto.': ['No open CAPA.', 'Sin CAPA abiertas.', 'Aucune CAPA ouverte.'],
  'O registo tem {n} risco.': ['The register holds {n} risk.', 'El registro tiene {n} riesgo.', 'Le registre contient {n} risque.'],
  'O registo tem {n} riscos.': ['The register holds {n} risks.', 'El registro tiene {n} riesgos.', 'Le registre contient {n} risques.'],
  'Em aberto: {n}.': ['Open: {n}.', 'Abiertos: {n}.', 'Ouverts : {n}.'],
  'Riscos em aberto críticos ou altos: {high}, dos quais {noPlan} sem plano de tratamento.': ['Open critical or high risks: {high}, of which {noPlan} without a treatment plan.', 'Riesgos abiertos críticos o altos: {high}, de ellos {noPlan} sin plan de tratamiento.', 'Risques ouverts critiques ou élevés : {high}, dont {noPlan} sans plan de traitement.'],
  'Riscos em aberto sem responsável: {n}.': ['Open risks without an owner: {n}.', 'Riesgos abiertos sin responsable: {n}.', 'Risques ouverts sans responsable : {n}.'],
  'Não há riscos registados para os filtros escolhidos.': ['No risks recorded for the chosen filters.', 'No hay riesgos registrados para los filtros elegidos.', 'Aucun risque enregistré pour les filtres choisis.'],
  'Distribuição': ['Distribution', 'Distribución', 'Répartition'],
  'Riscos em aberto por categoria': ['Open risks by category', 'Riesgos abiertos por categoría', 'Risques ouverts par catégorie'],
  'Sem categoria': ['No category', 'Sin categoría', 'Sans catégorie'],
  'Riscos por estado': ['Risks by status', 'Riesgos por estado', 'Risques par état'],
  'Sem riscos.': ['No risks.', 'Sin riesgos.', 'Aucun risque.'],
  'Plano de tratamento dos riscos críticos e altos': ['Treatment plan of critical and high risks', 'Plan de tratamiento de los riesgos críticos y altos', 'Plan de traitement des risques critiques et élevés'],
  'Plano de tratamento': ['Treatment plan', 'Plan de tratamiento', 'Plan de traitement'],
  'Sem plano definido': ['No plan defined', 'Sin plan definido', 'Aucun plan défini'],
  'Sem riscos críticos ou altos em aberto.': ['No open critical or high risks.', 'Sin riesgos críticos o altos abiertos.', 'Aucun risque critique ou élevé ouvert.'],
  'Registo completo': ['Full register', 'Registro completo', 'Registre complet'],
  'Sem riscos registados.': ['No risks recorded.', 'Sin riesgos registrados.', 'Aucun risque enregistré.'],
  'Riscos no registo': ['Risks in the register', 'Riesgos en el registro', 'Risques au registre'],
  'Em aberto': ['Open', 'Abiertos', 'Ouverts'],
  'Críticos': ['Critical', 'Críticos', 'Critiques'],
  'Altos': ['High', 'Altos', 'Élevés'],
  'Altos sem plano': ['High without a plan', 'Altos sin plan', 'Élevés sans plan'],
  'Sem responsável': ['Without an owner', 'Sin responsable', 'Sans responsable'],
  '{pct}% das tarefas estão concluídas ({done} de {total}).': ['{pct}% of the tasks are completed ({done} of {total}).', 'El {pct}% de las tareas están finalizadas ({done} de {total}).', '{pct} % des tâches sont terminées ({done} sur {total}).'],
  'Tarefas atrasadas: {late}. Tarefas em aberto sem responsável: {unassigned}.': ['Overdue tasks: {late}. Open tasks without an owner: {unassigned}.', 'Tareas atrasadas: {late}. Tareas abiertas sin responsable: {unassigned}.', 'Tâches en retard : {late}. Tâches ouvertes sans responsable : {unassigned}.'],
  'Não há tarefas para os filtros escolhidos.': ['No tasks for the chosen filters.', 'No hay tareas para los filtros elegidos.', 'Aucune tâche pour les filtres choisis.'],
  'Total': ['Total', 'Total', 'Total'],
  'Atrasadas': ['Overdue', 'Atrasadas', 'En retard'],
  'Concluídas (%)': ['Completed (%)', 'Finalizadas (%)', 'Terminées (%)'],
  'Tarefa': ['Task', 'Tarea', 'Tâche'],
  'Prioridade': ['Priority', 'Prioridad', 'Priorité'],
  'Tarefas em aberto por prioridade': ['Open tasks by priority', 'Tareas abiertas por prioridad', 'Tâches ouvertes par priorité'],
  'Sem tarefas em aberto.': ['No open tasks.', 'Sin tareas abiertas.', 'Aucune tâche ouverte.'],
  'Por responsável': ['By owner', 'Por responsable', 'Par responsable'],
  'Por projeto': ['By project', 'Por proyecto', 'Par projet'],
  'Sem tarefas atrasadas.': ['No overdue tasks.', 'Sin tareas atrasadas.', 'Aucune tâche en retard.'],
  'Lista completa': ['Full list', 'Lista completa', 'Liste complète'],
  'Tarefas': ['Tasks', 'Tareas', 'Tâches'],
  'Concluídas': ['Completed', 'Finalizadas', 'Terminées'],
  'Taxa de conclusão': ['Completion rate', 'Tasa de finalización', 'Taux d’achèvement'],
  'Ainda não há evidências submetidas.': ['No evidence submitted yet.', 'Aún no se han presentado evidencias.', 'Aucune preuve déposée pour l’instant.'],
  'Evidências expiradas: {expired}. A expirar em 30 dias: {expiring}. Rejeitadas: {rejected}.': ['Expired evidence: {expired}. Expiring within 30 days: {expiring}. Rejected: {rejected}.', 'Evidencias caducadas: {expired}. Caducan en 30 días: {expiring}. Rechazadas: {rejected}.', 'Preuves expirées : {expired}. Expirant sous 30 jours : {expiring}. Rejetées : {rejected}.'],
  'Tarefas em aberto sem qualquer evidência: {n}.': ['Open tasks with no evidence at all: {n}.', 'Tareas abiertas sin ninguna evidencia: {n}.', 'Tâches ouvertes sans aucune preuve : {n}.'],
  'Não há evidências nem tarefas para os filtros escolhidos.': ['No evidence or tasks for the chosen filters.', 'No hay evidencias ni tareas para los filtros elegidos.', 'Aucune preuve ni tâche pour les filtres choisis.'],
  'Evidência': ['Evidence', 'Evidencia', 'Preuve'],
  'Expira em': ['Expires on', 'Caduca el', 'Expire le'],
  'Submetida por': ['Submitted by', 'Presentada por', 'Déposée par'],
  'Cobertura': ['Coverage', 'Cobertura', 'Couverture'],
  'Projetos sem nenhuma evidência': ['Projects with no evidence', 'Proyectos sin ninguna evidencia', 'Projets sans aucune preuve'],
  'Todos os projetos têm pelo menos uma evidência.': ['Every project has at least one piece of evidence.', 'Todos los proyectos tienen al menos una evidencia.', 'Chaque projet a au moins une preuve.'],
  'Tarefas em aberto sem evidência': ['Open tasks without evidence', 'Tareas abiertas sin evidencia', 'Tâches ouvertes sans preuve'],
  'Todas as tarefas em aberto têm evidência associada.': ['Every open task has evidence linked.', 'Todas las tareas abiertas tienen evidencia asociada.', 'Toutes les tâches ouvertes ont une preuve associée.'],
  'Sem evidências expiradas.': ['No expired evidence.', 'Sin evidencias caducadas.', 'Aucune preuve expirée.'],
  'A expirar nos próximos 30 dias': ['Expiring in the next 30 days', 'Caducan en los próximos 30 días', 'Expirant dans les 30 prochains jours'],
  'Nenhuma evidência a expirar em 30 dias.': ['No evidence expiring within 30 days.', 'Ninguna evidencia caduca en 30 días.', 'Aucune preuve n’expire sous 30 jours.'],
  'Rejeitadas': ['Rejected', 'Rechazadas', 'Rejetées'],
  'Sem evidências rejeitadas.': ['No rejected evidence.', 'Sin evidencias rechazadas.', 'Aucune preuve rejetée.'],
  'Sem evidências por rever.': ['No evidence awaiting review.', 'Sin evidencias por revisar.', 'Aucune preuve à examiner.'],
  'Todas as evidências': ['All evidence', 'Todas las evidencias', 'Toutes les preuves'],
  'Evidências': ['Evidence', 'Evidencias', 'Preuves'],
  'Aprovadas e válidas': ['Approved and valid', 'Aprobadas y vigentes', 'Approuvées et valides'],
  'Expiradas': ['Expired', 'Caducadas', 'Expirées'],
  'A expirar (30 dias)': ['Expiring (30 days)', 'Caducan (30 días)', 'Expirant (30 jours)'],
  'Tarefas sem evidência': ['Tasks without evidence', 'Tareas sin evidencia', 'Tâches sans preuve'],
  'Todo o histórico': ['Whole history', 'Todo el historial', 'Tout l’historique'],
  '{from} a {to}': ['{from} to {to}', '{from} a {to}', '{from} au {to}'],
  'início': ['the start', 'el inicio', 'le début'],
  'hoje': ['today', 'hoy', 'aujourd’hui'],
  'Período': ['Period', 'Periodo', 'Période'],
  'Todos': ['All', 'Todos', 'Tous'],
  'Todas': ['All', 'Todas', 'Toutes'],
  'Os estados apresentados são os da data de emissão.': ['The statuses shown are those at the date of issue.', 'Los estados mostrados son los de la fecha de emisión.', 'Les états affichés sont ceux à la date d’émission.'],
  'O período considera os registos que existiam nesse intervalo; a secção «Atividade no período» conta o que foi criado ou concluído nele.': ['The period takes the records that existed during it; the section “Activity in the period” counts what was created or completed in it.', 'El periodo considera los registros que existían en ese intervalo; la sección «Actividad en el periodo» cuenta lo creado o finalizado en él.', 'La période retient les enregistrements qui existaient durant cet intervalle ; la section « Activité sur la période » compte ce qui y a été créé ou terminé.'],
  'Com filtro de projeto ou norma, o índice é a média do progresso dos projetos no âmbito e ficam de fora os registos sem projeto.': ['With a project or standard filter, the index is the average progress of the projects in scope and records without a project are left out.', 'Con filtro de proyecto o norma, el índice es la media del avance de los proyectos del alcance y quedan fuera los registros sin proyecto.', 'Avec un filtre de projet ou de norme, l’indice est la moyenne d’avancement des projets du périmètre et les enregistrements sans projet sont exclus.'],
  'Níveis de risco pela pontuação inerente (probabilidade × impacto): crítico a partir de 20, alto de 12 a 19, médio de 6 a 11, baixo até 5.': ['Risk levels by inherent score (likelihood × impact): critical from 20, high 12 to 19, medium 6 to 11, low up to 5.', 'Niveles de riesgo por la puntuación inherente (probabilidad × impacto): crítico desde 20, alto de 12 a 19, medio de 6 a 11, bajo hasta 5.', 'Niveaux de risque selon le score inhérent (probabilité × impact) : critique à partir de 20, élevé de 12 à 19, moyen de 6 à 11, faible jusqu’à 5.'],
});
