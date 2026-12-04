// ── What a publication is about ───────────────────────────────
// Keyword rules, in Portuguese and English, over the title, summary and categories. They only decide which
// topics an organisation sees it under; the text itself is never rewritten.

import { createHash } from 'crypto';
import { FeedEntry } from './feed-parser';
import { FeedSource, MONITORED_PREFIX, Topic } from './sources';

/** Lower case, no accents, padded: a keyword matches whole words only. */
export const normalise = (s: string) =>
  ` ${s.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^a-z0-9/]+/g, ' ').trim()} `;

const KEYWORDS: Record<Topic, string[]> = {
  PRIVACY: ['protecao de dados', 'dados pessoais', 'data protection', 'personal data', 'gdpr', 'rgpd', 'privacidade', 'privacy', '2016/679', 'eprivacy', 'proteccion de datos', 'datos personales', 'protection des donnees', 'donnees personnelles', 'donnees a caractere personnel'],
  CYBERSECURITY: ['ciberseguranca', 'cybersecurity', 'cyber security', 'ciber resiliencia', 'ciberresiliencia', 'cyber resilience', 'nis2', 'nis 2', '2022/2555', 'seguranca das redes', 'network and information security', 'ciberseguridad', 'cybersecurite', 'ciberataques', 'cyberattaque', 'cyber attacks', 'cyber threats', 'cyber threat'],
  RESILIENCE: ['dora', 'resiliencia operacional', 'operational resilience', '2022/2554', 'entidades criticas', 'critical entities', 'continuidade de negocio', 'ict risk', 'ict third party', 'resiliencia operativa', 'resilience operationnelle', 'entites critiques'],
  AI: ['inteligencia artificial', 'artificial intelligence', 'ai act', '2024/1689', 'ai system', 'ai systems', 'sistemas de ia', 'intelligence artificielle'],
  DIGITAL: ['servicos digitais', 'mercados digitais', 'digital services act', 'digital markets act', 'data act', 'regulamento dos dados', 'eidas', 'identidade digital', 'digital identity', '2022/2065', 'servicios digitales', 'services numeriques', 'identidad digital', 'identite numerique'],
  FINANCIAL: ['instituicoes de credito', 'credit institutions', 'servicos de pagamento', 'payment services', 'instrumentos financeiros', 'investment firms', 'empresas de investimento', 'seguradoras', 'insurance', 'criptoativos', 'crypto assets', 'solvencia', 'solvency', 'banking', 'entidades de credito', 'etablissements de credit', 'servicios de pago', 'services de paiement', 'mercado de valores'],
  AML: ['branqueamento de capitais', 'money laundering', 'financiamento do terrorismo', 'terrorist financing', 'medidas restritivas', 'restrictive measures', 'aml', 'blanqueo de capitales', 'blanchiment', 'financiacion del terrorismo', 'financement du terrorisme', 'mesures restrictives'],
  ESG: ['sustentabilidade', 'sustainability', 'csrd', 'taxonomia', 'taxonomy', 'gases com efeito de estufa', 'greenhouse gas', 'due diligence', 'dever de diligencia', 'sostenibilidad', 'durabilite', 'developpement durable'],
  LABOUR: ['codigo do trabalho', 'contrato de trabalho', 'trabalhadores', 'workers', 'transparencia salarial', 'pay transparency', 'seguranca e saude no trabalho', 'health and safety at work', 'retribuicao minima', 'remuneracao minima', 'trabajadores', 'travailleurs', 'code du travail', 'salario minimo', 'transparencia retributiva'],
  ETHICS: ['corrupcao', 'corruption', 'denunciantes', 'denuncia de infracoes', 'whistleblowing', 'whistleblowers', 'rgpc', 'conflitos de interesses', 'conflicts of interest', 'corrupcion', 'informantes', 'lanceurs d alerte', 'canal de denuncias'],
};

