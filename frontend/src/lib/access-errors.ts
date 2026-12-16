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
  | 'licence'    // the licence is read-only: the organisation may look, not change
  | 'suspended'  // the licence is suspended: not even looking is allowed
  | 'notFound'   // the record or the page no longer exists
  | 'expired'    // the session ended
  | 'offline';   // no answer from the server

/** The kinds that explain themselves in the page ("this is not available to you"), as opposed to a transient failure. */
export const ACCESS_KINDS: readonly AccessIssueKind[] = ['suspended', 'forbidden', 'plan', 'licence', 'notFound'];

/*
 * The refusals that have a screen of their own are told apart by how the server's sentence STARTS, in the four
 * languages it answers in (backend: licensing/*.service.ts and common/i18n/errors). Never by a loose word: other
 * refusals talk about the plan, the licence or suspending someone ("O plano permite 5 utilizadores… Suspenda…",
 * "Não pode suspender a sua própria conta") and are not any of these.
 */
const startsWith = (...sentences: string[]) => (message: string) => sentences.some((s) => message.startsWith(s));

const isReadOnlyLicence = startsWith(
  'A licença está em modo de só leitura', 'The licence is read-only',
  'La licencia está en modo de solo lectura', "La licence est en lecture seule",
);
const isSuspended = startsWith(
  'O acesso está suspenso', 'Access is suspended', 'El acceso está suspendido', "L'accès est suspendu",
);
const isPlan = startsWith(
  'Esta funcionalidade não está incluída no plano', 'This feature is not included in the plan',
  'Esta funcionalidad no está incluida en el plan', "Cette fonctionnalité n'est pas incluse dans le plan",
  'Esta funcionalidade está desativada', 'This feature is switched off',
  'Esta funcionalidad está desactivada', 'Cette fonctionnalité est désactivée',
  'As automações não estão disponíveis no plano', "Automations are not available in this organisation's plan",
  'Las automatizaciones no están disponibles en el plan', 'Les automatisations ne sont pas disponibles dans le plan',
);
// What the guards answer when all there is to say is "not your profile".
const isGuardRefusal = startsWith(
  'Forbidden', 'Sem permissão', 'Sin permiso', 'Accès non autorisé',
  'Access denied', 'Acesso negado', 'Acceso denegado', 'Accès refusé',
  'Insufficient permissions', 'Permissões insuficientes', 'Permisos insuficientes', 'Autorisations insuffisantes',
  'No permission to access the module', "Vous n'avez pas l'autorisation d'accéder au module",
);

/** The sentence the server gave, if it is one (a string), with straight apostrophes so that it can be compared. */
function serverMessage(error: unknown): string {
  const data = (error as { response?: { data?: { message?: unknown } } })?.response?.data;
  const message = data?.message;
  const text = Array.isArray(message) ? message.join(' ') : typeof message === 'string' ? message : '';
  return text.replace(/\u2019/g, "'").trim();
}

/**
 * The server's own sentence, when a refused action has one that says more than "not your profile" (the seats of the
 * plan are taken, one cannot suspend oneself). null otherwise: the app says it in its own words.
 */
export function ownRefusal(error: unknown): string | null {
  if (classifyError(error) !== 'forbidden') return null;
  const message = serverMessage(error);
  if (!message || isGuardRefusal(message)) return null;
  return (error as { response: { data: { message: unknown } } }).response.data.message as string;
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
    if (isSuspended(message)) return 'suspended';
    if (isReadOnlyLicence(message)) return 'licence';
    if (isPlan(message)) return 'plan';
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
