// ── Vendor security questionnaire: shape, standard content and validation of custom templates ──
import { BadRequestException } from '@nestjs/common';
import { text } from '../common/utils/input';

export type QuestionType = 'yesno' | 'select' | 'multiselect' | 'text' | 'textarea';
export type YesNo = 'Sim' | 'Não';

export interface Question {
  key: string;
  label: string;
  type: QuestionType;
  options?: string[];
  /** How much the question counts (1 normal, 2 or 3 critical). */
  weight?: number;
  /** yesno: the answer that is good for security. Absent = the question informs but does not score. */
  favourable?: YesNo;
  /** select / multiselect: 0–100 per option. Absent = does not score. */
  points?: Record<string, number>;
}

export interface Section {
  key: string;
  label: string;
  questions: Question[];
}

export const STANDARD_TEMPLATE_ID = 'standard';
export const STANDARD_TEMPLATE_NAME = 'Questionário padrão iComply';
export const YES_NO: YesNo[] = ['Sim', 'Não'];

const yes = (key: string, label: string, weight = 1): Question => ({ key, label, type: 'yesno', favourable: 'Sim', weight });
const scale = (key: string, label: string, points: Record<string, number>, weight = 1): Question =>
  ({ key, label, type: 'select', options: Object.keys(points), points, weight });

export const QUESTIONNAIRE_SECTIONS: Section[] = [
  {
    key: 'organization',
    label: 'Informação sobre a Organização',
    questions: [
      { key: 'employees', label: 'Número de colaboradores', type: 'select', options: ['<10', '10-50', '51-250', '251-1000', '>1000'] },
      {
        key: 'certifications',
        label: 'Certificações de segurança (ISO 27001, SOC 2, etc.)',
        type: 'multiselect',
        options: ['ISO 27001', 'SOC 2', 'ISO 9001', 'PCI DSS', 'NIST', 'Nenhuma', 'Outra'],
        points: { 'ISO 27001': 100, 'SOC 2': 100, 'ISO 9001': 25, 'PCI DSS': 75, NIST: 75, Nenhuma: 0, Outra: 25 },
      },
      yes('has_dpo', 'Tem DPO (Data Protection Officer)?'),
      yes('gdpr_compliant', 'A sua organização está conforme com o RGPD?', 2),
    ],
  },
  {
    key: 'data_security',
    label: 'Segurança da Informação',
    questions: [
      yes('encryption_rest', 'Os dados são encriptados em repouso?', 2),
      yes('encryption_transit', 'Os dados são encriptados em trânsito (TLS)?', 2),
      yes('access_control', 'Existe controlo de acesso baseado em roles (RBAC)?', 2),
      yes('mfa_enabled', 'MFA é obrigatório para sistemas críticos?', 2),
      yes('vulnerability_scans', 'Realizam scans de vulnerabilidade regulares?'),
      scale('penetration_testing', 'Realizam testes de penetração?',
        { Nunca: 0, Esporadicamente: 40, Anualmente: 100, Semestralmente: 100, Trimestralmente: 100 }),
      yes('security_training', 'Os colaboradores recebem formação de segurança?'),
    ],
  },
  {
    key: 'data_processing',
    label: 'Processamento de Dados',
    questions: [
      scale('data_location', 'Onde são processados/armazenados os dados?',
        { Portugal: 100, EU: 100, EEE: 100, USA: 50, 'Outro país terceiro': 0, 'Múltiplas jurisdições': 50 }),
      { key: 'subprocessors', label: 'Utilizam subprocessadores para processar os nossos dados?', type: 'yesno' },
      { key: 'subprocessors_list', label: 'Se sim, indique os principais subprocessadores:', type: 'text' },
      yes('data_retention', 'Têm política de retenção de dados documentada?'),
      yes('data_deletion', 'Conseguem apagar/devolver dados no fim do contrato?', 2),
      scale('breach_notification', 'Prazo de notificação de incidentes de segurança:',
        { '24 horas': 100, '48 horas': 75, '72 horas': 50, '5 dias': 10, 'Não definido': 0 }, 2),
    ],
  },
  {
    key: 'business_continuity',
    label: 'Continuidade de Negócio',
    questions: [
      yes('bcp_exists', 'Têm plano de continuidade de negócio documentado?'),
      yes('bcp_tested', 'O plano é testado regularmente?'),
      scale('rto', 'Recovery Time Objective (RTO) para serviços críticos:',
        { '<1 hora': 100, '1-4 horas': 100, '4-24 horas': 75, '1-3 dias': 40, '>3 dias': 10, 'Não definido': 0 }),
      scale('rpo', 'Recovery Point Objective (RPO) para dados críticos:',
        { '<15 min': 100, '15-60 min': 100, '1-4 horas': 75, '4-24 horas': 50, '>24 horas': 10, 'Não definido': 0 }),
    ],
  },
  {
    key: 'compliance',
    label: 'Conformidade e Auditoria',
    questions: [
      yes('audit_internal', 'Realizam auditorias internas de segurança?'),
      yes('audit_external', 'São auditados por entidades externas?'),
      { key: 'incident_history', label: 'Sofreram incidentes de segurança nos últimos 2 anos?', type: 'yesno', favourable: 'Não', weight: 1 },
      { key: 'incident_detail', label: 'Se sim, descreva brevemente:', type: 'text' },
      { key: 'additional_info', label: 'Informação adicional que considere relevante:', type: 'textarea' },
    ],
  },
];

