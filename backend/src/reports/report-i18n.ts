// The language of the report documents. The Portuguese sentence is the key; each content file registers its own
// translations, and report-i18n.spec.ts fails when a sentence has none.
import type { Lang } from '../common/i18n/language';

export type Vars = Record<string, string | number>;
/** English, Spanish, French. */
export type Translations = Record<string, [string, string, string]>;

const TABLE: Translations = {};
/** Sentences registered twice with different translations, and ones asked for with none: both fail the tests. */
export const conflicts: string[] = [];
export const missing = new Set<string>();
export function register(texts: Translations): void {
  for (const [pt, translated] of Object.entries(texts)) {
    if (TABLE[pt] && TABLE[pt].join('|') !== translated.join('|')) conflicts.push(`${pt}: ${TABLE[pt].join('|')} / ${translated.join('|')}`);
    TABLE[pt] = translated;
  }
}
export const translationsOf = (pt: string) => TABLE[pt];

const LOCALE: Record<Lang, string> = { pt: 'pt-PT', en: 'en-GB', es: 'es-ES', fr: 'fr-FR' };
const INDEX = { en: 0, es: 1, fr: 2 } as const;

export interface Tr {
  (pt: string, vars?: Vars): string;
  lang: Lang;
  /** Singular or plural of a sentence, with {n} for the number. */
  n: (count: number, one: string, many: string, vars?: Vars) => string;
  /** The name of a stored value, from a map of Portuguese names. */
  label: (map: Record<string, string>, key: string | null | undefined) => string;
  day: (d: Date | string | null | undefined) => string;
  moment: (d: Date | string) => string;
}

/** “Label: value”. French leaves a space that does not break before the colon. */
export const pair = (lang: Lang, label: string, value: unknown) => `${label}${lang === 'fr' ? ' ' : ''}: ${value}`;

export function translator(lang: Lang = 'pt'): Tr {
  const fill = (text: string, vars?: Vars) =>
    vars ? text.replace(/\{(\w+)\}/g, (all, name) => (name in vars ? String(vars[name]) : all)) : text;
  const tr = ((pt: string, vars?: Vars) => {
    if (lang !== 'pt' && !TABLE[pt]) missing.add(pt);
    return fill(lang === 'pt' ? pt : TABLE[pt]?.[INDEX[lang]] ?? pt, vars);
  }) as Tr;
  const day = new Intl.DateTimeFormat(LOCALE[lang], { timeZone: 'Europe/Lisbon', day: '2-digit', month: '2-digit', year: 'numeric' });
  const moment = new Intl.DateTimeFormat(LOCALE[lang], { timeZone: 'Europe/Lisbon', dateStyle: 'long', timeStyle: 'short' });
  tr.lang = lang;
  // French counts zero as singular
  tr.n = (count, one, many, vars) => tr(count === 1 || (lang === 'fr' && count === 0) ? one : many, { n: count, ...vars });
  tr.label = (map, key) => (key ? (map[key] ? tr(map[key]) : key) : '—');
  tr.day = (d) => (d ? day.format(new Date(d)) : '—');
  tr.moment = (d) => moment.format(new Date(d));
  return tr;
}
