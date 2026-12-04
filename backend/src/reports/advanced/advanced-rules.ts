// ── Advanced Reporting: what can go into a report and how periods are compared ──
import { BadRequestException } from '@nestjs/common';
import { oneOf, required, text } from '../../common/utils/input';
import { register } from '../report-i18n';

export const REPORTING_ADDON_KEY = 'advanced_reporting';

export type Direction = 'up' | 'down' | 'none'; // which way is an improvement

export const INDICATORS = [
  { key: 'compliance_score', label: 'Pontuação de conformidade', unit: '%', better: 'up' },
  { key: 'risks_open', label: 'Riscos em aberto', unit: '', better: 'down' },
  { key: 'risks_critical', label: 'Riscos críticos em aberto', unit: '', better: 'down' },
  { key: 'risks_high', label: 'Riscos altos em aberto', unit: '', better: 'down' },
  { key: 'tasks_open', label: 'Tarefas em aberto', unit: '', better: 'down' },
  { key: 'tasks_overdue', label: 'Tarefas em atraso', unit: '', better: 'down' },
  { key: 'evidence_coverage', label: 'Evidências válidas', unit: '%', better: 'up' },
  { key: 'evidence_expiring', label: 'Evidências a expirar em 30 dias', unit: '', better: 'down' },
  { key: 'audits_completed', label: 'Auditorias concluídas', unit: '', better: 'none' },
  { key: 'findings_open', label: 'Constatações em aberto', unit: '', better: 'down' },
  { key: 'capas_open', label: 'CAPA em aberto', unit: '', better: 'down' },
  { key: 'capas_overdue', label: 'CAPA em atraso', unit: '', better: 'down' },
  { key: 'incidents_open', label: 'Incidentes em aberto', unit: '', better: 'down' },
] as const satisfies ReadonlyArray<{ key: string; label: string; unit: '' | '%'; better: Direction }>;

export type IndicatorKey = (typeof INDICATORS)[number]['key'];
export type Values = Partial<Record<IndicatorKey, number>>;
export const INDICATOR_KEYS = INDICATORS.map((i) => i.key) as IndicatorKey[];

// Each list a report can include: its columns, the states it can be filtered by and the ways it can be ordered.
// `widths` are the relative column widths, in the order of the columns.
export const SECTIONS = {
  risks: {
    label: 'Riscos',
    columns: ['Título', 'Nível', 'Estado', 'Inerente', 'Residual', 'Responsável'],
    widths: [3, 1, 1.3, 1, 1, 1.5],
    statuses: ['IDENTIFIED', 'ASSESSED', 'MITIGATED', 'ACCEPTED', 'CLOSED'],
    sorts: ['score', 'title', 'created'],
    byProject: true,
  },
  tasks: {
    label: 'Tarefas',
    columns: ['Título', 'Projeto', 'Estado', 'Prioridade', 'Prazo', 'Responsável'],
    widths: [2.8, 1.7, 1.2, 1.1, 1.1, 1.4],
    statuses: ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE', 'CANCELLED'],
    sorts: ['due', 'title', 'created'],
    byProject: true,
  },
  evidence: {
    label: 'Evidências',
    columns: ['Título', 'Projeto', 'Estado', 'Expira em', 'Enviado por'],
    widths: [3, 2, 1.1, 1.1, 1.5],
    statuses: ['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED'],
    sorts: ['expires', 'title', 'created'],
    byProject: true,
  },
  audits: {
    label: 'Auditorias',
    columns: ['Título', 'Tipo', 'Estado', 'Início', 'Fim', 'Auditor principal', 'Constatações'],
    widths: [2.4, 1.4, 1.2, 1.1, 1.1, 1.4, 1.3],
    statuses: ['PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
    sorts: ['start', 'title', 'created'],
    byProject: true,
  },
  findings: {
    label: 'Constatações de auditoria',
    columns: ['Título', 'Auditoria', 'Gravidade', 'Estado', 'Prazo'],
    widths: [3, 2, 1.2, 1.2, 1.1],
    statuses: ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'ACCEPTED', 'CLOSED'],
    sorts: ['severity', 'due', 'title', 'created'],
    byProject: true,
  },
  capas: {
    label: 'Ações corretivas e preventivas (CAPA)',
    columns: ['Título', 'Estado', 'Prazo', 'Responsável'],
    widths: [3.5, 1.4, 1.1, 1.8],
    statuses: ['OPEN', 'IN_PROGRESS', 'PENDING_VERIFICATION', 'CLOSED', 'OVERDUE', 'CANCELLED'],
    sorts: ['due', 'title', 'created'],
    byProject: false,
  },
} as const;

