// ── Official sources of the Regulatory Monitoring add-on ──────
// The addresses are fixed here: nothing typed by a user is ever fetched, and nothing about a customer is sent.
// Each one was read successfully with the product's own user agent. Sources that publish nothing readable, or
// that refuse automated reading, are not listed: see docs/regulatory-monitoring.md.
// Technical vulnerability advisories (CERT feeds) are left out on purpose: they are not regulatory changes.

import { FeedEntry, entities, plainText } from './feed-parser';

export const REGULATORY_ADDON_KEY = 'regulatory_monitoring';

export const TOPICS = [
  'PRIVACY', 'CYBERSECURITY', 'RESILIENCE', 'AI', 'DIGITAL', 'FINANCIAL', 'AML', 'ESG', 'LABOUR', 'ETHICS',
] as const;
export type Topic = (typeof TOPICS)[number];

export const JURISDICTIONS = ['PT', 'EU', 'ES', 'FR', 'UK', 'IT', 'INT'] as const;
export type Jurisdiction = (typeof JURISDICTIONS)[number];

export interface FeedSource {
  key: string;
  label: string;
  jurisdiction: Jurisdiction;
  urls: string[];
  /** Every publication of this source is relevant to these topics. Empty: an item is kept only if it names a topic. */
  defaultTopics: Topic[];
  /** Narrows what the source publishes before anything else is looked at. */
  keep?: (entry: FeedEntry) => boolean;
  /** Topics that depend on the entry itself (who issued it). */
  topicsFor?: (entry: FeedEntry) => Topic[];
  /** For a news page without a feed: reads the entries from the HTML. */
  page?: (html: string) => FeedEntry[];
}

// ── Portuguese regulators that publish in the Diário da República but have no feed of their own ──
const REGULATORS: Array<[RegExp, Topic]> = [
  [/Banco de Portugal/i, 'FINANCIAL'],
  [/Comissão do Mercado de Valores Mobiliários/i, 'FINANCIAL'],
  [/Autoridade de Supervisão de Seguros/i, 'FINANCIAL'],
  [/Comissão Nacional de Proteção de Dados/i, 'PRIVACY'],
  [/Autoridade Nacional de Comunicações|ANACOM/i, 'DIGITAL'],
  [/Centro Nacional de Cibersegurança|Gabinete Nacional de Segurança/i, 'CYBERSECURITY'],
  [/Autoridade da Concorrência/i, 'ETHICS'],
  [/Mecanismo Nacional Anticorrupção/i, 'ETHICS'],
  [/Autoridade para as Condições do Trabalho|Comissão para a Igualdade no Trabalho/i, 'LABOUR'],
  [/Entidade Reguladora dos Serviços Energéticos|Entidade Reguladora para a Comunicação Social/i, 'DIGITAL'],
];
// the issuer opens the summary
const issuer = (entry: FeedEntry) => REGULATORS.find(([name]) => name.test(entry.summary.slice(0, 160)));
const NORMATIVE = /^(Regulamento|Instrução|Deliberação|Aviso|Diretiva|Norma Regulamentar|Lei|Decreto|Portaria)/;

// ── CNPD publishes its news as a page of cards, with no feed ──
export function cnpdNews(html: string): FeedEntry[] {
  const out: FeedEntry[] = [];
  const parts = html.split('<a href="/comunicacao-publica/noticias/').slice(1);
  for (const part of parts) {
    const end = part.indexOf('</a>');
    if (end < 0) continue;
    const slug = part.slice(0, part.indexOf('"'));
    const card = part.slice(0, end);
    const field = (name: string) =>
      plainText(new RegExp(`class="c-card-${name}"[^>]*>([\\s\\S]*?)</div>`).exec(card)?.[1] ?? '');
    const date = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(field('date'));
    // only the large cards have a heading; in the others the text is the title
    const header = field('header');
    const title = header || field('text');
    if (!slug || !title || !date) continue;
    out.push({
      title,
      link: new URL(`/comunicacao-publica/noticias/${entities(slug)}`, 'https://www.cnpd.pt').href,
      summary: header ? field('text') : '',
      publishedAt: new Date(`${date[3]}-${date[2]}-${date[1]}T00:00:00Z`),
      categories: [],
    });
  }
  return out;
}

const src = (
  key: string, name: string, jurisdiction: Jurisdiction, defaultTopics: Topic[], urls: string[], more: Partial<FeedSource> = {},
): FeedSource => ({ key, label: name, jurisdiction, defaultTopics, urls, ...more });

