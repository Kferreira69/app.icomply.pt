// What a report contains, independently of the file format: the builders produce a ReportDoc and the PDF,
// Excel and JSON outputs are all drawn from it, so the three always say the same.
import type { Lang } from '../common/i18n/language';
import { register } from './report-i18n';

export type Tone = 'neutral' | 'good' | 'warning' | 'serious' | 'critical';

export interface Kpi {
  label: string;
  value: string | number;
  tone?: Tone;
  /** A short line under the number, e.g. how it changed since an earlier date. */
  note?: string;
}

export interface Bar {
  label: string;
  value: number;
  tone?: Tone;
}

export interface Column {
  label: string;
  /** Relative width; the renderers scale the columns to the page or sheet. */
  width: number;
}

export type Block =
  | { kind: 'text'; text: string }
  | { kind: 'bars'; title?: string; bars: Bar[]; max?: number; suffix?: string; empty: string }
  | { kind: 'matrix'; title?: string; rowAxis: string; colAxis: string; rows: string[]; cols: string[]; cells: { value: number; tone: Tone }[][] }
  | { kind: 'line'; title?: string; points: { label: string; value: number }[]; suffix?: string; empty: string }
  | { kind: 'table'; title?: string; columns: Column[]; rows: (string | number)[][]; empty: string };

export interface Section {
  title: string;
  blocks: Block[];
}

export interface Content {
  summary: string[];
  kpis: Kpi[];
  sections: Section[];
}

export interface ReportDoc extends Content {
  type: string;
  lang: Lang;
  title: string;
  organization: string;
  generatedAt: string;
  filters: { label: string; value: string }[];
  notes: string[];
}

export const col = (label: string, width: number): Column => ({ label, width });

/** The reports of the Reports page, included for everyone. All of them can be scheduled. */
export const REPORT_KINDS = [
  'COMPLIANCE_SUMMARY', 'RISK_REGISTER', 'TASK_STATUS', 'EVIDENCE_GAP',
  'FRAMEWORK_STATUS', 'VENDOR_RISK', 'POLICY_STATUS', 'GDPR_STATUS', 'INCIDENT_REPORT',
] as const;
/**
 * The two reports whose own content comes with the Advanced Reporting add-on. Without it they carry the
 * compliance summary, which is what they have always produced.
 */
export const ADDON_KINDS = ['EXECUTIVE_DASHBOARD', 'AUDIT_REPORT'] as const;
export const ALL_KINDS = [...REPORT_KINDS, ...ADDON_KINDS, 'CUSTOM_REPORT'] as const;
export type ReportKind = (typeof ALL_KINDS)[number];

type Filter = 'projectId' | 'frameworkId' | 'from' | 'to';
const EVERY_FILTER: Filter[] = ['projectId', 'frameworkId', 'from', 'to'];

/** The filters a report cannot apply: they are dropped and said, never written at the top as if they had counted. */
export const IGNORED_FILTERS: Partial<Record<ReportKind, Filter[]>> = {
  FRAMEWORK_STATUS: ['from', 'to'],
  VENDOR_RISK: EVERY_FILTER,
  POLICY_STATUS: EVERY_FILTER,
  GDPR_STATUS: ['projectId', 'frameworkId'],
  INCIDENT_REPORT: ['projectId', 'frameworkId'],
  EXECUTIVE_DASHBOARD: EVERY_FILTER,
  CUSTOM_REPORT: EVERY_FILTER,
};

/**
 * Which other module of the account a person needs, besides Reports, to ask for or read a report. The reports made
 * of several parts are described in report-access.ts.
 */
export const KIND_MODULE: Partial<Record<ReportKind, string>> = {
  RISK_REGISTER: 'risks',
  TASK_STATUS: 'tasks',
  EVIDENCE_GAP: 'evidence',
  AUDIT_REPORT: 'audits',
  FRAMEWORK_STATUS: 'soa',
  VENDOR_RISK: 'vendors',
  POLICY_STATUS: 'policies',
  GDPR_STATUS: 'gdpr',
  INCIDENT_REPORT: 'nis2',
};

export const REPORT_TITLE: Record<ReportKind, string> = {
  COMPLIANCE_SUMMARY: 'Resumo de Conformidade',
  RISK_REGISTER: 'Registo de Riscos',
  TASK_STATUS: 'Estado das Tarefas',
  EVIDENCE_GAP: 'Lacunas de Evidência',
  FRAMEWORK_STATUS: 'Estado por Norma e SoA',
  VENDOR_RISK: 'Fornecedores e Risco de Terceiros',
  POLICY_STATUS: 'Políticas e Aceitações',
  GDPR_STATUS: 'Proteção de Dados (RGPD)',
  INCIDENT_REPORT: 'Incidentes',
  EXECUTIVE_DASHBOARD: 'Painel Executivo',
  AUDIT_REPORT: 'Relatório de Auditoria',
  CUSTOM_REPORT: 'Relatório Personalizado',
};