export type SectionKey = keyof typeof SECTIONS;
export const SECTION_KEYS = Object.keys(SECTIONS) as SectionKey[];

/** The module a person needs, besides Reports, to put each list in a report. */
export const SECTION_MODULE: Record<SectionKey, string> = {
  risks: 'risks', tasks: 'tasks', evidence: 'evidence', audits: 'audits', findings: 'audits', capas: 'capa',
};

/** The same for the indicators; the compliance score belongs to no single module. */
export const INDICATOR_MODULE: Partial<Record<IndicatorKey, string>> = {
  risks_open: 'risks', risks_critical: 'risks', risks_high: 'risks',
  tasks_open: 'tasks', tasks_overdue: 'tasks',
  evidence_coverage: 'evidence', evidence_expiring: 'evidence',
  audits_completed: 'audits', findings_open: 'audits',
  capas_open: 'capa', capas_overdue: 'capa',
  incidents_open: 'nis2',
};

/** Every module a saved report shows something of. */
export const configModules = (config: Partial<Pick<ReportConfig, 'indicators' | 'sections'>>): string[] => [
  ...new Set([
    ...(config.sections ?? []).map((s) => SECTION_MODULE[s.key]),
    ...(config.indicators ?? []).flatMap((k) => INDICATOR_MODULE[k] ?? []),
  ]),
];

/** What is asked for a saved report that no longer exists: nothing says what it showed. */
export const ANY_CONFIG_MODULE: string[] = [...new Set([...Object.values(SECTION_MODULE), ...Object.values(INDICATOR_MODULE)])];

export const COMPARISONS = ['none', 'month', 'quarter', 'year'] as const;
export type Comparison = (typeof COMPARISONS)[number];

export const MAX_ROWS = 500;
const DEFAULT_ROWS = 100;

export interface SectionConfig {
  key: SectionKey;
  statuses: string[];
  projectId: string | null;
  sort: string;
  direction: 'asc' | 'desc';
  limit: number;
}

export interface ReportConfig {
  indicators: IndicatorKey[];
  sections: SectionConfig[];
  compare: Comparison;
}

const list = (v: unknown, label: string): unknown[] => {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > 50) throw new BadRequestException(`${label} inválido`);
  return v;
};

// The order of indicators and sections is the order they appear in the report.
export function parseConfig(input: unknown): ReportConfig {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new BadRequestException('Configuração inválida');
  const raw = input as Record<string, unknown>;

  const indicators = [...new Set(list(raw.indicators, 'indicators').map((k) => oneOf(k, INDICATOR_KEYS, 'Indicador') as IndicatorKey))];

  const sections: SectionConfig[] = [];
  for (const item of list(raw.sections, 'sections')) {
    const s = (item ?? {}) as Record<string, unknown>;
    const key = oneOf(s.key, SECTION_KEYS, 'Lista') as SectionKey;
    if (sections.some((x) => x.key === key)) throw new BadRequestException('Cada lista só pode entrar uma vez');
    const spec = SECTIONS[key];
    const limit = s.limit === undefined || s.limit === null || s.limit === '' ? DEFAULT_ROWS : Number(s.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_ROWS) {
      throw new BadRequestException(`O número de linhas vai de 1 a ${MAX_ROWS}`);
    }
    const sort = s.sort ? (oneOf(s.sort, spec.sorts as readonly string[], 'Ordem') as string) : spec.sorts[0];
    sections.push({
      key,
      statuses: [...new Set(list(s.statuses, 'statuses').map((v) => oneOf(v, spec.statuses as readonly string[], 'Estado') as string))],
      projectId: spec.byProject ? text(s.projectId, 100) || null : null,
      sort,
      // Scores and severities are read from the highest; dates and names from the first.
      direction: s.direction ? (oneOf(s.direction, ['asc', 'desc'] as const, 'Sentido') as 'asc' | 'desc') : sort === 'score' || sort === 'severity' ? 'desc' : 'asc',
      limit,
    });
  }

  if (!indicators.length && !sections.length) throw new BadRequestException('Escolha pelo menos um indicador ou uma lista');
  const compare = raw.compare ? (oneOf(raw.compare, COMPARISONS, 'Comparação') as Comparison) : 'none';
  return { indicators, sections, compare };
}

export const parseName = (v: unknown) => required(v, 'Nome', 200);

export const dayOf = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

