// ── AI content labelling: what art. 50 of the AI Act asks of one piece of content ──
// Regulation (EU) 2024/1689, art. 3(60), 5 and 50, as amended by Regulation (EU) 2026/1744, read with the
// Commission guidelines C/2026/6005 (checked on 2026-12-14). The code of practice on transparency of
// AI-generated content is voluntary: what only it asks is shown as good practice and never blocks.
// The rules suggest; the decision, and its justification, belong to the organisation.
import { BadRequestException } from '@nestjs/common';
import { boolStrict, date, oneOf, text, textList, webUrl } from '../common/utils/input';

export const AI_LABELLING_ADDON_KEY = 'ai_labelling';
/** Art. 113: art. 50 applies from this day. Nothing is labelled backwards. */
export const APPLIES_FROM = '2026-08-02';

export const FORMATS = ['TEXT', 'IMAGE', 'AUDIO', 'VIDEO'] as const;
export type Format = (typeof FORMATS)[number];
export const ROLES = ['DEPLOYER', 'PROVIDER', 'BOTH', 'THIRD_PARTY'] as const;
/** TRANSLATION of a text is standard editing for the provider (marking), not for who publishes it. */
export const AI_USES = ['NONE', 'ASSISTED_EDITING', 'TRANSLATION', 'MANIPULATED', 'GENERATED'] as const;
export const ICONS = ['NONE', 'AI', 'AI_GENERATED', 'AI_MODIFIED'] as const;
export const LANGUAGES = ['pt', 'en', 'es', 'fr'] as const;
export type Language = (typeof LANGUAGES)[number];
export const PLACEMENTS = [
  'IMAGE_OVERLAY', 'CAPTION', 'VIDEO_START', 'VIDEO_INTERVALS', 'VIDEO_PERSISTENT', 'AUDIO_SPOKEN_START',
  'AUDIO_SPOKEN_REPEAT', 'TEXT_TOP', 'TEXT_COLOPHON', 'INTERFACE_NOTICE', 'CREDITS',
] as const;
export const MARKINGS = ['METADATA', 'WATERMARK', 'FINGERPRINT', 'LOG'] as const;
export const CHECK_SOURCES = ['SAMPLE', 'COMPLAINT', 'SUPPLIER', 'OTHER'] as const;
export const CHECK_RESULTS = ['OK', 'NONCONFORMITY'] as const;

export const contentRef = (n: number) => `ROT-${String(n).padStart(4, '0')}`;

/** The questions answered about one piece of content. `null` = not answered yet. */
export interface Assessment {
  role: (typeof ROLES)[number] | null;
  aiUse: (typeof AI_USES)[number] | null;
  generatedAt: string | null;
  lawEnforcement: boolean;
  legalBasis: string | null;
  supplierDeclaration: string | null;
  // art. 5: intimate content without consent or child sexual abuse material
  prohibited: boolean | null;
  // art. 3(60): four cumulative criteria of a deep fake
  dfResembles: boolean | null;
  dfSubject: boolean | null;
  dfExisting: boolean | null;
  dfSeemsAuthentic: boolean | null;
  // art. 50(4), first subparagraph: lighter duty for evidently artistic or fictional works
  artistic: boolean | null;
  informative: boolean | null;
  // art. 50(4), second subparagraph: text published to inform on matters of public interest
  publicInterest: boolean | null;
  humanReview: boolean | null;
  reviewerName: string | null;
  reviewNotes: string | null;
  editorialResponsible: string | null;
  editorialContact: string | null;
  aiAfterReview: boolean | null;
}

/** What is done about it. */
export interface Treatment {
  /** The organisation's decision; `null` follows the suggestion. */
  label: boolean | null;
  rationale: string | null;
  icon: (typeof ICONS)[number];
  language: Language;
  disclosureText: string | null;
  placements: string[];
  firstExposure: boolean;
  clear: boolean;
  accessible: boolean;
  markings: string[];
  markingTested: boolean;
  evidenceUrl: string | null;
  notes: string | null;
}

