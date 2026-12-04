// Turns a dataset into the content of each report. Pure functions: no database, no file format.
import type { ReportDataset } from './report-data';
import {
  AUDIT_STATUS_PT, AUDIT_TYPE_PT, Bar, Block, CAPA_STATUS_PT, day, EVIDENCE_STATUS_PT, IMPACT, IMPACT_PT, Kpi,
  label, LEVEL_TONE, LIKELIHOOD, LIKELIHOOD_PT, percent, person, plural, PRIORITY_PT, PROJECT_STATUS_PT,
  REPORT_TITLE, ReportDoc, ReportKind, RISK_LEVEL_PT, RISK_STATUS_PT, riskLevel, Section, TASK_STATUS_PT,
  TREATMENT_PT,
} from './report-model';

const DAY_MS = 86_400_000;
const LEVELS = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const;

const col = (l: string, width: number) => ({ label: l, width });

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
    (a.findings ?? []).filter((f: any) => !['CLOSED', 'RESOLVED', 'ACCEPTED'].includes(f.status)),
  );
  const openCapas = d.capas.filter((c) => !['CLOSED', 'CANCELLED'].includes(c.status));
  const overdueCapas = openCapas.filter((c) => c.dueDate && new Date(c.dueDate) < today);

  return {
    today, isExpired,
    openRisks, highRisks, highWithoutPlan,
    activeTasks, doneTasks, openTasks, overdueTasks,
    expiredEvidence, validEvidence, expiringEvidence, pendingEvidence, rejectedEvidence, tasksWithoutEvidence,
    completedAudits, openFindings, openCapas, overdueCapas,
  };
}

type Facts = ReturnType<typeof analyse>;

const levelBars = (risks: any[]): Bar[] =>
  LEVELS.map((l) => ({
    label: RISK_LEVEL_PT[l],
    value: risks.filter((r) => riskLevel(r.inherentScore) === l).length,
    tone: LEVEL_TONE[l],
  }));

const countBars = (items: any[], key: string, names: Record<string, string>): Bar[] =>
  Object.entries(names)
    .map(([k, name]) => ({ label: name, value: items.filter((i) => i[key] === k).length }))
    .filter((b) => b.value > 0);

const groupBars = (items: any[], of: (i: any) => string): Bar[] => {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(of(item), (counts.get(of(item)) ?? 0) + 1);
  return [...counts].map(([name, value]) => ({ label: name, value })).sort((a, b) => b.value - a.value).slice(0, 12);
};

function activity(d: ReportDataset): Section | null {
  if (!d.from && !d.to) return null;
  const within = (v: unknown) => {
    if (!v) return false;
    const t = new Date(v as string);
    return (!d.from || t >= d.from) && (!d.to || t <= d.to);
  };
  const rows: [string, number][] = [
    ['Riscos registados', d.risks.filter((r) => within(r.createdAt)).length],
    ['Riscos fechados', d.risks.filter((r) => within(r.closedAt)).length],
    ['Tarefas criadas', d.tasks.filter((t) => within(t.createdAt)).length],
    ['Tarefas concluídas', d.tasks.filter((t) => within(t.completedAt)).length],
    ['Evidências submetidas', d.evidence.filter((e) => within(e.createdAt)).length],
    ['Auditorias concluídas', d.audits.filter((a) => within(a.completedAt)).length],
    ['CAPA abertas no período', d.capas.filter((c) => within(c.createdAt)).length],
    ['CAPA fechadas', d.capas.filter((c) => within(c.closedAt)).length],
  ];
  return {
    title: 'Atividade no período',
    blocks: [{ kind: 'table', columns: [col('Indicador', 4), col('Número', 1)], rows, empty: 'Sem atividade no período.' }],
  };
}

const riskRows = (risks: any[]) =>
  risks.map((r) => [
    r.title,
    r.category ?? '—',
    RISK_LEVEL_PT[riskLevel(r.inherentScore)],
    `${r.inherentScore}${r.residualScore ? ` / ${r.residualScore}` : ''}`,
    person(r.owner) !== '—' ? person(r.owner) : r.treatmentOwnerName ?? '—',
    label(RISK_STATUS_PT, r.status),
    label(TREATMENT_PT, r.treatmentType),
  ]);