/** Sections as stored on a questionnaire or template; anything unusable falls back to the standard ones. */
export function sectionsOf(stored: unknown): Section[] {
  return Array.isArray(stored) && stored.length ? (stored as Section[]) : QUESTIONNAIRE_SECTIONS;
}

/** What the vendor receives: no weights and no hint of which answers score well. */
export function publicSections(sections: Section[]) {
  return sections.map((s) => ({
    key: s.key,
    label: s.label,
    questions: s.questions.map((q) => ({ key: q.key, label: q.label, type: q.type, ...(q.options && { options: q.options }) })),
  }));
}

// ── Custom template validation ────────────────────────────────

const MAX_SECTIONS = 15;
const MAX_QUESTIONS = 100;
const MAX_OPTIONS = 20;
const KEY_RE = /^[A-Za-z0-9_]{1,40}$/;
const TYPES: QuestionType[] = ['yesno', 'select', 'multiselect', 'text', 'textarea'];

function uniqueKey(wanted: unknown, prefix: string, used: Set<string>): string {
  let key = typeof wanted === 'string' && KEY_RE.test(wanted) && !used.has(wanted) ? wanted : '';
  for (let i = used.size + 1; !key; i++) {
    if (!used.has(`${prefix}${i}`)) key = `${prefix}${i}`;
  }
  used.add(key);
  return key;
}

function cleanOptions(value: unknown, label: string): string[] {
  if (!Array.isArray(value)) throw new BadRequestException(`«${label}»: indique as opções de resposta`);
  const options = value.map((o) => text(o, 100)).filter((o): o is string => !!o);
  if (options.length < 2 || options.length > MAX_OPTIONS) {
    throw new BadRequestException(`«${label}»: entre 2 e ${MAX_OPTIONS} opções`);
  }
  // multiselect answers travel as a comma-separated list
  if (options.some((o) => o.includes(','))) throw new BadRequestException(`«${label}»: as opções não podem ter vírgulas`);
  if (new Set(options).size !== options.length) throw new BadRequestException(`«${label}»: há opções repetidas`);
  return options;
}

export function cleanSections(value: unknown): Section[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_SECTIONS) {
    throw new BadRequestException(`O modelo tem de ter entre 1 e ${MAX_SECTIONS} secções`);
  }
  const sectionKeys = new Set<string>();
  let total = 0;

  return value.map((s: any) => {
    const label = text(s?.label, 200);
    if (!label) throw new BadRequestException('Cada secção precisa de um título');
    if (!Array.isArray(s.questions) || !s.questions.length) {
      throw new BadRequestException(`A secção «${label}» não tem perguntas`);
    }
    total += s.questions.length;
    if (total > MAX_QUESTIONS) throw new BadRequestException(`No máximo ${MAX_QUESTIONS} perguntas por modelo`);

    const questionKeys = new Set<string>();
    const questions: Question[] = s.questions.map((q: any) => {
      const qLabel = text(q?.label, 500);
      if (!qLabel) throw new BadRequestException(`Há uma pergunta sem texto em «${label}»`);
      if (!TYPES.includes(q.type)) throw new BadRequestException(`«${qLabel}»: tipo de pergunta inválido`);

      const clean: Question = { key: uniqueKey(q.key, 'q', questionKeys), label: qLabel, type: q.type };
      const weight = Number(q.weight);
      const scored = () => { clean.weight = [1, 2, 3].includes(weight) ? weight : 1; };

      if (q.type === 'yesno' && YES_NO.includes(q.favourable)) {
        clean.favourable = q.favourable;
        scored();
      }
      if (q.type === 'select' || q.type === 'multiselect') {
        clean.options = cleanOptions(q.options, qLabel);
        const points: Record<string, number> = {};
        for (const option of clean.options) {
          const p = q.points?.[option];
          if (p === undefined || p === null || p === '') continue;
          const n = Number(p);
          if (!Number.isInteger(n) || n < 0 || n > 100) {
            throw new BadRequestException(`«${qLabel}»: a pontuação de cada opção é um inteiro de 0 a 100`);
          }
          points[option] = n;
        }
        if (Object.keys(points).length) {
          clean.points = points;
          scored();
        }
      }
      return clean;
    });

    return { key: uniqueKey(s.key, 's', sectionKeys), label, questions };
  });
}