export const PROJECT_STATUS_PT: Record<string, string> = {
  DRAFT: 'Rascunho', ACTIVE: 'Ativo', PAUSED: 'Em pausa', COMPLETED: 'Concluído', ARCHIVED: 'Arquivado',
};
export const TASK_STATUS_PT: Record<string, string> = {
  TODO: 'A fazer', IN_PROGRESS: 'Em curso', IN_REVIEW: 'Em revisão', DONE: 'Concluída', CANCELLED: 'Cancelada',
};
export const PRIORITY_PT: Record<string, string> = {
  LOW: 'Baixa', MEDIUM: 'Média', HIGH: 'Alta', URGENT: 'Urgente', CRITICAL: 'Crítica',
};
export const RISK_LEVEL_PT: Record<string, string> = { CRITICAL: 'Crítico', HIGH: 'Alto', MEDIUM: 'Médio', LOW: 'Baixo' };
export const RISK_STATUS_PT: Record<string, string> = {
  IDENTIFIED: 'Identificado', ASSESSED: 'Avaliado', MITIGATED: 'Mitigado', ACCEPTED: 'Aceite', CLOSED: 'Fechado',
};
export const TREATMENT_PT: Record<string, string> = { MITIGATE: 'Mitigar', ACCEPT: 'Aceitar', TRANSFER: 'Transferir', AVOID: 'Evitar' };
export const LIKELIHOOD = ['RARE', 'UNLIKELY', 'POSSIBLE', 'LIKELY', 'ALMOST_CERTAIN'] as const;
export const LIKELIHOOD_PT = ['Rara', 'Improvável', 'Possível', 'Provável', 'Quase certa'];
export const IMPACT = ['NEGLIGIBLE', 'MINOR', 'MODERATE', 'MAJOR', 'CATASTROPHIC'] as const;
export const IMPACT_PT = ['Negligenciável', 'Menor', 'Moderado', 'Elevado', 'Catastrófico'];
export const EVIDENCE_STATUS_PT: Record<string, string> = {
  PENDING: 'Por rever', APPROVED: 'Aprovada', REJECTED: 'Rejeitada', EXPIRED: 'Expirada',
};
export const AUDIT_STATUS_PT: Record<string, string> = {
  PLANNED: 'Planeada', IN_PROGRESS: 'Em curso', COMPLETED: 'Concluída', CANCELLED: 'Cancelada',
};
export const AUDIT_TYPE_PT: Record<string, string> = {
  INTERNAL: 'Interna', EXTERNAL: 'Externa', CERTIFICATION: 'Certificação', SURVEILLANCE: 'Acompanhamento',
};
export const SEVERITY_PT: Record<string, string> = { CRITICAL: 'Crítica', MAJOR: 'Maior', MINOR: 'Menor', OBSERVATION: 'Observação' };
export const FINDING_STATUS_PT: Record<string, string> = {
  OPEN: 'Aberta', IN_PROGRESS: 'Em curso', RESOLVED: 'Resolvida', ACCEPTED: 'Aceite', CLOSED: 'Fechada',
};
export const CAPA_STATUS_PT: Record<string, string> = {
  OPEN: 'Aberta', IN_PROGRESS: 'Em curso', PENDING_VERIFICATION: 'A aguardar verificação',
  CLOSED: 'Fechada', OVERDUE: 'Em atraso', CANCELLED: 'Cancelada',
};

export const riskLevel = (score: number): 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' =>
  score >= 20 ? 'CRITICAL' : score >= 12 ? 'HIGH' : score >= 6 ? 'MEDIUM' : 'LOW';

export const LEVEL_TONE: Record<string, Tone> = { CRITICAL: 'critical', HIGH: 'serious', MEDIUM: 'warning', LOW: 'good' };

