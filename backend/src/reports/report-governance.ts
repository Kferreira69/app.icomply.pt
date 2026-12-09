// Standards and Statement of Applicability, vendors and policies.
import { Ctx, DAY_MS, document } from './report-context';
import { register } from './report-i18n';
import { col, goodWhenZero, Kpi, percent, person, PROJECT_STATUS_PT, RISK_LEVEL_PT, LEVEL_TONE, ReportDoc, scoreTone, Section } from './report-model';
import { attentionBlock, countBars, groupBars, LEVELS } from './report-builders';

// ── Standards and Statement of Applicability ──────────────────

export const SOA_STATUS_PT: Record<string, string> = {
  IMPLEMENTED: 'Implementado', PARTIALLY_IMPLEMENTED: 'Parcialmente implementado', PLANNED: 'Planeado',
  NOT_STARTED: 'Por iniciar', NOT_APPLICABLE: 'Não aplicável',
};
const THEME_PT: Record<string, string> = {
  Organizational: 'Organizacionais', People: 'Pessoas', Physical: 'Físicos', Technological: 'Tecnológicos',
};

/** Implemented counts in full and partially implemented counts half, as on the SoA page. */
export function soaScore(controls: { status: string; applicable: boolean }[]) {
  const applicable = controls.filter((x) => x.applicable);
  const done = applicable.filter((x) => x.status === 'IMPLEMENTED').length;
  const partial = applicable.filter((x) => x.status === 'PARTIALLY_IMPLEMENTED').length;
  return { applicable: applicable.length, done, partial, score: percent(done + partial * 0.5, applicable.length) };
}

