import { reportsApi } from '@/lib/api';
import { saveBlobResponse } from '@/lib/download';

/** Included for everyone. Each person is offered the ones whose module they can see. */
export const REPORT_KINDS = [
  'COMPLIANCE_SUMMARY', 'RISK_REGISTER', 'TASK_STATUS', 'EVIDENCE_GAP',
  'FRAMEWORK_STATUS', 'VENDOR_RISK', 'POLICY_STATUS', 'GDPR_STATUS', 'INCIDENT_REPORT',
] as const;
/** Their own content comes with the Advanced Reporting add-on. */
export const ADDON_KINDS = ['EXECUTIVE_DASHBOARD', 'AUDIT_REPORT'] as const;
export const FORMATS = ['PDF', 'EXCEL', 'JSON'] as const;
export const FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY'] as const;
export const EXTENSION: Record<string, string> = { PDF: 'pdf', EXCEL: 'xlsx', JSON: 'json' };
export const FORMAT_LABEL: Record<string, string> = { PDF: 'PDF', EXCEL: 'Excel', JSON: 'JSON' };

export type ReportKind = (typeof REPORT_KINDS)[number] | (typeof ADDON_KINDS)[number];
export type ReportFormat = (typeof FORMATS)[number];

export interface ReportFilters {
  projectId: string;
  frameworkId: string;
  from: string;
  to: string;
}

export const NO_FILTERS: ReportFilters = { projectId: '', frameworkId: '', from: '', to: '' };

/** Only the filters that were chosen, as the API expects them. */
export const activeFilters = (f: ReportFilters): Record<string, string> =>
  Object.fromEntries(Object.entries(f).filter(([, v]) => !!v));

export const periodIsValid = (f: ReportFilters) => !f.from || !f.to || f.from <= f.to;

export interface ReportItem {
  id: string;
  type: string;
  format: string;
  name: string;
  status: 'PENDING' | 'READY' | 'FAILED';
  createdAt: string;
  filters: { label: string; value: string }[];
  /** What was asked for when the report was generated. */
  parameters?: Record<string, string | undefined>;
  /** What the file holds, when it is not what the type says. */
  content?: string;
  error: string | null;
}

export interface ReportOptions {
  projects: { id: string; name: string; frameworkId: string | null }[];
  frameworks: { id: string; name: string }[];
  emailConfigured: boolean;
  /** Whether the account has the Advanced Reporting add-on. */
  addon: boolean;
  /** The kinds of report this person may ask for. */
  kinds: string[];
  /** Why the other kinds are not offered, and the areas each one is missing. */
  unavailable?: Record<string, { reason: 'profile' | 'plan'; areas: string[] } | undefined>;
  /** Areas a report leaves out for this person. */
  partial?: Record<string, string[] | undefined>;
  /** The kinds this person may schedule: those they may see in full. */
  schedulable?: string[];
  /** Whether the history may be hiding reports of areas this person cannot see. */
  limited?: boolean;
  /** Whether this person may ask for the consolidated audit report. */
  consolidated: boolean;
}

export interface ReportOverview {
  complianceScore: number;
  scoreIsOfProjects: boolean;
  projects: { total: number; list: { id: string; name: string; framework: string | null; complianceScore: number }[] };
  tasks: Record<string, number>;
  risks: Record<string, number>;
  riskMatrix: number[][];
  evidence: Record<string, number>;
  totals: { risks: number; openRisks: number; tasks: number; evidence: number };
  overdueTasks: number;
  highRisks: number;
  auditsCompleted: number;
  totalAudits: number;
  openCapas: number;
  overdueCapas: number;
  totalCapas: number;
}

export async function downloadReportFile(report: Pick<ReportItem, 'id' | 'name' | 'format'>) {
  const res = await reportsApi.download(report.id);
  saveBlobResponse(res, `${report.name}.${EXTENSION[report.format] ?? 'bin'}`);
}