const RISK_COLUMNS = [
  col('Risco', 3.2), col('Categoria', 1.4), col('Nível', 0.9), col('Inerente / residual', 1.1),
  col('Responsável', 1.5), col('Estado', 1.2), col('Tratamento', 1.1),
];

// ── Compliance summary ────────────────────────────────────────

function complianceSummary(d: ReportDataset, f: Facts) {
  const coverage = percent(f.validEvidence.length, d.evidence.length);
  const completion = percent(f.doneTasks.length, f.activeTasks.length);
  const summary: string[] = [];

  if (!d.projects.length && !d.risks.length && !d.tasks.length && !d.evidence.length) {
    summary.push('Não há dados para os filtros escolhidos: sem projetos, riscos, tarefas ou evidências registados.');
  } else {
    summary.push(
      `${d.scoreIsOfProjects ? 'O progresso médio dos projetos filtrados' : 'O índice de conformidade da organização'} é de ${d.complianceScore}%, com ${plural(d.projects.length, 'projeto', 'projetos')} no âmbito.`,
    );
    summary.push(
      `Há ${plural(f.openRisks.length, 'risco em aberto', 'riscos em aberto')}, ${plural(f.highRisks.length, 'crítico ou alto', 'críticos ou altos')}.`,
    );
    if (f.activeTasks.length) {
      summary.push(
        `${completion}% das tarefas estão concluídas (${f.doneTasks.length} de ${f.activeTasks.length}); ${plural(f.overdueTasks.length, 'está atrasada', 'estão atrasadas')}.`,
      );
    }
    if (d.evidence.length) {
      summary.push(`${coverage}% das evidências estão aprovadas e válidas (${f.validEvidence.length} de ${d.evidence.length}).`);
    }
  }

  const attention: [string, number, string][] = (
    [
      ['Riscos críticos ou altos sem plano de tratamento', f.highWithoutPlan.length, 'Definir o plano e o responsável'],
      ['Tarefas atrasadas', f.overdueTasks.length, 'Reagendar ou concluir'],
      ['Evidências expiradas', f.expiredEvidence.length, 'Renovar a evidência'],
      ['Evidências a expirar em 30 dias', f.expiringEvidence.length, 'Preparar a renovação'],
      ['Evidências por rever', f.pendingEvidence.length, 'Aprovar ou rejeitar'],
      ['CAPA em atraso', f.overdueCapas.length, 'Fechar ou justificar o novo prazo'],
      ['Constatações de auditoria por resolver', f.openFindings.length, 'Associar ação corretiva'],
    ] as [string, number, string][]
  ).filter(([, n]) => n > 0);

  const kpis: Kpi[] = [
    { label: d.scoreIsOfProjects ? 'Progresso médio' : 'Índice de conformidade', value: `${d.complianceScore}%`, tone: d.complianceScore >= 80 ? 'good' : d.complianceScore >= 60 ? 'warning' : 'critical' },
    { label: 'Riscos críticos/altos', value: f.highRisks.length, tone: f.highRisks.length ? 'serious' : 'good' },
    { label: 'Tarefas atrasadas', value: f.overdueTasks.length, tone: f.overdueTasks.length ? 'warning' : 'good' },
    { label: 'Evidências válidas', value: d.evidence.length ? `${coverage}%` : '—' },
    { label: 'Auditorias concluídas', value: `${f.completedAudits.length}/${d.audits.length}` },
    { label: 'CAPA em aberto', value: f.openCapas.length, tone: f.overdueCapas.length ? 'warning' : 'neutral' },
  ];

  const sections: Section[] = [
    {
      title: 'Pontos que pedem atenção',
      blocks: [{
        kind: 'table',
        columns: [col('Situação', 3), col('Número', 0.8), col('O que fazer', 2.4)],
        rows: attention,
        empty: 'Nada a assinalar: sem atrasos, expirações ou riscos altos sem plano.',
      }],
    },
  ];

  const period = activity(d);
  if (period) sections.push(period);

  sections.push(
    {
      title: 'Projetos',
      blocks: [
        { kind: 'bars', title: 'Progresso por projeto', suffix: '%', max: 100, bars: d.projects.slice(0, 15).map((p) => ({ label: p.name, value: Math.round(p.complianceScore ?? 0) })), empty: 'Sem projetos no âmbito.' },
        {
          kind: 'table',
          columns: [col('Projeto', 3), col('Norma', 2), col('Estado', 1.1), col('Progresso', 1), col('Tarefas concluídas', 1.3), col('Data alvo', 1.1)],
          rows: d.projects.map((p) => {
            const tasks = f.activeTasks.filter((t) => t.projectId === p.id);
            return [
              p.name, p.framework?.name ?? '—', label(PROJECT_STATUS_PT, p.status), `${Math.round(p.complianceScore ?? 0)}%`,
              `${tasks.filter((t) => t.status === 'DONE').length}/${tasks.length}`, day(p.targetDate),
            ];
          }),
          empty: 'Sem projetos no âmbito.',
        },
      ],
    },
    {
      title: 'Riscos',
      blocks: [
        { kind: 'bars', title: 'Riscos em aberto por nível', bars: levelBars(f.openRisks), empty: 'Sem riscos em aberto.' },
        { kind: 'table', title: 'Os 10 riscos em aberto mais elevados', columns: RISK_COLUMNS, rows: riskRows(f.openRisks.slice(0, 10)), empty: 'Sem riscos em aberto.' },
      ],
    },
    {
      title: 'Tarefas e evidências',
      blocks: [
        { kind: 'bars', title: 'Tarefas por estado', bars: countBars(d.tasks, 'status', TASK_STATUS_PT), empty: 'Sem tarefas.' },
        { kind: 'bars', title: 'Evidências por estado', bars: countBars(d.evidence, 'status', EVIDENCE_STATUS_PT), empty: 'Sem evidências.' },
      ],
    },
    {
      title: 'Auditorias e ações corretivas',
      blocks: [
        {
          kind: 'table',
          title: 'Auditorias',
          columns: [col('Auditoria', 3), col('Tipo', 1.2), col('Estado', 1.1), col('Concluída em', 1.2), col('Constatações', 1), col('Por resolver', 1)],
          rows: d.audits.map((a) => [
            a.title, label(AUDIT_TYPE_PT, a.type), label(AUDIT_STATUS_PT, a.status), day(a.completedAt),
            (a.findings ?? []).length,
            (a.findings ?? []).filter((x: any) => !['CLOSED', 'RESOLVED', 'ACCEPTED'].includes(x.status)).length,
          ]),
          empty: 'Sem auditorias registadas.',
        },
        {
          kind: 'table',
          title: 'CAPA em aberto',
          columns: [col('Ação', 3.4), col('Responsável', 1.6), col('Estado', 1.4), col('Prazo', 1.1)],
          rows: f.openCapas.map((c) => [c.title, person(c.assignee), label(CAPA_STATUS_PT, c.status), day(c.dueDate)]),
          empty: 'Sem CAPA em aberto.',
        },
      ],
    },
  );

  return { summary, kpis, sections };
}

