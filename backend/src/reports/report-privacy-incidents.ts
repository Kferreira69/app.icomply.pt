// Data protection (GDPR) and incidents. The data protection report never carries the name or contact of a data
// subject: a request is told apart by the start of its identifier.
import { CLOSED_STATUSES } from '../gdpr/dsar-common';
import { nis2Stages, regimeOf, type Nis2Regime, type Nis2Stage, type Nis2StageKey } from '../nis2-incidents/nis2-deadlines';
import { Ctx, document, inPeriod, notAfter, periodFilter } from './report-context';
import { pair, register, Tr } from './report-i18n';
import { Bar, col, goodWhenZero, Kpi, percent, ReportDoc, Section, Tone } from './report-model';
import { attentionBlock, countBars, groupBars } from './report-builders';

const HOUR = 3_600_000;
/** A data subject request in one of these states no longer waits for an answer. */
export const GDPR_CLOSED = CLOSED_STATUSES;

export const LEGAL_BASIS_PT: Record<string, string> = {
  CONSENT: 'Consentimento', CONTRACT: 'Contrato', LEGAL_OBLIGATION: 'Obrigação legal', VITAL_INTERESTS: 'Interesses vitais',
  PUBLIC_TASK: 'Interesse público', LEGITIMATE_INTERESTS: 'Interesse legítimo',
};
export const ACTIVITY_STATUS_PT: Record<string, string> = { ACTIVE: 'Ativo', INACTIVE: 'Inativo', UNDER_REVIEW: 'Em revisão' };
export const DPIA_STATUS_PT: Record<string, string> = { DRAFT: 'Rascunho', IN_REVIEW: 'Em revisão', COMPLETED: 'Concluída' };
export const DPIA_OUTCOME_PT: Record<string, string> = {
  LOW_RISK: 'Risco baixo', MEDIUM_RISK: 'Risco médio', HIGH_RISK_PROCEED: 'Risco alto, avançar com medidas', HIGH_RISK_CONSULT_DPA: 'Risco alto, consultar a autoridade',
};
export const BREACH_SEVERITY_PT: Record<string, string> = { CRITICAL: 'Crítica', HIGH: 'Alta', MEDIUM: 'Média', LOW: 'Baixa' };
export const BREACH_STATUS_PT: Record<string, string> = { IDENTIFIED: 'Identificada', ASSESSING: 'Em avaliação', NOTIFYING: 'Em notificação', CLOSED: 'Fechada' };
export const DSAR_TYPE_PT: Record<string, string> = {
  ACCESS: 'Acesso', RECTIFICATION: 'Retificação', ERASURE: 'Apagamento', RESTRICTION: 'Limitação', PORTABILITY: 'Portabilidade',
  OBJECTION: 'Oposição', AUTOMATED: 'Decisões automatizadas',
};
export const DSAR_STATUS_PT: Record<string, string> = {
  RECEIVED: 'Recebido', IN_REVIEW: 'Em revisão', PENDING_VERIFICATION: 'A verificar identidade', IN_PROGRESS: 'Em curso',
  COMPLETED: 'Concluído', REJECTED: 'Recusado', ESCALATED: 'Escalado',
};