export async function frameworkStatus(c: Ctx): Promise<ReportDoc> {
  const { prisma, organizationId, tr, today } = c;
  const { projectId, frameworkId } = c.filters;
  const projects = await prisma.project.findMany({
    where: { organizationId, ...(projectId && { id: projectId }), ...(frameworkId && { frameworkId }) },
    select: { id: true, name: true, status: true, complianceScore: true, frameworkId: true, framework: { select: { name: true, code: true, version: true } } },
    orderBy: { name: 'asc' },
  });
  const ids = projects.map((p) => p.id);
  const standards = [...new Set([...(frameworkId ? [frameworkId] : []), ...projects.map((p) => p.frameworkId)])];

  const [frameworks, controls, tasks, evidence, soa] = await Promise.all([
    prisma.framework.findMany({ where: { id: { in: standards } }, select: { id: true, name: true } }),
    prisma.control.findMany({
      where: { frameworkId: { in: standards } },
      select: { id: true, code: true, title: true, sortOrder: true, frameworkId: true, framework: { select: { name: true } } },
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
    }),
    prisma.task.findMany({ where: { projectId: { in: ids }, controlId: { not: null } }, select: { controlId: true, status: true } }),
    prisma.evidence.findMany({
      where: {
        controlId: { not: null },
        status: 'APPROVED',
        AND: [
          { OR: [{ expiresAt: null }, { expiresAt: { gte: today } }] },
          projectId || frameworkId
            ? { projectId: { in: ids } }
            : { OR: [{ project: { organizationId } }, { projectId: null, uploadedBy: { organizationId } }] },
        ],
      },
      select: { controlId: true },
    }),
    prisma.soaControl.findMany({ where: { organizationId }, orderBy: { controlCode: 'asc' } }),
  ]);

  // A.5.2 comes before A.5.10
  const byCode = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
  controls.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || byCode(a.code, b.code));
  soa.sort((a, b) => byCode(a.controlCode, b.controlCode));

  const proven = new Set(evidence.map((e) => e.controlId));
  const worked = new Set(tasks.filter((t) => t.status !== 'CANCELLED').map((t) => t.controlId));
  const byStandard = standards
    .map((id) => {
      const own = controls.filter((x) => x.frameworkId === id);
      const name = frameworks.find((f) => f.id === id)?.name ?? own[0]?.framework?.name ?? projects.find((p) => p.frameworkId === id)?.framework?.name ?? '—';
      const withEvidence = own.filter((x) => proven.has(x.id)).length;
      const gaps = own.filter((x) => !proven.has(x.id) && !worked.has(x.id));
      return { name, total: own.length, withEvidence, inProgress: own.length - withEvidence - gaps.length, gaps, projects: projects.filter((p) => p.frameworkId === id) };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const totalControls = byStandard.reduce((s, x) => s + x.total, 0);
  const totalProven = byStandard.reduce((s, x) => s + x.withEvidence, 0);
  const totalGaps = byStandard.reduce((s, x) => s + x.gaps.length, 0);
  const s = soaScore(soa);
  const soaGaps = soa.filter((x) => x.applicable && x.status !== 'IMPLEMENTED');
  const excluded = soa.filter((x) => !x.applicable);
  const unjustified = excluded.filter((x) => !x.justification);
  const lateSoa = soaGaps.filter((x) => x.targetDate && x.targetDate < today);

  const summary = [
    byStandard.length
      ? tr('Normas com projetos: {n}. Controlos com evidência aprovada e válida: {proven} de {total}.', { n: byStandard.length, proven: totalProven, total: totalControls })
      : tr('Não há projetos ligados a uma norma para os filtros escolhidos.'),
    tr('Controlos sem tarefa nem evidência: {n}.', { n: totalGaps }),
    soa.length
      ? tr('Declaração de Aplicabilidade: {score}% de implementação nos {applicable} controlos aplicáveis; {excluded} excluídos.', { score: s.score, applicable: s.applicable, excluded: excluded.length })
      : tr('A Declaração de Aplicabilidade ainda não foi iniciada.'),
  ];

  const kpis: Kpi[] = [
    { label: tr('Normas'), value: byStandard.length },
    { label: tr('Cobertura por evidência'), value: totalControls ? `${percent(totalProven, totalControls)}%` : '—' },
    { label: tr('Controlos sem trabalho'), value: totalGaps, tone: goodWhenZero(totalGaps, 'serious') },
    { label: tr('Implementação da SoA'), value: soa.length ? `${s.score}%` : '—', tone: soa.length ? scoreTone(s.score) : 'neutral' },
    { label: tr('Controlos SoA por concluir'), value: soaGaps.length, tone: goodWhenZero(soaGaps.length) },
    { label: tr('Exclusões sem justificação'), value: unjustified.length, tone: goodWhenZero(unjustified.length, 'critical') },
  ];

  const sections: Section[] = [
    {
      title: tr('Pontos que pedem atenção'),
      blocks: [attentionBlock([
        ['Controlos das normas sem tarefa nem evidência', totalGaps, 'Atribuir tarefa ou juntar evidência'],
        ['Controlos SoA com a data alvo ultrapassada', lateSoa.length, 'Atualizar o estado ou a data'],
        ['Exclusões da SoA sem justificação', unjustified.length, 'Escrever a justificação'],
      ], tr, 'Nada a assinalar.')],
    },
    {
      title: tr('Cobertura por norma'),
      blocks: [
        {
          kind: 'bars', title: tr('Controlos com evidência aprovada e válida'), suffix: '%', max: 100,
          bars: byStandard.filter((x) => x.total).map((x) => ({ label: x.name, value: percent(x.withEvidence, x.total) })),
          empty: tr('Sem controlos para mostrar.'),
        },
        {
          kind: 'table',
          columns: [col(tr('Norma'), 3), col(tr('Controlos'), 1), col(tr('Com evidência'), 1.1), col(tr('Só com tarefas'), 1.1), col(tr('Sem trabalho'), 1.1), col(tr('Projetos'), 1)],
          rows: byStandard.map((x) => [x.name, x.total, x.withEvidence, x.inProgress, x.gaps.length, x.projects.length]),
          empty: tr('Sem normas no âmbito.'),
        },
        {
          kind: 'table', title: tr('Projetos'),
          columns: [col(tr('Projeto'), 3), col(tr('Norma'), 2.4), col(tr('Estado'), 1.2), col(tr('Progresso'), 1)],
          rows: projects.map((p) => [p.name, p.framework?.name ?? '—', tr.label(PROJECT_STATUS_PT, p.status), `${Math.round(p.complianceScore ?? 0)}%`]),
          empty: tr('Sem projetos no âmbito.'),
        },
      ],
    },
    {
      title: tr('Lacunas de controlos'),
      blocks: byStandard.length
        ? byStandard.map((x) => ({
            kind: 'table' as const,
            title: `${x.name} · ${tr('sem tarefa nem evidência')}`,
            columns: [col(tr('Código'), 1), col(tr('Controlo'), 5)],
            rows: x.gaps.map((g) => [g.code, g.title]),
            empty: tr(x.total ? 'Todos os controlos têm tarefa ou evidência.' : 'Esta norma não tem controlos registados.'),
          }))
        : [{ kind: 'text' as const, text: tr('Sem normas no âmbito.') }],
    },
    {
      title: tr('Declaração de Aplicabilidade'),
      blocks: soa.length
        ? [
            { kind: 'bars', title: tr('Controlos por estado'), bars: countBars(soa.map((x) => ({ status: x.applicable ? x.status : 'NOT_APPLICABLE' })), 'status', SOA_STATUS_PT, tr), empty: tr('Sem controlos.') },
            {
              kind: 'bars', title: tr('Implementação por tema'), suffix: '%', max: 100,
              bars: [...new Set(soa.map((x) => x.theme))].map((theme) => ({ label: THEME_PT[theme] ? tr(THEME_PT[theme]) : theme, value: soaScore(soa.filter((x) => x.theme === theme)).score })),
              empty: tr('Sem controlos.'),
            },
            {
              kind: 'table', title: tr('Controlos aplicáveis por concluir'),
              columns: [col(tr('Código'), 0.8), col(tr('Controlo'), 3), col(tr('Estado'), 1.5), col(tr('Responsável'), 1.4), col(tr('Data alvo'), 1)],
              rows: soaGaps.map((x) => [x.controlCode, x.title, tr.label(SOA_STATUS_PT, x.status), x.owner ?? '—', tr.day(x.targetDate)]),
              empty: tr('Todos os controlos aplicáveis estão implementados.'),
            },
            {
              kind: 'table', title: tr('Controlos excluídos'),
              columns: [col(tr('Código'), 0.8), col(tr('Controlo'), 2.6), col(tr('Justificação'), 3.4)],
              rows: excluded.map((x) => [x.controlCode, x.title, x.justification || tr('Sem justificação')]),
              empty: tr('Nenhum controlo excluído.'),
            },
          ]
        : [{ kind: 'text', text: tr('A Declaração de Aplicabilidade ainda não foi iniciada.') }],
    },
  ];

  const framework = frameworkId ? frameworks.find((f) => f.id === frameworkId)?.name ?? byStandard[0]?.name : undefined;
  return document(c, 'FRAMEWORK_STATUS', { summary, kpis, sections }, [
    { label: tr('Projeto'), value: projectId ? projects[0]?.name ?? '—' : tr('Todos') },
    { label: tr('Norma'), value: framework ?? tr('Todas') },
  ], [
    tr('Um controlo conta como coberto quando a organização tem uma evidência aprovada e não expirada ligada a ele.'),
    tr('A Declaração de Aplicabilidade é a da organização e não muda com os filtros de projeto ou norma.'),
  ]);
}

// ── Vendors ───────────────────────────────────────────────────

export const VENDOR_STATUS_PT: Record<string, string> = {
  ACTIVE: 'Ativo', INACTIVE: 'Inativo', UNDER_REVIEW: 'Em avaliação', TERMINATED: 'Terminado',
};

export async function vendorRisk(c: Ctx): Promise<ReportDoc> {
  const { prisma, organizationId, tr, today } = c;
  const vendors = await prisma.vendor.findMany({
    where: { organizationId },
    include: {
      assessments: { orderBy: { createdAt: 'desc' }, take: 1 },
      questionnaires: { select: { title: true, status: true, score: true, expiresAt: true, completedAt: true, createdAt: true }, orderBy: { createdAt: 'desc' } },
    },
    orderBy: [{ name: 'asc' }],
  });
  const live = vendors.filter((v) => v.status !== 'TERMINATED');
  const high = live.filter((v) => ['CRITICAL', 'HIGH'].includes(v.riskLevel));
  const in90 = new Date(today.getTime() + 90 * DAY_MS);
  const ending = live.filter((v) => v.contractEnd && v.contractEnd >= today && v.contractEnd <= in90);
  const ended = live.filter((v) => v.status === 'ACTIVE' && v.contractEnd && v.contractEnd < today);
  const lateReview = live.filter((v) => v.nextReviewAt && v.nextReviewAt < today);
  const never = live.filter((v) => !v.lastAssessedAt && !v.assessments.length);
  const highNever = high.filter((v) => never.includes(v));
  const questionnaires = live.flatMap((v) => v.questionnaires.map((q) => ({ ...q, vendor: v.name })));
  const lapsed = (q: { status: string; expiresAt: Date | null; completedAt: Date | null }) =>
    !q.completedAt && (q.status === 'EXPIRED' || (!!q.expiresAt && q.expiresAt < today));
  const unanswered = questionnaires.filter((q) => !q.completedAt && !lapsed(q));
  const expired = questionnaires.filter(lapsed);
  const processors = live.filter((v) => v.dataProcessor);

  const order = (v: { riskLevel: string }) => LEVELS.indexOf(v.riskLevel as any);
  const ranked = [...live].sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name));
  const columns = [col(tr('Fornecedor'), 2.4), col(tr('Categoria'), 1.3), col(tr('Risco'), 0.9), col(tr('Estado'), 1.2), col(tr('Subcontratante'), 1), col(tr('Última avaliação'), 1.2), col(tr('Próxima revisão'), 1.2), col(tr('Fim do contrato'), 1.2)];
  const rows = (list: typeof live) =>
    list.map((v) => [
      v.name, tr.label(VENDOR_CATEGORY_PT, v.category), tr.label(RISK_LEVEL_PT, v.riskLevel), tr.label(VENDOR_STATUS_PT, v.status), v.dataProcessor ? tr('Sim') : tr('Não'),
      tr.day(v.lastAssessedAt ?? v.assessments[0]?.createdAt), tr.day(v.nextReviewAt), tr.day(v.contractEnd),
    ]);

  const summary = vendors.length
    ? [
        tr('Fornecedores em acompanhamento: {n}, dos quais {high} de risco crítico ou alto e {processors} subcontratantes de dados pessoais.', { n: live.length, high: high.length, processors: processors.length }),
        tr('Nunca avaliados: {never}. Revisões em atraso: {late}. Contratos a terminar em 90 dias: {ending}.', { never: never.length, late: lateReview.length, ending: ending.length }),
      ]
    : [tr('Não há fornecedores registados.')];

  const kpis: Kpi[] = [
    { label: tr('Fornecedores'), value: live.length },
    { label: tr('Risco crítico/alto'), value: high.length, tone: goodWhenZero(high.length, 'serious') },
    { label: tr('Subcontratantes'), value: processors.length },
    { label: tr('Nunca avaliados'), value: never.length, tone: goodWhenZero(never.length) },
    { label: tr('Revisões em atraso'), value: lateReview.length, tone: goodWhenZero(lateReview.length, 'critical') },
    { label: tr('Questionários por responder'), value: unanswered.length, tone: goodWhenZero(unanswered.length) },
  ];

  const sections: Section[] = [
    {
      title: tr('Pontos que pedem atenção'),
      blocks: [attentionBlock([
        ['Fornecedores de risco crítico ou alto nunca avaliados', highNever.length, 'Avaliar com prioridade'],
        ['Revisões de fornecedor em atraso', lateReview.length, 'Fazer a revisão e marcar a próxima'],
        ['Contratos ativos com a data de fim ultrapassada', ended.length, 'Renovar ou terminar'],
        ['Contratos a terminar em 90 dias', ending.length, 'Decidir a renovação'],
        ['Questionários por responder', unanswered.length, 'Insistir com o fornecedor'],
        ['Questionários expirados sem resposta', expired.length, 'Enviar um novo'],
      ], tr, 'Nada a assinalar.')],
    },
    {
      title: tr('Distribuição'),
      blocks: [
        { kind: 'bars', title: tr('Fornecedores por nível de risco'), bars: LEVELS.map((l) => ({ label: tr(RISK_LEVEL_PT[l]), value: live.filter((v) => v.riskLevel === l).length, tone: LEVEL_TONE[l] })), empty: tr('Sem fornecedores.') },
        { kind: 'bars', title: tr('Fornecedores por categoria'), bars: groupBars(live, (v) => tr.label(VENDOR_CATEGORY_PT, v.category)), empty: tr('Sem fornecedores.') },
      ],
    },
    { title: tr('Fornecedores de risco crítico ou alto'), blocks: [{ kind: 'table', columns, rows: rows(ranked.filter((v) => high.includes(v))), empty: tr('Sem fornecedores de risco crítico ou alto.') }] },
    { title: tr('Registo de fornecedores'), blocks: [{ kind: 'table', columns, rows: rows(ranked), empty: tr('Sem fornecedores.') }] },
    {
      title: tr('Questionários de avaliação'),
      blocks: [{
        kind: 'table',
        columns: [col(tr('Fornecedor'), 2), col(tr('Questionário'), 2.6), col(tr('Respondido em'), 1.2), col(tr('Validade'), 1.2), col(tr('Pontuação'), 1)],
        rows: questionnaires.map((q) => [q.vendor, q.title, q.completedAt ? tr.day(q.completedAt) : tr(lapsed(q) ? 'Expirado sem resposta' : 'Por responder'), tr.day(q.expiresAt), q.score ?? '—']),
        empty: tr('Nenhum questionário enviado.'),
      }],
    },
    {
      title: tr('Subcontratantes de dados pessoais'),
      blocks: [{
        kind: 'table',
        columns: [col(tr('Fornecedor'), 2.2), col(tr('Dados partilhados'), 3.4), col(tr('Países'), 1.8)],
        rows: processors.map((v) => [v.name, v.dataShared ?? '—', v.countries ?? '—']),
        empty: tr('Nenhum fornecedor marcado como subcontratante.'),
      }],
    },
  ];

  return document(c, 'VENDOR_RISK', { summary, kpis, sections }, [], [
    tr('Os fornecedores terminados ficam fora das contagens.'),
  ]);
}