export const emptyAssessment = (): Assessment => ({
  role: null, aiUse: null, generatedAt: null, lawEnforcement: false, legalBasis: null, supplierDeclaration: null,
  prohibited: null, dfResembles: null, dfSubject: null, dfExisting: null, dfSeemsAuthentic: null, artistic: null,
  informative: null, publicInterest: null, humanReview: null, reviewerName: null, reviewNotes: null,
  editorialResponsible: null, editorialContact: null, aiAfterReview: null,
});

export const emptyTreatment = (): Treatment => ({
  label: null, rationale: null, icon: 'NONE', language: 'pt', disclosureText: null, placements: [],
  firstExposure: false, clear: false, accessible: false, markings: [], markingTested: false, evidenceUrl: null,
  notes: null,
});

export type Duty = 'PROVIDER_MARKING' | 'DEEPFAKE' | 'DEEPFAKE_ARTISTIC' | 'PUBLIC_TEXT';
export type Reason =
  | 'NO_AI' | 'STANDARD_EDITING' | 'LAW_ENFORCEMENT' | 'BEFORE_APPLICATION' | 'NOT_DEEPFAKE' | 'NOT_PUBLIC_INTEREST'
  | 'EDITORIAL_REVIEW' | 'THIRD_PARTY' | 'EXCEPTION_INCOMPLETE';

export interface Outcome {
  /** art. 5: the content must not be made or published, labelled or not */
  blocked: boolean;
  duties: Duty[];
  /** why something is not asked */
  reasons: Reason[];
  /** questions still to answer */
  missing: (keyof Assessment | 'formats')[];
  /** a visible or audible notice to the people who see it is asked */
  labelSuggested: boolean;
}

export interface Subject {
  formats: readonly string[];
  assessment: Assessment;
  plannedAt?: Date | string | null;
  publishedAt?: Date | string | null;
}

const isoDay = (v: Date | string | null | undefined) => (v ? new Date(v).toISOString().slice(0, 10) : null);
const before = (v: Date | string | null | undefined) => {
  const d = isoDay(v);
  return !!d && d < APPLIES_FROM;
};
const VISUAL_OR_SOUND = ['IMAGE', 'AUDIO', 'VIDEO'];