export const SOURCES: FeedSource[] = [
  // ── Portugal ──
  src('DRE', 'Diário da República (Série I)', 'PT', [], ['https://files.diariodarepublica.pt/rss/serie1-html.xml']),
  src('DRE_REG', 'Diário da República (Série II — reguladores)', 'PT', [], ['https://files.diariodarepublica.pt/rss/serie2-html.xml'], {
    keep: (e) => NORMATIVE.test(e.title) && !!issuer(e),
    topicsFor: (e) => { const found = issuer(e); return found ? [found[1]] : []; },
  }),
  src('CNPD', 'CNPD', 'PT', ['PRIVACY'], ['https://www.cnpd.pt/comunicacao-publica/noticias/'], { page: cnpdNews }),
  src('CNCS', 'CNCS', 'PT', ['CYBERSECURITY'], ['https://www.cncs.gov.pt/docs/noticias/feed-rss/index.xml']),
  src('MENAC', 'MENAC (anticorrupção)', 'PT', ['ETHICS'], ['https://menac.pt/feed/']),

  // ── European Union ──
  // 162: Parliament and Council legislation; 222: Official Journal L (includes delegated and implementing acts)
  src('EU_OJ', 'EUR-Lex (legislação)', 'EU', [], [
    'https://eur-lex.europa.eu/PT/display-feed.rss?rssId=162',
    'https://eur-lex.europa.eu/PT/display-feed.rss?rssId=222',
  ]),
  src('EU_PROPOSALS', 'EUR-Lex (propostas da Comissão)', 'EU', [], ['https://eur-lex.europa.eu/PT/display-feed.rss?rssId=161']),
  src('EDPB', 'EDPB', 'EU', ['PRIVACY'], ['https://www.edpb.europa.eu/feed/news_en', 'https://www.edpb.europa.eu/feed/publications_en']),
  src('EDPS', 'EDPS', 'EU', ['PRIVACY'], ['https://www.edps.europa.eu/feed/news_en']),
  src('EBA', 'EBA', 'EU', ['FINANCIAL'], ['https://www.eba.europa.eu/news-press/news/rss.xml']),
  src('ESMA', 'ESMA', 'EU', ['FINANCIAL'], ['https://www.esma.europa.eu/rss.xml']),
  src('EIOPA', 'EIOPA', 'EU', ['FINANCIAL'], ['https://www.eiopa.europa.eu/node/4816/rss_en']),
  src('SSM', 'BCE — Supervisão Bancária', 'EU', ['FINANCIAL'], ['https://www.bankingsupervision.europa.eu/rss/press.html']),
  src('AMLA', 'AMLA', 'EU', ['AML'], ['https://www.amla.europa.eu/node/19/rss_en']),
  src('EC_DIGITAL', 'Comissão Europeia — Digital', 'EU', ['DIGITAL'], ['https://digital-strategy.ec.europa.eu/en/rss.xml']),
  src('EC_FINANCE', 'Comissão Europeia — Serviços financeiros', 'EU', ['FINANCIAL'], ['https://finance.ec.europa.eu/node/2/rss_en']),
  src('EC_PRESS', 'Comissão Europeia — Imprensa', 'EU', [], ['https://ec.europa.eu/commission/presscorner/api/rss?language=pt']),
  src('CURIA', 'Tribunal de Justiça da UE', 'EU', [], ['https://curia.europa.eu/site/rss.jsp?lang=en']),
  src('FRA', 'Agência dos Direitos Fundamentais', 'EU', [], ['https://fra.europa.eu/en/rss.xml']),
  src('OLAF', 'OLAF (antifraude)', 'EU', [], ['https://anti-fraud.ec.europa.eu/node/2/rss_en']),
  src('EEA', 'Agência Europeia do Ambiente', 'EU', ['ESG'], ['https://www.eea.europa.eu/en/rss.xml']),
  src('EU_OSHA', 'EU-OSHA (segurança no trabalho)', 'EU', ['LABOUR'], ['https://osha.europa.eu/en/rss-feeds/latest/news.xml']),

  // ── Other countries (off until an organisation chooses them) ──
  src('AEPD', 'AEPD', 'ES', ['PRIVACY'], ['https://www.aepd.es/noticias/feed.xml']),
  src('BOE', 'Boletín Oficial del Estado (disposições gerais)', 'ES', [], ['https://www.boe.es/rss/boe.php'], {
    keep: (e) => e.categories.some((c) => c.startsWith('I. ')),
  }),
  src('SEPBLAC', 'SEPBLAC', 'ES', ['AML'], ['https://www.sepblac.es/es/feed/']),
  src('BDE', 'Banco de España', 'ES', ['FINANCIAL'], ['https://www.bde.es/wbe/es/inicio/rss/rss-noticias/']),
  src('CNIL', 'CNIL', 'FR', ['PRIVACY'], ['https://www.cnil.fr/fr/rss.xml']),
  src('AMF_FR', 'AMF', 'FR', ['FINANCIAL'], ['https://www.amf-france.org/fr/flux-rss/display/21']),
  src('UK_LEG', 'legislation.gov.uk', 'UK', [], ['https://www.legislation.gov.uk/new/data.feed']),
  src('NCSC_UK', 'NCSC', 'UK', ['CYBERSECURITY'], ['https://www.ncsc.gov.uk/api/1/services/v1/all-rss-feed.xml']),
  src('FCA', 'FCA', 'UK', ['FINANCIAL'], ['https://www.fca.org.uk/news/rss.xml']),
  src('GARANTE', 'Garante Privacy', 'IT', ['PRIVACY'], ['https://www.garanteprivacy.it/o/gpdp-rss/rss?t=news']),
  src('OECD_AI', 'OCDE — Observatório de IA', 'INT', ['AI'], ['https://wp.oecd.ai/feed/']),
];

export const SOURCE_KEYS = SOURCES.map((s) => s.key);
export const DEFAULT_SOURCE_KEYS = SOURCES.filter((s) => s.jurisdiction === 'PT' || s.jurisdiction === 'EU').map((s) => s.key);
export const sourceLabel = (key: string) => SOURCES.find((s) => s.key === key)?.label ?? key;

/** Items collected by the monitoring have this id prefix; anything else was in the table before it. */
export const MONITORED_PREFIX = 'rm-';
/** The fixed examples that an earlier button used to load. */
export const SAMPLE_PREFIX = 'seed-';