// ── Risk register ─────────────────────────────────────────────

function riskRegister(d: ReportDataset, f: Facts) {
  const withoutOwner = f.openRisks.filter((r) => !r.owner && !r.treatmentOwnerName);
  const summary = d.risks.length
    ? [
        `O registo tem ${plural(d.risks.length, 'risco', 'riscos')}, ${plural(f.openRisks.length, 'em aberto', 'em aberto')}.`,
        `${plural(f.highRisks.length, 'risco em aberto é crítico ou alto', 'riscos em aberto são críticos ou altos')}; ${f.highWithoutPlan.length} sem plano de tratamento.`,
        `${plural(withoutOwner.length, 'risco em aberto não tem responsável', 'riscos em aberto não têm responsável')}.`,
      ]
    : ['Não há riscos registados para os filtros escolhidos.'];

  // 5×5: probability on the rows (highest first), impact on the columns.
  const matrix: Block = {
    kind: 'matrix',
    title: 'Mapa de calor dos riscos em aberto',
    rowAxis: 'Probabilidade',
    colAxis: 'Impacto',
    rows: [...LIKELIHOOD_PT].reverse(),
    cols: IMPACT_PT,
    cells: [...LIKELIHOOD].reverse().map((likelihood, r) =>
      IMPACT.map((impact, c) => ({
        value: f.openRisks.filter((x) => x.likelihood === likelihood && x.impact === impact).length,
        tone: LEVEL_TONE[riskLevel((5 - r) * (c + 1))],
      })),
    ),
  };

  const sections: Section[] = [
    {
      title: 'Distribuição',
      blocks: [
        matrix,
        { kind: 'bars', title: 'Riscos em aberto por nível', bars: levelBars(f.openRisks), empty: 'Sem riscos em aberto.' },
        { kind: 'bars', title: 'Riscos em aberto por categoria', bars: groupBars(f.openRisks, (r) => r.category || 'Sem categoria'), empty: 'Sem riscos em aberto.' },
        { kind: 'bars', title: 'Riscos por estado', bars: countBars(d.risks, 'status', RISK_STATUS_PT), empty: 'Sem riscos.' },
      ],
    },
    {
      title: 'Plano de tratamento dos riscos críticos e altos',
      blocks: [{
        kind: 'table',
        columns: [col('Risco', 2.4), col('Nível', 0.8), col('Plano de tratamento', 3.6), col('Responsável', 1.4), col('Prazo', 1)],
        rows: f.highRisks.map((r) => [
          r.title, RISK_LEVEL_PT[riskLevel(r.inherentScore)], r.treatmentPlan || r.mitigationPlan || 'Sem plano definido',
          person(r.owner) !== '—' ? person(r.owner) : r.treatmentOwnerName ?? '—', day(r.treatmentDueDate),
        ]),
        empty: 'Sem riscos críticos ou altos em aberto.',
      }],
    },
    {
      title: 'Registo completo',
      blocks: [{ kind: 'table', columns: RISK_COLUMNS, rows: riskRows(d.risks), empty: 'Sem riscos registados.' }],
    },
  ];
  const period = activity(d);
  if (period) sections.unshift(period);

  const kpis: Kpi[] = [
    { label: 'Riscos no registo', value: d.risks.length },
    { label: 'Em aberto', value: f.openRisks.length },
    { label: 'Críticos', value: f.openRisks.filter((r) => riskLevel(r.inherentScore) === 'CRITICAL').length, tone: 'critical' },
    { label: 'Altos', value: f.openRisks.filter((r) => riskLevel(r.inherentScore) === 'HIGH').length, tone: 'serious' },
    { label: 'Altos sem plano', value: f.highWithoutPlan.length, tone: f.highWithoutPlan.length ? 'warning' : 'good' },
    { label: 'Sem responsável', value: withoutOwner.length, tone: withoutOwner.length ? 'warning' : 'good' },
  ];
  return { summary, kpis, sections };
}