export function assess(subject: Subject): Outcome {
  const a = subject.assessment;
  const duties: Duty[] = [];
  const reasons: Reason[] = [];
  const missing: Outcome['missing'] = [];
  const need = (k: keyof Assessment) => { if (a[k] === null || a[k] === '') missing.push(k); };
  const done = (blocked = false): Outcome => ({
    blocked, duties, reasons: [...new Set(reasons)], missing,
    labelSuggested: duties.some((d) => d !== 'PROVIDER_MARKING'),
  });

  const hasText = subject.formats.includes('TEXT');
  const hasMedia = subject.formats.some((f) => VISUAL_OR_SOUND.includes(f));
  if (!subject.formats.length) missing.push('formats');
  need('aiUse');
  if (a.aiUse === null) return done();
  if (a.aiUse === 'NONE') { reasons.push('NO_AI'); return done(); }
  if (a.aiUse === 'ASSISTED_EDITING') { reasons.push('STANDARD_EDITING'); return done(); }
  if (hasMedia) {
    need('prohibited');
    if (a.prohibited) return done(true);
  }
  need('role');
  if (a.role === null) return done();
  if (a.lawEnforcement) {
    need('legalBasis');
    reasons.push('LAW_ENFORCEMENT');
    return done();
  }

  // translating a text is standard editing for the marking duty; dubbing a voice or altering a picture is not
  const translationOfText = a.aiUse === 'TRANSLATION' && !hasMedia;
  const provides = a.role === 'PROVIDER' || a.role === 'BOTH';
  const deploys = a.role === 'DEPLOYER' || a.role === 'BOTH';
  if (a.role === 'THIRD_PARTY') reasons.push('THIRD_PARTY');

  if (provides) {
    if (translationOfText) reasons.push('STANDARD_EDITING');
    else if (before(a.generatedAt)) reasons.push('BEFORE_APPLICATION');
    else duties.push('PROVIDER_MARKING');
  }

  if (!deploys) return done();

  if (hasMedia) {
    if (before(a.generatedAt)) reasons.push('BEFORE_APPLICATION');
    else {
      const criteria = ['dfResembles', 'dfSubject', 'dfExisting', 'dfSeemsAuthentic'] as const;
      // one "no" is enough: the criteria are cumulative
      if (criteria.some((k) => a[k] === false)) reasons.push('NOT_DEEPFAKE');
      else {
        criteria.forEach(need);
        if (criteria.every((k) => a[k] === true)) {
          need('artistic');
          if (a.artistic) need('informative');
          if (a.artistic !== null) {
            // the informative or commercial character prevails over the artistic one
            duties.push(a.artistic && a.informative === false ? 'DEEPFAKE_ARTISTIC' : 'DEEPFAKE');
          }
        }
      }
    }
  }

  if (hasText) {
    const published = subject.publishedAt ?? subject.plannedAt ?? null;
    if (before(published)) reasons.push('BEFORE_APPLICATION');
    else {
      need('publicInterest');
      if (a.publicInterest === false) reasons.push('NOT_PUBLIC_INTEREST');
      if (a.publicInterest) {
        need('humanReview');
        if (a.humanReview) need('aiAfterReview');
        // the exception needs both: a substantive review and someone who answers for the publication
        const reviewed = a.humanReview === true && a.aiAfterReview === false;
        const identified = !!a.editorialResponsible && !!a.reviewerName && !!a.reviewNotes;
        if (reviewed && identified) reasons.push('EDITORIAL_REVIEW');
        else if (a.humanReview !== null) duties.push('PUBLIC_TEXT');
        // said why, so that a forgotten field is not mistaken for a refusal of the exception
        if (reviewed && !identified) reasons.push('EXCEPTION_INCOMPLETE');
      }
    }
  }
  return done();
}

/** Whether the content carries a notice: what the organisation decided, or else what is suggested. */
export const labels = (outcome: Outcome, treatment: Treatment) => treatment.label ?? outcome.labelSuggested;

export type Problem =
  | 'ANSWERS' | 'BLOCKED' | 'RATIONALE' | 'WORDING' | 'PLACEMENT' | 'SPOKEN_NOTICE' | 'VISIBLE_NOTICE' | 'TEXT_NOTICE'
  | 'FIRST_EXPOSURE' | 'CLEAR' | 'ACCESSIBLE' | 'MARKING';

export const PROBLEM_PT: Record<Problem, string> = {
  ANSWERS: 'responder a todas as perguntas',
  BLOCKED: 'o conteúdo é proibido pelo artigo 5.º e não pode ser aprovado',
  RATIONALE: 'justificar a decisão de não rotular',
  WORDING: 'escrever o aviso ou escolher o ícone',
  PLACEMENT: 'indicar onde o aviso aparece',
  SPOKEN_NOTICE: 'incluir um aviso falado no áudio',
  VISIBLE_NOTICE: 'incluir um aviso visível na imagem ou no vídeo',
  TEXT_NOTICE: 'incluir um aviso junto ao texto',
  FIRST_EXPOSURE: 'confirmar que o aviso aparece logo na primeira exposição',
  CLEAR: 'confirmar que o aviso é claro e distinguível',
  ACCESSIBLE: 'confirmar os requisitos de acessibilidade',
  MARKING: 'indicar a marcação legível por máquina (metadados ou marca de água)',
};

export const nameOf = (p?: { firstName?: string | null; lastName?: string | null; email?: string | null } | null) =>
  p ? [p.firstName, p.lastName].filter(Boolean).join(' ') || p.email || null : null;
export const assessmentOf = (row: { assessment: unknown }): Assessment => ({ ...emptyAssessment(), ...(row.assessment as object) });
export const treatmentOf = (row: { treatment: unknown }): Treatment => ({ ...emptyTreatment(), ...(row.treatment as object) });