const FRAMEWORKS: Array<[string, string[]]> = [
  ['GDPR', ['gdpr', 'rgpd', '2016/679', 'protecao de dados', 'data protection', 'proteccion de datos', 'protection des donnees']],
  ['NIS2', ['nis2', 'nis 2', '2022/2555']],
  ['DORA', ['dora', '2022/2554']],
  ['EU_AI_ACT', ['ai act', '2024/1689', 'regulamento da inteligencia artificial']],
];

const has = (text: string, words: string[]) => words.some((w) => text.includes(` ${w} `));

// "AI" and "IA" only in capitals: lower case, without accents, they are ordinary words
const AI_ACRONYM = /(?<!\p{L})(AI|IA)(?!\p{L})/u;

export const topicsOf = (text: string): Topic[] => {
  const t = normalise(text);
  return (Object.keys(KEYWORDS) as Topic[])
    .filter((topic) => has(t, KEYWORDS[topic]) || (topic === 'AI' && AI_ACRONYM.test(text)));
};

export const frameworksOf = (text: string): string[] => {
  const t = normalise(text);
  return FRAMEWORKS.filter(([, words]) => has(t, words)).map(([code]) => code);
};

// binding acts, as their titles start
const BINDING = /^(lei|lei organica|decreto lei|decreto regulamentar|portaria|regulamento|diretiva|regulation|directive|ley|ley organica|real decreto|reglamento|directiva|loi|decret|reglement) /;

/** HIGH for a binding act, MEDIUM for everything else. Nothing is called critical by a rule. */
export const importanceOf = (title: string): 'HIGH' | 'MEDIUM' => {
  const t = normalise(title).trim();
  return BINDING.test(`${t} `) && !/^regulamento (de execucao|de extensao)/.test(t) ? 'HIGH' : 'MEDIUM';
};

export const itemId = (link: string) => MONITORED_PREFIX + createHash('sha1').update(link).digest('hex');

const cut = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`);

export const MAX_AGE_DAYS = 90;
const LEAD = 600;

/** The row to store, or null when the publication is old or concerns none of the topics. */
export function toItem(source: FeedSource, entry: FeedEntry, now = new Date()) {
  if (source.keep && !source.keep(entry)) return null;
  // EUR-Lex puts the reference in front of the title, and "{}" where there is no description
  let title = entry.title.replace(/^CELEX:[0-9A-Z()]+:\s*/, '');
  let summary = entry.summary === '{}' ? '' : entry.summary.replace(/ - Referencia: [A-Z0-9-]+ - KBytes: .*$/, '');
  if (/^CELEX:[0-9A-Z()]+$/.test(title) && summary) { title = summary; summary = ''; }

  // DRE: "Lei n.º 1/2026  -  Diário da República n.º 2/2026, Série I de 2026-01-02"
  const dre = / - Diário da República n\.º [^,]+, Série I+ de (\d{4}-\d{2}-\d{2})$/.exec(title);
  let publishedAt = entry.publishedAt;
  if (dre) {
    title = title.slice(0, dre.index).trim();
    publishedAt = publishedAt ?? new Date(`${dre[1]}T00:00:00Z`);
  }

  // several feeds keep years of history: only what is recent counts as monitoring
  if (publishedAt && now.getTime() - publishedAt.getTime() > MAX_AGE_DAYS * 86_400_000) return null;

  // some feeds put the whole page in the description: only its opening says what it is about
  const text = [title, summary.slice(0, LEAD), ...entry.categories].join(' · ');
  const found = topicsOf(text);
  const topics = [...new Set<Topic>([...source.defaultTopics, ...(source.topicsFor?.(entry) ?? []), ...found])];
  if (!topics.length) return null;

  return {
    id: itemId(entry.link),
    source: source.key,
    sourceUrl: entry.link,
    title: cut(title, 500),
    summary: summary ? cut(summary, 1500) : null,
    publishedAt: publishedAt && publishedAt <= now ? publishedAt : now,
    // then the date above is the day it was collected
    dateUnknown: !publishedAt,
    topics,
    frameworks: frameworksOf(text),
    jurisdiction: source.jurisdiction,
    importance: importanceOf(title),
  };
}
