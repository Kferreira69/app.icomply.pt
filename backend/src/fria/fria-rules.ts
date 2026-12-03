// ── FRIA Engine: the questionnaire of art. 27 of the AI Act ───
// Regulation (EU) 2024/1689, art. 27, with paragraphs 4 and 5 as amended by Regulation (EU) 2026/1744.
// Chapter III sections 1 to 3 apply to Annex III systems from 2 December 2027 (art. 113(c), as amended).
// Checked against the official texts on 2026-12-03.
import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { intBetween, oneOf, required, text } from '../common/utils/input';
import { dayOf, today } from '../vulnerabilities/vulnerability-rules';

export const FRIA_ADDON_KEY = 'fria_engine';
export const APPLIES_FROM = '2027-12-02';

export const DEPLOYERS = ['PUBLIC_BODY', 'PUBLIC_SERVICE', 'OTHER'] as const;
/** Annex III areas, points 1 to 8 (same keys as the AI inventory), or none of them. */
export const AREAS = [
  'H_BIOMETRICS', 'H_CRITICAL_INFRA', 'H_EDUCATION', 'H_EMPLOYMENT', 'H_ESSENTIAL_SERVICES',
  'H_LAW_ENFORCEMENT', 'H_MIGRATION', 'H_JUSTICE_DEMOCRACY', 'NOT_ANNEX_III',
] as const;
export const FREQUENCIES = ['CONTINUOUS', 'DAILY', 'WEEKLY', 'MONTHLY', 'OCCASIONAL'] as const;
export const CONCLUSIONS = ['PROCEED', 'CONDITIONS', 'DO_NOT_DEPLOY'] as const;

/** Rights of the Charter of Fundamental Rights of the EU that an AI system most often touches. */
export const RIGHTS_PT: Record<string, string> = {
  DIGNITY: 'Dignidade do ser humano (art. 1.º)',
  LIBERTY: 'Liberdade e segurança (art. 6.º)',
  PRIVATE_LIFE: 'Respeito pela vida privada e familiar (art. 7.º)',
  DATA_PROTECTION: 'Proteção de dados pessoais (art. 8.º)',
  EXPRESSION: 'Liberdade de expressão e de informação (art. 11.º)',
  ASSEMBLY: 'Liberdade de reunião e de associação (art. 12.º)',
  EDUCATION: 'Direito à educação (art. 14.º)',
  WORK: 'Liberdade profissional e direito de trabalhar (art. 15.º)',
  PROPERTY: 'Direito de propriedade (art. 17.º)',
  ASYLUM: 'Direito de asilo e proteção em caso de afastamento (art. 18.º e 19.º)',
  EQUALITY: 'Igualdade perante a lei (art. 20.º)',
  NON_DISCRIMINATION: 'Não discriminação (art. 21.º)',
  GENDER_EQUALITY: 'Igualdade entre homens e mulheres (art. 23.º)',
  CHILD: 'Direitos das crianças (art. 24.º)',
  ELDERLY: 'Direitos das pessoas idosas (art. 25.º)',
  DISABILITY: 'Integração das pessoas com deficiência (art. 26.º)',
  WORKERS: 'Direitos dos trabalhadores (art. 27.º a 31.º)',
  SOCIAL_SECURITY: 'Segurança social e assistência social (art. 34.º)',
  HEALTH: 'Proteção da saúde (art. 35.º)',
  SERVICES: 'Acesso a serviços de interesse económico geral (art. 36.º)',
  CONSUMER: 'Defesa dos consumidores (art. 38.º)',
  GOOD_ADMINISTRATION: 'Direito a uma boa administração (art. 41.º)',
  REMEDY: 'Direito à ação e a um tribunal imparcial (art. 47.º)',
  INNOCENCE: 'Presunção de inocência e direitos de defesa (art. 48.º)',
};
export const RIGHTS = Object.keys(RIGHTS_PT);

export const MAX_GROUPS = 30;
export const MAX_RISKS = 50;

export interface FriaGroup { id: string; name: string; description: string | null; size: string | null; vulnerable: boolean }
export interface FriaRisk {
  id: string;
  description: string;
  rights: string[];
  groupIds: string[];
  likelihood: number;
  severity: number;
  measures: string | null;
  residualLikelihood: number | null;
  residualSeverity: number | null;
}

const TEXTS = [
  'process', 'periodNotes', 'providerInfo', 'oversight', 'oversightPeople', 'oversightTraining', 'response',
  'governance', 'complaints', 'reusedAssessments', 'dpiaSections', 'consultation', 'conclusionNotes', 'reviewReason',
] as const;
type TextKey = (typeof TEXTS)[number];