// ── Policies ──────────────────────────────────────────────────

/** Vendor categories are stored in English; the ones offered by the page have a name in each language. */
export const VENDOR_CATEGORY_PT: Record<string, string> = {
  Technology: 'Tecnologia', 'Cloud Services': 'Serviços cloud', Security: 'Segurança', Legal: 'Jurídico', Finance: 'Finanças',
  HR: 'Recursos humanos', Marketing: 'Marketing', Logistics: 'Logística', Consulting: 'Consultoria', Other: 'Outro',
};
export const POLICY_STATUS_PT: Record<string, string> = { DRAFT: 'Rascunho', IN_REVIEW: 'Em revisão', APPROVED: 'Aprovada', ARCHIVED: 'Arquivada' };
export const POLICY_CATEGORY_PT: Record<string, string> = {
  INFORMATION_SECURITY: 'Segurança da informação', DATA_PROTECTION: 'Proteção de dados', BUSINESS_CONTINUITY: 'Continuidade de negócio',
  HUMAN_RESOURCES: 'Recursos humanos', PHYSICAL_SECURITY: 'Segurança física', ACCESS_CONTROL: 'Controlo de acessos',
  INCIDENT_MANAGEMENT: 'Gestão de incidentes', SUPPLIER_MANAGEMENT: 'Gestão de fornecedores', COMPLIANCE: 'Conformidade',
  OPERATIONAL: 'Operacional', FINANCE: 'Financeira', OTHER: 'Outra',
};

