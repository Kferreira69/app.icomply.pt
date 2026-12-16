/**
 * Check of the access errors: what a failed request means to the person (src/lib/access-errors.ts), and that every
 * text the access screens use exists in the four languages.
 *
 *   node scripts/check-access-errors.mjs        (or: npm run check:access)
 *
 * Runs the real code (sucrase strips the types). Exit code 1 on any problem.
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
require('sucrase/register');
const { classifyError, ownRefusal, statusOf, requestPath, ACCESS_KINDS } = require(join(root, 'src/lib/access-errors.ts'));

const problems = [];
const expect = (name, got, want) => { if (got !== want) problems.push(`${name}: got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`); };

const http = (status, message) => ({ response: { status, data: message === undefined ? {} : { message } } });

// ── the classes of failure ───────────────────────────────────
expect('401', classifyError(http(401)), 'expired');
expect('404', classifyError(http(404, 'Not Found')), 'notFound');
expect('403 module (PT)', classifyError(http(403, 'Sem permissão para aceder ao módulo: risks')), 'forbidden');
expect('403 guard', classifyError(http(403, 'Access denied')), 'forbidden');
expect('403 default', classifyError(http(403, 'Forbidden resource')), 'forbidden');
expect('403 without body', classifyError(http(403)), 'forbidden');
expect('403 plan (PT)', classifyError(http(403, 'Esta funcionalidade não está incluída no plano da organização. Fale com a iComply para a ativar.')), 'plan');
expect('403 off (PT)', classifyError(http(403, 'Esta funcionalidade está desativada.')), 'plan');
expect('403 licence read-only', classifyError(http(403, 'A licença está em modo de só leitura por falta de pagamento. Regularize em Definições → Faturação.')), 'licence');
expect('403 licence suspended', classifyError(http(403, 'O acesso está suspenso. Veja Definições → Faturação ou contacte o suporte.')), 'suspended');

// the server answers in the language of the request
for (const [kind, sentences] of Object.entries({
  licence: [
    'The licence is read-only due to non-payment. Settle it under Settings → Billing.',
    'La licencia está en modo de solo lectura por falta de pago. Regularícela en Configuración → Facturación.',
    'La licence est en lecture seule pour défaut de paiement. Régularisez dans Paramètres → Facturation.',
  ],
  suspended: [
    'Access is suspended. See Settings → Billing or contact support.',
    'El acceso está suspendido. Consulte Configuración → Facturación o contacte con el soporte.',
    'L’accès est suspendu. Consultez Paramètres → Facturation ou contactez l’assistance.',
  ],
  plan: [
    'This feature is not included in the plan of the organisation. Contact iComply to activate it.',
    'Esta funcionalidad no está incluida en el plan de la organización. Hable con iComply para activarla.',
    'Cette fonctionnalité n’est pas incluse dans le plan de l’organisation. Contactez iComply pour l’activer.',
    'This feature is switched off.', 'Esta funcionalidad está desactivada.', 'Cette fonctionnalité est désactivée.',
    'As automações não estão disponíveis no plano ou na licença desta organização',
    'Automations are not available in this organisation’s plan or licence',
    'Las automatizaciones no están disponibles en el plan o la licencia de esta organización',
    'Les automatisations ne sont pas disponibles dans le plan ou la licence de cette organisation',
  ],
})) for (const sentence of sentences) expect(`403 ${kind}: ${sentence}`, classifyError(http(403, sentence)), kind);

// refusals that talk about the plan, the licence or suspending someone, and are none of the above
const withReason = [
  'O plano permite 5 utilizadores e já estão ocupados 5 (ativos e convidados). Suspenda ou elimine quem já não precisa, ou contacte a iComply para aumentar o limite.',
  'The plan allows 5 users and 5 places are taken (active and invited). Suspend or delete those you no longer need, or contact iComply to raise the limit.',
  'El plan permite 5 usuarios y ya hay 5 plazas ocupadas (activos e invitados). Suspenda o elimine a quienes ya no necesite, o contacte con iComply para aumentar el límite.',
  'Le plan autorise 5 utilisateurs et 5 places sont déjà prises (actifs et invités). Suspendez ou supprimez les comptes inutiles, ou contactez iComply pour augmenter la limite.',
  'Não pode suspender a sua própria conta', 'You cannot suspend your own account',
  'No puede suspender su propia cuenta', 'Vous ne pouvez pas suspendre votre propre compte',
  'Acesso restrito ao backoffice da Contemporary Constellation',
];
for (const sentence of withReason) {
  expect(`403 with a reason of its own: ${sentence}`, classifyError(http(403, sentence)), 'forbidden');
  expect(`the reason is kept: ${sentence}`, ownRefusal(http(403, sentence)), sentence);
}
for (const sentence of [
  undefined, 'Forbidden', 'Forbidden resource', 'Sem permissão para este recurso', 'Access denied', 'Acesso negado', 'Acceso denegado', 'Accès refusé',
  'Sem permissão para aceder ao módulo: risks', 'No permission to access the module: risks', 'Sin permiso para acceder al módulo: risks',
  'Vous n’avez pas l’autorisation d’accéder au module : risks', 'Insufficient permissions. Required: ADMIN',
]) expect(`no reason of its own: ${sentence}`, ownRefusal(http(403, sentence)), null);
expect('a form error is not a refusal', ownRefusal(http(400, 'x')), null);
expect('403 array message', classifyError(http(403, ['Access denied'])), 'forbidden');
expect('no connection', classifyError({ code: 'ERR_NETWORK' }), 'offline');
expect('timeout', classifyError({ code: 'ECONNABORTED' }), 'offline');
// what belongs to the page that sent it is not an access error
for (const status of [400, 409, 422, 429, 500, 502]) expect(`${status} is left to the page`, classifyError(http(status, 'x')), null);
expect('not an error', classifyError(undefined), null);
expect('plain Error', classifyError(new Error('boom')), null);
expect('status', statusOf(http(403)), 403);
expect('path without query', requestPath({ config: { url: '/tasks/assignees?x=1' } }), '/tasks/assignees');
expect('only access kinds are collected', ACCESS_KINDS.includes('expired') || ACCESS_KINDS.includes('offline'), false);

// ── the texts, in the four languages ─────────────────────────
const LOCALES = ['pt', 'en', 'es', 'fr'];
const messages = Object.fromEntries(LOCALES.map((l) => [l, JSON.parse(readFileSync(join(root, 'messages', `${l}.json`), 'utf8'))]));
const get = (m, path) => path.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), m);
const KINDS = ['forbidden', 'plan', 'licence', 'suspended', 'notFound', 'expired', 'offline'];
const needed = [
  'auth.sessionExpired', 'appShell.error.technical', 'boardReports.missing.title', 'boardReports.missing.body',
  ...['title', 'titleGeneric', 'thisPage', 'adminsOnly', 'readOnly', 'noModule', 'askAdmin', 'askAdminIsAdmin', 'toDashboard', 'back', 'openRoles'].map((k) => `access.denied.${k}`),
  ...['title', 'body', 'dashboard', 'search', 'help', 'login', 'back'].map((k) => `access.notFound.${k}`),
  ...['thisInformation', 'retry', 'forbiddenHint', 'planHint', 'licenceHint'].map((k) => `access.request.${k}`),
  ...KINDS.flatMap((k) => [`access.request.${k}.title`, `access.request.${k}.body`, `access.toast.${k}`]),
  ...ACCESS_KINDS.flatMap((k) => [`access.banner.${k}.title`, `access.banner.${k}.body`]),
  'access.banner.toDashboard', 'access.banner.close',
];
for (const key of needed) for (const l of LOCALES) {
  const text = get(messages[l], key);
  if (typeof text !== 'string' || !text.trim()) problems.push(`missing text ${key} (${l})`);
  // a text for the person never carries a status code
  else if (/\b(403|404|401)\b/.test(text)) problems.push(`the text ${key} (${l}) shows a status code`);
}

if (problems.length) { console.error(problems.map((p) => `✗ ${p}`).join('\n')); process.exit(1); }
console.log(`access errors: ${needed.length} texts × ${LOCALES.length} languages and the classification are in order`);
