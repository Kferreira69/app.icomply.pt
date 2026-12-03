// ── DPIA: add-on, shared rules and input checks ──────────────
// Open to everyone: creating, editing, changing the status and deleting an assessment with its free text,
// and reading whatever was already recorded.
// Only with the add-on: screening questions, risk matrix before/after, outcome, DPO opinion, views of the
// data subjects, linked processing activity and the document for signature.
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { LicensingService } from '../licensing/licensing.service';
import { intBetween, oneOf, required, text } from '../common/utils/input';

export const DPIA_ADDON_KEY = 'dpia_wizard';

/** Art. 35(3), the supervisory authority's list (art. 35(4)) and the nine criteria of guidelines WP248. */
export const SCREENING_CRITERIA = [
  'ART35_EVALUATION',
  'ART35_SPECIAL_DATA',
  'ART35_PUBLIC_MONITORING',
  'AUTHORITY_LIST',
  'EVALUATION_SCORING',
  'AUTOMATED_DECISION',
  'SYSTEMATIC_MONITORING',
  'SENSITIVE_DATA',
  'LARGE_SCALE',
  'COMBINING_DATASETS',
  'VULNERABLE_SUBJECTS',
  'NEW_TECHNOLOGY',
  'BLOCKS_RIGHT_OR_SERVICE',
] as const;

export const DPO_ADVICE = ['FAVOURABLE', 'CONDITIONS', 'UNFAVOURABLE', 'NO_DPO'] as const;

/** Columns that exist for the add-on: changing any of them requires it. */
export const DPIA_ADDON_FIELDS = [
  'activityId', 'outcome', 'dpoConsultation', 'supervisoryAuthorityConsulted',
  'screening', 'risks', 'dpoName', 'dpoAdvice', 'dpoOpinionAt', 'subjectsViews',
] as const;

export const MAX_RISKS = 50;

export interface DpiaRisk {
  id: string;
  description: string;
  likelihood: number;
  severity: number;
  measures: string | null;
  residualLikelihood: number | null;
  residualSeverity: number | null;
}

export interface DpiaScreening {
  criteria: string[];
  rationale: string | null;
}

export const hasDpiaAddon = (licensing: LicensingService, organizationId: string) =>
  licensing.hasActiveAddon(organizationId, DPIA_ADDON_KEY);

export async function assertDpiaAddon(licensing: LicensingService, organizationId: string) {
  if (!(await hasDpiaAddon(licensing, organizationId))) {
    throw new ForbiddenException('Disponível com o add-on DPIA Wizard.');
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

export function parseScreening(value: unknown): DpiaScreening {
  if (!isObject(value) || !Array.isArray(value.criteria)) throw new BadRequestException('Questionário de obrigatoriedade inválido');
  const criteria = [...new Set(value.criteria.map((c) => oneOf(c, SCREENING_CRITERIA, 'Critério')))];
  return { criteria, rationale: text(value.rationale, 4000) };
}

const level = (v: unknown, label: string) => intBetween(v, 1, 5, label);
const optionalLevel = (v: unknown, label: string) => (v === null || v === undefined || v === '' ? null : level(v, label));

export function parseRisks(value: unknown): DpiaRisk[] {
  if (value === null) return [];
  if (!Array.isArray(value)) throw new BadRequestException('Riscos: lista inválida');
  if (value.length > MAX_RISKS) throw new BadRequestException(`Riscos: no máximo ${MAX_RISKS}`);
  return value.map((item) => {
    if (!isObject(item)) throw new BadRequestException('Risco inválido');
    const residualLikelihood = optionalLevel(item.residualLikelihood, 'Probabilidade após medidas');
    const residualSeverity = optionalLevel(item.residualSeverity, 'Gravidade após medidas');
    if ((residualLikelihood === null) !== (residualSeverity === null)) {
      throw new BadRequestException('Após as medidas indique a probabilidade e a gravidade, ou nenhuma das duas');
    }
    return {
      id: text(item.id, 60) ?? randomUUID(),
      description: required(item.description, 'Descrição do risco', 1000),
      likelihood: level(item.likelihood, 'Probabilidade'),
      severity: level(item.severity, 'Gravidade'),
      measures: text(item.measures, 4000),
      residualLikelihood,
      residualSeverity,
    };
  });
}

/** The database does not keep the order of the keys of a JSON column, so compare with the keys sorted. */
const stable = (v: unknown): string => {
  if (v instanceof Date) return JSON.stringify(v.toISOString());
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (isObject(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
};

const empty = (v: unknown) =>
  v === null || v === undefined || v === '' || v === false || (Array.isArray(v) && v.length === 0);

/** True when the value sent differs from what is stored (an absent value and an empty one are the same). */
export const changes = (next: unknown, current: unknown): boolean =>
  !(empty(next) && empty(current)) && stable(next) !== stable(current);
