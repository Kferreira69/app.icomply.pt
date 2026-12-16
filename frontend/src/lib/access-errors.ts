/*
 * What a failed request means to the person, in the words of the screen (messages: "access.*").
 * Pure (no React): the app and scripts/check-access-errors.mjs run it.
 *
 * Only the failures about ACCESS are classified: refused (403), gone (404), session ended (401) and no connection.
 * A refused form (400, 409, 422) is an answer about what was typed and stays with the page that sent it.
 */

export type AccessIssueKind =
  | 'forbidden'  // the profile cannot do or see it
  | 'plan'       // the plan or the add-ons of the organisation do not include it
  | 'licence'    // the licence is read-only or suspended
  | 'notFound'   // the record or the page no longer exists
  | 'expired'    // the session ended
  | 'offline';   // no answer from the server

/** The kinds that explain themselves in the page ("this is not available to you"), as opposed to a transient failure. */
export const ACCESS_KINDS: readonly AccessIssueKind[] = ['forbidden', 'plan', 'licence', 'notFound'];

const LICENCE = /licen[çc]a|licence|license|suspens|suspend|s[óo] leitura|read-only/i;
const PLAN = /plano|\bplan\b|n[ãa]o est[áa] inclu|not included|desativad|desactivad|disabled|add-on/i;

/** The sentence the server gave, if it is one (a string); never shown as it is, only read to tell a refusal from another. */
function serverMessage(error: unknown): string {
  const data = (error as { response?: { data?: { message?: unknown } } })?.response?.data;
  const message = data?.message;
  return Array.isArray(message) ? message.join(' ') : typeof message === 'string' ? message : '';
}

export function statusOf(error: unknown): number | undefined {
  return (error as { response?: { status?: number } })?.response?.status;
}

/** null: not a failure of access (the page decides what to say). */
export function classifyError(error: unknown): AccessIssueKind | null {
  const status = statusOf(error);
  if (status === 401) return 'expired';
  if (status === 404) return 'notFound';
  if (status === 403) {
    const message = serverMessage(error);
    if (LICENCE.test(message)) return 'licence';
    if (PLAN.test(message)) return 'plan';
    return 'forbidden';
  }
  const code = (error as { code?: string })?.code;
  if (status === undefined && (code === 'ERR_NETWORK' || code === 'ECONNABORTED')) return 'offline';
  return null;
}

/** For the request cache: the request path (without the host or the query), to say what could not be read. */
export function requestPath(error: unknown): string {
  const url = (error as { config?: { url?: string } })?.config?.url ?? '';
  return url.split('?')[0];
}
