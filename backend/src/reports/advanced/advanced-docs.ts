// The documents of the Advanced Reporting add-on: the executive dashboard and the saved (custom) reports,
// written as the same ReportDoc as every other report, so they share the design and the four languages.
import { GDPR_CLOSED } from '../report-privacy-incidents';
import { analyse, attentionBlock, levelBars, riskColumns, riskMatrixBlock, riskRows } from '../report-builders';
import { Ctx, document } from '../report-context';
import type { ReportDataset } from '../report-data';
import { register, Tr } from '../report-i18n';
import { col, goodWhenZero, Kpi, PROJECT_STATUS_PT, ReportDoc, scoreTone, Section, Tone } from '../report-model';
import { Comparison, IndicatorKey, SECTIONS, SectionKey, Trend } from './advanced-rules';
import type { Compared, CustomReport, IndicatorResult } from './advanced.service';

const TREND_PT: Record<Trend, string> = { better: 'melhor', worse: 'pior', same: 'igual', neutral: '' };
const TREND_TONE: Record<Trend, Tone> = { better: 'good', worse: 'serious', same: 'neutral', neutral: 'neutral' };
const PERIOD_PT: Record<Comparison, string> = { none: '', month: 'um mês', quarter: 'um trimestre', year: 'um ano' };

const isoDay = (tr: Tr, iso: string) => tr.day(`${iso}T12:00:00Z`);

export function changeText(i: IndicatorResult, tr: Tr): string | undefined {
  if (!i.change) return undefined;
  const { difference, previous, trend } = i.change;
  const before = tr('antes {value}', { value: `${previous}${i.unit}` });
  if (difference === 0) return `${tr('igual')} (${before})`;
  const delta = `${difference > 0 ? '+' : ''}${difference}${i.unit === '%' ? ' p.p.' : ''}`;
  const word = TREND_PT[trend];
  return `${delta} (${before})${word ? ` · ${tr(word)}` : ''}`;
}

export function comparisonText(c: Pick<Compared, 'compare' | 'comparedWith'>, tr: Tr): string | null {
  if (c.compare === 'none') return null;
  const period = tr(PERIOD_PT[c.compare]);
  return c.comparedWith
    ? tr('Comparação com o registo de {date} (há {period}).', { date: isoDay(tr, c.comparedWith), period })
    : tr('Ainda não há registo de há {period}: a comparação aparece quando houver histórico.', { period });
}

const kpi = (i: IndicatorResult, tr: Tr): Kpi => ({
  label: i.label,
  value: `${i.value}${i.unit}`,
  note: changeText(i, tr),
  ...(i.change && { tone: TREND_TONE[i.change.trend] }),
});

/** One line chart per indicator that has at least two recorded days. */
export function evolution(c: Compared, keys: IndicatorKey[], tr: Tr): Section | null {
  const blocks = keys.flatMap((key) => {
    const spec = c.indicators.find((i) => i.key === key);
    const points = c.history
      .filter((h) => typeof h.values[key] === 'number')
      .map((h) => ({ label: isoDay(tr, h.day), value: h.values[key] as number }));
    return spec && points.length > 1
      ? [{ kind: 'line' as const, title: spec.label, points, suffix: spec.unit, empty: '—' }]
      : [];
  });
  return blocks.length ? { title: tr('Evolução'), blocks } : null;
}

// ── Executive dashboard ───────────────────────────────────────

