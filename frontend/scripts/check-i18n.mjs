/**
 * Translation check.
 *
 *   node scripts/check-i18n.mjs                 summary + key parity between the four locales
 *   node scripts/check-i18n.mjs --list <path>…  lines with text still written in the code, for those files/folders
 *
 * "Text in the code" is a heuristic: JSX text, visible attributes, and string literals that look Portuguese.
 * A line that is on purpose (a stored value, a proper name) takes the comment `i18n-ignore`.
 * Exit code 1 when the locales do not have the same keys and placeholders.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { parse, TYPE } from '@formatjs/icu-messageformat-parser';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LOCALES = ['pt', 'en', 'es', 'fr'];

// ── Locale files ──────────────────────────────────────────────
const flat = (o, p = '', r = {}) => {
  for (const [k, v] of Object.entries(o)) {
    if (v && typeof v === 'object') flat(v, `${p}${k}.`, r);
    else r[p + k] = String(v);
  }
  return r;
};
const messages = Object.fromEntries(
  LOCALES.map(l => [l, flat(JSON.parse(readFileSync(join(root, 'messages', `${l}.json`), 'utf8')))]),
);
const allKeys = [...new Set(LOCALES.flatMap(l => Object.keys(messages[l])))].sort();
// The arguments an ICU message expects; a message that does not parse is a problem of its own.
function messageArgs(message) {
  const names = new Set();
  const walkIcu = nodes => {
    for (const n of nodes) {
      if (n.type !== TYPE.literal && n.type !== TYPE.pound) names.add(n.value);
      if (n.options) for (const o of Object.values(n.options)) walkIcu(o.value);
      if (n.children) walkIcu(n.children);
    }
  };
  walkIcu(parse(message));
  return [...names].sort().join(',');
}

const problems = [];
for (const key of allKeys) {
  const missing = LOCALES.filter(l => !(key in messages[l]));
  if (missing.length) problems.push(`missing in ${missing.join(',')}: ${key}`);
  const found = LOCALES.filter(l => key in messages[l]).map(l => {
    try { return messageArgs(messages[l][key]); }
    catch (e) { problems.push(`invalid ICU in ${l}: ${key} (${e.message})`); return null; }
  });
  if (new Set(found.filter(x => x !== null)).size > 1) problems.push(`different placeholders: ${key}`);
}

// ── Text written in the code ──────────────────────────────────
const VISIBLE_ATTRS = new Set(['placeholder', 'title', 'alt', 'aria-label', 'label', 'description', 'subtitle', 'tooltip']);
const PT_CHARS = /[ãõçáéíóúâêôàÁÉÍÓÚÂÊÔÃÕÇ]/;
const PT_WORDS = /(^|\s)(Novo|Nova|Guardar|Cancelar|Adicionar|Eliminar|Editar|Criar|Nome|Estado|Sem|Todos|Todas|Fechar|Pesquisar|Voltar|Seguinte|Enviar|Selecionar|de|do|da|dos|das|em|para|com|por|ao|uma?|não)(\s|$)/;
const WORD = /[A-Za-zÀ-ÿ]{2,}/;

// Long-form content kept in one module per language (and the Portuguese module the others mirror).
const PER_LANGUAGE = new RegExp([
  String.raw`\.(pt|en|es|fr)\.tsx?$`,
  String.raw`/content(\.(pt|en|es|fr))?\.tsx?$`,
  '/content/',
  String.raw`lib/search/(text|pages|catalog\.labels)\.ts$`,
  String.raw`lib/content/(help-kb|academy-videos)\.ts$`,
  String.raw`components/help/helpContent\.ts$`,
].join('|'));

function walk(path, out = []) {
  if (statSync(path).isDirectory()) for (const e of readdirSync(path)) walk(join(path, e), out);
  else if (/\.tsx?$/.test(path) && !/\.(spec|test)\./.test(path) && !PER_LANGUAGE.test(path.split(sep).join('/'))) out.push(path);
  return out;
}

function hardcoded(file) {
  const text = readFileSync(file, 'utf8');
  const lines = text.split('\n');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found = [];
  const visit = node => {
    let value = null;
    let jsx = false;
    if (ts.isJsxText(node)) { value = node.text; jsx = true; }
    else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) value = node.text;
    else if (ts.isTemplateExpression(node)) value = [node.head.text, ...node.templateSpans.map(s => s.literal.text)].join(' ');
    if (value !== null) {
      const parent = node.parent;
      const attr = parent && ts.isJsxAttribute(parent) ? parent.name.getText(sf) : null;
      const v = value.replace(/&\w+;/g, ' ').trim();
      const visible = jsx ? WORD.test(v)
        : attr === 'className' || (parent && ts.isImportDeclaration(parent)) ? false
        : attr && VISIBLE_ATTRS.has(attr) ? WORD.test(v)
        : PT_CHARS.test(v) || (PT_WORDS.test(v) && WORD.test(v));
      if (visible) {
        const line = sf.getLineAndCharacterOfPosition(node.getStart(sf) + (jsx ? node.getText(sf).search(/\S/) : 0)).line;
        if (!/i18n-ignore/.test(lines[line] + (lines[line - 1] || ''))) found.push([line + 1, v.replace(/\s+/g, ' ')]);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

const args = process.argv.slice(2);
const listAt = args.indexOf('--list');
const targets = listAt >= 0 ? args.slice(listAt + 1) : [join(root, 'src')];
const rows = targets.flatMap(t => walk(resolve(t)))
  .map(f => [relative(root, f).split(sep).join('/'), hardcoded(f)])
  .filter(([, found]) => found.length)
  .sort((a, b) => b[1].length - a[1].length);

if (listAt >= 0) {
  for (const [file, found] of rows) {
    console.log(`\n${file} (${found.length})`);
    for (const [line, value] of found) console.log(`  ${line}: ${value.slice(0, 110)}`);
  }
} else {
  for (const [file, found] of rows) console.log(`${String(found.length).padStart(4)} ${file}`);
}
console.log(`\ntext in the code: ${rows.reduce((n, [, f]) => n + f.length, 0)} in ${rows.length} files`);
console.log(`locale keys: ${allKeys.length}; problems: ${problems.length}`);
if (args.includes('--keys')) console.log(problems.join('\n'));
process.exitCode = problems.length ? 1 : 0;
