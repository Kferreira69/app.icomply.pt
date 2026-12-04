export const LANGS = ['pt', 'en', 'es', 'fr'] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = 'pt';

/**
 * The language asked for in an `Accept-Language` header ("fr", "es-ES,es;q=0.9,en;q=0.8"…): the supported one
 * with the highest weight, or Portuguese when none of those asked for is supported. Null when nothing is asked
 * for (no header, empty or only "*", as non-browser clients send).
 */
export function requestedLanguage(header: unknown): Lang | null {
  if (typeof header !== 'string') return null;
  const asked = header
    .slice(0, 500)
    .split(',')
    .map((part) => {
      const [tag, ...params] = part.split(';').map((s) => s.trim().toLowerCase());
      const q = params.find((p) => p.startsWith('q='));
      return { primary: tag.split(/[-_]/)[0], q: q ? Number(q.slice(2)) : 1 };
    })
    .filter((a) => a.primary && a.primary !== '*' && a.q > 0);
  if (!asked.length) return null;
  // stable sort: equal weights keep the order of the header
  const best = asked.sort((a, b) => b.q - a.q).find((a) => (LANGS as readonly string[]).includes(a.primary));
  return (best?.primary as Lang) ?? DEFAULT_LANG;
}