export async function gdprStatus(c: Ctx): Promise<ReportDoc> {
  const { prisma, organizationId, tr, today, now } = c;
  // The record of processing and the impact assessments are the ones in force: the period is about what happened.
  const [activities, dpias, breaches, requests] = await Promise.all([
    prisma.dataProcessingActivity.findMany({ where: { organizationId }, orderBy: { name: 'asc' } }),
    prisma.dpia.findMany({ where: { organizationId }, include: { activity: { select: { name: true } } }, orderBy: { title: 'asc' } }),
    prisma.breachNotification.findMany({ where: { organizationId }, orderBy: { discoveredAt: 'desc' } }),
    prisma.dataSubjectRequest.findMany({
      where: { organizationId },
      select: { id: true, requestType: true, status: true, receivedAt: true, dueAt: true, respondedAt: true, extendedAt: true },
      orderBy: { receivedAt: 'desc' },
    }),
  ]);

  const periodBreaches = breaches.filter((b) => inPeriod(c, b.discoveredAt) || (b.status !== 'CLOSED' && notAfter(c, b.discoveredAt)));
  const periodRequests = requests.filter((r) => inPeriod(c, r.receivedAt) || (!CLOSED_STATUSES.includes(r.status) && notAfter(c, r.receivedAt)));
  const openBreaches = periodBreaches.filter((b) => b.status !== 'CLOSED');
  // The same rule as the screen: closing a breach does not stand for the notice to the authority.
  const late72 = periodBreaches.filter((b) => (b.supervisoryAuthorityNotifiedAt ?? now).getTime() > b.discoveredAt.getTime() + 72 * HOUR);
  const openRequests = periodRequests.filter((r) => !CLOSED_STATUSES.includes(r.status));
  // The day of the deadline still counts in full, whatever the time stored in it.
  const endOfDay = (d: Date) => new Date(new Date(d).setUTCHours(23, 59, 59, 999));
  const overdueRequests = openRequests.filter((r) => r.dueAt < today);
  // A request is answered once it is closed: one reopened keeps the date of the earlier answer.
  const answered = periodRequests.filter((r) => r.respondedAt && CLOSED_STATUSES.includes(r.status));
  const onTime = answered.filter((r) => r.respondedAt! <= endOfDay(r.dueAt));
  const days = answered.length
    ? Math.round(answered.reduce((s, r) => s + (r.respondedAt!.getTime() - r.receivedAt.getTime()), 0) / answered.length / (24 * HOUR))
    : null;

  const live = activities.filter((a) => a.status !== 'INACTIVE');
  const unsafeTransfers = live.filter((a) => a.internationalTransfers && !a.transferSafeguards);
  const lateReview = live.filter((a) => a.reviewDate && a.reviewDate < today);
  const withoutDpia = dpias.filter((d) => d.status !== 'COMPLETED');

  const summary = [
    tr('Atividades de tratamento ativas no registo: {n}. Com transferências internacionais: {transfers}.', { n: live.length, transfers: live.filter((a) => a.internationalTransfers).length }),
    tr('Avaliações de impacto: {total}, por concluir {open}.', { total: dpias.length, open: withoutDpia.length }),
    tr('Violações de dados no âmbito: {total}, em aberto {open}. Fora do prazo de 72 horas: {late}.', { total: periodBreaches.length, open: openBreaches.length, late: late72.length }),
    answered.length
      ? tr('Pedidos de titulares no âmbito: {total}, em aberto {open}, em atraso {late}. Respondidos no prazo: {pct}% (média de {days} dias).', {
          total: periodRequests.length, open: openRequests.length, late: overdueRequests.length, pct: percent(onTime.length, answered.length), days: days!,
        })
      : tr('Pedidos de titulares no âmbito: {total}, em aberto {open}, em atraso {late}.', { total: periodRequests.length, open: openRequests.length, late: overdueRequests.length }),
  ];

  const kpis: Kpi[] = [
    { label: tr('Atividades de tratamento'), value: live.length },
    { label: tr('DPIA por concluir'), value: withoutDpia.length, tone: goodWhenZero(withoutDpia.length) },
    { label: tr('Violações em aberto'), value: openBreaches.length, tone: goodWhenZero(openBreaches.length, 'serious') },
    { label: tr('Pedidos em aberto'), value: openRequests.length },
    { label: tr('Pedidos em atraso'), value: overdueRequests.length, tone: goodWhenZero(overdueRequests.length, 'critical') },
    { label: tr('Respondidos no prazo'), value: answered.length ? `${percent(onTime.length, answered.length)}%` : '—' },
  ];

  const sections: Section[] = [
    {
      title: tr('Pontos que pedem atenção'),
      blocks: [attentionBlock([
        ['Pedidos de titulares fora do prazo', overdueRequests.length, 'Responder ou prorrogar com justificação'],
        ['Violações sem notificação dentro de 72 horas', late72.length, 'Registar a notificação ou a razão de não notificar'],
        ['Transferências internacionais sem garantias indicadas', unsafeTransfers.length, 'Indicar a garantia aplicável'],
        ['Atividades de tratamento com a revisão em atraso', lateReview.length, 'Rever o registo'],
        ['Avaliações de impacto por concluir', withoutDpia.length, 'Concluir a avaliação'],
      ], tr, 'Nada a assinalar.')],
    },
    {
      title: tr('Registo das atividades de tratamento'),
      blocks: [
        { kind: 'bars', title: tr('Por fundamento de licitude'), bars: countBars(live, 'legalBasis', LEGAL_BASIS_PT, tr), empty: tr('Sem atividades registadas.') },
        {
          kind: 'table',
          columns: [col(tr('Atividade'), 2.2), col(tr('Finalidade'), 2.6), col(tr('Fundamento'), 1.3), col(tr('Categorias de dados'), 1.8), col(tr('Conservação'), 1.2), col(tr('Transferências'), 1.2), col(tr('Estado'), 1)],
          rows: activities.map((a) => [
            a.name, a.purpose, tr.label(LEGAL_BASIS_PT, a.legalBasis), a.dataCategories.join(', ') || '—', a.retentionPeriod,
            a.internationalTransfers ? a.transferCountries.join(', ') || tr('Sim') : tr('Não'), tr.label(ACTIVITY_STATUS_PT, a.status),
          ]),
          empty: tr('Sem atividades registadas.'),
        },
      ],
    },
    {
      title: tr('Avaliações de impacto (DPIA)'),
      blocks: [{
        kind: 'table',
        columns: [col(tr('Avaliação'), 2.6), col(tr('Atividade'), 2), col(tr('Estado'), 1.2), col(tr('Resultado'), 2), col(tr('Revista em'), 1.1)],
        rows: dpias.map((d) => [d.title, d.activity?.name ?? '—', tr.label(DPIA_STATUS_PT, d.status), tr.label(DPIA_OUTCOME_PT, d.outcome), tr.day(d.reviewedAt)]),
        empty: tr('Sem avaliações de impacto.'),
      }],
    },
    {
      title: tr('Violações de dados pessoais'),
      blocks: [
        { kind: 'bars', title: tr('Por gravidade'), bars: countBars(periodBreaches, 'severity', BREACH_SEVERITY_PT, tr), empty: tr('Sem violações registadas.') },
        {
          kind: 'table',
          columns: [col(tr('Violação'), 2.6), col(tr('Descoberta em'), 1.2), col(tr('Gravidade'), 1), col(tr('Titulares afetados'), 1), col(tr('Autoridade notificada em'), 1.4), col(tr('Titulares informados em'), 1.4), col(tr('Estado'), 1.1)],
          rows: periodBreaches.map((b) => [
            b.title, tr.day(b.discoveredAt), tr.label(BREACH_SEVERITY_PT, b.severity), b.affectedDataSubjects ?? '—',
            tr.day(b.supervisoryAuthorityNotifiedAt), tr.day(b.dataSubjectsNotifiedAt), tr.label(BREACH_STATUS_PT, b.status),
          ]),
          empty: tr('Sem violações registadas.'),
        },
      ],
    },
    {
      title: tr('Pedidos dos titulares'),
      blocks: [
        { kind: 'bars', title: tr('Por tipo de pedido'), bars: countBars(periodRequests, 'requestType', DSAR_TYPE_PT, tr), empty: tr('Sem pedidos.') },
        {
          kind: 'table',
          columns: [col(tr('Referência'), 1), col(tr('Tipo'), 1.4), col(tr('Recebido em'), 1.1), col(tr('Prazo'), 1.1), col(tr('Respondido em'), 1.1), col(tr('Estado'), 1.4), col(tr('Prazo cumprido'), 1)],
          rows: periodRequests.map((r) => [
            r.id.slice(0, 8), tr.label(DSAR_TYPE_PT, r.requestType), tr.day(r.receivedAt), `${tr.day(r.dueAt)}${r.extendedAt ? ` (${tr('prorrogado')})` : ''}`, tr.day(r.respondedAt),
            tr.label(DSAR_STATUS_PT, r.status),
            answered.includes(r) ? tr(r.respondedAt! <= endOfDay(r.dueAt) ? 'Sim' : 'Não') : !CLOSED_STATUSES.includes(r.status) && r.dueAt < today ? tr('Não') : '—',
          ]),
          empty: tr('Sem pedidos.'),
        },
      ],
    },
  ];

  return document(c, 'GDPR_STATUS', { summary, kpis, sections }, [periodFilter(c)], [
    tr('O período aplica-se a violações e pedidos, incluindo os anteriores ainda em aberto. O registo de tratamentos e as avaliações de impacto são os atuais.'),
    tr('O relatório não inclui o nome nem o contacto dos titulares dos dados.'),
  ]);
}