/** The version that is out: the latest one published, unless it was withdrawn. */
export function liveOf<V extends { version: number; publishedAt: Date | null; withdrawnAt: Date | null }>(versions: V[] | undefined): V | null {
  const last = (versions ?? []).filter((v) => v.publishedAt).sort((a, b) => b.version - a.version)[0];
  return last && !last.withdrawnAt ? last : null;
}

/** The places that exist for these formats; what was ticked for a format since removed counts for nothing. */
export const placementsFor = (formats: readonly string[]): string[] => PLACEMENTS.filter((p) => {
  if (p === 'INTERFACE_NOTICE' || p === 'CREDITS') return true;
  if (p === 'CAPTION') return formats.some((f) => f !== 'AUDIO');
  if (p === 'IMAGE_OVERLAY') return formats.includes('IMAGE');
  if (p.startsWith('VIDEO_')) return formats.includes('VIDEO');
  if (p.startsWith('AUDIO_')) return formats.includes('AUDIO') || formats.includes('VIDEO');
  return formats.includes('TEXT');
});

/** Where a notice is perceived, for each format. Audio has to be heard. */
const NOTICE_IN: Record<string, string[]> = {
  TEXT: ['TEXT_TOP', 'TEXT_COLOPHON', 'INTERFACE_NOTICE'],
  IMAGE: ['IMAGE_OVERLAY', 'CAPTION', 'INTERFACE_NOTICE', 'CREDITS'],
  VIDEO: ['VIDEO_START', 'VIDEO_INTERVALS', 'VIDEO_PERSISTENT', 'CAPTION', 'INTERFACE_NOTICE', 'CREDITS'],
  AUDIO: ['AUDIO_SPOKEN_START'],
};

/** The formats that need the notice: those the duties are about, or all of them when it is the organisation's choice. */
export function noticeFormats(formats: readonly string[], outcome: Outcome): string[] {
  const deepfake = outcome.duties.some((d) => d === 'DEEPFAKE' || d === 'DEEPFAKE_ARTISTIC');
  const text = outcome.duties.includes('PUBLIC_TEXT');
  const asked = formats.filter((f) => (f === 'TEXT' ? text : deepfake));
  return asked.length ? asked : [...formats];
}

/** What is still missing before the content can be approved. */
export function problems(subject: Subject, treatment: Treatment): Problem[] {
  const outcome = assess(subject);
  if (outcome.blocked) return ['BLOCKED'];
  const out: Problem[] = [];
  if (outcome.missing.length) out.push('ANSWERS');
  const label = labels(outcome, treatment);
  if (outcome.labelSuggested && !label && !treatment.rationale) out.push('RATIONALE');
  if (label) {
    if (!treatment.disclosureText && treatment.icon === 'NONE') out.push('WORDING');
    const possible = placementsFor(subject.formats);
    const placed = treatment.placements.filter((p) => possible.includes(p));
    if (!placed.length) out.push('PLACEMENT');
    else {
      // an artistic work may carry its spoken notice in the credits or where it is entered
      const artistic = outcome.duties.includes('DEEPFAKE_ARTISTIC') ? ['CREDITS', 'INTERFACE_NOTICE'] : [];
      const lacking = noticeFormats(subject.formats, outcome).filter((f) =>
        ![...NOTICE_IN[f], ...(f === 'AUDIO' ? artistic : [])].some((p) => placed.includes(p)));
      if (lacking.includes('AUDIO')) out.push('SPOKEN_NOTICE');
      if (lacking.includes('IMAGE') || lacking.includes('VIDEO')) out.push('VISIBLE_NOTICE');
      if (lacking.includes('TEXT')) out.push('TEXT_NOTICE');
    }
    if (!treatment.firstExposure) out.push('FIRST_EXPOSURE');
    if (!treatment.clear) out.push('CLEAR');
    if (!treatment.accessible) out.push('ACCESSIBLE');
  }
  if (outcome.duties.includes('PROVIDER_MARKING') && !treatment.markings.some((m) => m === 'METADATA' || m === 'WATERMARK')) {
    out.push('MARKING');
  }
  return out;
}

// ── Input ─────────────────────────────────────────────────────

