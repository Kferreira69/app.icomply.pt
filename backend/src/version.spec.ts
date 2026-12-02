import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { RELEASES } from './releases';
import { APP_VERSION } from './version';

const frontend = join(__dirname, '..', '..', 'frontend', 'src', 'lib', 'releases.ts');

describe('app version', () => {
  it('is calendar numbered, newest first, with something to say for each release', () => {
    expect(APP_VERSION).toMatch(/^20\d\d\.(0[1-9]|1[0-2])(\.\d+)?$/);
    expect(APP_VERSION).toBe(RELEASES[0].version);
    const dates = RELEASES.map(r => r.date);
    expect([...dates].sort().reverse()).toEqual(dates);
    for (const r of RELEASES) expect(r.changes.flatMap(c => c.items).length).toBeGreaterThan(0);
  });

  // the frontend is absent when the backend is built on its own (Docker image)
  (existsSync(frontend) ? it : it.skip)('is the number the frontend shows', () => {
    expect(/APP_VERSION = '([^']+)'/.exec(readFileSync(frontend, 'utf8'))?.[1]).toBe(APP_VERSION);
  });
});
