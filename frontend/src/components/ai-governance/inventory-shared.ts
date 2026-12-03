// Rules of the AI Inventory screens. The questions and the suggestion mirror
// backend/src/ai-governance/ai-inventory.rules.ts, which is what gets recorded.

export const RISK_LEVELS = ['MINIMAL', 'LIMITED', 'HIGH', 'UNACCEPTABLE'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];
export const SYSTEM_STATUSES = ['PLANNED', 'IN_DEVELOPMENT', 'DEPLOYED', 'DEPRECATED', 'PROHIBITED'];

export const LEVEL_STYLES: Record<string, string> = {
  MINIMAL: 'bg-green-100 text-green-700',
  LIMITED: 'bg-yellow-100 text-yellow-700',
  HIGH: 'bg-orange-100 text-orange-700',
  UNACCEPTABLE: 'bg-red-100 text-red-700',
};

export const PROHIBITED = [
  'P_MANIPULATION', 'P_VULNERABILITY', 'P_INTIMATE_CONTENT', 'P_CHILD_ABUSE', 'P_SOCIAL_SCORING',
  'P_CRIME_PREDICTION', 'P_FACE_SCRAPING', 'P_EMOTION_WORK_SCHOOL', 'P_BIOMETRIC_CATEGORIES', 'P_REMOTE_BIOMETRIC_POLICE',
];
export const PRODUCT_SAFETY = ['H_SAFETY_PRODUCT'];
export const ANNEX_III = [
  'H_BIOMETRICS', 'H_CRITICAL_INFRA', 'H_EDUCATION', 'H_EMPLOYMENT', 'H_ESSENTIAL_SERVICES',
  'H_LAW_ENFORCEMENT', 'H_MIGRATION', 'H_JUSTICE_DEMOCRACY',
];
export const PROFILING = 'H_PROFILING';
export const DEROGATIONS = ['D_NARROW_TASK', 'D_IMPROVE_HUMAN_WORK', 'D_DETECT_PATTERNS', 'D_PREPARATORY'];
export const TRANSPARENCY = [
  'T_INTERACTS_PEOPLE', 'T_SYNTHETIC_CONTENT', 'T_EMOTION_OR_CATEGORIES', 'T_DEEPFAKE', 'T_PUBLIC_INTEREST_TEXT',
];

export const QUESTION_GROUPS: Array<{ key: string; criteria: string[] }> = [
  { key: 'prohibited', criteria: PROHIBITED },
  { key: 'product', criteria: PRODUCT_SAFETY },
  { key: 'annex3', criteria: ANNEX_III },
  { key: 'profiling', criteria: [PROFILING] },
  { key: 'derogation', criteria: DEROGATIONS },
  { key: 'transparency', criteria: TRANSPARENCY },
];

const any = (criteria: string[], list: string[]) => criteria.some((c) => list.includes(c));

export function usesDerogation(criteria: string[]): boolean {
  return (
    any(criteria, ANNEX_III) && any(criteria, DEROGATIONS) &&
    !criteria.includes(PROFILING) && !any(criteria, PRODUCT_SAFETY) && !any(criteria, PROHIBITED)
  );
}

export function suggestLevel(criteria: string[]): RiskLevel {
  if (any(criteria, PROHIBITED)) return 'UNACCEPTABLE';
  if (any(criteria, PRODUCT_SAFETY)) return 'HIGH';
  if (any(criteria, ANNEX_III) && !usesDerogation(criteria)) return 'HIGH';
  return any(criteria, TRANSPARENCY) ? 'LIMITED' : 'MINIMAL';
}

/** Which explanations (with the dates of application) go with the answers. */
export function notes(criteria: string[]): string[] {
  if (any(criteria, PROHIBITED)) return ['prohibited'];
  const out: string[] = [];
  if (any(criteria, ANNEX_III) && !usesDerogation(criteria)) out.push('annex3');
  if (any(criteria, PRODUCT_SAFETY)) out.push('product');
  if (usesDerogation(criteria)) out.push('derogation');
  if (any(criteria, ANNEX_III) && any(criteria, DEROGATIONS) && criteria.includes(PROFILING)) out.push('profiling');
  if (any(criteria, TRANSPARENCY)) out.push('transparency');
  return out.length ? out : ['minimal'];
}