export const person = (u: { firstName?: string | null; lastName?: string | null } | null | undefined) =>
  u ? `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() || '—' : '—';

export const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

export const goodWhenZero = (n: number, bad: Tone = 'warning'): Tone => (n ? bad : 'good');
export const scoreTone = (score: number): Tone => (score >= 80 ? 'good' : score >= 60 ? 'warning' : 'critical');

register({
  'Resumo de Conformidade': ['Compliance Summary', 'Resumen de Cumplimiento', 'Synthèse de Conformité'],
  'Registo de Riscos': ['Risk Register', 'Registro de Riesgos', 'Registre des Risques'],
  'Estado das Tarefas': ['Task Status', 'Estado de las Tareas', 'État des Tâches'],
  'Lacunas de Evidência': ['Evidence Gaps', 'Brechas de Evidencias', 'Écarts de Preuves'],
  'Estado por Norma e SoA': ['Standards Status and SoA', 'Estado por Norma y SoA', 'État par Norme et SoA'],
  'Fornecedores e Risco de Terceiros': ['Vendors and Third-Party Risk', 'Proveedores y Riesgo de Terceros', 'Fournisseurs et Risque Tiers'],
  'Políticas e Aceitações': ['Policies and Acknowledgements', 'Políticas y Aceptaciones', 'Politiques et Acceptations'],
  'Proteção de Dados (RGPD)': ['Data Protection (GDPR)', 'Protección de Datos (RGPD)', 'Protection des Données (RGPD)'],
  'Incidentes': ['Incidents', 'Incidentes', 'Incidents'],
  'Painel Executivo': ['Executive Dashboard', 'Panel Ejecutivo', 'Tableau de Bord Exécutif'],
  'Relatório de Auditoria': ['Audit Report', 'Informe de Auditoría', 'Rapport d’Audit'],
  'Relatório Personalizado': ['Custom Report', 'Informe Personalizado', 'Rapport Personnalisé'],

  'Rascunho': ['Draft', 'Borrador', 'Brouillon'],
  'Ativo': ['Active', 'Activo', 'Actif'],
  'Em pausa': ['Paused', 'En pausa', 'En pause'],
  'Concluído': ['Completed', 'Finalizado', 'Terminé'],
  'Arquivado': ['Archived', 'Archivado', 'Archivé'],
  'A fazer': ['To do', 'Por hacer', 'À faire'],
  'Em curso': ['In progress', 'En curso', 'En cours'],
  'Em revisão': ['In review', 'En revisión', 'En révision'],
  'Concluída': ['Completed', 'Finalizada', 'Terminée'],
  'Cancelada': ['Cancelled', 'Cancelada', 'Annulée'],
  'Baixa': ['Low', 'Baja', 'Basse'],
  'Média': ['Medium', 'Media', 'Moyenne'],
  'Alta': ['High', 'Alta', 'Haute'],
  'Urgente': ['Urgent', 'Urgente', 'Urgente'],
  'Crítica': ['Critical', 'Crítica', 'Critique'],
  'Crítico': ['Critical', 'Crítico', 'Critique'],
  'Alto': ['High', 'Alto', 'Élevé'],
  'Médio': ['Medium', 'Medio', 'Moyen'],
  'Baixo': ['Low', 'Bajo', 'Faible'],
  'Identificado': ['Identified', 'Identificado', 'Identifié'],
  'Avaliado': ['Assessed', 'Evaluado', 'Évalué'],
  'Mitigado': ['Mitigated', 'Mitigado', 'Atténué'],
  'Aceite': ['Accepted', 'Aceptado', 'Accepté'],
  'Fechado': ['Closed', 'Cerrado', 'Clos'],
  'Mitigar': ['Mitigate', 'Mitigar', 'Atténuer'],
  'Aceitar': ['Accept', 'Aceptar', 'Accepter'],
  'Transferir': ['Transfer', 'Transferir', 'Transférer'],
  'Evitar': ['Avoid', 'Evitar', 'Éviter'],
  'Rara': ['Rare', 'Rara', 'Rare'],
  'Improvável': ['Unlikely', 'Improbable', 'Improbable'],
  'Possível': ['Possible', 'Posible', 'Possible'],
  'Provável': ['Likely', 'Probable', 'Probable'],
  'Quase certa': ['Almost certain', 'Casi segura', 'Quasi certaine'],
  'Negligenciável': ['Negligible', 'Insignificante', 'Négligeable'],
  'Menor': ['Minor', 'Menor', 'Mineur'],
  'Moderado': ['Moderate', 'Moderado', 'Modéré'],
  'Elevado': ['Major', 'Elevado', 'Majeur'],
  'Catastrófico': ['Catastrophic', 'Catastrófico', 'Catastrophique'],
  'Por rever': ['Awaiting review', 'Por revisar', 'À examiner'],
  'Aprovada': ['Approved', 'Aprobada', 'Approuvée'],
  'Rejeitada': ['Rejected', 'Rechazada', 'Rejetée'],
  'Expirada': ['Expired', 'Caducada', 'Expirée'],
  'Planeada': ['Planned', 'Planificada', 'Planifiée'],
  'Interna': ['Internal', 'Interna', 'Interne'],
  'Externa': ['External', 'Externa', 'Externe'],
  'Certificação': ['Certification', 'Certificación', 'Certification'],
  'Acompanhamento': ['Surveillance', 'Seguimiento', 'Surveillance'],
  'Maior': ['Major', 'Mayor', 'Majeur'],
  'Observação': ['Observation', 'Observación', 'Observation'],
  'Aberta': ['Open', 'Abierta', 'Ouverte'],
  'Resolvida': ['Resolved', 'Resuelta', 'Résolue'],
  'Fechada': ['Closed', 'Cerrada', 'Fermée'],
  'A aguardar verificação': ['Awaiting verification', 'Pendiente de verificación', 'En attente de vérification'],
  'Em atraso': ['Overdue', 'Atrasada', 'En retard'],
});
