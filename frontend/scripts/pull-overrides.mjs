// Brings the corrections made in the back office into frontend/messages, to be reviewed and committed.
//   npm run i18n:pull -- https://api.icomply.pt/api/v1          shows what would change
//   npm run i18n:pull -- https://api.icomply.pt/api/v1 --write  changes the files
// Uses the public list of corrections (the same one the application reads), so it needs no account.
// A correction whose key is gone or whose variables no longer match is reported and left out.
import { readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { canReplace } from '../src/i18n/message-args.ts';

const [base, flag] = process.argv.slice(2);
if (!base) {
  console.error('Usage: npm run i18n:pull -- <api url>/api/v1 [--write]');
  process.exit(1);
}
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'messages');

for (const locale of ['pt', 'en', 'es', 'fr']) {
  const response = await fetch(`${base}/translations/overrides?locale=${locale}`);
  if (!response.ok) throw new Error(`${locale}: the API answered ${response.status}`);
  const overrides = await response.json();

  const file = join(dir, `${locale}.json`);
  const raw = readFileSync(file, 'utf8');
  const messages = JSON.parse(raw);
  let changed = 0;
  for (const [key, value] of Object.entries(overrides)) {
    const path = key.split('.');
    const leaf = path.pop();
    const node = path.reduce((n, part) => (n && Object.hasOwn(n, part) ? n[part] : undefined), messages);
    const current = node && Object.hasOwn(node, leaf) ? node[leaf] : undefined;
    if (typeof current !== 'string' || !canReplace(current, value)) {
      console.log(`${locale}  left out  ${key}`);
      continue;
    }
    if (current === value) continue;
    console.log(`${locale}  ${key}\n      - ${current}\n      + ${value}`);
    node[leaf] = value;
    changed += 1;
  }
  console.log(`${locale}: ${changed} text(s) ${flag === '--write' ? 'changed' : 'would change'}`);
  if (changed && flag === '--write') {
    const eol = raw.includes('\r\n') ? '\r\n' : '\n';
    writeFileSync(file, (JSON.stringify(messages, null, 2) + '\n').split('\n').join(eol));
  }
}