const object = (v: unknown, label: string): Record<string, unknown> => {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new BadRequestException(`${label} inválido`);
  return v as Record<string, unknown>;
};
const listOf = <T extends string>(v: unknown, allowed: readonly T[], label: string): T[] => {
  const raw = textList(v, label, 20, 40);
  raw.forEach((x) => oneOf(x, allowed, label));
  return allowed.filter((x) => raw.includes(x));
};

export const parseFormats = (v: unknown): Format[] => {
  const formats = listOf(v, FORMATS, 'Formato');
  if (!formats.length) throw new BadRequestException('Indique pelo menos um formato.');
  return formats;
};

/** Only the known questions, on top of what was already answered. */
export function parseAssessment(body: unknown, current: Assessment): Assessment {
  const raw = object(body, 'Questionário');
  const out: Assessment = { ...current };
  const has = (k: string) => raw[k] !== undefined;
  const nothing = (v: unknown) => v === null || v === '';
  const answer = (k: keyof Assessment) => {
    if (has(k)) (out as any)[k] = nothing(raw[k]) ? null : boolStrict(raw[k], 'Resposta');
  };
  (['prohibited', 'dfResembles', 'dfSubject', 'dfExisting', 'dfSeemsAuthentic', 'artistic', 'informative',
    'publicInterest', 'humanReview', 'aiAfterReview'] as const).forEach(answer);
  if (has('role')) out.role = nothing(raw.role) ? null : oneOf(raw.role, ROLES, 'Papel');
  if (has('aiUse')) out.aiUse = nothing(raw.aiUse) ? null : oneOf(raw.aiUse, AI_USES, 'Utilização de IA');
  if (has('lawEnforcement')) out.lawEnforcement = boolStrict(raw.lawEnforcement, 'Resposta');
  if (has('generatedAt')) out.generatedAt = isoDay(date(raw.generatedAt, 'Data de criação'));
  if (has('legalBasis')) out.legalBasis = text(raw.legalBasis, 2000);
  if (has('supplierDeclaration')) out.supplierDeclaration = text(raw.supplierDeclaration, 4000);
  if (has('reviewerName')) out.reviewerName = text(raw.reviewerName, 300);
  if (has('reviewNotes')) out.reviewNotes = text(raw.reviewNotes, 4000);
  if (has('editorialResponsible')) out.editorialResponsible = text(raw.editorialResponsible, 300);
  if (has('editorialContact')) out.editorialContact = text(raw.editorialContact, 300);
  return out;
}

export function parseTreatment(body: unknown, current: Treatment): Treatment {
  const raw = object(body, 'Tratamento');
  const out: Treatment = { ...current };
  const has = (k: string) => raw[k] !== undefined;
  if (has('label')) out.label = raw.label === null ? null : boolStrict(raw.label, 'Decisão de rotular');
  if (has('rationale')) out.rationale = text(raw.rationale, 4000);
  if (has('icon')) out.icon = oneOf(raw.icon, ICONS, 'Ícone');
  if (has('language')) out.language = oneOf(raw.language, LANGUAGES, 'Idioma');
  if (has('disclosureText')) out.disclosureText = text(raw.disclosureText, 1000);
  if (has('placements')) out.placements = listOf(raw.placements, PLACEMENTS, 'Colocação');
  if (has('markings')) out.markings = listOf(raw.markings, MARKINGS, 'Marcação');
  for (const k of ['firstExposure', 'clear', 'accessible', 'markingTested'] as const) {
    if (has(k)) out[k] = boolStrict(raw[k], 'Resposta');
  }
  if (has('evidenceUrl')) out.evidenceUrl = webUrl(raw.evidenceUrl, 'Ligação para a evidência');
  if (has('notes')) out.notes = text(raw.notes, 4000);
  return out;
}

// ── Labelling policy of the organisation ──────────────────────

export interface Wording { generated: string; modified: string; audio: string; text: string }