export async function executiveDashboard(c: Ctx, d: ReportDataset, compared: Compared): Promise<ReportDoc> {
  const { prisma, organizationId, tr, today } = c;
  const f = analyse(d);
  const [requests, breaches, vendors, policies, nis2, dora, itsm] = await Promise.all([
    prisma.dataSubjectRequest.findMany({ where: { organizationId, status: { notIn: GDPR_CLOSED as any } }, select: { dueAt: true } }),
    prisma.breachNotification.count({ where: { organizationId, status: { not: 'CLOSED' } } }),
    prisma.vendor.findMany({ where: { organizationId, status: { not: 'TERMINATED' } }, select: { riskLevel: true, nextReviewAt: true } }),
    prisma.policy.findMany({ where: { organizationId, status: { not: 'ARCHIVED' } }, select: { status: true, reviewDate: true } }),
    prisma.nis2IncidentNotification.count({ where: { organizationId, status: { notIn: ['FINAL_REPORT_SENT', 'CLOSED'] as any } } }),
    prisma.doraIncident.count({ where: { organizationId, status: { notIn: ['RESOLVED', 'CLOSED'] as any } } }),
    prisma.itsmIncident.count({ where: { organizationId, status: { notIn: ['RESOLVED', 'CLOSED', 'CANCELLED'] as any } } }),
  ]);
  const lateRequests = requests.filter((r) => r.dueAt < today).length;
  const highVendors = vendors.filter((v) => ['CRITICAL', 'HIGH'].includes(v.riskLevel)).length;
  const lateVendorReviews = vendors.filter((v) => v.nextReviewAt && v.nextReviewAt < today).length;
  const lateReviews = policies.filter((p) => p.reviewDate && p.reviewDate < today).length;
  const get = (key: IndicatorKey) => compared.indicators.find((i) => i.key === key)!;

  const summary = [
    tr('Índice de conformidade: {score}%. Riscos em aberto: {risks}, dos quais críticos ou altos: {high}.', {
      score: d.complianceScore, risks: f.openRisks.length, high: f.highRisks.length,
    }),
    tr('Em atraso: tarefas {tasks}, ações corretivas {capas}, pedidos de titulares {requests}.', {
      tasks: f.overdueTasks.length, capas: f.overdueCapas.length, requests: lateRequests,
    }),
    tr('Incidentes em aberto: {incidents}. Violações de dados em aberto: {breaches}. Fornecedores de risco alto ou crítico: {vendors}.', {
      incidents: nis2 + dora + itsm, breaches, vendors: highVendors,
    }),
  ];

  const kpis = (['compliance_score', 'risks_critical', 'risks_high', 'tasks_overdue', 'capas_overdue', 'incidents_open'] as IndicatorKey[])
    .map((key) => kpi(get(key), tr));
  if (!get('compliance_score').change) kpis[0].tone = scoreTone(d.complianceScore);

  const sections: Section[] = [
    {
      title: tr('Pontos que pedem atenção'),
      blocks: [attentionBlock([
        ['Riscos críticos ou altos sem plano de tratamento', f.highWithoutPlan.length, 'Definir o plano e o responsável'],
        ['Tarefas atrasadas', f.overdueTasks.length, 'Reagendar ou concluir'],
        ['Evidências expiradas', f.expiredEvidence.length, 'Renovar a evidência'],
        ['CAPA em atraso', f.overdueCapas.length, 'Fechar ou justificar o novo prazo'],
        ['Pedidos de titulares fora do prazo', lateRequests, 'Responder ou prorrogar com justificação'],
        ['Violações em aberto', breaches, 'Concluir a análise e as notificações'],
        ['Fornecedores com a revisão em atraso', lateVendorReviews, 'Reavaliar o fornecedor'],
        ['Políticas com a revisão em atraso', lateReviews, 'Rever e aprovar a política'],
      ], tr, 'Nada a assinalar.')],
    },
  ];

  const trend = evolution(compared, ['compliance_score', 'risks_open', 'tasks_overdue', 'findings_open'], tr);
  if (trend) sections.push(trend);

  sections.push(
    {
      title: tr('Indicadores'),
      blocks: [{
        kind: 'table',
        columns: [col(tr('Indicador'), 3), col(tr('Hoje'), 0.9), col(tr('Variação'), 2.4)],
        rows: compared.indicators.map((i) => [i.label, `${i.value}${i.unit}`, changeText(i, tr) ?? '—']),
        empty: '—',
      }],
    },
    {
      title: tr('Riscos'),
      blocks: [
        riskMatrixBlock(f.openRisks, tr),
        { kind: 'bars', title: tr('Riscos em aberto por nível'), bars: levelBars(f.openRisks, tr), empty: tr('Sem riscos em aberto.') },
        { kind: 'table', title: tr('Os 5 riscos em aberto mais elevados'), columns: riskColumns(tr), rows: riskRows(f.openRisks.slice(0, 5), tr), empty: tr('Sem riscos em aberto.') },
      ],
    },
    {
      title: tr('Projetos'),
      blocks: [{
        kind: 'table',
        columns: [col(tr('Projeto'), 3), col(tr('Norma'), 2), col(tr('Estado'), 1.2), col(tr('Progresso'), 1), col(tr('Data alvo'), 1.1)],
        rows: d.projects.map((p) => [p.name, p.framework?.name ?? '—', tr.label(PROJECT_STATUS_PT, p.status), `${Math.round(p.complianceScore ?? 0)}%`, tr.day(p.targetDate)]),
        empty: tr('Sem projetos no âmbito.'),
      }],
    },
    {
      title: tr('Outras áreas'),
      blocks: [{
        kind: 'table',
        columns: [col(tr('Área'), 1.6), col(tr('Indicador'), 3), col(tr('Número'), 0.8)],
        rows: [
          [tr('Incidentes'), tr('NIS2 em aberto'), nis2],
          [tr('Incidentes'), tr('DORA em aberto'), dora],
          [tr('Incidentes'), tr('Operação de TI em aberto'), itsm],
          [tr('RGPD'), tr('Pedidos de titulares em aberto'), requests.length],
          [tr('RGPD'), tr('Violações em aberto'), breaches],
          [tr('Fornecedores'), tr('De risco alto ou crítico'), highVendors],
          [tr('Políticas'), tr('Aprovadas'), policies.filter((p) => p.status === 'APPROVED').length],
          [tr('Auditorias'), tr('Constatações por resolver'), f.openFindings.length],
        ],
        empty: '—',
      }],
    },
  );

  const note = comparisonText(compared, tr);
  return document(c, 'EXECUTIVE_DASHBOARD', { summary, kpis, sections }, [], note ? [note] : []);
}

