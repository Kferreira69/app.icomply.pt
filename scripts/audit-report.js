#!/usr/bin/env node
// Relatório mensal de segurança. Lê o `npm audit --json` do backend e do frontend e escreve
// o relatório num ficheiro. O repositório é público e os registos do GitHub Actions também:
// este script NUNCA escreve o conteúdo do relatório no stdout.
//
// uso: node scripts/audit-report.js <audit-backend.json> <audit-frontend.json> <saida.txt>
'use strict';
const fs = require('fs');

const LEVELS = ['critical', 'high', 'moderate', 'low'];

function readAudit(file, label) {
  let data = null;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    // tratado abaixo: um relatório sem dados não pode parecer saudável
  }
  const counts = data?.metadata?.vulnerabilities;
  if (!counts) return { label, error: true, counts: {}, serious: [] };

  const serious = Object.entries(data.vulnerabilities ?? {})
    .filter(([, v]) => v.severity === 'critical' || v.severity === 'high')
    .map(([pkg, v]) => ({
      pkg,
      severity: v.severity,
      title: (v.via ?? []).filter((x) => typeof x === 'object').map((x) => x.title).join('; ')
        || `depende de ${(v.via ?? []).join(', ')}`,
      fix: fixText(v.fixAvailable),
    }));
  return { label, error: false, counts, serious };
}

function fixText(fix) {
  if (fix === true) return 'sim, com `npm audit fix` (sem --force)';
  if (fix && typeof fix === 'object') {
    return fix.isSemVerMajor
      ? `só com mudança incompatível (${fix.name}@${fix.version}): decidir à mão, NÃO usar --force`
      : `sim, atualizar ${fix.name} para ${fix.version}`;
  }
  return 'sem correção publicada';
}

function buildReport(audits, env = {}) {
  const total = (level) => audits.reduce((sum, a) => sum + (a.counts[level] ?? 0), 0);
  const failed = audits.some((a) => a.error)
    || ['PRISMA_STATUS', 'TS_BACKEND_STATUS', 'TS_FRONTEND_STATUS'].some((k) => env[k] !== 'PASS');
  const status = failed || total('critical') > 0 ? 'ACTION REQUIRED'
    : total('high') > 0 ? 'ATTENTION NEEDED'
      : 'HEALTHY';

  const lines = [
    'iComply — Relatório de segurança',
    `Gerado: ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC`,
    env.RUN_URL ? `Execução: ${env.RUN_URL}` : '',
    '',
    `ESTADO: ${status}`,
    '',
    '── 1. Dependências (npm audit) ──',
  ];
  for (const a of audits) {
    lines.push(a.error
      ? `  ${a.label}: AUDITORIA FALHOU (sem dados)`
      : `  ${a.label}: ${LEVELS.map((l) => `${l} ${a.counts[l] ?? 0}`).join(', ')} (total ${a.counts.total ?? 0})`);
  }
  lines.push(`  Soma: ${LEVELS.map((l) => `${l} ${total(l)}`).join(', ')} (total ${total('total')})`);

  lines.push('', '── 2. Críticas e altas ──');
  const serious = audits.flatMap((a) => a.serious.map((s) => ({ ...s, source: a.label })));
  if (!serious.length) lines.push('  Nenhuma.');
  for (const s of serious) {
    lines.push(`  [${s.severity.toUpperCase()}] ${s.source}/${s.pkg}`, `    ${s.title}`, `    Correção: ${s.fix}`);
  }

  lines.push(
    '',
    '── 3. Verificações ──',
    `  Esquema Prisma:       ${env.PRISMA_STATUS ?? 'UNKNOWN'}`,
    `  Build do backend:     ${env.TS_BACKEND_STATUS ?? 'UNKNOWN'}`,
    `  Build do frontend:    ${env.TS_FRONTEND_STATUS ?? 'UNKNOWN'}`,
    '',
    '── 4. O que acontece a seguir ──',
    '  As correções compatíveis são tentadas todos os dias pelo workflow "Atualizar dependências",',
    '  que publica só em develop. A passagem para staging e produção precisa de aprovação.',
    '  Não usar `npm audit fix --force`: instala versões incompatíveis (pode recuar o Prisma).',
  );
  return { status, text: lines.filter((l) => l !== undefined).join('\n') + '\n' };
}

if (require.main === module) {
  const [backend, frontend, out] = process.argv.slice(2);
  if (!out) {
    console.error('uso: audit-report.js <audit-backend.json> <audit-frontend.json> <saida.txt>');
    process.exit(2);
  }
  const { text } = buildReport([readAudit(backend, 'backend'), readAudit(frontend, 'frontend')], process.env);
  fs.writeFileSync(out, text);
  console.log('Relatório gerado (conteúdo omitido dos registos).');
}

module.exports = { readAudit, buildReport };
