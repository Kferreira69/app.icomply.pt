// Server side: the texts of a language = the file in Git plus the corrections made in the back office.
import type { AbstractIntlMessages } from 'next-intl';
import { canReplace } from './message-args';
import type { Locale } from './config';

const TTL_MS = 60_000;
const TIMEOUT_MS = 1_500;

type Overrides = Record<string, string>;
const cache = new Map<Locale, { at: number; overrides: Overrides }>();

/** The corrections of a language, kept for a minute. Without an answer from the API, the last ones known. */
async function loadOverrides(locale: Locale): Promise<Overrides> {
  const base = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL;
  if (!base) return {};
  const known = cache.get(locale);
  if (known && Date.now() - known.at < TTL_MS) return known.overrides;
  let overrides = known?.overrides ?? {};
  try {
    const response = await fetch(`${base}/translations/overrides?locale=${locale}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) overrides = await response.json();
  } catch {
    // the screens must not depend on this call
  }
  cache.set(locale, { at: Date.now(), overrides });
  return overrides;
}

/**
 * A copy of `messages` with the corrections applied. A correction is ignored when its key no longer
 * exists or when it does not keep the variables of the current text (the code may have changed since).
 */
export function applyOverrides(messages: AbstractIntlMessages, overrides: Overrides): AbstractIntlMessages {
  const result: Record<string, any> = { ...messages };
  const copied = new Set<object>([result]);
  for (const [key, value] of Object.entries(overrides)) {
    const path = key.split('.');
    const leaf = path.pop() as string;
    let node: Record<string, any> = result;
    for (const part of path) {
      const child = Object.prototype.hasOwnProperty.call(node, part) ? node[part] : undefined;
      if (!child || typeof child !== 'object') { node = {}; break; }
      // the imported JSON is shared between requests: copy before writing
      if (!copied.has(child)) {
        node[part] = { ...child };
        copied.add(node[part]);
      }
      node = node[part];
    }
    if (!Object.prototype.hasOwnProperty.call(node, leaf)) continue;
    if (typeof node[leaf] === 'string' && typeof value === 'string' && canReplace(node[leaf], value)) node[leaf] = value;
  }
  return result;
}

export async function loadMessages(locale: Locale): Promise<AbstractIntlMessages> {
  const messages = (await import(`../../messages/${locale}.json`)).default;
  return applyOverrides(messages, await loadOverrides(locale));
}
