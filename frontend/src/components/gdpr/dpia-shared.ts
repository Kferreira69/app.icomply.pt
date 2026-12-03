// Rules of the DPIA Wizard screens: screening, risk levels and what is still missing.

export const DPIA_STATUSES = ['DRAFT', 'IN_REVIEW', 'COMPLETED'];
export const DPIA_STATUS_STYLES: Record<string, string> = {
  DRAFT: 'bg-gray-100 text-gray-700',
  IN_REVIEW: 'bg-blue-100 text-blue-800',
  COMPLETED: 'bg-green-100 text-green-800',
};
export const DPIA_OUTCOMES = ['LOW_RISK', 'MEDIUM_RISK', 'HIGH_RISK_PROCEED', 'HIGH_RISK_CONSULT_DPA'];
export const DPO_ADVICE = ['FAVOURABLE', 'CONDITIONS', 'UNFAVOURABLE', 'NO_DPO'];

/** Art. 35(3) and the authority's list: any of these alone makes the assessment mandatory. */
export const MANDATORY_CRITERIA = ['ART35_EVALUATION', 'ART35_SPECIAL_DATA', 'ART35_PUBLIC_MONITORING', 'AUTHORITY_LIST'];
/** The nine criteria of the European guidelines (WP248): two or more usually mean the assessment is needed. */
export const GUIDELINE_CRITERIA = [
  'EVALUATION_SCORING', 'AUTOMATED_DECISION', 'SYSTEMATIC_MONITORING', 'SENSITIVE_DATA', 'LARGE_SCALE',
  'COMBINING_DATASETS', 'VULNERABLE_SUBJECTS', 'NEW_TECHNOLOGY', 'BLOCKS_RIGHT_OR_SERVICE',
];

export type Verdict = 'required' | 'generally' | 'maybe' | 'none';

export function screeningVerdict(criteria: string[]): Verdict {
  if (criteria.some((c) => MANDATORY_CRITERIA.includes(c))) return 'required';
  const count = criteria.filter((c) => GUIDELINE_CRITERIA.includes(c)).length;
  if (count >= 2) return 'generally';
  return count === 1 ? 'maybe' : 'none';
}

export interface Risk {
  id: string;
  description: string;
  likelihood: number;
  severity: number;
  measures: string | null;
  residualLikelihood: number | null;
  residualSeverity: number | null;
}

export type Level = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export const SCALE = [1, 2, 3, 4, 5];

/** Same bands as the risk register. */
export function levelOf(likelihood: number, severity: number): Level {
  const score = likelihood * severity;
  if (score >= 20) return 'CRITICAL';
  if (score >= 12) return 'HIGH';
  if (score >= 6) return 'MEDIUM';
  return 'LOW';
}

export const LEVEL_STYLES: Record<Level, string> = {
  LOW: 'bg-green-100 text-green-800',
  MEDIUM: 'bg-yellow-100 text-yellow-800',
  HIGH: 'bg-orange-200 text-orange-900',
  CRITICAL: 'bg-red-200 text-red-900',
};

/** The pair that applies after the measures: the residual one when given, otherwise the initial one. */
export const after = (r: Risk): [number, number] =>
  r.residualLikelihood && r.residualSeverity ? [r.residualLikelihood, r.residualSeverity] : [r.likelihood, r.severity];

const highest = (pairs: Array<[number, number]>): Level | null => {
  if (!pairs.length) return null;
  const [l, s] = pairs.reduce((a, b) => (b[0] * b[1] > a[0] * a[1] ? b : a));
  return levelOf(l, s);
};

export const initialLevel = (risks: Risk[]) => highest(risks.map((r) => [r.likelihood, r.severity]));
export const residualLevel = (risks: Risk[]) => highest(risks.map(after));

const high = (level: Level | null) => level === 'HIGH' || level === 'CRITICAL';

export function suggestedOutcome(risks: Risk[]): string | null {
  const residual = residualLevel(risks);
  if (!residual) return null;
  if (high(residual)) return 'HIGH_RISK_CONSULT_DPA';
  if (high(initialLevel(risks))) return 'HIGH_RISK_PROCEED';
  return residual === 'MEDIUM' ? 'MEDIUM_RISK' : 'LOW_RISK';
}

export interface Assessment {
  description?: string | null;
  necessityTest?: string | null;
  proportionalityTest?: string | null;
  riskAssessment?: string | null;
  mitigationMeasures?: string | null;
  risks?: Risk[] | null;
  dpoAdvice?: string | null;
  outcome?: string | null;
}

/** What Art. 35(7) asks for (plus the DPO's advice and the conclusion) and is still empty. */
export function missingItems(a: Assessment): string[] {
  const filled = (v?: string | null) => !!v?.trim();
  const risks = a.risks ?? [];
  const missing: string[] = [];
  if (!filled(a.description)) missing.push('description');
  if (!filled(a.necessityTest) || !filled(a.proportionalityTest)) missing.push('necessity');
  if (!risks.length && !filled(a.riskAssessment)) missing.push('risks');
  const everyRiskTreated = risks.length > 0 && risks.every((r) => filled(r.measures));
  if (!everyRiskTreated && !filled(a.mitigationMeasures)) missing.push('measures');
  if (!a.dpoAdvice) missing.push('dpo');
  if (!a.outcome) missing.push('outcome');
  return missing;
}

/** True when the record already holds something that belongs to the add-on. */
export const hasGuidedData = (d: any): boolean =>
  !!(d.screening || d.risks?.length || d.outcome || d.dpoName || d.dpoAdvice || d.dpoOpinionAt || d.dpoConsultation ||
    d.subjectsViews || d.activityId || d.supervisoryAuthorityConsulted);
