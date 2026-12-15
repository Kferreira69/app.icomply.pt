/**
 * Menu check: every page of the menu has its place in an area, for every role and every set of features.
 *
 *   node scripts/check-nav-parity.mjs        (or: npm run check:nav)
 *
 * It runs the real menu code (src/components/layout/nav-model.ts, nav-access.ts and nav-areas.ts), not a copy, for:
 *   - the roles that see different entries: a normal user, the platform's administrator (backoffice + support desk)
 *     and the support agent (only the support desk);
 *   - the features of the backoffice: all on, each one switched off alone, and all switched off;
 *   - what the role can open: unknown permissions, no module at all, and every role of the server's matrix
 *     (backend/src/permissions/permissions.service.ts).
 * and fails when:
 *   - an entry of the menu is in no area, or only in "Other" (a new page has to be given its place in nav-areas.ts);
 *   - an area is empty, has no name, or two areas share a key;
 *   - a governance of the model has no area with the same name, icon and colour, or an area misses one of its pages;
 *   - a page is not recognised as active when the browser is on it or below it;
 *   - a text of the menu is missing in one of the four languages;
 *   - a page of the menu does not say who may open it (nav-access.ts), or names a module the server does not have.
 * Exit code 1 on any problem.
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

// run the TypeScript sources as they are: sucrase strips the types, "@/" points to src/
require('sucrase/register');
const Module = require('node:module');
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  return resolveFilename.call(this, request.startsWith('@/') ? join(root, 'src', request.slice(2)) : request, ...rest);
};

const { buildNavModel } = require(join(root, 'src/components/layout/nav-model.ts'));
const { visibleByRole, PAGE_NEEDS, OPEN_PAGES } = require(join(root, 'src/components/layout/nav-access.ts'));
const { buildAreas, activeHref, HOME_AREA, FAVOURITES_AREA, OTHER_AREA, AREAS_BEFORE, AREAS_AFTER } = require(join(root, 'src/components/layout/nav-areas.ts'));

const LOCALES = ['pt', 'en', 'es', 'fr'];
const flat = (o, p = '', r = {}) => {
  for (const [k, v] of Object.entries(o)) {
    if (v && typeof v === 'object') flat(v, `${p}${k}.`, r); else r[p + k] = String(v);
  }
  return r;
};
const messages = Object.fromEntries(LOCALES.map(l => [l, flat(JSON.parse(readFileSync(join(root, 'messages', `${l}.json`), 'utf8')).nav)]));

const problems = [];
const fail = (scenario, text) => problems.push(`[${scenario}] ${text}`);

// every text asked of the messages while the menu is built or drawn
const asked = new Set();
const t = key => { asked.add(key); return key; };

const ROLES = {
  user:         { isCCAdmin: false, isSupportAgent: false, isSupportStaff: false, supportWaiting: 0 },
  platformAdmin:{ isCCAdmin: true,  isSupportAgent: false, isSupportStaff: true,  supportWaiting: 3 },
  supportAgent: { isCCAdmin: false, isSupportAgent: true,  isSupportStaff: true,  supportWaiting: 2 },
};

// the features that can be switched off: the flag keys of the model
const flagKeys = new Set();
for (const s of buildNavModel(t, ROLES.platformAdmin, {}).sections) {
  for (const i of s.items ?? []) if (i.flagKey) flagKeys.add(i.flagKey);
  for (const d of s.domains ?? []) for (const i of d.items) if (i.flagKey) flagKeys.add(i.flagKey);
}
const FLAG_SETS = [
  ['all on', {}],
  ['all gated by plan', Object.fromEntries([...flagKeys].map(k => [k, 'ENTERPRISE']))],
  ['all off', Object.fromEntries([...flagKeys].map(k => [k, 'DISABLED']))],
  ...[...flagKeys].map(k => [`${k} off`, { [k]: 'DISABLED' }]),
];

// who may open each page: the role matrix is read from the server, so that the two cannot drift silently
const matrixSource = readFileSync(join(root, '../backend/src/permissions/permissions.service.ts'), 'utf8');
const matrix = {};
for (const [, module, row] of matrixSource.matchAll(/^\s+(\w+):\s+\{ (SUPER_ADMIN:[^}]*)\}/gm)) {
  matrix[module] = Object.fromEntries(row.split(',').filter(c => c.includes(':')).map(c => c.split(':').map(x => x.trim())));
}
if (Object.keys(matrix).length < 30) fail('access', 'the module matrix of the server could not be read');
const roleNames = Object.keys(Object.values(matrix)[0] ?? {});
const PEOPLE = [
  ['permissions unknown', {}],
  ['no module', { role: 'VIEWER', permissions: Object.fromEntries(Object.keys(matrix).map(m => [m, 0])) }],
  ...roleNames.map(role => [role, { role, permissions: Object.fromEntries(Object.entries(matrix).map(([m, row]) => [m, Number(row[role])])) }]),
];

const modelHrefs = new Set([ROLES.platformAdmin, ROLES.supportAgent].flatMap(role => buildNavModel(t, role, {}).allNavItems.map(i => i.href)));
for (const href of modelHrefs) {
  const listed = [href in PAGE_NEEDS, OPEN_PAGES.includes(href)].filter(Boolean).length;
  if (listed !== 1) fail('access', `${href} has to be in PAGE_NEEDS or in OPEN_PAGES of nav-access.ts (in one of them)`);
}
for (const [href, need] of Object.entries(PAGE_NEEDS)) {
  if (!modelHrefs.has(href)) fail('access', `${href} of PAGE_NEEDS is not a page of the menu`);
  for (const m of need.modules ?? []) if (!matrix[m]) fail('access', `${href}: the server has no module "${m}"`);
  for (const r of need.roles ?? []) if (!roleNames.includes(r)) fail('access', `${href}: the server has no role "${r}"`);
}

let checked = 0;
let entries = 0;
for (const [roleName, role] of Object.entries(ROLES)) {
  for (const [flagName, flags, person] of [
    ...FLAG_SETS.map(([name, set]) => [name, set, {}]),
    ...PEOPLE.map(([name, who]) => [name, {}, who]),
  ]) {
    const scenario = `${roleName} / ${flagName}`;
    checked++;
    const { sections, allNavItems } = visibleByRole(buildNavModel(t, role, flags).sections, person);
    const areas = buildAreas(sections, allNavItems, t);
    entries += allNavItems.length;

    // 1. every entry has a place, and not only in "Other"
    const placed = new Map();
    for (const a of areas) for (const g of a.groups) for (const i of g.items) placed.set(i.href, [...(placed.get(i.href) ?? []), a.key]);
    for (const item of allNavItems) {
      const where = placed.get(item.href) ?? [];
      if (!where.length) fail(scenario, `${item.href} is in no area`);
      else if (where.every(k => k === OTHER_AREA)) fail(scenario, `${item.href} is only in "Other": give it an area in nav-areas.ts`);
    }
    // ... and nothing is in an area that is not in the menu (a page of a feature that is off)
    const known = new Set(allNavItems.map(i => i.href));
    for (const href of placed.keys()) if (!known.has(href)) fail(scenario, `${href} is in an area but not in the menu`);

    // 2. areas
    const keys = new Set();
    for (const a of areas) {
      if (keys.has(a.key)) fail(scenario, `two areas with the key ${a.key}`);
      keys.add(a.key);
      if (!a.label) fail(scenario, `area ${a.key} has no name`);
      if (a.key !== FAVOURITES_AREA && !a.groups.some(g => g.items.length)) fail(scenario, `area ${a.key} is empty`);
      if (a.key === FAVOURITES_AREA && a.groups.length) fail(scenario, 'the favourites area is filled by the menu, not by the model');
    }
    if (known.has('/dashboard') && !areas.some(a => a.key === HOME_AREA)) fail(scenario, 'there is no Home area');
    if (!areas.some(a => a.key === FAVOURITES_AREA)) fail(scenario, 'there is no Favourites area');

    // 3. each governance of the model is an area with the same name, icon and colour, with all its pages
    for (const d of sections.find(s => s.key === 'conformidade')?.domains ?? []) {
      const area = areas.find(a => a.key === `gov-${d.key}`);
      if (!area) { fail(scenario, `governance ${d.key} has no area`); continue; }
      if (area.label !== d.label || area.icon !== d.icon || area.color !== d.color) fail(scenario, `governance ${d.key}: the area differs in name, icon or colour`);
      const have = new Set(area.groups.flatMap(g => g.items.map(i => i.href)));
      for (const i of d.items) if (!have.has(i.href)) fail(scenario, `governance ${d.key} misses ${i.href}`);
    }

    // 4. the page the browser is on (or below) is the right entry
    for (const item of allNavItems) {
      if (item.href.includes('?')) continue;
      const hrefs = allNavItems.map(i => i.href);
      for (const path of [item.href, `${item.href}/abc`]) {
        const got = activeHref(path, hrefs);
        // a page nested under another entry ('/nis2/incidents' under '/nis2') is its own entry: the longest href wins
        if (got !== item.href && !got?.startsWith(`${item.href}/`)) fail(scenario, `${path} is shown as ${got ?? 'no page'} instead of ${item.href}`);
      }
    }
  }
}

// 5. texts: everything the menu asks of the messages exists in the four languages
for (const key of [
  ...asked,
  ...[...AREAS_BEFORE, ...AREAS_AFTER].flatMap(a => [`area.${a.label}`, ...a.groups.filter(g => g.label).map(g => `area.${g.label}`)]),
  'area.other', 'ui.favourites', 'ui.recents', 'ui.favEmpty', 'ui.areas', 'ui.search', 'ui.searchShortcut', 'ui.governance',
  'ui.collapsePanel', 'ui.pinPanel', 'ui.collapseMenu', 'ui.expandMenu', 'ui.favAddItem', 'ui.favRemoveItem', 'ui.favLimit',
  'ui.customize', 'ui.customizeHint', 'ui.fixedNote', 'ui.customizeReset', 'ui.dragReorder', 'ui.version', 'ui.close',
  'ui.planRequiredTitle', 'ui.planRequiredBody', 'ui.contactSales', 'quick.title', 'quick.button',
]) {
  for (const l of LOCALES) if (!messages[l][key]) fail('texts', `nav.${key} is missing in ${l}`);
}

if (problems.length) {
  console.error(`Menu: ${problems.length} problem(s)\n` + [...new Set(problems)].map(p => `  - ${p}`).join('\n'));
  process.exit(1);
}
console.log(`Menu OK: ${checked} scenarios (${Object.keys(ROLES).length} kinds of user x ${FLAG_SETS.length} feature sets and ${PEOPLE.length} role views), ${entries} entries placed, no entry left in "Other", texts in ${LOCALES.length} languages.`);