export const DEFAULT_WORDING: Record<Language, Wording> = {
  pt: {
    generated: 'Conteúdo gerado por inteligência artificial',
    modified: 'Conteúdo modificado por inteligência artificial',
    audio: 'Atenção: este áudio foi gerado ou modificado por inteligência artificial.',
    text: 'Este texto foi gerado ou modificado por inteligência artificial.',
  },
  en: {
    generated: 'AI-generated content',
    modified: 'Content modified with AI',
    audio: 'Please note: this audio was generated or modified with artificial intelligence.',
    text: 'This text was generated or modified with artificial intelligence.',
  },
  es: {
    generated: 'Contenido generado por inteligencia artificial',
    modified: 'Contenido modificado con inteligencia artificial',
    audio: 'Atención: este audio ha sido generado o modificado con inteligencia artificial.',
    text: 'Este texto ha sido generado o modificado con inteligencia artificial.',
  },
  fr: {
    generated: 'Contenu généré par intelligence artificielle',
    modified: 'Contenu modifié par intelligence artificielle',
    audio: 'Attention : cet audio a été généré ou modifié par intelligence artificielle.',
    text: 'Ce texte a été généré ou modifié par intelligence artificielle.',
  },
};

export interface Policy {
  responsibleName: string | null;
  responsibleRole: string | null;
  responsibleContact: string | null;
  publicUrl: string | null;
  process: string | null;
  examples: string | null;
  resources: string | null;
  training: string | null;
  reportingChannel: string | null;
  checkEveryMonths: number;
  secondPerson: boolean;
  wording: Record<Language, Wording>;
}

export const emptyPolicy = (): Policy => ({
  responsibleName: null, responsibleRole: null, responsibleContact: null, publicUrl: null, process: null,
  examples: null, resources: null, training: null, reportingChannel: null, checkEveryMonths: 6, secondPerson: false,
  wording: structuredClone(DEFAULT_WORDING),
});

/** What was saved, on top of the defaults (a language or a field added later is never missing). */
export function policyOf(saved: unknown): Policy {
  const base = emptyPolicy();
  if (!saved || typeof saved !== 'object') return base;
  const s = saved as Partial<Policy>;
  const wording = base.wording;
  for (const lang of LANGUAGES) wording[lang] = { ...wording[lang], ...(s.wording?.[lang] ?? {}) };
  return { ...base, ...s, wording };
}

export function parsePolicy(body: unknown, current: Policy): Policy {
  const raw = object(body, 'Política');
  const out: Policy = { ...current };
  const has = (k: string) => raw[k] !== undefined;
  for (const k of ['responsibleName', 'responsibleRole', 'responsibleContact', 'reportingChannel'] as const) {
    if (has(k)) out[k] = text(raw[k], 300);
  }
  for (const k of ['process', 'examples', 'resources', 'training'] as const) if (has(k)) out[k] = text(raw[k], 8000);
  if (has('publicUrl')) out.publicUrl = webUrl(raw.publicUrl, 'Endereço público da política');
  if (has('secondPerson')) out.secondPerson = boolStrict(raw.secondPerson, 'Resposta');
  if (has('checkEveryMonths')) {
    const n = Number(raw.checkEveryMonths);
    if (!Number.isInteger(n) || n < 1 || n > 36) throw new BadRequestException('A periodicidade das verificações é de 1 a 36 meses.');
    out.checkEveryMonths = n;
  }
  if (has('wording')) {
    const given = object(raw.wording, 'Textos');
    const wording = structuredClone(current.wording);
    for (const lang of LANGUAGES) {
      if (given[lang] === undefined) continue;
      const set = object(given[lang], 'Textos');
      for (const k of ['generated', 'modified', 'audio', 'text'] as const) {
        // an emptied wording goes back to the standard one
        if (set[k] !== undefined) wording[lang][k] = text(set[k], 500) ?? DEFAULT_WORDING[lang][k];
      }
    }
    out.wording = wording;
  }
  return out;
}

/** The day of the next sample check, `months` after `from`. */
export function nextCheck(from: Date, months: number): Date {
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + months, 1, 12));
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(from.getUTCDate(), last));
  return d;
}

export const REMINDER_DAYS = 7;