// ── Saved reports ─────────────────────────────────────────────

export function customDocument(c: Ctx, name: string, report: CustomReport): ReportDoc {
  const { tr } = c;
  const note = comparisonText(report, tr);
  const sections: Section[] = report.sections.map((s) => ({
    title: `${s.label} (${s.total > s.rows.length ? tr('{shown} de {total}', { shown: s.rows.length, total: s.total }) : s.total})`,
    blocks: [{
      kind: 'table',
      columns: s.columns.map((label, i) => col(label, SECTIONS[s.key as SectionKey].widths[i] ?? 1)),
      rows: s.rows,
      empty: tr('Sem registos com estes filtros.'),
    }],
  }));

  if (report.compare !== 'none') {
    const trend = evolution(report, report.indicators.map((i) => i.key), tr);
    if (trend) sections.unshift(trend);
  }

  const summary = [
    tr('Relatório definido por si. Indicadores: {indicators}; listas: {lists}.', { indicators: report.indicators.length, lists: report.sections.length }),
    ...(note ? [note] : []),
  ];

  return document(c, 'CUSTOM_REPORT', { summary, kpis: report.indicators.map((i) => kpi(i, tr)), sections }, [], [], name);
}

register({
  'melhor': ['better', 'mejor', 'mieux'],
  'pior': ['worse', 'peor', 'moins bien'],
  'igual': ['unchanged', 'sin cambios', 'inchangé'],
  'um mês': ['one month', 'un mes', 'un mois'],
  'um trimestre': ['one quarter', 'un trimestre', 'un trimestre'],
  'um ano': ['one year', 'un año', 'un an'],
  'antes {value}': ['was {value}', 'antes {value}', 'avant {value}'],
  'Comparação com o registo de {date} (há {period}).': ['Compared with the record of {date} ({period} ago).', 'Comparación con el registro del {date} (hace {period}).', 'Comparaison avec le relevé du {date} (il y a {period}).'],
  'Ainda não há registo de há {period}: a comparação aparece quando houver histórico.': ['There is no record from {period} ago yet: the comparison appears once there is history.', 'Aún no hay registro de hace {period}: la comparación aparecerá cuando haya historial.', 'Il n’y a pas encore de relevé d’il y a {period} : la comparaison apparaîtra quand il y aura un historique.'],
  'Índice de conformidade: {score}%. Riscos em aberto: {risks}, dos quais críticos ou altos: {high}.': ['Compliance index: {score}%. Open risks: {risks}, of which critical or high: {high}.', 'Índice de cumplimiento: {score}%. Riesgos abiertos: {risks}, de ellos críticos o altos: {high}.', 'Indice de conformité : {score} %. Risques ouverts : {risks}, dont critiques ou élevés : {high}.'],
  'Em atraso: tarefas {tasks}, ações corretivas {capas}, pedidos de titulares {requests}.': ['Overdue: tasks {tasks}, corrective actions {capas}, data subject requests {requests}.', 'Atrasados: tareas {tasks}, acciones correctivas {capas}, solicitudes de interesados {requests}.', 'En retard : tâches {tasks}, actions correctives {capas}, demandes des personnes {requests}.'],
  'Incidentes em aberto: {incidents}. Violações de dados em aberto: {breaches}. Fornecedores de risco alto ou crítico: {vendors}.': ['Open incidents: {incidents}. Open data breaches: {breaches}. High or critical risk vendors: {vendors}.', 'Incidentes abiertos: {incidents}. Brechas de datos abiertas: {breaches}. Proveedores de riesgo alto o crítico: {vendors}.', 'Incidents ouverts : {incidents}. Violations de données ouvertes : {breaches}. Fournisseurs à risque élevé ou critique : {vendors}.'],
  'Violações em aberto': ['Open breaches', 'Brechas abiertas', 'Violations ouvertes'],
  'Concluir a análise e as notificações': ['Finish the analysis and the notices', 'Completar el análisis y las notificaciones', 'Terminer l’analyse et les notifications'],
  'Fornecedores com a revisão em atraso': ['Vendors overdue for review', 'Proveedores con la revisión atrasada', 'Fournisseurs dont la revue est en retard'],
  'Reavaliar o fornecedor': ['Reassess the vendor', 'Reevaluar el proveedor', 'Réévaluer le fournisseur'],
  'Políticas com a revisão em atraso': ['Policies overdue for review', 'Políticas con la revisión atrasada', 'Politiques dont la revue est en retard'],
  'Rever e aprovar a política': ['Review and approve the policy', 'Revisar y aprobar la política', 'Revoir et approuver la politique'],
  'Evolução': ['Trend', 'Evolución', 'Évolution'],
  'Indicadores': ['Indicators', 'Indicadores', 'Indicateurs'],
  'Hoje': ['Today', 'Hoy', 'Aujourd’hui'],
  'Variação': ['Change', 'Variación', 'Variation'],
  'Os 5 riscos em aberto mais elevados': ['The 5 highest open risks', 'Los 5 riesgos abiertos más altos', 'Les 5 risques ouverts les plus élevés'],
  'Outras áreas': ['Other areas', 'Otras áreas', 'Autres domaines'],
  'Área': ['Area', 'Área', 'Domaine'],
  'NIS2 em aberto': ['Open NIS2', 'NIS2 abiertos', 'NIS2 ouverts'],
  'DORA em aberto': ['Open DORA', 'DORA abiertos', 'DORA ouverts'],
  'Operação de TI em aberto': ['Open IT operations', 'Operación de TI abiertos', 'Exploitation informatique ouverts'],
  'RGPD': ['GDPR', 'RGPD', 'RGPD'],
  'Pedidos de titulares em aberto': ['Open data subject requests', 'Solicitudes de interesados abiertas', 'Demandes des personnes ouvertes'],
  'Fornecedores': ['Vendors', 'Proveedores', 'Fournisseurs'],
  'De risco alto ou crítico': ['High or critical risk', 'De riesgo alto o crítico', 'À risque élevé ou critique'],
  'Políticas': ['Policies', 'Políticas', 'Politiques'],
  'Aprovadas': ['Approved', 'Aprobadas', 'Approuvées'],
  '{shown} de {total}': ['{shown} of {total}', '{shown} de {total}', '{shown} sur {total}'],
  'Sem registos com estes filtros.': ['No records with these filters.', 'Sin registros con estos filtros.', 'Aucun enregistrement avec ces filtres.'],
  'Relatório definido por si. Indicadores: {indicators}; listas: {lists}.': ['A report you defined. Indicators: {indicators}; lists: {lists}.', 'Informe definido por usted. Indicadores: {indicators}; listas: {lists}.', 'Rapport que vous avez défini. Indicateurs : {indicators} ; listes : {lists}.'],
});