// ── Incidents ─────────────────────────────────────────────────

export const NIS2_SEVERITY_PT: Record<string, string> = { CRITICAL: 'Crítica', MAJOR: 'Maior', SIGNIFICANT: 'Significativa' };
export const NIS2_STATUS_PT: Record<string, string> = {
  DRAFT: 'Rascunho', EARLY_WARNING_SENT: 'Alerta precoce enviado', INITIAL_REPORT_SENT: 'Notificação enviada',
  IMPACT_END_SENT: 'Fim de impacto notificado', FINAL_REPORT_SENT: 'Relatório final enviado', CLOSED: 'Fechado',
};
// Under Decreto-Lei 125/2025 the first two notifications have other names.
const NIS2_STATUS_LAW_PT: Record<string, string> = {
  ...NIS2_STATUS_PT, EARLY_WARNING_SENT: 'Notificação inicial enviada', INITIAL_REPORT_SENT: 'Atualização enviada',
};
export const DORA_SEVERITY_PT: Record<string, string> = { MAJOR: 'Grave', SIGNIFICANT: 'Significativo', MINOR: 'Menor' };
export const DORA_STATUS_PT: Record<string, string> = { OPEN: 'Aberto', INVESTIGATING: 'Em investigação', RESOLVED: 'Resolvido', CLOSED: 'Fechado' };
export const ITSM_CATEGORY_PT: Record<string, string> = {
  HARDWARE: 'Equipamento', SOFTWARE: 'Aplicações', NETWORK: 'Rede', SECURITY: 'Segurança', SERVICE: 'Serviço', OTHER: 'Outro',
};
export const ITSM_PRIORITY_PT: Record<string, string> = { P1: 'P1', P2: 'P2', P3: 'P3', P4: 'P4' };
export const ITSM_STATUS_PT: Record<string, string> = {
  NEW: 'Novo', ASSIGNED: 'Atribuído', IN_PROGRESS: 'Em curso', RESOLVED: 'Resolvido', CLOSED: 'Fechado', CANCELLED: 'Cancelado',
};

/** Where a legal notice stands against its deadline. */
export function noticeState(sentAt: Date | null | undefined, due: Date, now: Date): 'ON_TIME' | 'LATE' | 'MISSING' | 'RUNNING' {
  if (sentAt) return sentAt <= due ? 'ON_TIME' : 'LATE';
  return now > due ? 'MISSING' : 'RUNNING';
}
const NOTICE_PT = { ON_TIME: 'No prazo', LATE: 'Fora do prazo', MISSING: 'Em falta', RUNNING: 'A decorrer', SENT: 'Enviada', WAIVED: 'Dispensada' };
type Notice = keyof typeof NOTICE_PT;

/** Where one NIS2 notification stands; null when there is nothing to say about it. */
function nis2Notice(stage: Nis2Stage, status: string, now: Date): Notice | null {
  // sent with no moment to count from (a final report recorded before the end of impact was)
  if (stage.sentAt) return stage.due ? noticeState(stage.sentAt, stage.due, now) : 'SENT';
  if (!stage.required) return stage.key === 'INITIAL_REPORT' ? null : 'WAIVED';
  if (stage.key === 'IMPACT_END' && status === 'FINAL_REPORT_SENT') return null;
  const state = stage.due ? noticeState(null, stage.due, now) : 'RUNNING';
  // A closed incident with a notice never sent may not have needed one.
  return status === 'CLOSED' && (state === 'MISSING' || !stage.due) ? null : state;
}

const NIS2_COLUMNS: Record<Nis2Regime, Partial<Record<Nis2StageKey, string>>> = {
  EU: { EARLY_WARNING: 'Alerta precoce (24 h)', INITIAL_REPORT: 'Notificação (72 h)', FINAL_REPORT: 'Relatório final (1 mês)' },
  PT: { EARLY_WARNING: 'Notificação inicial (24 h)', INITIAL_REPORT: 'Atualização (72 h)', IMPACT_END: 'Fim de impacto (24 h)', FINAL_REPORT: 'Relatório final (30 dias úteis)' },
};
const NIS2_NOTE: Record<Nis2Regime, string> = {
  EU: 'Prazos NIS2: alerta precoce 24 horas e notificação 72 horas após a deteção; relatório final um mês após a notificação.',
  PT: 'Prazos NIS2 (Decreto-Lei n.º 125/2025): notificação inicial até 24 horas e, se necessária, atualização até 72 horas após se concluir que o incidente é significativo; fim de impacto até 24 horas a contar do fim do impacto; relatório final até 30 dias úteis após essa notificação. Num incidente resolvido em 2 horas só é obrigatória a notificação do fim de impacto.',
};

const hours = (items: { start: Date; end: Date | null | undefined }[]) => {
  const done = items.filter((x) => x.end);
  return done.length ? Math.round(done.reduce((s, x) => s + (x.end!.getTime() - x.start.getTime()), 0) / done.length / HOUR) : null;
};