export type FriaContent = Record<TextKey, string | null> & {
  deployer: (typeof DEPLOYERS)[number] | null;
  area: (typeof AREAS)[number] | null;
  point5b: boolean;
  point5c: boolean;
  periodStart: string | null;
  periodEnd: string | null;
  frequency: (typeof FREQUENCIES)[number] | null;
  groups: FriaGroup[];
  risks: FriaRisk[];
  conclusion: (typeof CONCLUSIONS)[number] | null;
};

export function emptyContent(): FriaContent {
  return {
    ...(Object.fromEntries(TEXTS.map((k) => [k, null])) as Record<TextKey, null>),
    deployer: null, area: null, point5b: false, point5c: false,
    periodStart: null, periodEnd: null, frequency: null,
    groups: [], risks: [], conclusion: null,
  };
}

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const blank = (v: unknown) => v === undefined || v === null || v === '';

function choice<T extends string>(v: unknown, allowed: readonly T[], label: string): T | null {
  return blank(v) ? null : oneOf(v, allowed, label);
}

function day(v: unknown, label: string): string | null {
  if (blank(v)) return null;
  const s = String(v);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(Date.parse(`${s}T12:00:00Z`)) || dayOf(new Date(`${s}T12:00:00Z`)) !== s) {
    throw new BadRequestException(`${label}: data inválida`);
  }
  return s;
}

function list(v: unknown, label: string, max: number): Record<string, unknown>[] {
  if (blank(v)) return [];
  if (!Array.isArray(v)) throw new BadRequestException(`${label}: lista inválida`);
  if (v.length > max) throw new BadRequestException(`${label}: no máximo ${max}`);
  if (!v.every(isObject)) throw new BadRequestException(`${label}: lista inválida`);
  return v;
}

const itemId = (v: unknown) => text(v, 60) ?? randomUUID();
const level = (v: unknown, label: string) => intBetween(v, 1, 5, label);
const optionalLevel = (v: unknown, label: string) => (blank(v) ? null : level(v, label));

/**
 * The content as it will be stored: what is sent replaces what was there, the rest is kept.
 * A draft may be incomplete; what makes it complete is checked on approval (missingElements).
 */
export function parseContent(sent: unknown, current: FriaContent = emptyContent()): FriaContent {
  if (!isObject(sent)) throw new BadRequestException('Conteúdo da avaliação inválido');
  const out: FriaContent = { ...emptyContent(), ...current };
  const has = (k: string) => sent[k] !== undefined;

  for (const k of TEXTS) if (has(k)) out[k] = text(sent[k], 8000);
  if (has('deployer')) out.deployer = choice(sent.deployer, DEPLOYERS, 'Tipo de responsável pela implantação');
  if (has('area')) out.area = choice(sent.area, AREAS, 'Domínio do anexo III');
  if (has('point5b')) out.point5b = sent.point5b === true;
  if (has('point5c')) out.point5c = sent.point5c === true;
  if (has('periodStart')) out.periodStart = day(sent.periodStart, 'Início da utilização');
  if (has('periodEnd')) out.periodEnd = day(sent.periodEnd, 'Fim da utilização');
  if (has('frequency')) out.frequency = choice(sent.frequency, FREQUENCIES, 'Frequência');
  if (has('conclusion')) out.conclusion = choice(sent.conclusion, CONCLUSIONS, 'Conclusão');

  if (has('groups')) {
    out.groups = list(sent.groups, 'Grupos afetados', MAX_GROUPS).map((g) => ({
      id: itemId(g.id),
      name: required(g.name, 'Nome do grupo', 200),
      description: text(g.description, 2000),
      size: text(g.size, 100),
      vulnerable: g.vulnerable === true,
    }));
  }
  const groupIds = new Set(out.groups.map((g) => g.id));
  if (has('risks')) {
    out.risks = list(sent.risks, 'Riscos', MAX_RISKS).map((r) => {
      const residualLikelihood = optionalLevel(r.residualLikelihood, 'Probabilidade após medidas');
      const residualSeverity = optionalLevel(r.residualSeverity, 'Gravidade após medidas');
      if ((residualLikelihood === null) !== (residualSeverity === null)) {
        throw new BadRequestException('Após as medidas indique a probabilidade e a gravidade, ou nenhuma das duas');
      }
      return {
        id: itemId(r.id),
        description: required(r.description, 'Descrição do risco', 2000),
        rights: Array.isArray(r.rights) ? [...new Set(r.rights.map((x) => oneOf(x, RIGHTS, 'Direito')))] : [],
        groupIds: Array.isArray(r.groupIds) ? [...new Set(r.groupIds.map(String))] : [],
        likelihood: level(r.likelihood, 'Probabilidade'),
        severity: level(r.severity, 'Gravidade'),
        measures: text(r.measures, 4000),
        residualLikelihood,
        residualSeverity,
      };
    });
  }
  // a group that was removed leaves the risks that pointed at it
  out.risks = out.risks.map((r) => ({ ...r, groupIds: r.groupIds.filter((id) => groupIds.has(id)) }));

  if (out.periodStart && out.periodEnd && out.periodEnd < out.periodStart) {
    throw new BadRequestException('O fim da utilização não pode ser antes do início');
  }
  return out;
}

