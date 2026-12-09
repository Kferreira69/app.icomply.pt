/*
 * Runs before `prisma db push` (docker-entrypoint.sh): makes the rows already stored fit the unique keys of the
 * schema. Nothing is deleted. Of the rows that share a value, the oldest keeps it and each of the others gets a free
 * one. It does nothing on an empty database or on one that already fits, and it works in a single transaction.
 * A unique key added to a table that already has rows needs its line in KEYS.
 * The log names tables, row ids and codes only.
 */
const { Client } = require('pg');

// Database names (@@map). `kind` says how a free value is made:
//   reference — AML-000123 becomes AML-000123-2
//   version   — 1.1 becomes the next free number; `current` is the record that points at one of the versions
//   snapshot  — 1.1 becomes 1.1-2: the history of a text takes no number from the sequence
const KEYS = [
  { table: 'nis2_incident_notifications', scope: 'organizationId', column: 'incidentRef', kind: 'reference' },
  { table: 'aml_cases', scope: 'organizationId', column: 'caseId', kind: 'reference' },
  { table: 'itsm_change_requests', scope: 'organizationId', column: 'changeId', kind: 'reference' },
  { table: 'itsm_incidents', scope: 'organizationId', column: 'incidentId', kind: 'reference' },
  { table: 'itsm_problems', scope: 'organizationId', column: 'problemId', kind: 'reference' },
  { table: 'regulatory_changes', scope: 'organizationId', column: 'referenceId', kind: 'reference' },
  {
    table: 'quality_document_versions', scope: 'documentId', column: 'version', kind: 'version',
    current: { table: 'quality_documents', column: 'currentVersion' },
  },
  {
    table: 'policy_attachment_versions', scope: 'attachmentId', column: 'version', kind: 'version',
    current: { table: 'policy_attachments', column: 'currentVersion' },
  },
  { table: 'policy_versions', scope: 'policyId', column: 'version', kind: 'snapshot' },
];

const quote = (name) => `"${String(name).replace(/"/g, '""')}"`;

/** A value that no row of the same scope has. */
function freeValue(value, used, kind) {
  const numbered = kind === 'version' && /^(\d+)\.(\d+)$/.exec(value);
  if (numbered) {
    let minor = Number(numbered[2]);
    let next;
    do next = `${numbered[1]}.${++minor}`; while (used.has(next));
    return next;
  }
  let n = 2;
  while (used.has(`${value}-${n}`)) n++;
  return `${value}-${n}`;
}

// A value typed by a person is not written to the log.
const shown = (value) => (/^([A-Z][A-Z0-9]*(-[A-Z0-9]+)*|v?\d+(\.\d+)*(-\d+)?)$/.test(value) ? value : '(texto)');

async function hasColumns(db, table, columns) {
  const { rows } = await db.query(
    'SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1',
    [table],
  );
  const found = new Set(rows.map((r) => r.column_name));
  return columns.every((c) => found.has(c));
}

async function fix(db, key, log) {
  const table = quote(key.table);
  const scope = quote(key.scope);
  const column = quote(key.column);
  // a missing table or column is a new database (or an older one): db push creates it empty
  if (!(await hasColumns(db, key.table, ['id', 'createdAt', key.scope, key.column]))) return 0;

  // rows with a null in the key never clash in a unique index and are left alone by the comparison
  const { rows } = await db.query(
    `SELECT t.id, t.${scope} AS scope, t.${column} AS value FROM ${table} t
      JOIN (SELECT ${scope} AS s, ${column} AS v FROM ${table} GROUP BY ${scope}, ${column} HAVING count(*) > 1) d
        ON t.${scope} = d.s AND t.${column} = d.v
     ORDER BY t.${scope}, t.${column}, t."createdAt", t.id`,
  );
  if (!rows.length) return 0;

  const groups = new Map();
  for (const row of rows) {
    const id = JSON.stringify([row.scope, row.value]);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(row);
  }

  const usedBy = new Map();
  let changed = 0;
  for (const [oldest, ...others] of groups.values()) {
    if (!usedBy.has(oldest.scope)) {
      const all = await db.query(`SELECT ${column} AS value FROM ${table} WHERE ${scope} = $1`, [oldest.scope]);
      usedBy.set(oldest.scope, new Set(all.rows.map((r) => r.value)));
    }
    const used = usedBy.get(oldest.scope);
    let newest;
    for (const row of others) {
      newest = freeValue(row.value, used, key.kind);
      used.add(newest);
      await db.query(`UPDATE ${table} SET ${column} = $1 WHERE id = $2`, [newest, row.id]);
      log(`[pre-push] ${key.table} ${row.id}: ${shown(row.value)} -> ${shown(newest)}`);
      changed++;
    }
    // The application takes the most recent of the rows with the current number: that file stays the current one.
    if (key.current) {
      const owner = quote(key.current.table);
      const pointer = quote(key.current.column);
      const moved = await db.query(`UPDATE ${owner} SET ${pointer} = $1 WHERE id = $2 AND ${pointer} = $3`, [
        newest, oldest.scope, oldest.value,
      ]);
      if (moved.rowCount) log(`[pre-push] ${key.current.table} ${oldest.scope}: ${key.current.column} -> ${shown(newest)}`);
    }
  }
  return changed;
}

async function run(db, log = console.log) {
  let changed = 0;
  await db.query('BEGIN');
  try {
    for (const key of KEYS) changed += await fix(db, key, log);
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }
  log(changed ? `[pre-push] ${changed} repeated value(s) renamed, nothing deleted` : '[pre-push] nothing to change');
  return changed;
}

/** The schema Prisma will push to (?schema= in the connection string). */
function schemaOf(url) {
  try {
    return new URL(url).searchParams.get('schema') || 'public';
  } catch {
    return 'public';
  }
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const db = new Client({ connectionString: url, connectionTimeoutMillis: 30000 });
  await db.connect();
  try {
    await db.query(`SET search_path TO ${quote(schemaOf(url))}`);
    await run(db);
  } finally {
    await db.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`[pre-push] failed; no row was changed and the schema was not touched: ${error.message}`);
    process.exit(1);
  });
}

module.exports = { KEYS, freeValue, run, schemaOf };
