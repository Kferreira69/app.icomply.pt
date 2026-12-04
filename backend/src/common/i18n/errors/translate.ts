/*
 * Translation of what an error says, applied on the way out by AllExceptionsFilter. The throw sites keep writing
 * their message as always: it is the key here. Nothing is stored translated and unknown messages pass through.
 */
import type { Lang } from '../language';
import { FROM_EN } from './from-en';
import { FROM_PT } from './from-pt';
import { LABELS } from './labels';
import { translateValidation } from './validation';

type Source = 'pt' | 'en';
type Texts = [string, string, string];

/** The three languages of the tuples of each catalogue (the fourth is the source itself). */
const COLUMNS: Record<Source, Lang[]> = { pt: ['en', 'es', 'fr'], en: ['pt', 'es', 'fr'] };
const CATALOGUES: [Source, Record<string, Texts>][] = [['pt', FROM_PT], ['en', FROM_EN]];

const exact = new Map<string, { source: Source; texts: Texts }>();
const patterns: { regex: RegExp; names: string[]; source: Source; texts: Texts; weight: number }[] = [];

for (const [source, catalogue] of CATALOGUES) {
  for (const [message, texts] of Object.entries(catalogue)) {
    if (!/\{\w+\}/.test(message)) {
      exact.set(message, { source, texts });
      continue;
    }
    const names: string[] = [];
    const regex = message.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(\w+)\}/g, (_, name) => {
      names.push(name);
      return '([\\s\\S]*?)';
    });
    patterns.push({ regex: new RegExp(`^${regex}$`), names, source, texts, weight: message.replace(/\{\w+\}/g, '').length });
  }
}
// the pattern with the most fixed text wins ("…no máximo {max} itens" before "…no máximo {max}")
patterns.sort((a, b) => b.weight - a.weight);

/** A field name in the middle of a message; null when it is not one we know. */
function label(value: string, lang: Lang): string | null {
  const known = LABELS[value];
  if (known) return lang === 'pt' ? value : known[COLUMNS.pt.indexOf(lang)];
  const field = /^(Id|Tipo) do campo (\d+)$/.exec(value);
  if (field) {
    const [, what, n] = field;
    if (lang === 'en') return `${what === 'Id' ? 'Id' : 'Type'} of field ${n}`;
    if (lang === 'es') return `${what === 'Id' ? 'Id' : 'Tipo'} del campo ${n}`;
    if (lang === 'fr') return `${what === 'Id' ? 'Id' : 'Type'} du champ ${n}`;
    return value;
  }
  // a property name of the API ("isActive", "updatedSince") is said as it is
  return /^[a-z][A-Za-z0-9]*$/.test(value) ? value : null;
}

/** A variable part of a template in the reader's language. Null: the message is not really of this template. */
function part(name: string, value: string, lang: Lang): string | null {
  const word = (v: string) => label(v, lang) ?? v;
  switch (name) {
    // 'Cannot {method} {path}' is NestJS' 404, not "Cannot read properties of undefined"
    case 'method':
      return /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(value) ? value : null;
    case 'label':
      return label(value, lang);
    case 'records':
      return word(value);
    case 'elements':
      return value.split('; ').map(word).join('; ');
    case 'standards':
      return value.split(', ').map((s) => s.split(' · ').map(word).join(' · ')).join(', ');
    default:
      return value;
  }
}

function fromCatalogue(message: string, lang: Lang): string | null {
  const found = exact.get(message);
  if (found) return found.source === lang ? message : found.texts[COLUMNS[found.source].indexOf(lang)];

  for (const { regex, names, source, texts } of patterns) {
    const match = regex.exec(message);
    if (!match) continue;
    const values = names.map((name, i) => part(name, match[i + 1], lang));
    if (values.some((v) => v === null)) continue;
    if (source === lang) return message;
    return texts[COLUMNS[source].indexOf(lang)].replace(/\{(\w+)\}/g, (_, name) => values[names.indexOf(name)]);
  }
  return null;
}

/** The message in the language asked for, or null when there is no translation of it. */
export function findTranslation(message: string, lang: Lang): string | null {
  return fromCatalogue(message, lang) ?? translateValidation(message, lang);
}

export function translateMessage(message: string, lang: Lang | null): string {
  // anything longer than our longest message is not ours, and is not worth matching against every pattern
  if (!lang || typeof message !== 'string' || message.length > 2000) return message;
  return findTranslation(message, lang) ?? message;
}
