#!/usr/bin/env node
// Aplica as correções de segurança compatíveis (`npm audit fix`, nunca --force) aos lockfiles
// do backend e do frontend. Recusa versões publicadas há menos de MIN_AGE_DAYS dias.
// Os registos são públicos: a saída do npm audit é descartada.
//
// uso: node scripts/deps-update.js      (escreve changed=true|false em $GITHUB_OUTPUT)
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const MIN_AGE_DAYS = Number(process.env.MIN_AGE_DAYS || 3);
const APPS = ['backend', 'frontend'];
const root = path.resolve(__dirname, '..');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function run(args, cwd) {
  try {
    return { code: 0, out: execFileSync(npm, args, { cwd, stdio: ['ignore', 'pipe', 'ignore'], shell: process.platform === 'win32', maxBuffer: 1 << 26 }).toString() };
  } catch (e) {
    return { code: e.status ?? 1, out: e.stdout?.toString() ?? '' };
  }
}

/** { "node_modules/x": { name, version } } */
function lockEntries(file) {
  const lock = JSON.parse(fs.readFileSync(file, 'utf8'));
  const out = {};
  for (const [key, p] of Object.entries(lock.packages ?? {})) {
    if (!key.includes('node_modules/') || !p.version || p.link) continue;
    out[key] = { name: p.name || key.split('node_modules/').pop(), version: p.version };
  }
  return out;
}

/** Versões que passam a existir no lockfile e não existiam antes. */
function newVersions(before, after) {
  const had = new Set(Object.values(before).map((p) => `${p.name}@${p.version}`));
  return [...new Set(Object.values(after).map((p) => `${p.name}@${p.version}`))].filter((id) => !had.has(id));
}

function ageInDays(id) {
  const at = id.lastIndexOf('@');
  const name = id.slice(0, at);
  const version = id.slice(at + 1);
  const time = JSON.parse(run(['view', name, 'time', '--json'], root).out || '{}')[version];
  if (!time) throw new Error(`sem data de publicação para ${id}`);
  return (Date.now() - new Date(time).getTime()) / 86_400_000;
}

function main() {
  const originals = new Map();
  const added = [];

  for (const app of APPS) {
    const cwd = path.join(root, app);
    for (const f of ['package.json', 'package-lock.json']) {
      originals.set(path.join(cwd, f), fs.readFileSync(path.join(cwd, f), 'utf8'));
    }
    // Sem uma auditoria que responda, "nada a atualizar" não significaria nada.
    const audit = run(['audit', '--json'], cwd);
    if (!JSON.parse(audit.out || '{}').metadata) throw new Error(`npm audit falhou em ${app}`);

    const before = lockEntries(path.join(cwd, 'package-lock.json'));
    run(['audit', 'fix', '--package-lock-only', '--ignore-scripts', '--no-fund'], cwd); // sai com 1 se sobrarem avisos
    const fresh = newVersions(before, lockEntries(path.join(cwd, 'package-lock.json')));
    for (const id of fresh) added.push({ app, id });
  }

  const tooNew = added.filter(({ id }) => ageInDays(id) < MIN_AGE_DAYS);
  if (tooNew.length) {
    for (const [file, text] of originals) fs.writeFileSync(file, text);
    console.log(`Adiado: há versões publicadas há menos de ${MIN_AGE_DAYS} dias: ${tooNew.map((t) => t.id).join(', ')}`);
    return false;
  }

  const changed = [...originals].some(([file, text]) => fs.readFileSync(file, 'utf8') !== text);
  console.log(changed ? added.map((a) => `${a.app}: ${a.id}`).join('\n') : 'Nada a atualizar.');
  return changed;
}

if (require.main === module) {
  const changed = main();
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed}\n`);
}

module.exports = { newVersions };