// ── Task status ───────────────────────────────────────────────

function taskStatus(d: ReportDataset, f: Facts) {
  const completion = percent(f.doneTasks.length, f.activeTasks.length);
  const unassigned = f.openTasks.filter((t) => !t.assignee);
  const summary = d.tasks.length
    ? [
        `${completion}% das tarefas estão concluídas (${f.doneTasks.length} de ${f.activeTasks.length}).`,
        `${plural(f.overdueTasks.length, 'tarefa está atrasada', 'tarefas estão atrasadas')} e ${plural(unassigned.length, 'tarefa em aberto não tem responsável', 'tarefas em aberto não têm responsável')}.`,
      ]
    : ['Não há tarefas para os filtros escolhidos.'];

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
  const groupColumns = (first: string) => [col(first, 3), col('Total', 0.8), col('Em aberto', 1), col('Atrasadas', 1), col('Concluídas (%)', 1.2)];

  const taskColumns = [col('Tarefa', 3.2), col('Projeto', 2), col('Responsável', 1.5), col('Estado', 1.1), col('Prioridade', 1), col('Prazo', 1.1)];
  const taskRows = (tasks: any[]) =>
    tasks.map((t) => [t.title, t.project?.name ?? '—', person(t.assignee), label(TASK_STATUS_PT, t.status), label(PRIORITY_PT, t.priority), day(t.dueDate)]);

  const sections: Section[] = [
    {
      title: 'Distribuição',
      blocks: [
        { kind: 'bars', title: 'Tarefas por estado', bars: countBars(d.tasks, 'status', TASK_STATUS_PT), empty: 'Sem tarefas.' },
        { kind: 'bars', title: 'Tarefas em aberto por prioridade', bars: countBars(f.openTasks, 'priority', PRIORITY_PT), empty: 'Sem tarefas em aberto.' },
        { kind: 'table', title: 'Por responsável', columns: groupColumns('Responsável'), rows: group((t) => (t.assignee ? person(t.assignee) : 'Sem responsável')), empty: 'Sem tarefas.' },
        { kind: 'table', title: 'Por projeto', columns: groupColumns('Projeto'), rows: group((t) => t.project?.name ?? '—'), empty: 'Sem tarefas.' },
      ],
    },
    { title: 'Tarefas atrasadas', blocks: [{ kind: 'table', columns: taskColumns, rows: taskRows(f.overdueTasks), empty: 'Sem tarefas atrasadas.' }] },
    { title: 'Lista completa', blocks: [{ kind: 'table', columns: taskColumns, rows: taskRows(d.tasks), empty: 'Sem tarefas.' }] },
  ];
  const period = activity(d);
  if (period) sections.unshift(period);

  const kpis: Kpi[] = [
    { label: 'Tarefas', value: d.tasks.length },
    { label: 'Em aberto', value: f.openTasks.length },
    { label: 'Concluídas', value: f.doneTasks.length, tone: 'good' },
    { label: 'Taxa de conclusão', value: f.activeTasks.length ? `${completion}%` : '—' },
    { label: 'Atrasadas', value: f.overdueTasks.length, tone: f.overdueTasks.length ? 'critical' : 'good' },
    { label: 'Sem responsável', value: unassigned.length, tone: unassigned.length ? 'warning' : 'good' },
  ];
  return { summary, kpis, sections };
}

