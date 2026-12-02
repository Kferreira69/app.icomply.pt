import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { APP_VERSION } from './version';

const releases = join(__dirname, '..', '..', 'frontend', 'src', 'lib', 'releases.ts');

describe('app version', () => {
  it('is calendar numbered', () => {
    expect(APP_VERSION).toMatch(/^20\d\d\.(0[1-9]|1[0-2])(\.\d+)?$/);
  });

  // the frontend is absent when the backend is built on its own (Docker image)
  (existsSync(releases) ? it : it.skip)('matches the newest release written in the frontend', () => {
    const newest = /version: '([^']+)'/.exec(readFileSync(releases, 'utf8'))?.[1];
    expect(newest).toBe(APP_VERSION);
  });
});
