// What a report contains, independently of the file format: the builders produce a ReportDoc and the PDF,
// Excel and JSON outputs are all drawn from it, so the three always say the same.

export type Tone = 'neutral' | 'good' | 'warning' | 'serious' | 'critical';

export interface Kpi {
  label: string;
  value: string | number;
  tone?: Tone;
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
  | { kind: 'table'; title?: string; columns: Column[]; rows: (string | number)[][]; empty: string };

export interface Section {
  title: string;
  blocks: Block[];
}

export interface ReportDoc {
  type: ReportKind;
  title: string;
  organization: string;
  generatedAt: string;
  filters: { label: string; value: string }[];
  summary: string[];
  kpis: Kpi[];
  sections: Section[];
  notes: string[];
}

/** The reports of the Reports page, which can also be scheduled. */
export const REPORT_KINDS = ['COMPLIANCE_SUMMARY', 'RISK_REGISTER', 'TASK_STATUS', 'EVIDENCE_GAP'] as const;
/** AUDIT_REPORT is asked from the page of one audit and needs its id. */
export const ALL_KINDS = [...REPORT_KINDS, 'AUDIT_REPORT'] as const;
export type ReportKind = (typeof ALL_KINDS)[number];

export const REPORT_TITLE: Record<ReportKind, string> = {
  COMPLIANCE_SUMMARY: 'Resumo de Conformidade',
  RISK_REGISTER: 'Registo de Riscos',
  TASK_STATUS: 'Estado das Tarefas',
  EVIDENCE_GAP: 'Lacunas de Evidência',
  AUDIT_REPORT: 'Relatório de Auditoria',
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

export const label = (map: Record<string, string>, key: string | null | undefined) => (key ? map[key] ?? key : '—');

const DAY = new Intl.DateTimeFormat('pt-PT', { timeZone: 'Europe/Lisbon', day: '2-digit', month: '2-digit', year: 'numeric' });
export const day = (d: Date | string | null | undefined) => (d ? DAY.format(new Date(d)) : '—');

export const person = (u: { firstName?: string | null; lastName?: string | null } | null | undefined) =>
  u ? `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() || '—' : '—';

export const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