export async function policyStatus(c: Ctx): Promise<ReportDoc> {
  const { prisma, organizationId, tr, today } = c;
  const [policies, people] = await Promise.all([
    prisma.policy.findMany({
      where: { organizationId },
      select: {
        id: true, title: true, status: true, category: true, version: true, approvedAt: true, reviewDate: true, expiresAt: true,
        owner: { select: { firstName: true, lastName: true } },
        acknowledgments: { select: { userId: true, policyVersion: true } },
      },
      orderBy: { title: 'asc' },
    }),
    prisma.user.findMany({
      where: { organizationId, status: 'ACTIVE', role: { notIn: ['SUPPORT', 'SUPER_ADMIN'] } },
      select: { id: true, firstName: true, lastName: true },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    }),
  ]);

  const live = policies.filter((p) => p.status !== 'ARCHIVED');
  const approved = live.filter((p) => p.status === 'APPROVED');
  const in30 = new Date(today.getTime() + 30 * DAY_MS);
  const lateReview = live.filter((p) => p.reviewDate && p.reviewDate < today);
  const soonReview = live.filter((p) => p.reviewDate && p.reviewDate >= today && p.reviewDate <= in30);
  const expired = live.filter((p) => p.expiresAt && p.expiresAt < today);

  const known = new Set(people.map((u) => u.id));
  // Only an acknowledgement of the version in force counts.
  const readBy = approved.map((p) => {
    const ids = new Set(p.acknowledgments.filter((a) => known.has(a.userId) && (!a.policyVersion || a.policyVersion === p.version)).map((a) => a.userId));
    return { policy: p, ids };
  });
  const expected = approved.length * people.length;
  const given = readBy.reduce((sum, x) => sum + x.ids.size, 0);
  const rate = percent(given, expected);
  const pendingByPerson = people
    .map((u) => ({ name: person(u), missing: readBy.filter((x) => !x.ids.has(u.id)).length }))
    .filter((x) => x.missing > 0)
    .sort((a, b) => b.missing - a.missing || a.name.localeCompare(b.name));

  const summary = policies.length
    ? [
        tr('Políticas em vigor ou em preparação: {n}, das quais {approved} aprovadas.', { n: live.length, approved: approved.length }),
        expected
          ? tr('Aceitação das políticas aprovadas: {rate}% ({given} de {expected} aceitações esperadas, com {people} utilizadores ativos).', { rate, given, expected, people: people.length })
          : tr('Não há políticas aprovadas ou utilizadores ativos para medir a aceitação.'),
        tr('Revisões em atraso: {late}. A rever nos próximos 30 dias: {soon}.', { late: lateReview.length, soon: soonReview.length }),
      ]
    : [tr('Não há políticas registadas.')];

  const kpis: Kpi[] = [
    { label: tr('Políticas'), value: live.length },
    { label: tr('Aprovadas'), value: approved.length },
    { label: tr('Aceitação'), value: expected ? `${rate}%` : '—', tone: expected ? scoreTone(rate) : 'neutral' },
    { label: tr('Revisões em atraso'), value: lateReview.length, tone: goodWhenZero(lateReview.length, 'critical') },
    { label: tr('A rever (30 dias)'), value: soonReview.length, tone: goodWhenZero(soonReview.length) },
    { label: tr('Pessoas em falta'), value: pendingByPerson.length, tone: goodWhenZero(pendingByPerson.length) },
  ];

  const sections: Section[] = [
    {
      title: tr('Pontos que pedem atenção'),
      blocks: [attentionBlock([
        ['Políticas com a revisão em atraso', lateReview.length, 'Rever e aprovar a nova versão'],
        ['Políticas fora de validade', expired.length, 'Substituir ou arquivar'],
        ['Políticas ainda por aprovar', live.length - approved.length, 'Concluir a aprovação'],
        ['Pessoas com aceitações em falta', pendingByPerson.length, 'Pedir a leitura e aceitação'],
      ], tr, 'Nada a assinalar.')],
    },
    {
      title: tr('Distribuição'),
      blocks: [
        { kind: 'bars', title: tr('Políticas por estado'), bars: countBars(policies, 'status', POLICY_STATUS_PT, tr), empty: tr('Sem políticas.') },
        { kind: 'bars', title: tr('Políticas por área'), bars: countBars(live, 'category', POLICY_CATEGORY_PT, tr), empty: tr('Sem políticas.') },
      ],
    },
    {
      title: tr('Registo de políticas'),
      blocks: [{
        kind: 'table',
        columns: [col(tr('Política'), 2.8), col(tr('Área'), 1.6), col(tr('Versão'), 0.7), col(tr('Estado'), 1.1), col(tr('Responsável'), 1.4), col(tr('Aprovada em'), 1.1), col(tr('Próxima revisão'), 1.1)],
        rows: live.map((p) => [p.title, tr.label(POLICY_CATEGORY_PT, p.category), p.version, tr.label(POLICY_STATUS_PT, p.status), person(p.owner), tr.day(p.approvedAt), tr.day(p.reviewDate)]),
        empty: tr('Sem políticas.'),
      }],
    },
    {
      title: tr('Aceitação'),
      blocks: [
        {
          kind: 'table', title: tr('Por política aprovada'),
          columns: [col(tr('Política'), 3.4), col(tr('Versão'), 0.8), col(tr('Aceitaram'), 1), col(tr('Em falta'), 1), col(tr('Aceitação'), 1)],
          rows: readBy.map((x) => [x.policy.title, x.policy.version, x.ids.size, people.length - x.ids.size, `${percent(x.ids.size, people.length)}%`]),
          empty: tr('Sem políticas aprovadas.'),
        },
        {
          kind: 'table', title: tr('Pessoas com aceitações em falta'),
          columns: [col(tr('Pessoa'), 3), col(tr('Políticas por aceitar'), 1.4)],
          rows: pendingByPerson.map((x) => [x.name, x.missing]),
          empty: tr('Ninguém tem aceitações em falta.'),
        },
      ],
    },
  ];

  return document(c, 'POLICY_STATUS', { summary, kpis, sections }, [], [
    tr('A aceitação conta os utilizadores ativos da aplicação e apenas a versão em vigor de cada política aprovada.'),
  ]);
}

