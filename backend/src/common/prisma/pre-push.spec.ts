import { readFileSync } from 'fs';
import { join } from 'path';

const { KEYS, freeValue, run, schemaOf } = require('../../../prisma/pre-push.js');

const ROOT = join(__dirname, '..', '..', '..');
const schema = readFileSync(join(ROOT, 'prisma', 'schema.prisma'), 'utf8').replace(/\r\n/g, '\n');

const modelOf = (table: string) =>
  schema.split('\nmodel ').find((block) => block.split('\n}')[0].includes(`@@map("${table}")`))?.split('\n}')[0];

describe('pre-push: the keys it prepares are the ones of the schema', () => {
  it.each(KEYS.map((k: any) => [k.table, k]))('%s', (_table, key: any) => {
    const model = modelOf(key.table);
    expect(model).toBeDefined();
    expect(model).toContain(`@@unique([${key.scope}, ${key.column}])`);
    expect(model).toMatch(/\n\s+createdAt\s/);
    if (key.current) expect(modelOf(key.current.table)).toMatch(new RegExp(`\\n\\s+${key.current.column}\\s`));
  });

  it('runs before the schema is pushed, and a failure stops the start', () => {
    const entrypoint = readFileSync(join(ROOT, 'docker-entrypoint.sh'), 'utf8');
    expect(entrypoint).toMatch(/^set -e$/m);
    expect(entrypoint.indexOf('node prisma/pre-push.js')).toBeGreaterThan(0);
    expect(entrypoint.indexOf('node prisma/pre-push.js')).toBeLessThan(entrypoint.indexOf('prisma db push'));
  });
});

describe('pre-push: free values', () => {
  it('adds a suffix to a reference, skipping the ones in use', () => {
    expect(freeValue('AML-1', new Set(['AML-1']), 'reference')).toBe('AML-1-2');
    expect(freeValue('AML-1', new Set(['AML-1', 'AML-1-2']), 'reference')).toBe('AML-1-3');
  });

  it('gives a document version the next free number', () => {
    expect(freeValue('1.1', new Set(['1.1', '1.2']), 'version')).toBe('1.3');
    expect(freeValue('rev A', new Set(['rev A']), 'version')).toBe('rev A-2');
    expect(freeValue('1.1', new Set(['1.1']), 'snapshot')).toBe('1.1-2');
  });

  it('reads the schema of the connection string', () => {
    expect(schemaOf('postgresql://u:p@h:5432/db')).toBe('public');
    expect(schemaOf('postgresql://u:p@h:5432/db?schema=app')).toBe('app');
  });
});

describe('pre-push: run', () => {
  const empty = () => ({ query: jest.fn(async (_sql: string) => ({ rows: [], rowCount: 0 })) });

  it('does nothing on a new database', async () => {
    const db = empty();
    const log = jest.fn();
    await expect(run(db, log)).resolves.toBe(0);
    expect(db.query.mock.calls.some(([sql]) => /UPDATE/.test(sql))).toBe(false);
    expect(db.query.mock.calls.at(-1)[0]).toBe('COMMIT');
    expect(log).toHaveBeenCalledWith('[pre-push] nothing to change');
  });

  it('undoes everything and fails when a step fails', async () => {
    const db = empty();
    db.query.mockImplementation(async (sql: string) => {
      if (sql.includes('information_schema')) throw new Error('no permission');
      return { rows: [], rowCount: 0 };
    });
    await expect(run(db, jest.fn())).rejects.toThrow('no permission');
    expect(db.query.mock.calls.at(-1)[0]).toBe('ROLLBACK');
  });
});
