// ── AI Inventory: add-on, input checks and the screening of the EU AI Act risk level ──
// Open to everyone: listing the systems and registering new ones.
// Only with the add-on: editing, retiring, the guided questions, the links to ISO/IEC 42001 and to impact
// assessments, and the exports.
//
// The questions follow Regulation (EU) 2024/1689 as amended by Regulation (EU) 2026/1744 (checked on 2026-12-03).
// They suggest a level; the decision, and its justification, belong to the organisation.
import { BadRequestException } from '@nestjs/common';
import { boolStrict, date, oneOf, required, text, textList } from '../common/utils/input';

export const AI_INVENTORY_ADDON_KEY = 'ai_inventory';

export const RISK_LEVELS = ['MINIMAL', 'LIMITED', 'HIGH', 'UNACCEPTABLE'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];
export const SYSTEM_STATUSES = ['PLANNED', 'IN_DEVELOPMENT', 'DEPLOYED', 'DEPRECATED', 'PROHIBITED'] as const;

/** Art. 5(1): any of these means the practice is prohibited. */
export const PROHIBITED = [
  'P_MANIPULATION', 'P_VULNERABILITY', 'P_INTIMATE_CONTENT', 'P_CHILD_ABUSE', 'P_SOCIAL_SCORING',
  'P_CRIME_PREDICTION', 'P_FACE_SCRAPING', 'P_EMOTION_WORK_SCHOOL', 'P_BIOMETRIC_CATEGORIES', 'P_REMOTE_BIOMETRIC_POLICE',
] as const;
/** Art. 6(1): product legislation of Annex I. */
export const PRODUCT_SAFETY = ['H_SAFETY_PRODUCT'] as const;
/** Annex III areas, points 1 to 8. */
export const ANNEX_III = [
  'H_BIOMETRICS', 'H_CRITICAL_INFRA', 'H_EDUCATION', 'H_EMPLOYMENT', 'H_ESSENTIAL_SERVICES',
  'H_LAW_ENFORCEMENT', 'H_MIGRATION', 'H_JUSTICE_DEMOCRACY',
] as const;
export const PROFILING = 'H_PROFILING';
/** Art. 6(3): only for Annex III, never when there is profiling. */
export const DEROGATIONS = ['D_NARROW_TASK', 'D_IMPROVE_HUMAN_WORK', 'D_DETECT_PATTERNS', 'D_PREPARATORY'] as const;
/** Art. 50: transparency duties. */
export const TRANSPARENCY = [
  'T_INTERACTS_PEOPLE', 'T_SYNTHETIC_CONTENT', 'T_EMOTION_OR_CATEGORIES', 'T_DEEPFAKE', 'T_PUBLIC_INTEREST_TEXT',
] as const;

export const CRITERIA: readonly string[] = [
  ...PROHIBITED, ...PRODUCT_SAFETY, ...ANNEX_III, PROFILING, ...DEROGATIONS, ...TRANSPARENCY,
];

const any = (criteria: string[], list: readonly string[]) => criteria.some((c) => list.includes(c));

/** True when the Art. 6(3) exception is claimed and can be used: it then has to be documented (Art. 6(4)). */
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

export interface Classification {
  criteria: string[];
  suggested: RiskLevel;
  level: RiskLevel;
  rationale: string;
}

export function parseClassification(body: any): Classification {
  const raw = body?.criteria;
  if (!Array.isArray(raw)) throw new BadRequestException('Respostas ao questionário em falta.');
  const criteria = CRITERIA.filter((c) => raw.includes(c));
  if (raw.some((c: unknown) => !CRITERIA.includes(c as string))) throw new BadRequestException('Resposta do questionário desconhecida.');
  const suggested = suggestLevel(criteria);
  const level = oneOf(body?.level, RISK_LEVELS, 'Nível de risco');
  const rationale = text(body?.rationale, 4000) ?? '';
  if (!rationale && level !== suggested) {
    throw new BadRequestException('Justifique a escolha de um nível diferente do sugerido.');
  }
  if (!rationale && usesDerogation(criteria)) {
    throw new BadRequestException('A exceção do artigo 6.º, n.º 3, tem de ficar justificada.');
  }
  return { criteria, suggested, level, rationale };
}

function link(v: unknown, label: string): string | null {
  const s = text(v, 2000);
  if (s && !/^https?:\/\//i.test(s)) throw new BadRequestException(`${label} deve começar por http:// ou https://`);
  return s;
}

const SHORT_FIELDS = { vendor: 300, version: 100, department: 300, owner: 300 } as const;
const LONG_FIELDS = [
  'description', 'useCase', 'trainingData', 'inputData', 'outputData', 'oversightDescription', 'accuracyMetrics', 'apiEndpoint',
] as const;
const BOOLEANS = ['humanOversight', 'biasAssessed', 'isThirdParty'] as const;
const DATES = ['biasAssessmentAt', 'lastReviewAt', 'nextReviewAt'] as const;

/** The fields of a system that a person fills in. Anything else in the body is left out. */
export function systemFields(dto: any, creating: boolean) {
  const data: Record<string, any> = {};
  const has = (k: string) => dto?.[k] !== undefined;
  if (creating || has('name')) data.name = required(dto?.name, 'Nome', 300);
  // the column cannot be empty in the database, but the form allows leaving it blank
  if (creating || has('purpose')) data.purpose = text(dto?.purpose, 2000) ?? '';
  for (const [k, max] of Object.entries(SHORT_FIELDS)) if (has(k)) data[k] = text(dto[k], max);
  for (const k of LONG_FIELDS) if (has(k)) data[k] = text(dto[k]);
  for (const k of BOOLEANS) if (has(k)) data[k] = boolStrict(dto[k], k);
  for (const k of DATES) if (has(k)) data[k] = date(dto[k], 'Data');
  if (has('aiActRiskLevel')) data.aiActRiskLevel = oneOf(dto.aiActRiskLevel, RISK_LEVELS, 'Nível de risco');
  if (has('status')) data.status = oneOf(dto.status, SYSTEM_STATUSES, 'Estado');
  if (has('affectedPersons')) data.affectedPersons = textList(dto.affectedPersons, 'Pessoas afetadas', 50, 100);
  if (has('documentationUrl')) data.documentationUrl = link(dto.documentationUrl, 'Endereço da documentação');
  if (has('contractUrl')) data.contractUrl = link(dto.contractUrl, 'Endereço do contrato');
  return data;
}
