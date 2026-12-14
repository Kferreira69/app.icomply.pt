// Everything the app already knows without asking the server: screens, Academy
// videos, help-centre articles / FAQ and the per-page help guides. The server
// (GET /search) adds the user's own records; both are ranked by ./text.
// The catalogue is built in the user's language (the `locale` cookie).

import { getVideos } from '@/lib/content/academy-videos';
import { getFaq, getKbCategories } from '@/lib/content/help-kb';
import { getHelpContent } from '@/components/help/helpContent';
import { cookieLocale } from '@/i18n/format';
import { getSearchLabels, type SearchLabels } from './catalog.labels';
import { getPages } from './pages';
import {
  ParsedQuery, SearchField, TIER_ORDER, Tier, makeSnippet, matchFields, parseQuery,
} from './text';

export interface SearchResult {
  id: string;
  /** page | video | help | faq | guide | <server entity type> */
  type: string;
  typeLabel: string;
  title: string;
  subtitle?: string;
  href: string;
  tier: Tier;
  score: number;
  snippet?: string;
  matchedIn?: string;
}

interface CatalogEntry {
  id: string;
  type: string;
  typeLabel: string;
  title: string;
  subtitle?: string;
  href: string;
  fields: SearchField[];
}

const hl = (t: string) => `hl=${encodeURIComponent(t.slice(0, 80))}`;

// Per-page help guides (helpContent) → the screen they belong to.
const GUIDE_HREF: Record<string, string> = {
  dashboard: '/dashboard', risks: '/risks', projects: '/projects', tasks: '/tasks', evidence: '/evidence',
  reports: '/reports', audits: '/audits', capa: '/capa', policies: '/policies', vendors: '/vendors',
  settings: '/settings/organization', environment: '/environment',
};

const cache = new Map<string, CatalogEntry[]>();

function build(locale: string): CatalogEntry[] {
  const out: CatalogEntry[] = [];
  const labels = getSearchLabels(locale);

  for (const p of getPages(locale)) {
    out.push({
      id: `page:${p.href}`, type: 'page', typeLabel: labels.types.page, title: p.title, subtitle: p.group, href: p.href,
      fields: [
        { key: 'title', text: p.title, weight: 10, fuzzy: true },
        { key: 'keywords', text: p.keywords, weight: 6 },
        { key: 'group', text: p.group, weight: 4 },
        // Portuguese and English words of the screen, when the app is in another language
        { key: 'aliases', text: p.aliases ?? '', weight: 5 },
      ],
    });
  }

  for (const v of getVideos(locale)) {
    out.push({
      id: `video:${v.id}`, type: 'video', typeLabel: labels.types.video, title: v.title,
      subtitle: `${v.categoryLabel} · ${v.url ? v.duration : labels.videoSoon} · ${v.levelLabel}`, href: `/academy?${hl(v.title)}`,
      fields: [
        { key: 'title', text: v.title, weight: 10, fuzzy: true },
        { key: 'topics', text: v.topics.join(' '), weight: 6 },
        { key: 'category', text: v.categoryLabel, weight: 4 },
        { key: 'description', text: v.description, weight: 3 },
        // lets "formação / tutorial / academia" reach the videos as *related* results
        { key: 'kind', text: labels.videoKind, weight: 3 },
      ],
    });
  }

  for (const cat of getKbCategories(locale)) {
    for (const a of cat.articles) {
      out.push({
        id: `help:${a.title}`, type: 'help', typeLabel: labels.types.help, title: a.title, subtitle: cat.label,
        href: `/help?${hl(a.title)}`,
        fields: [
          { key: 'title', text: a.title, weight: 10, fuzzy: true },
          { key: 'category', text: cat.label, weight: 4 },
          { key: 'body', text: a.body, weight: 3, long: true },
        ],
      });
    }
  }

  for (const f of getFaq(locale)) {
    out.push({
      id: `faq:${f.q}`, type: 'faq', typeLabel: labels.types.faq, title: f.q, href: `/help?${hl(f.q)}`,
      fields: [
        { key: 'title', text: f.q, weight: 10, fuzzy: true },
        { key: 'body', text: f.a, weight: 3, long: true },
      ],
    });
  }

  for (const [key, g] of Object.entries(getHelpContent(locale))) {
    if (key === 'default' || !GUIDE_HREF[key]) continue;
    out.push({
      id: `guide:${key}`, type: 'guide', typeLabel: labels.types.guide, title: g.title, subtitle: labels.guideSubtitle,
      href: GUIDE_HREF[key],
      fields: [
        { key: 'title', text: g.title, weight: 10, fuzzy: true },
        { key: 'description', text: g.description, weight: 3 },
        { key: 'sections', text: g.sections.map(s => `${s.heading}. ${s.text}`).join(' '), weight: 2, long: true },
        { key: 'tips', text: g.tips.join(' '), weight: 2, long: true },
      ],
    });
  }

  return out;
}

/** Drops the stop-words ./text does not know (it must stay identical to the backend copy). */
function withoutStopWords(q: ParsedQuery, stopWords: string[]): ParsedQuery {
  const keep = q.tokens.map((_, i) => i).filter(i => !stopWords.includes(q.tokens[i]));
  if (!keep.length || keep.length === q.tokens.length) return q;
  return { ...q, tokens: keep.map(i => q.tokens[i]), stems: keep.map(i => q.stems[i]) };
}

/** Search the built-in catalogue (instant, no network). */
export function searchCatalog(parsed: ParsedQuery, locale: string = cookieLocale()): SearchResult[] {
  if (!parsed.tokens.length) return [];
  const labels = getSearchLabels(locale);
  const q = withoutStopWords(parsed, labels.stopWords);
  let entries = cache.get(locale);
  if (!entries) cache.set(locale, entries = build(locale));
  const hits: SearchResult[] = [];
  for (const e of entries) {
    const m = matchFields(e.fields, q);
    if (!m) continue;
    const field = e.fields.find(f => f.key === m.field);
    const snippet = field && !['title', 'keywords', 'group', 'aliases'].includes(field.key)
      ? makeSnippet(field.text, q) : '';
    hits.push({
      id: e.id, type: e.type, typeLabel: e.typeLabel, title: e.title, subtitle: e.subtitle, href: e.href,
      tier: m.tier,
      // screens are what people usually want first when the name matches
      score: m.score * (e.type === 'page' ? 1.2 : 1),
      snippet: snippet || undefined,
      matchedIn: m.field === 'title' ? undefined : labels.fields[m.field] ?? m.field,
    });
  }
  return hits;
}

const BUILT_IN_TYPES = new Set(['page', 'video', 'help', 'faq', 'guide']);

/** Translates the Portuguese labels of a server hit; what the user wrote in the record stays as it is. */
function localizeHit(r: SearchResult, server: NonNullable<SearchLabels['server']>): SearchResult {
  return {
    ...r,
    typeLabel: server.types[r.type] ?? r.typeLabel,
    matchedIn: r.matchedIn && (server.matched[r.matchedIn] ?? r.matchedIn),
    subtitle: r.subtitle?.split(' · ')
      .map(part => server.words[part] ?? part.replace(/^Cláusula (?=\d)/, `${server.clause} `)) // i18n-ignore
      .join(' · '),
  };
}

export function mergeResults(...lists: SearchResult[][]): SearchResult[] {
  const { server } = getSearchLabels(cookieLocale());
  const all = lists.flat().map(r => (server && !BUILT_IN_TYPES.has(r.type) ? localizeHit(r, server) : r));
  return all.sort((a, b) => TIER_ORDER[a.tier] - TIER_ORDER[b.tier] || b.score - a.score);
}

export { parseQuery };
