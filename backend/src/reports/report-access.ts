import { register } from './report-i18n';
import { KIND_MODULE, ReportKind } from './report-model';
import { INCIDENT_PARTS } from './report-privacy-incidents';

/** The parts of the application a report can show: the module of the profile and the plan feature it belongs to. */
export const AREA_FEATURE: Record<string, string> = {
  projects: 'projects', risks: 'risks_basic', tasks: 'tasks', evidence: 'evidence', audits: 'audits', capa: 'capa',
  soa: 'soa', vendors: 'vendors', policies: 'policies', gdpr: 'gdpr_basic', nis2: 'nis2', dora: 'dora', itsm: 'itsm',
};

export const AREA_PT: Record<string, string> = {
  projects: 'Projetos', risks: 'Riscos', tasks: 'Tarefas', evidence: 'Evidências', audits: 'Auditorias', capa: 'CAPA',
};

/** The compliance summary is written part by part. */
export const SUMMARY_AREAS = ['projects', 'risks', 'tasks', 'evidence', 'audits', 'capa'];

/** What the executive dashboard of the add-on shows, all of it. */
const EXECUTIVE_AREAS = ['risks', 'tasks', 'evidence', 'audits', 'capa', 'gdpr', 'vendors', 'policies', 'nis2', 'dora'];

export interface Parts {
  /** The report cannot be written without these. */
  required: string[];
  /** Written only for who has them; with nothing required, at least one is needed. */
  optional: string[];
}

export function partsOf(content: ReportKind, saved: string[] = []): Parts {
  if (content === 'COMPLIANCE_SUMMARY') return { required: [], optional: SUMMARY_AREAS };
  if (content === 'INCIDENT_REPORT') return { required: [], optional: [...INCIDENT_PARTS] };
  if (content === 'EVIDENCE_GAP') return { required: ['evidence'], optional: ['tasks', 'projects'] };
  if (content === 'EXECUTIVE_DASHBOARD') return { required: EXECUTIVE_AREAS, optional: [] };
  if (content === 'CUSTOM_REPORT') return { required: saved, optional: [] };
  const own = KIND_MODULE[content];
  return { required: own ? [own] : [], optional: [] };
}

/** These two come with the add-on, which is what opens them: the plan of each area is not asked again. */
export const comesWithAddon = (content: ReportKind) => content === 'EXECUTIVE_DASHBOARD' || content === 'CUSTOM_REPORT';

/**
 * What the file of a kept report shows, for those whose list was not stored with them. Before the add-on, the
 * executive dashboard and the audit report without a chosen audit carried the compliance summary.
 */
export function keptAreas(type: string, parameters: { content?: ReportKind; auditId?: string } | null): string[] {
  const summaryThen = type === 'EXECUTIVE_DASHBOARD' || (type === 'AUDIT_REPORT' && !parameters?.auditId);
  const content = parameters?.content ?? (summaryThen ? 'COMPLIANCE_SUMMARY' : (type as ReportKind));
  const { required, optional } = partsOf(content);
  // the list of projects without evidence is not asked of a file that already exists
  return [...required, ...optional.filter((a) => !(content === 'EVIDENCE_GAP' && a === 'projects'))];
}

register({
  'Este relatório não inclui, por falta de acesso: {areas}.': [
    'Not included in this report, for lack of access: {areas}.',
    'Este informe no incluye, por falta de acceso: {areas}.',
    'Ce rapport n’inclut pas, faute d’accès : {areas}.',
  ],
});