export type Applicability = 'REQUIRED' | 'NOT_REQUIRED' | 'UNDETERMINED';

/** Whether art. 27(1) asks for this assessment. Doing it voluntarily is always possible. */
export function applicability(c: Pick<FriaContent, 'area' | 'deployer' | 'point5b' | 'point5c'>): Applicability {
  if (!c.area) return 'UNDETERMINED';
  if (c.area === 'NOT_ANNEX_III' || c.area === 'H_CRITICAL_INFRA') return 'NOT_REQUIRED';
  if (c.area === 'H_ESSENTIAL_SERVICES' && (c.point5b || c.point5c)) return 'REQUIRED';
  if (!c.deployer) return 'UNDETERMINED';
  return c.deployer === 'OTHER' ? 'NOT_REQUIRED' : 'REQUIRED';
}

export const ELEMENTS = [
  'APPLICABILITY', 'PROCESS', 'PERIOD', 'GROUPS', 'RISKS', 'OVERSIGHT', 'MEASURES', 'CONCLUSION',
] as const;
export type Element = (typeof ELEMENTS)[number];

export const ELEMENT_PT: Record<Element, string> = {
  APPLICABILITY: 'Enquadramento (domínio e tipo de responsável pela implantação)',
  PROCESS: 'Processos em que o sistema é usado — art. 27.º, n.º 1, alínea a)',
  PERIOD: 'Período e frequência de utilização — alínea b)',
  GROUPS: 'Pessoas e grupos suscetíveis de serem afetados — alínea c)',
  RISKS: 'Riscos específicos de danos e informação do prestador — alínea d)',
  OVERSIGHT: 'Supervisão humana — alínea e)',
  MEASURES: 'Medidas se os riscos se materializarem, governação interna e queixas — alínea f)',
  CONCLUSION: 'Conclusão',
};

/** What is still missing before the assessment can be approved. */
export function missingElements(c: FriaContent): Element[] {
  const done: Record<Element, boolean> = {
    APPLICABILITY: applicability(c) !== 'UNDETERMINED',
    PROCESS: !!c.process,
    PERIOD: !!c.periodStart && !!c.frequency,
    GROUPS: c.groups.length > 0,
    RISKS: !!c.providerInfo && c.risks.length > 0 && c.risks.every((r) => r.rights.length > 0 && r.groupIds.length > 0),
    OVERSIGHT: !!c.oversight,
    MEASURES: !!c.response && !!c.governance && !!c.complaints,
    CONCLUSION: !!c.conclusion && (c.conclusion === 'PROCEED' || !!c.conclusionNotes),
  };
  return ELEMENTS.filter((e) => !done[e]);
}

export const REVIEW_NOTICE_DAYS = 30;

/** The review reminder that is due and was not sent yet: 30 days before, and once the date has passed. */
export function reviewDue(
  f: { status: string; nextReviewAt: Date | null; reminderStage: string | null },
  now = new Date(),
): 'SOON' | 'OVERDUE' | null {
  if (f.status !== 'APPROVED' || !f.nextReviewAt) return null;
  const left = Math.round((Date.parse(`${dayOf(f.nextReviewAt)}T12:00:00Z`) - Date.parse(`${today(now)}T12:00:00Z`)) / 86400000);
  const stage = left < 0 ? 'OVERDUE' : left <= REVIEW_NOTICE_DAYS ? 'SOON' : null;
  if (!stage || f.reminderStage === stage || f.reminderStage === 'OVERDUE') return null;
  return stage;
}

export const reviewOverdue = (f: { status: string; nextReviewAt: Date | null }, now = new Date()) =>
  f.status === 'APPROVED' && !!f.nextReviewAt && dayOf(f.nextReviewAt) < today(now);

/** An approved assessment that art. 27(3) asks to notify, and whose current version was not. */
export const toNotify = (f: {
  status: string; content: FriaContent;
  /** the record kept for the last approved version */
  latest?: { notifiedAt: Date | string | null; notificationExempt: string | null } | null;
}) =>
  f.status === 'APPROVED' && applicability(f.content) === 'REQUIRED' && !f.latest?.notifiedAt && !f.latest?.notificationExempt;

export const friaRef = (number: number) => `FRIA-${number}`;
