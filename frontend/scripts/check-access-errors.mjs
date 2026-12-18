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
const { classifyError, statusOf, requestPath, ACCESS_KINDS } = require(join(root, 'src/lib/access-errors.ts'));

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
expect('403 licence suspended', classifyError(http(403, 'O acesso está suspenso. Veja Definições → Faturação ou contacte o suporte.')), 'licence');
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
const KINDS = ['forbidden', 'plan', 'licence', 'notFound', 'expired', 'offline'];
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
