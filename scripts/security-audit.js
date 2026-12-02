#!/usr/bin/env node
// Corre localmente o mesmo relatório do workflow mensal de segurança.
//
// uso (na raiz do repositório): node scripts/security-audit.js [--output relatorio.txt]
'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readAudit, buildReport } = require('./audit-report');

const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const outAt = args.indexOf('--output');
const output = outAt >= 0 ? args[outAt + 1] : null;

function run(command, cwd, env = {}) {
  return spawnSync(command, { cwd: path.join(root, cwd), shell: true, encoding: 'utf8', maxBuffer: 1 << 26, env: { ...process.env, ...env } });
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-'));
const audits = ['backend', 'frontend'].map((app) => {
  console.error(`A auditar ${app}...`);
  const file = path.join(tmp, `${app}.json`);
  fs.writeFileSync(file, run('npm audit --json', app).stdout || '');
  return readAudit(file, app);
});
fs.rmSync(tmp, { recursive: true, force: true });

const check = (label, command, cwd, env) => {
  console.error(`A verificar: ${label}...`);
  return run(command, cwd, env).status === 0 ? 'PASS' : 'FAIL';
};
const { text } = buildReport(audits, {
  PRISMA_STATUS: check('esquema Prisma', 'npx prisma validate', 'backend', { DATABASE_URL: 'postgresql://dummy:dummy@localhost:5432/dummy' }),
  TS_BACKEND_STATUS: check('build do backend', 'npm run build', 'backend'),
  TS_FRONTEND_STATUS: check('build do frontend', 'npm run build', 'frontend'),
});

if (output) fs.writeFileSync(output, text);
process.stdout.write(text);