register({
  'Esta norma não tem controlos registados.': ['This standard has no controls recorded.', 'Esta norma no tiene controles registrados.', 'Aucun contrôle n’est enregistré pour cette norme.'],
  'Questionários expirados sem resposta': ['Questionnaires expired without an answer', 'Cuestionarios caducados sin respuesta', 'Questionnaires expirés sans réponse'],
  'Enviar um novo': ['Send a new one', 'Enviar uno nuevo', 'En envoyer un nouveau'],
  'Expirado sem resposta': ['Expired, unanswered', 'Caducado sin respuesta', 'Expiré sans réponse'],
  'Pessoas em falta': ['People missing', 'Personas pendientes', 'Personnes en attente'],
  'Implementado': ['Implemented', 'Implantado', 'Mis en œuvre'],
  'Parcialmente implementado': ['Partially implemented', 'Parcialmente implantado', 'Partiellement mis en œuvre'],
  'Planeado': ['Planned', 'Planificado', 'Planifié'],
  'Por iniciar': ['Not started', 'Sin iniciar', 'Non démarré'],
  'Não aplicável': ['Not applicable', 'No aplicable', 'Non applicable'],
  'Organizacionais': ['Organisational', 'Organizativos', 'Organisationnels'],
  'Pessoas': ['People', 'Personas', 'Personnes'],
  'Físicos': ['Physical', 'Físicos', 'Physiques'],
  'Tecnológicos': ['Technological', 'Tecnológicos', 'Technologiques'],
  'Organização': ['Organisation', 'Organización', 'Organisation'],
  'Normas com projetos: {n}. Controlos com evidência aprovada e válida: {proven} de {total}.': ['Standards with projects: {n}. Controls with approved and valid evidence: {proven} of {total}.', 'Normas con proyectos: {n}. Controles con evidencia aprobada y vigente: {proven} de {total}.', 'Normes avec projets : {n}. Contrôles avec une preuve approuvée et valide : {proven} sur {total}.'],
  'Não há projetos ligados a uma norma para os filtros escolhidos.': ['No projects linked to a standard for the chosen filters.', 'No hay proyectos vinculados a una norma para los filtros elegidos.', 'Aucun projet lié à une norme pour les filtres choisis.'],
  'Controlos sem tarefa nem evidência: {n}.': ['Controls with neither task nor evidence: {n}.', 'Controles sin tarea ni evidencia: {n}.', 'Contrôles sans tâche ni preuve : {n}.'],
  'Declaração de Aplicabilidade: {score}% de implementação nos {applicable} controlos aplicáveis; {excluded} excluídos.': ['Statement of Applicability: {score}% implemented across the {applicable} applicable controls; {excluded} excluded.', 'Declaración de Aplicabilidad: {score}% de implantación en los {applicable} controles aplicables; {excluded} excluidos.', 'Déclaration d’applicabilité : {score} % de mise en œuvre sur les {applicable} contrôles applicables ; {excluded} exclus.'],
  'A Declaração de Aplicabilidade ainda não foi iniciada.': ['The Statement of Applicability has not been started yet.', 'La Declaración de Aplicabilidad aún no se ha iniciado.', 'La déclaration d’applicabilité n’a pas encore été commencée.'],
  'Normas': ['Standards', 'Normas', 'Normes'],
  'Cobertura por evidência': ['Evidence coverage', 'Cobertura por evidencia', 'Couverture par preuve'],
  'Controlos sem trabalho': ['Controls with no work', 'Controles sin trabajo', 'Contrôles sans travail'],
  'Implementação da SoA': ['SoA implementation', 'Implantación de la SoA', 'Mise en œuvre de la SoA'],
  'Controlos SoA por concluir': ['SoA controls to complete', 'Controles SoA por completar', 'Contrôles SoA à terminer'],
  'Exclusões sem justificação': ['Exclusions without justification', 'Exclusiones sin justificación', 'Exclusions sans justification'],
  'Controlos das normas sem tarefa nem evidência': ['Controls of the standards with neither task nor evidence', 'Controles de las normas sin tarea ni evidencia', 'Contrôles des normes sans tâche ni preuve'],
  'Atribuir tarefa ou juntar evidência': ['Assign a task or add evidence', 'Asignar tarea o añadir evidencia', 'Attribuer une tâche ou ajouter une preuve'],
  'Controlos SoA com a data alvo ultrapassada': ['SoA controls past their target date', 'Controles SoA con la fecha objetivo superada', 'Contrôles SoA dont la date cible est dépassée'],
  'Atualizar o estado ou a data': ['Update the status or the date', 'Actualizar el estado o la fecha', 'Mettre à jour l’état ou la date'],
  'Exclusões da SoA sem justificação': ['SoA exclusions without justification', 'Exclusiones de la SoA sin justificación', 'Exclusions de la SoA sans justification'],
  'Escrever a justificação': ['Write the justification', 'Escribir la justificación', 'Rédiger la justification'],
  'Nada a assinalar.': ['Nothing to report.', 'Nada que señalar.', 'Rien à signaler.'],
  'Cobertura por norma': ['Coverage by standard', 'Cobertura por norma', 'Couverture par norme'],
  'Controlos com evidência aprovada e válida': ['Controls with approved and valid evidence', 'Controles con evidencia aprobada y vigente', 'Contrôles avec une preuve approuvée et valide'],
  'Sem controlos para mostrar.': ['No controls to show.', 'Sin controles que mostrar.', 'Aucun contrôle à afficher.'],
  'Controlos': ['Controls', 'Controles', 'Contrôles'],
  'Com evidência': ['With evidence', 'Con evidencia', 'Avec preuve'],
  'Só com tarefas': ['Tasks only', 'Solo con tareas', 'Tâches seulement'],
  'Sem trabalho': ['No work', 'Sin trabajo', 'Sans travail'],
  'Sem normas no âmbito.': ['No standards in scope.', 'Sin normas en el alcance.', 'Aucune norme dans le périmètre.'],
  'Lacunas de controlos': ['Control gaps', 'Brechas de controles', 'Écarts de contrôles'],
  'sem tarefa nem evidência': ['neither task nor evidence', 'sin tarea ni evidencia', 'sans tâche ni preuve'],
  'Código': ['Code', 'Código', 'Code'],
  'Controlo': ['Control', 'Control', 'Contrôle'],
  'Todos os controlos têm tarefa ou evidência.': ['Every control has a task or evidence.', 'Todos los controles tienen tarea o evidencia.', 'Chaque contrôle a une tâche ou une preuve.'],
  'Declaração de Aplicabilidade': ['Statement of Applicability', 'Declaración de Aplicabilidad', 'Déclaration d’applicabilité'],
  'Controlos por estado': ['Controls by status', 'Controles por estado', 'Contrôles par état'],
  'Sem controlos.': ['No controls.', 'Sin controles.', 'Aucun contrôle.'],
  'Implementação por tema': ['Implementation by theme', 'Implantación por tema', 'Mise en œuvre par thème'],
  'Controlos aplicáveis por concluir': ['Applicable controls to complete', 'Controles aplicables por completar', 'Contrôles applicables à terminer'],
  'Todos os controlos aplicáveis estão implementados.': ['Every applicable control is implemented.', 'Todos los controles aplicables están implantados.', 'Tous les contrôles applicables sont mis en œuvre.'],
  'Controlos excluídos': ['Excluded controls', 'Controles excluidos', 'Contrôles exclus'],
  'Justificação': ['Justification', 'Justificación', 'Justification'],
  'Sem justificação': ['No justification', 'Sin justificación', 'Sans justification'],
  'Nenhum controlo excluído.': ['No control excluded.', 'Ningún control excluido.', 'Aucun contrôle exclu.'],
  'Um controlo conta como coberto quando a organização tem uma evidência aprovada e não expirada ligada a ele.': ['A control counts as covered when the organisation has approved, unexpired evidence linked to it.', 'Un control cuenta como cubierto cuando la organización tiene una evidencia aprobada y no caducada vinculada a él.', 'Un contrôle est considéré couvert lorsque l’organisation a une preuve approuvée et non expirée qui lui est liée.'],
  'A Declaração de Aplicabilidade é a da organização e não muda com os filtros de projeto ou norma.': ['The Statement of Applicability is the organisation’s and does not change with the project or standard filters.', 'La Declaración de Aplicabilidad es la de la organización y no cambia con los filtros de proyecto o norma.', 'La déclaration d’applicabilité est celle de l’organisation et ne change pas avec les filtres de projet ou de norme.'],
  'Inativo': ['Inactive', 'Inactivo', 'Inactif'],
  'Em avaliação': ['Under assessment', 'En evaluación', 'En évaluation'],
  'Terminado': ['Terminated', 'Finalizado', 'Résilié'],
  'Fornecedor': ['Vendor', 'Proveedor', 'Fournisseur'],
  'Subcontratante': ['Processor', 'Encargado', 'Sous-traitant'],
  'Última avaliação': ['Last assessment', 'Última evaluación', 'Dernière évaluation'],
  'Próxima revisão': ['Next review', 'Próxima revisión', 'Prochaine revue'],
  'Fim do contrato': ['Contract end', 'Fin del contrato', 'Fin du contrat'],
  'Sim': ['Yes', 'Sí', 'Oui'],
  'Não': ['No', 'No', 'Non'],
  'Fornecedores em acompanhamento: {n}, dos quais {high} de risco crítico ou alto e {processors} subcontratantes de dados pessoais.': ['Vendors being followed: {n}, of which {high} are critical or high risk and {processors} process personal data.', 'Proveedores en seguimiento: {n}, de ellos {high} de riesgo crítico o alto y {processors} encargados de datos personales.', 'Fournisseurs suivis : {n}, dont {high} à risque critique ou élevé et {processors} sous-traitants de données personnelles.'],
  'Nunca avaliados: {never}. Revisões em atraso: {late}. Contratos a terminar em 90 dias: {ending}.': ['Never assessed: {never}. Overdue reviews: {late}. Contracts ending within 90 days: {ending}.', 'Nunca evaluados: {never}. Revisiones atrasadas: {late}. Contratos que terminan en 90 días: {ending}.', 'Jamais évalués : {never}. Revues en retard : {late}. Contrats prenant fin sous 90 jours : {ending}.'],
  'Não há fornecedores registados.': ['No vendors recorded.', 'No hay proveedores registrados.', 'Aucun fournisseur enregistré.'],
  'Fornecedores': ['Vendors', 'Proveedores', 'Fournisseurs'],
  'Risco crítico/alto': ['Critical/high risk', 'Riesgo crítico/alto', 'Risque critique/élevé'],
  'Subcontratantes': ['Processors', 'Encargados', 'Sous-traitants'],
  'Nunca avaliados': ['Never assessed', 'Nunca evaluados', 'Jamais évalués'],
  'Revisões em atraso': ['Overdue reviews', 'Revisiones atrasadas', 'Revues en retard'],
  'Questionários por responder': ['Questionnaires unanswered', 'Cuestionarios sin responder', 'Questionnaires sans réponse'],
  'Fornecedores de risco crítico ou alto nunca avaliados': ['Critical or high risk vendors never assessed', 'Proveedores de riesgo crítico o alto nunca evaluados', 'Fournisseurs à risque critique ou élevé jamais évalués'],
  'Avaliar com prioridade': ['Assess as a priority', 'Evaluar con prioridad', 'Évaluer en priorité'],
  'Revisões de fornecedor em atraso': ['Overdue vendor reviews', 'Revisiones de proveedor atrasadas', 'Revues fournisseur en retard'],
  'Fazer a revisão e marcar a próxima': ['Do the review and set the next one', 'Hacer la revisión y fijar la siguiente', 'Effectuer la revue et planifier la suivante'],
  'Contratos ativos com a data de fim ultrapassada': ['Active contracts past their end date', 'Contratos activos con la fecha de fin superada', 'Contrats actifs dont la date de fin est dépassée'],
  'Renovar ou terminar': ['Renew or terminate', 'Renovar o finalizar', 'Renouveler ou résilier'],
  'Contratos a terminar em 90 dias': ['Contracts ending within 90 days', 'Contratos que terminan en 90 días', 'Contrats prenant fin sous 90 jours'],
  'Decidir a renovação': ['Decide on renewal', 'Decidir la renovación', 'Décider du renouvellement'],
  'Insistir com o fornecedor': ['Chase the vendor', 'Insistir al proveedor', 'Relancer le fournisseur'],
  'Fornecedores por nível de risco': ['Vendors by risk level', 'Proveedores por nivel de riesgo', 'Fournisseurs par niveau de risque'],
  'Sem fornecedores.': ['No vendors.', 'Sin proveedores.', 'Aucun fournisseur.'],
  'Tecnologia': ['Technology', 'Tecnología', 'Technologie'],
  'Serviços cloud': ['Cloud services', 'Servicios en la nube', 'Services cloud'],
  'Segurança': ['Security', 'Seguridad', 'Sécurité'],
  'Jurídico': ['Legal', 'Jurídico', 'Juridique'],
  'Finanças': ['Finance', 'Finanzas', 'Finance'],
  'Marketing': ['Marketing', 'Marketing', 'Marketing'],
  'Logística': ['Logistics', 'Logística', 'Logistique'],
  'Consultoria': ['Consulting', 'Consultoría', 'Conseil'],
  'Outro': ['Other', 'Otro', 'Autre'],
  'Fornecedores por categoria': ['Vendors by category', 'Proveedores por categoría', 'Fournisseurs par catégorie'],
  'Fornecedores de risco crítico ou alto': ['Critical or high risk vendors', 'Proveedores de riesgo crítico o alto', 'Fournisseurs à risque critique ou élevé'],
  'Sem fornecedores de risco crítico ou alto.': ['No critical or high risk vendors.', 'Sin proveedores de riesgo crítico o alto.', 'Aucun fournisseur à risque critique ou élevé.'],
  'Registo de fornecedores': ['Vendor register', 'Registro de proveedores', 'Registre des fournisseurs'],
  'Questionários de avaliação': ['Assessment questionnaires', 'Cuestionarios de evaluación', 'Questionnaires d’évaluation'],
  'Questionário': ['Questionnaire', 'Cuestionario', 'Questionnaire'],
  'Respondido em': ['Answered on', 'Respondido el', 'Répondu le'],
  'Validade': ['Valid until', 'Vigencia', 'Validité'],
  'Pontuação': ['Score', 'Puntuación', 'Score'],
  'Por responder': ['Unanswered', 'Sin responder', 'Sans réponse'],
  'Nenhum questionário enviado.': ['No questionnaire sent.', 'Ningún cuestionario enviado.', 'Aucun questionnaire envoyé.'],
  'Subcontratantes de dados pessoais': ['Processors of personal data', 'Encargados de datos personales', 'Sous-traitants de données personnelles'],
  'Dados partilhados': ['Data shared', 'Datos compartidos', 'Données partagées'],
  'Países': ['Countries', 'Países', 'Pays'],
  'Nenhum fornecedor marcado como subcontratante.': ['No vendor marked as processor.', 'Ningún proveedor marcado como encargado.', 'Aucun fournisseur désigné comme sous-traitant.'],
  'Os fornecedores terminados ficam fora das contagens.': ['Terminated vendors are left out of the counts.', 'Los proveedores finalizados quedan fuera de los recuentos.', 'Les fournisseurs résiliés sont exclus des décomptes.'],
  'Arquivada': ['Archived', 'Archivada', 'Archivée'],
  'Segurança da informação': ['Information security', 'Seguridad de la información', 'Sécurité de l’information'],
  'Proteção de dados': ['Data protection', 'Protección de datos', 'Protection des données'],
  'Continuidade de negócio': ['Business continuity', 'Continuidad de negocio', 'Continuité d’activité'],
  'Recursos humanos': ['Human resources', 'Recursos humanos', 'Ressources humaines'],
  'Segurança física': ['Physical security', 'Seguridad física', 'Sécurité physique'],
  'Controlo de acessos': ['Access control', 'Control de accesos', 'Contrôle d’accès'],
  'Gestão de incidentes': ['Incident management', 'Gestión de incidentes', 'Gestion des incidents'],
  'Gestão de fornecedores': ['Supplier management', 'Gestión de proveedores', 'Gestion des fournisseurs'],
  'Conformidade': ['Compliance', 'Cumplimiento', 'Conformité'],
  'Operacional': ['Operational', 'Operativa', 'Opérationnelle'],
  'Financeira': ['Financial', 'Financiera', 'Financière'],
  'Outra': ['Other', 'Otra', 'Autre'],
  'Políticas em vigor ou em preparação: {n}, das quais {approved} aprovadas.': ['Policies in force or being prepared: {n}, of which {approved} approved.', 'Políticas vigentes o en preparación: {n}, de ellas {approved} aprobadas.', 'Politiques en vigueur ou en préparation : {n}, dont {approved} approuvées.'],
  'Aceitação das políticas aprovadas: {rate}% ({given} de {expected} aceitações esperadas, com {people} utilizadores ativos).': ['Acknowledgement of approved policies: {rate}% ({given} of {expected} expected, with {people} active users).', 'Aceptación de las políticas aprobadas: {rate}% ({given} de {expected} esperadas, con {people} usuarios activos).', 'Acceptation des politiques approuvées : {rate} % ({given} sur {expected} attendues, avec {people} utilisateurs actifs).'],
  'Não há políticas aprovadas ou utilizadores ativos para medir a aceitação.': ['There are no approved policies or active users to measure acknowledgement.', 'No hay políticas aprobadas ni usuarios activos para medir la aceptación.', 'Aucune politique approuvée ou utilisateur actif pour mesurer l’acceptation.'],
  'Revisões em atraso: {late}. A rever nos próximos 30 dias: {soon}.': ['Overdue reviews: {late}. Due for review within 30 days: {soon}.', 'Revisiones atrasadas: {late}. Por revisar en 30 días: {soon}.', 'Revues en retard : {late}. À revoir sous 30 jours : {soon}.'],
  'Não há políticas registadas.': ['No policies recorded.', 'No hay políticas registradas.', 'Aucune politique enregistrée.'],
  'Políticas': ['Policies', 'Políticas', 'Politiques'],
  'Aprovadas': ['Approved', 'Aprobadas', 'Approuvées'],
  'Aceitação': ['Acknowledgement', 'Aceptación', 'Acceptation'],
  'A rever (30 dias)': ['To review (30 days)', 'Por revisar (30 días)', 'À revoir (30 jours)'],
  'Pessoas com aceitações em falta': ['People with acknowledgements missing', 'Personas con aceptaciones pendientes', 'Personnes avec des acceptations manquantes'],
  'Políticas com a revisão em atraso': ['Policies overdue for review', 'Políticas con la revisión atrasada', 'Politiques dont la revue est en retard'],
  'Rever e aprovar a nova versão': ['Review and approve the new version', 'Revisar y aprobar la nueva versión', 'Réviser et approuver la nouvelle version'],
  'Políticas fora de validade': ['Policies past their validity', 'Políticas fuera de vigencia', 'Politiques arrivées à expiration'],
  'Substituir ou arquivar': ['Replace or archive', 'Sustituir o archivar', 'Remplacer ou archiver'],
  'Políticas ainda por aprovar': ['Policies still to approve', 'Políticas aún por aprobar', 'Politiques encore à approuver'],
  'Concluir a aprovação': ['Complete the approval', 'Completar la aprobación', 'Terminer l’approbation'],
  'Pedir a leitura e aceitação': ['Ask for reading and acknowledgement', 'Pedir la lectura y aceptación', 'Demander la lecture et l’acceptation'],
  'Políticas por estado': ['Policies by status', 'Políticas por estado', 'Politiques par état'],
  'Sem políticas.': ['No policies.', 'Sin políticas.', 'Aucune politique.'],
  'Políticas por área': ['Policies by area', 'Políticas por área', 'Politiques par domaine'],
  'Registo de políticas': ['Policy register', 'Registro de políticas', 'Registre des politiques'],
  'Política': ['Policy', 'Política', 'Politique'],
  'Área': ['Area', 'Área', 'Domaine'],
  'Versão': ['Version', 'Versión', 'Version'],
  'Aprovada em': ['Approved on', 'Aprobada el', 'Approuvée le'],
  'Por política aprovada': ['By approved policy', 'Por política aprobada', 'Par politique approuvée'],
  'Aceitaram': ['Acknowledged', 'Aceptaron', 'Ont accepté'],
  'Em falta': ['Missing', 'Pendientes', 'Manquantes'],
  'Sem políticas aprovadas.': ['No approved policies.', 'Sin políticas aprobadas.', 'Aucune politique approuvée.'],
  'Pessoa': ['Person', 'Persona', 'Personne'],
  'Políticas por aceitar': ['Policies to acknowledge', 'Políticas por aceptar', 'Politiques à accepter'],
  'Ninguém tem aceitações em falta.': ['Nobody has acknowledgements missing.', 'Nadie tiene aceptaciones pendientes.', 'Aucune acceptation manquante.'],
  'A aceitação conta os utilizadores ativos da aplicação e apenas a versão em vigor de cada política aprovada.': ['Acknowledgement counts the active users of the application and only the version in force of each approved policy.', 'La aceptación cuenta los usuarios activos de la aplicación y solo la versión vigente de cada política aprobada.', 'L’acceptation compte les utilisateurs actifs de l’application et uniquement la version en vigueur de chaque politique approuvée.'],
});