// ── Evidence gaps ─────────────────────────────────────────────

function evidenceGap(d: ReportDataset, f: Facts) {
  const coverage = percent(f.validEvidence.length, d.evidence.length);
  const emptyProjects = d.projects.filter((p) => !d.evidence.some((e) => e.projectId === p.id));
  const summary = d.evidence.length || f.openTasks.length
    ? [
        d.evidence.length
          ? `${coverage}% das evidências estão aprovadas e válidas (${f.validEvidence.length} de ${d.evidence.length}).`
          : 'Ainda não há evidências submetidas.',
        `${plural(f.expiredEvidence.length, 'evidência expirada', 'evidências expiradas')}, ${f.expiringEvidence.length} a expirar em 30 dias e ${f.rejectedEvidence.length} rejeitadas.`,
        `${plural(f.tasksWithoutEvidence.length, 'tarefa em aberto não tem', 'tarefas em aberto não têm')} qualquer evidência associada.`,
      ]
    : ['Não há evidências nem tarefas para os filtros escolhidos.'];

  const columns = [col('Evidência', 3.2), col('Projeto', 2), col('Estado', 1.1), col('Expira em', 1.1), col('Submetida por', 1.5)];
  const rows = (items: any[]) =>
    items.map((e) => [e.title, e.project?.name ?? '—', f.isExpired(e) ? 'Expirada' : label(EVIDENCE_STATUS_PT, e.status), day(e.expiresAt), person(e.uploadedBy)]);
  const section = (title: string, items: any[], empty: string): Section => ({
    title, blocks: [{ kind: 'table', columns, rows: rows(items), empty }],
  });

  const sections: Section[] = [
    {
      title: 'Cobertura',
      blocks: [
        { kind: 'bars', title: 'Evidências por estado', bars: countBars(d.evidence.map((e) => ({ state: f.isExpired(e) ? 'EXPIRED' : e.status })), 'state', EVIDENCE_STATUS_PT), empty: 'Sem evidências.' },
        {
          kind: 'table', title: 'Projetos sem nenhuma evidência',
          columns: [col('Projeto', 3), col('Norma', 2), col('Estado', 1)],
          rows: emptyProjects.map((p) => [p.name, p.framework?.name ?? '—', label(PROJECT_STATUS_PT, p.status)]),
          empty: d.projects.length ? 'Todos os projetos têm pelo menos uma evidência.' : 'Sem projetos no âmbito.',
        },
      ],
    },
    {
      title: 'Tarefas em aberto sem evidência',
      blocks: [{
        kind: 'table',
        columns: [col('Tarefa', 3.2), col('Projeto', 2), col('Responsável', 1.5), col('Prazo', 1.1)],
        rows: f.tasksWithoutEvidence.map((t) => [t.title, t.project?.name ?? '—', person(t.assignee), day(t.dueDate)]),
        empty: 'Todas as tarefas em aberto têm evidência associada.',
      }],
    },
    section('Evidências expiradas', f.expiredEvidence, 'Sem evidências expiradas.'),
    section('A expirar nos próximos 30 dias', f.expiringEvidence, 'Nenhuma evidência a expirar em 30 dias.'),
    section('Rejeitadas', f.rejectedEvidence, 'Sem evidências rejeitadas.'),
    section('Por rever', f.pendingEvidence, 'Sem evidências por rever.'),
    section('Todas as evidências', d.evidence, 'Sem evidências.'),
  ];
  const period = activity(d);
  if (period) sections.unshift(period);

  const kpis: Kpi[] = [
    { label: 'Evidências', value: d.evidence.length },
    { label: 'Aprovadas e válidas', value: f.validEvidence.length, tone: 'good' },
    { label: 'Por rever', value: f.pendingEvidence.length, tone: f.pendingEvidence.length ? 'warning' : 'neutral' },
    { label: 'Expiradas', value: f.expiredEvidence.length, tone: f.expiredEvidence.length ? 'critical' : 'good' },
    { label: 'A expirar (30 dias)', value: f.expiringEvidence.length, tone: f.expiringEvidence.length ? 'warning' : 'good' },
    { label: 'Tarefas sem evidência', value: f.tasksWithoutEvidence.length, tone: f.tasksWithoutEvidence.length ? 'serious' : 'good' },
  ];
  return { summary, kpis, sections };
}