// The same day one month, quarter or year before (the last day of the month when that day does not exist).
export function compareDate(today: Date, compare: Comparison): Date | null {
  if (compare === 'none') return null;
  const months = compare === 'month' ? 1 : compare === 'quarter' ? 3 : 12;
  const t = dayOf(today);
  const first = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(t.getUTCDate(), last)));
}

// A record taken up to this long before the wanted date still stands for it.
const TOLERANCE_DAYS = 7;

export function pickBaseline<T extends { day: Date }>(snapshots: T[], target: Date): T | null {
  const oldest = target.getTime() - TOLERANCE_DAYS * 86_400_000;
  return snapshots
    .filter((s) => s.day.getTime() <= target.getTime() && s.day.getTime() >= oldest)
    .sort((a, b) => b.day.getTime() - a.day.getTime())[0] ?? null;
}

export type Trend = 'better' | 'worse' | 'same' | 'neutral';

export function change(key: IndicatorKey, current: number, previous: number | undefined) {
  if (previous === undefined || previous === null) return null;
  const difference = current - previous;
  const better = INDICATORS.find((i) => i.key === key)!.better as Direction;
  const trend: Trend = difference === 0 ? 'same'
    : better === 'none' ? 'neutral'
    : (difference > 0) === (better === 'up') ? 'better' : 'worse';
  return { previous, difference, trend };
}

register({
  'Pontuação de conformidade': ['Compliance score', 'Puntuación de cumplimiento', 'Score de conformité'],
  'Riscos em aberto': ['Open risks', 'Riesgos abiertos', 'Risques ouverts'],
  'Riscos críticos em aberto': ['Open critical risks', 'Riesgos críticos abiertos', 'Risques critiques ouverts'],
  'Riscos altos em aberto': ['Open high risks', 'Riesgos altos abiertos', 'Risques élevés ouverts'],
  'Tarefas em aberto': ['Open tasks', 'Tareas abiertas', 'Tâches ouvertes'],
  'Tarefas em atraso': ['Overdue tasks', 'Tareas atrasadas', 'Tâches en retard'],
  'Evidências a expirar em 30 dias': ['Evidence expiring within 30 days', 'Evidencias que caducan en 30 días', 'Preuves expirant sous 30 jours'],
  'Constatações em aberto': ['Open findings', 'Hallazgos abiertos', 'Constats ouverts'],
  'CAPA em aberto': ['Open CAPA', 'CAPA abiertas', 'CAPA ouvertes'],
  'CAPA em atraso': ['Overdue CAPA', 'CAPA atrasadas', 'CAPA en retard'],
  'Incidentes em aberto': ['Open incidents', 'Incidentes abiertos', 'Incidents ouverts'],
  'Riscos': ['Risks', 'Riesgos', 'Risques'],
  'Tarefas': ['Tasks', 'Tareas', 'Tâches'],
  'Evidências': ['Evidence', 'Evidencias', 'Preuves'],
  'Auditorias': ['Audits', 'Auditorías', 'Audits'],
  'Constatações de auditoria': ['Audit findings', 'Hallazgos de auditoría', 'Constats d’audit'],
  'Ações corretivas e preventivas (CAPA)': ['Corrective and preventive actions (CAPA)', 'Acciones correctivas y preventivas (CAPA)', 'Actions correctives et préventives (CAPA)'],
  'Título': ['Title', 'Título', 'Titre'],
  'Nível': ['Level', 'Nivel', 'Niveau'],
  'Estado': ['Status', 'Estado', 'État'],
  'Inerente': ['Inherent', 'Inherente', 'Inhérent'],
  'Residual': ['Residual', 'Residual', 'Résiduel'],
  'Responsável': ['Owner', 'Responsable', 'Responsable'],
  'Projeto': ['Project', 'Proyecto', 'Projet'],
  'Prioridade': ['Priority', 'Prioridad', 'Priorité'],
  'Expira em': ['Expires on', 'Caduca el', 'Expire le'],
  'Enviado por': ['Uploaded by', 'Enviado por', 'Envoyé par'],
  'Tipo': ['Type', 'Tipo', 'Type'],
  'Início': ['Start', 'Inicio', 'Début'],
  'Fim': ['End', 'Fin', 'Fin'],
  'Auditor principal': ['Lead auditor', 'Auditor principal', 'Auditeur principal'],
  'Constatações': ['Findings', 'Hallazgos', 'Constats'],
  'Auditoria': ['Audit', 'Auditoría', 'Audit'],
  'Gravidade': ['Severity', 'Gravedad', 'Gravité'],
});