/** Incidents per month, oldest first, for the last twelve months with any. */
function monthly(dates: Date[], tr: Tr): Bar[] {
  const counts = new Map<string, number>();
  for (const d of dates) {
    const key = d.toISOString().slice(0, 7);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const month = new Intl.DateTimeFormat(tr.lang === 'pt' ? 'pt-PT' : tr.lang, { month: 'short', year: 'numeric', timeZone: 'UTC' });
  return [...counts].sort(([a], [b]) => a.localeCompare(b)).slice(-12).map(([key, value]) => ({ label: month.format(new Date(`${key}-01T00:00:00Z`)), value }));
}

/** The three registers of incidents; each one is also the module needed to read it. */
export const INCIDENT_PARTS = ['nis2', 'dora', 'itsm'] as const;
export type IncidentPart = (typeof INCIDENT_PARTS)[number];
const PART_PT: Record<IncidentPart, string> = { nis2: 'NIS2', dora: 'DORA', itsm: 'Operação de TI' };

export async function incidentReport(c: Ctx, parts: readonly string[] = INCIDENT_PARTS): Promise<ReportDoc> {
  const { prisma, organizationId, tr, now } = c;
  const has = (part: IncidentPart) => parts.includes(part);
  const [allNis2, allDora, allItsm] = await Promise.all([
    has('nis2') ? prisma.nis2IncidentNotification.findMany({ where: { organizationId }, orderBy: { detectionDate: 'desc' } }) : [],
    has('dora') ? prisma.doraIncident.findMany({ where: { organizationId }, orderBy: { detectedAt: 'desc' } }) : [],
    has('itsm') ? prisma.itsmIncident.findMany({ where: { organizationId }, orderBy: { createdAt: 'desc' } }) : [],
  ]);
  const itsmOpen = (i: { status: string }) => !['RESOLVED', 'CLOSED', 'CANCELLED'].includes(i.status);
  const doraOpen = (i: { status: string }) => !['RESOLVED', 'CLOSED'].includes(i.status);
  const nis2 = allNis2.filter((i) => inPeriod(c, i.detectionDate) || (!['FINAL_REPORT_SENT', 'CLOSED'].includes(i.status) && notAfter(c, i.detectionDate)));
  const dora = allDora.filter((i) => inPeriod(c, i.detectedAt) || (doraOpen(i) && notAfter(c, i.detectedAt)));
  const itsm = allItsm.filter((i) => inPeriod(c, i.createdAt) || (itsmOpen(i) && notAfter(c, i.createdAt)));

  // The organisation's country decides which deadlines apply.
  const org = has('nis2') ? await prisma.organization.findUnique({ where: { id: organizationId }, select: { country: true } }) : null;
  const regime = regimeOf(org?.country);
  const deadlines = nis2.map((i) => ({
    incident: i,
    notices: nis2Stages(i, regime).map((stage) => ({ stage, state: nis2Notice(stage, i.status, now) })),
  }));
  const missed = deadlines.filter((d) => d.notices.some((n) => n.stage.required && (n.state === 'LATE' || n.state === 'MISSING')));
  const breached = itsm.filter((i) => i.slaBreached);
  // Service levels are only said when some incident carries the mark: a "no" nobody recorded would mislead.
  const marked = breached.length > 0;
  const mttr = hours(itsm.map((i) => ({ start: i.createdAt, end: i.resolvedAt ?? i.closedAt })));
  const doraHours = hours(dora.map((i) => ({ start: i.detectedAt, end: i.resolvedAt })));
  const loss = dora.reduce((s, i) => s + (i.estimatedLoss ?? 0), 0);
  const total = nis2.length + dora.length + itsm.length;
  const open = nis2.filter((i) => !['FINAL_REPORT_SENT', 'CLOSED'].includes(i.status)).length + dora.filter(doraOpen).length + itsm.filter(itsmOpen).length;

  const counted = { nis2: nis2.length, dora: dora.length, itsm: itsm.length };
  const perPart = INCIDENT_PARTS.filter(has).map((p) => pair(tr.lang, tr(PART_PT[p]), counted[p])).join('; ');
  const summary = total
    ? [
        tr('Incidentes no âmbito: {total} ({parts}). Em aberto: {open}.', { total, parts: perPart, open }),
        ...(has('nis2') ? [tr('Incidentes NIS2 com alguma notificação fora do prazo ou em falta: {n}.', { n: missed.length })] : []),
        ...(marked ? [tr('Incidentes de TI com o nível de serviço ultrapassado: {n}.', { n: breached.length })] : []),
      ]
    : [tr('Não há incidentes registados no âmbito escolhido.')];

  const kpis: Kpi[] = [
    { label: tr('Incidentes'), value: total },
    { label: tr('Em aberto'), value: open, tone: goodWhenZero(open) },
    ...(has('nis2') ? [{ label: tr('Prazos NIS2 falhados'), value: missed.length, tone: goodWhenZero(missed.length, 'critical') }] : []),
    ...(marked ? [{ label: tr('SLA ultrapassado'), value: breached.length, tone: goodWhenZero(breached.length, 'serious') }] : []),
    ...(has('itsm') ? [{ label: tr('Resolução média (TI)'), value: mttr === null ? '—' : tr('{n} h', { n: mttr }) }] : []),
    ...(has('dora') ? [{ label: tr('Resolução média (DORA)'), value: doraHours === null ? '—' : tr('{n} h', { n: doraHours }) }] : []),
  ];

  const notice = (state: Notice | null) => (state ? tr(NOTICE_PT[state]) : '—');
  const money = new Intl.NumberFormat(tr.lang === 'pt' ? 'pt-PT' : tr.lang, { maximumFractionDigits: 2 });

  const stateTone: Record<string, Tone> = { ON_TIME: 'good', LATE: 'serious', MISSING: 'critical', RUNNING: 'neutral', SENT: 'neutral', WAIVED: 'neutral' };
  const sections: Section[] = [
    {
      title: tr('Evolução'),
      blocks: [{
        kind: 'bars', title: tr('Incidentes por mês de deteção'),
        bars: monthly([...nis2.map((i) => i.detectionDate), ...dora.map((i) => i.detectedAt), ...itsm.map((i) => i.createdAt)], tr),
        empty: tr('Sem incidentes.'),
      }],
    },
    {
      title: tr('NIS2'),
      blocks: !deadlines.length ? [{ kind: 'text', text: tr('Sem incidentes NIS2.') }] : [
        {
          kind: 'bars', title: tr(regime === 'PT' ? 'Notificação inicial (24 horas)' : 'Alerta precoce (24 horas)'),
          // the first notification of every incident
          bars: Object.entries(NOTICE_PT).map(([k, name]) => ({ label: tr(name), value: deadlines.filter((d) => d.notices[0].state === k).length, tone: stateTone[k] })).filter((b) => b.value > 0),
          empty: tr('Sem incidentes NIS2.'),
        },
        {
          kind: 'table',
          columns: [col(tr('Referência'), 1.2), col(tr('Incidente'), 2.4), col(tr('Detetado em'), 1.1), col(tr('Gravidade'), 1.1), ...Object.values(NIS2_COLUMNS[regime]).map((name) => col(tr(name!), 1.1)), col(tr('Estado'), 1.4)],
          rows: deadlines.map((d) => [
            d.incident.incidentRef, d.incident.title, tr.day(d.incident.detectionDate), tr.label(NIS2_SEVERITY_PT, d.incident.severity),
            ...d.notices.map((n) => notice(n.state)), tr.label(regime === 'PT' ? NIS2_STATUS_LAW_PT : NIS2_STATUS_PT, d.incident.status),
          ]),
          empty: tr('Sem incidentes NIS2.'),
        },
      ],
    },
    {
      title: tr('DORA'),
      blocks: !dora.length ? [{ kind: 'text', text: tr('Sem incidentes DORA.') }] : [
        { kind: 'bars', title: tr('Por gravidade'), bars: countBars(dora, 'severity', DORA_SEVERITY_PT, tr), empty: tr('Sem incidentes DORA.') },
        {
          kind: 'table',
          columns: [col(tr('Incidente'), 2.6), col(tr('Detetado em'), 1.1), col(tr('Gravidade'), 1.1), col(tr('Estado'), 1.2), col(tr('Reportado ao regulador'), 1.2), col(tr('Resolvido em'), 1.1), col(tr('Perda estimada (€)'), 1.1)],
          rows: dora.map((i) => [i.title, tr.day(i.detectedAt), tr.label(DORA_SEVERITY_PT, i.severity), tr.label(DORA_STATUS_PT, i.status), tr(i.reportedToRegulator ? 'Sim' : 'Não'), tr.day(i.resolvedAt), i.estimatedLoss ?? '—']),
          empty: tr('Sem incidentes DORA.'),
        },
        ...(loss ? [{ kind: 'text' as const, text: tr('Perda estimada total: {value} €.', { value: money.format(loss) }) }] : []),
      ],
    },
    {
      title: tr('Operação de TI'),
      blocks: [
        { kind: 'bars', title: tr('Por prioridade'), bars: countBars(itsm, 'priority', ITSM_PRIORITY_PT, tr), empty: tr('Sem incidentes de TI.') },
        { kind: 'bars', title: tr('Por categoria'), bars: groupBars(itsm, (i) => tr.label(ITSM_CATEGORY_PT, i.category)), empty: tr('Sem incidentes de TI.') },
        {
          kind: 'table',
          columns: [col(tr('Referência'), 1.2), col(tr('Incidente'), 2.8), col(tr('Aberto em'), 1.1), col(tr('Prioridade'), 0.8), col(tr('Estado'), 1.1), col(tr('Resolvido em'), 1.1), ...(marked ? [col(tr('SLA ultrapassado'), 1)] : [])],
          rows: itsm.map((i) => [i.incidentId, i.title, tr.day(i.createdAt), i.priority, tr.label(ITSM_STATUS_PT, i.status), tr.day(i.resolvedAt ?? i.closedAt), ...(marked ? [tr(i.slaBreached ? 'Sim' : 'Não')] : [])]),
          empty: tr('Sem incidentes de TI.'),
        },
      ],
    },
  ];

  const kept = INCIDENT_PARTS.filter(has).map((p) => tr(PART_PT[p]));
  const left = INCIDENT_PARTS.filter((p) => !has(p)).map((p) => tr(PART_PT[p]));
  const titles = new Set(kept);
  return document(c, 'INCIDENT_REPORT', {
    summary,
    kpis,
    sections: sections.filter((s) => s.title === tr('Evolução') || titles.has(s.title)),
  }, [periodFilter(c)], [
    tr('O período aplica-se à data de deteção; os incidentes anteriores ainda em aberto também aparecem.'),
    ...(has('nis2') ? [tr(NIS2_NOTE[regime])] : []),
    ...(left.length ? [tr('Ficam de fora, por falta de acesso ao módulo: {parts}.', { parts: left.join(', ') })] : []),
  ]);
}

register({
  'Consentimento': ['Consent', 'Consentimiento', 'Consentement'],
  'Contrato': ['Contract', 'Contrato', 'Contrat'],
  'Obrigação legal': ['Legal obligation', 'Obligación legal', 'Obligation légale'],
  'Interesses vitais': ['Vital interests', 'Intereses vitales', 'Intérêts vitaux'],
  'Interesse público': ['Public task', 'Interés público', 'Mission d’intérêt public'],
  'Interesse legítimo': ['Legitimate interests', 'Interés legítimo', 'Intérêt légitime'],
  'Risco baixo': ['Low risk', 'Riesgo bajo', 'Risque faible'],
  'Risco médio': ['Medium risk', 'Riesgo medio', 'Risque moyen'],
  'Risco alto, avançar com medidas': ['High risk, proceed with measures', 'Riesgo alto, seguir con medidas', 'Risque élevé, poursuivre avec des mesures'],
  'Risco alto, consultar a autoridade': ['High risk, consult the authority', 'Riesgo alto, consultar a la autoridad', 'Risque élevé, consulter l’autorité'],
  'Identificada': ['Identified', 'Identificada', 'Identifiée'],
  'Em notificação': ['Being notified', 'En notificación', 'En cours de notification'],
  'Acesso': ['Access', 'Acceso', 'Accès'],
  'Retificação': ['Rectification', 'Rectificación', 'Rectification'],
  'Apagamento': ['Erasure', 'Supresión', 'Effacement'],
  'Limitação': ['Restriction', 'Limitación', 'Limitation'],
  'Portabilidade': ['Portability', 'Portabilidad', 'Portabilité'],
  'Oposição': ['Objection', 'Oposición', 'Opposition'],
  'Decisões automatizadas': ['Automated decisions', 'Decisiones automatizadas', 'Décisions automatisées'],
  'Recebido': ['Received', 'Recibido', 'Reçu'],
  'A verificar identidade': ['Verifying identity', 'Verificando identidad', 'Vérification d’identité'],
  'Recusado': ['Rejected', 'Rechazado', 'Refusé'],
  'Escalado': ['Escalated', 'Escalado', 'Remonté'],
  'Atividades de tratamento ativas no registo: {n}. Com transferências internacionais: {transfers}.': ['Active processing activities in the record: {n}. With international transfers: {transfers}.', 'Actividades de tratamiento activas en el registro: {n}. Con transferencias internacionales: {transfers}.', 'Activités de traitement actives au registre : {n}. Avec transferts internationaux : {transfers}.'],
  'Avaliações de impacto: {total}, por concluir {open}.': ['Impact assessments: {total}, still open {open}.', 'Evaluaciones de impacto: {total}, por completar {open}.', 'Analyses d’impact : {total}, à terminer {open}.'],
  'Violações de dados no âmbito: {total}, em aberto {open}. Fora do prazo de 72 horas: {late}.': ['Data breaches in scope: {total}, open {open}. Beyond the 72-hour deadline: {late}.', 'Brechas de datos en el alcance: {total}, abiertas {open}. Fuera del plazo de 72 horas: {late}.', 'Violations de données dans le périmètre : {total}, ouvertes {open}. Hors du délai de 72 heures : {late}.'],
  'Pedidos de titulares no âmbito: {total}, em aberto {open}, em atraso {late}. Respondidos no prazo: {pct}% (média de {days} dias).': ['Data subject requests in scope: {total}, open {open}, overdue {late}. Answered on time: {pct}% ({days} days on average).', 'Solicitudes de interesados en el alcance: {total}, abiertas {open}, atrasadas {late}. Respondidas en plazo: {pct}% (media de {days} días).', 'Demandes des personnes dans le périmètre : {total}, ouvertes {open}, en retard {late}. Répondues dans les délais : {pct} % ({days} jours en moyenne).'],
  'Pedidos de titulares no âmbito: {total}, em aberto {open}, em atraso {late}.': ['Data subject requests in scope: {total}, open {open}, overdue {late}.', 'Solicitudes de interesados en el alcance: {total}, abiertas {open}, atrasadas {late}.', 'Demandes des personnes dans le périmètre : {total}, ouvertes {open}, en retard {late}.'],
  'Atividades de tratamento': ['Processing activities', 'Actividades de tratamiento', 'Activités de traitement'],
  'DPIA por concluir': ['DPIA to complete', 'EIPD por completar', 'AIPD à terminer'],
  'Violações em aberto': ['Open breaches', 'Brechas abiertas', 'Violations ouvertes'],
  'Pedidos em aberto': ['Open requests', 'Solicitudes abiertas', 'Demandes ouvertes'],
  'Pedidos em atraso': ['Overdue requests', 'Solicitudes atrasadas', 'Demandes en retard'],
  'Respondidos no prazo': ['Answered on time', 'Respondidas en plazo', 'Répondues dans les délais'],
  'Pedidos de titulares fora do prazo': ['Data subject requests past the deadline', 'Solicitudes de interesados fuera de plazo', 'Demandes des personnes hors délai'],
  'Responder ou prorrogar com justificação': ['Answer or extend with a reason', 'Responder o prorrogar con justificación', 'Répondre ou prolonger avec justification'],
  'Violações sem notificação dentro de 72 horas': ['Breaches not notified within 72 hours', 'Brechas sin notificación en 72 horas', 'Violations non notifiées sous 72 heures'],
  'Registar a notificação ou a razão de não notificar': ['Record the notification or why none is due', 'Registrar la notificación o el motivo de no notificar', 'Consigner la notification ou la raison de ne pas notifier'],
  'Transferências internacionais sem garantias indicadas': ['International transfers without safeguards stated', 'Transferencias internacionales sin garantías indicadas', 'Transferts internationaux sans garanties indiquées'],
  'Indicar a garantia aplicável': ['State the applicable safeguard', 'Indicar la garantía aplicable', 'Indiquer la garantie applicable'],
  'Atividades de tratamento com a revisão em atraso': ['Processing activities overdue for review', 'Actividades de tratamiento con la revisión atrasada', 'Activités de traitement dont la revue est en retard'],
  'Rever o registo': ['Review the record', 'Revisar el registro', 'Revoir le registre'],
  'Avaliações de impacto por concluir': ['Impact assessments to complete', 'Evaluaciones de impacto por completar', 'Analyses d’impact à terminer'],
  'Concluir a avaliação': ['Complete the assessment', 'Completar la evaluación', 'Terminer l’analyse'],
  'Registo das atividades de tratamento': ['Record of processing activities', 'Registro de actividades de tratamiento', 'Registre des activités de traitement'],
  'Por fundamento de licitude': ['By lawful basis', 'Por base de licitud', 'Par base légale'],
  'Sem atividades registadas.': ['No activities recorded.', 'Sin actividades registradas.', 'Aucune activité enregistrée.'],
  'Atividade': ['Activity', 'Actividad', 'Activité'],
  'Finalidade': ['Purpose', 'Finalidad', 'Finalité'],
  'Fundamento': ['Basis', 'Base', 'Base légale'],
  'Categorias de dados': ['Data categories', 'Categorías de datos', 'Catégories de données'],
  'Conservação': ['Retention', 'Conservación', 'Conservation'],
  'Transferências': ['Transfers', 'Transferencias', 'Transferts'],
  'Avaliações de impacto (DPIA)': ['Impact assessments (DPIA)', 'Evaluaciones de impacto (EIPD)', 'Analyses d’impact (AIPD)'],
  'Avaliação': ['Assessment', 'Evaluación', 'Analyse'],
  'Resultado': ['Outcome', 'Resultado', 'Résultat'],
  'Revista em': ['Reviewed on', 'Revisada el', 'Revue le'],
  'Sem avaliações de impacto.': ['No impact assessments.', 'Sin evaluaciones de impacto.', 'Aucune analyse d’impact.'],
  'Violações de dados pessoais': ['Personal data breaches', 'Brechas de datos personales', 'Violations de données personnelles'],
  'Por gravidade': ['By severity', 'Por gravedad', 'Par gravité'],
  'Sem violações registadas.': ['No breaches recorded.', 'Sin brechas registradas.', 'Aucune violation enregistrée.'],
  'Violação': ['Breach', 'Brecha', 'Violation'],
  'Descoberta em': ['Discovered on', 'Descubierta el', 'Découverte le'],
  'Gravidade': ['Severity', 'Gravedad', 'Gravité'],
  'Titulares afetados': ['Data subjects affected', 'Interesados afectados', 'Personnes concernées'],
  'Autoridade notificada em': ['Authority notified on', 'Autoridad notificada el', 'Autorité notifiée le'],
  'Titulares informados em': ['Data subjects informed on', 'Interesados informados el', 'Personnes informées le'],
  'Pedidos dos titulares': ['Data subject requests', 'Solicitudes de los interesados', 'Demandes des personnes concernées'],
  'Por tipo de pedido': ['By request type', 'Por tipo de solicitud', 'Par type de demande'],
  'Sem pedidos.': ['No requests.', 'Sin solicitudes.', 'Aucune demande.'],
  'Referência': ['Reference', 'Referencia', 'Référence'],
  'Recebido em': ['Received on', 'Recibida el', 'Reçue le'],
  'Prazo cumprido': ['On time', 'En plazo', 'Dans les délais'],
  'prorrogado': ['extended', 'prorrogado', 'prolongé'],
  'O período aplica-se a violações e pedidos, incluindo os anteriores ainda em aberto. O registo de tratamentos e as avaliações de impacto são os atuais.': ['The period applies to breaches and requests, including earlier ones still open. The record of processing and the impact assessments are the current ones.', 'El periodo se aplica a brechas y solicitudes, incluidas las anteriores aún abiertas. El registro de tratamientos y las evaluaciones de impacto son los actuales.', 'La période s’applique aux violations et aux demandes, y compris les plus anciennes encore ouvertes. Le registre des traitements et les analyses d’impact sont les actuels.'],
  'O relatório não inclui o nome nem o contacto dos titulares dos dados.': ['The report includes neither the name nor the contact of the data subjects.', 'El informe no incluye el nombre ni el contacto de los interesados.', 'Le rapport n’inclut ni le nom ni les coordonnées des personnes concernées.'],
  'Significativa': ['Significant', 'Significativa', 'Significatif'],
  'Alerta precoce enviado': ['Early warning sent', 'Alerta temprana enviada', 'Alerte précoce envoyée'],
  'Notificação enviada': ['Notification sent', 'Notificación enviada', 'Notification envoyée'],
  'Relatório final enviado': ['Final report sent', 'Informe final enviado', 'Rapport final envoyé'],
  'Grave': ['Major', 'Grave', 'Majeur'],
  'Significativo': ['Significant', 'Significativo', 'Significatif'],
  'Aberto': ['Open', 'Abierto', 'Ouvert'],
  'Em investigação': ['Investigating', 'En investigación', 'En cours d’analyse'],
  'Resolvido': ['Resolved', 'Resuelto', 'Résolu'],
  'Equipamento': ['Hardware', 'Equipos', 'Matériel'],
  'Aplicações': ['Software', 'Aplicaciones', 'Logiciels'],
  'Rede': ['Network', 'Red', 'Réseau'],
  'Segurança': ['Security', 'Seguridad', 'Sécurité'],
  'Serviço': ['Service', 'Servicio', 'Service'],
  'Outro': ['Other', 'Otro', 'Autre'],
  'P1': ['P1', 'P1', 'P1'],
  'P2': ['P2', 'P2', 'P2'],
  'P3': ['P3', 'P3', 'P3'],
  'P4': ['P4', 'P4', 'P4'],
  'Novo': ['New', 'Nuevo', 'Nouveau'],
  'Atribuído': ['Assigned', 'Asignado', 'Attribué'],
  'Cancelado': ['Cancelled', 'Cancelado', 'Annulé'],
  'No prazo': ['On time', 'En plazo', 'Dans les délais'],
  'Fora do prazo': ['Late', 'Fuera de plazo', 'Hors délai'],
  'A decorrer': ['Running', 'En plazo abierto', 'Délai en cours'],
  'Incidentes no âmbito: {total} ({parts}). Em aberto: {open}.': ['Incidents in scope: {total} ({parts}). Open: {open}.', 'Incidentes en el alcance: {total} ({parts}). Abiertos: {open}.', 'Incidents dans le périmètre : {total} ({parts}). Ouverts : {open}.'],
  'Ficam de fora, por falta de acesso ao módulo: {parts}.': ['Left out, for lack of access to the module: {parts}.', 'Quedan fuera, por falta de acceso al módulo: {parts}.', 'Exclus, faute d’accès au module : {parts}.'],
  'Incidentes NIS2 com alguma notificação fora do prazo ou em falta: {n}.': ['NIS2 incidents with a late or missing notice: {n}.', 'Incidentes NIS2 con alguna notificación fuera de plazo o pendiente: {n}.', 'Incidents NIS2 avec une notification tardive ou manquante : {n}.'],
  'Incidentes de TI com o nível de serviço ultrapassado: {n}.': ['IT incidents that breached the service level: {n}.', 'Incidentes de TI con el nivel de servicio superado: {n}.', 'Incidents informatiques ayant dépassé le niveau de service : {n}.'],
  'Não há incidentes registados no âmbito escolhido.': ['No incidents recorded in the chosen scope.', 'No hay incidentes registrados en el alcance elegido.', 'Aucun incident enregistré dans le périmètre choisi.'],
  'Prazos NIS2 falhados': ['Missed NIS2 deadlines', 'Plazos NIS2 incumplidos', 'Délais NIS2 manqués'],
  'SLA ultrapassado': ['SLA breached', 'SLA superado', 'SLA dépassé'],
  'Resolução média (TI)': ['Average resolution (IT)', 'Resolución media (TI)', 'Résolution moyenne (informatique)'],
  'Resolução média (DORA)': ['Average resolution (DORA)', 'Resolución media (DORA)', 'Résolution moyenne (DORA)'],
  '{n} h': ['{n} h', '{n} h', '{n} h'],
  'Evolução': ['Trend', 'Evolución', 'Évolution'],
  'Incidentes por mês de deteção': ['Incidents by month of detection', 'Incidentes por mes de detección', 'Incidents par mois de détection'],
  'Sem incidentes.': ['No incidents.', 'Sin incidentes.', 'Aucun incident.'],
  'NIS2': ['NIS2', 'NIS2', 'NIS2'],
  'DORA': ['DORA', 'DORA', 'DORA'],
  'Alerta precoce (24 horas)': ['Early warning (24 hours)', 'Alerta temprana (24 horas)', 'Alerte précoce (24 heures)'],
  'Notificação inicial (24 horas)': ['Initial notification (24 hours)', 'Notificación inicial (24 horas)', 'Notification initiale (24 heures)'],
  'Notificação inicial (24 h)': ['Initial notification (24 h)', 'Notificación inicial (24 h)', 'Notification initiale (24 h)'],
  'Atualização (72 h)': ['Update (72 h)', 'Actualización (72 h)', 'Mise à jour (72 h)'],
  'Fim de impacto (24 h)': ['End of impact (24 h)', 'Fin del impacto (24 h)', 'Fin de l’impact (24 h)'],
  'Relatório final (30 dias úteis)': ['Final report (30 working days)', 'Informe final (30 días hábiles)', 'Rapport final (30 jours ouvrables)'],
  'Notificação inicial enviada': ['Initial notification sent', 'Notificación inicial enviada', 'Notification initiale envoyée'],
  'Atualização enviada': ['Update sent', 'Actualización enviada', 'Mise à jour envoyée'],
  'Fim de impacto notificado': ['End of impact notified', 'Fin del impacto notificado', 'Fin de l’impact notifiée'],
  'Enviada': ['Sent', 'Enviada', 'Envoyée'],
  'Dispensada': ['Not required', 'No obligatoria', 'Non requise'],
  'Prazos NIS2 (Decreto-Lei n.º 125/2025): notificação inicial até 24 horas e, se necessária, atualização até 72 horas após se concluir que o incidente é significativo; fim de impacto até 24 horas a contar do fim do impacto; relatório final até 30 dias úteis após essa notificação. Num incidente resolvido em 2 horas só é obrigatória a notificação do fim de impacto.': ['NIS2 deadlines in Portugal (Decree-Law 125/2025): initial notification within 24 hours and, if needed, an update within 72 hours of concluding that the incident is significant; end of impact within 24 hours after it ends; final report within 30 working days of that notification. For an incident resolved within 2 hours only the end-of-impact notification is mandatory.', 'Plazos NIS2 en Portugal (Decreto-ley 125/2025): notificación inicial en 24 horas y, si es necesaria, actualización en 72 horas desde que se concluye que el incidente es significativo; fin del impacto en 24 horas desde que termina; informe final en 30 días hábiles desde esa notificación. En un incidente resuelto en 2 horas solo es obligatoria la notificación del fin del impacto.', 'Délais NIS2 au Portugal (décret-loi 125/2025) : notification initiale sous 24 heures et, si nécessaire, mise à jour sous 72 heures après avoir conclu que l’incident est important ; fin de l’impact sous 24 heures après son terme ; rapport final sous 30 jours ouvrables après cette notification. Pour un incident résolu en 2 heures, seule la notification de fin d’impact est obligatoire.'],
  'Sem incidentes NIS2.': ['No NIS2 incidents.', 'Sin incidentes NIS2.', 'Aucun incident NIS2.'],
  'Incidente': ['Incident', 'Incidente', 'Incident'],
  'Detetado em': ['Detected on', 'Detectado el', 'Détecté le'],
  'Alerta precoce (24 h)': ['Early warning (24 h)', 'Alerta temprana (24 h)', 'Alerte précoce (24 h)'],
  'Notificação (72 h)': ['Notification (72 h)', 'Notificación (72 h)', 'Notification (72 h)'],
  'Relatório final (1 mês)': ['Final report (1 month)', 'Informe final (1 mes)', 'Rapport final (1 mois)'],
  'Sem incidentes DORA.': ['No DORA incidents.', 'Sin incidentes DORA.', 'Aucun incident DORA.'],
  'Reportado ao regulador': ['Reported to the regulator', 'Comunicado al regulador', 'Signalé au régulateur'],
  'Resolvido em': ['Resolved on', 'Resuelto el', 'Résolu le'],
  'Perda estimada (€)': ['Estimated loss (€)', 'Pérdida estimada (€)', 'Perte estimée (€)'],
  'Perda estimada total: {value} €.': ['Total estimated loss: €{value}.', 'Pérdida estimada total: {value} €.', 'Perte estimée totale : {value} €.'],
  'Operação de TI': ['IT operations', 'Operación de TI', 'Exploitation informatique'],
  'Por prioridade': ['By priority', 'Por prioridad', 'Par priorité'],
  'Sem incidentes de TI.': ['No IT incidents.', 'Sin incidentes de TI.', 'Aucun incident informatique.'],
  'Por categoria': ['By category', 'Por categoría', 'Par catégorie'],
  'Aberto em': ['Opened on', 'Abierto el', 'Ouvert le'],
  'O período aplica-se à data de deteção; os incidentes anteriores ainda em aberto também aparecem.': ['The period applies to the detection date; earlier incidents still open also appear.', 'El periodo se aplica a la fecha de detección; los incidentes anteriores aún abiertos también aparecen.', 'La période s’applique à la date de détection ; les incidents antérieurs encore ouverts apparaissent aussi.'],
  'Prazos NIS2: alerta precoce 24 horas e notificação 72 horas após a deteção; relatório final um mês após a notificação.': ['NIS2 deadlines: early warning 24 hours and notification 72 hours after detection; final report one month after the notification.', 'Plazos NIS2: alerta temprana 24 horas y notificación 72 horas tras la detección; informe final un mes después de la notificación.', 'Délais NIS2 : alerte précoce 24 heures et notification 72 heures après la détection ; rapport final un mois après la notification.'],
});