// ── Entry point ───────────────────────────────────────────────

const BUILDERS: Record<Exclude<ReportKind, 'AUDIT_REPORT'>, (d: ReportDataset, f: Facts) => { summary: string[]; kpis: Kpi[]; sections: Section[] }> = {
  COMPLIANCE_SUMMARY: complianceSummary,
  RISK_REGISTER: riskRegister,
  TASK_STATUS: taskStatus,
  EVIDENCE_GAP: evidenceGap,
};

export function filterList(d: ReportDataset): { label: string; value: string }[] {
  const period = d.from || d.to
    ? `${d.from ? day(d.from) : 'início'} a ${d.to ? day(d.filters.to + 'T12:00:00Z') : 'hoje'}`
    : 'Todo o histórico';
  return [
    { label: 'Período', value: period },
    { label: 'Projeto', value: d.projectName ?? 'Todos' },
    { label: 'Norma', value: d.frameworkName ?? 'Todas' },
  ];
}

export function buildReport(kind: Exclude<ReportKind, 'AUDIT_REPORT'>, d: ReportDataset): ReportDoc {
  const content = BUILDERS[kind](d, analyse(d));
  const notes = ['Os estados apresentados são os da data de emissão.'];
  if (d.from || d.to) notes.push('O período considera os registos que existiam nesse intervalo; a secção «Atividade no período» conta o que foi criado ou concluído nele.');
  if (d.scoreIsOfProjects) notes.push('Com filtro de projeto ou norma, o índice é a média do progresso dos projetos no âmbito e ficam de fora os registos sem projeto.');
  notes.push('Níveis de risco pela pontuação inerente (probabilidade × impacto): crítico a partir de 20, alto de 12 a 19, médio de 6 a 11, baixo até 5.');
  return {
    type: kind,
    title: REPORT_TITLE[kind],
    organization: d.organization,
    generatedAt: d.now.toISOString(),
    filters: filterList(d),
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
