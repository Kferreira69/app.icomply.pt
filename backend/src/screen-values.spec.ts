import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { RISK_LEVELS } from './itsm/itsm.service';
import { OBLIGATION_STATUSES, UNIFIED_CONTROL_STATUSES } from './unified-controls/unified-controls.service';

// Values that the screens and the data must spell the same way; a mismatch shows up as an empty list or a wrong label.
const root = join(__dirname, '..', '..');
const dashboard = join(root, 'frontend', 'src', 'app', '(dashboard)');
const page = (...p: string[]) => readFileSync(join(dashboard, ...p, 'page.tsx'), 'utf8');
const block = (source: string, from: string, to: string) => {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
};
const statusKeys = (source: string) =>
  [...block(source, 'const STATUS_CONFIG', '\n};').matchAll(/^\s+([A-Z_]+):/gm)].map(m => m[1]).sort();

// the frontend is absent when the backend is built on its own (Docker image)
(existsSync(dashboard) ? describe : describe.skip)('values shared by screens, API and demo data', () => {
  it('the demo SoA controls use the themes of the SoA page', () => {
    const themes = /const THEMES = \[([^\]]+)\]/.exec(page('soa'))![1].match(/\w+/g)!;
    const seed = readFileSync(join(root, 'backend', 'prisma', 'seed.ts'), 'utf8');
    const seeded = [...block(seed, 'const soaControls', '];').matchAll(/theme: '([^']+)'/g)].map(m => m[1]);
    expect(seeded.length).toBeGreaterThan(0);
    for (const theme of seeded) expect(themes).toContain(theme);
  });

  it('the control library has a label for every status the API accepts', () => {
    expect(statusKeys(page('governance', 'controls'))).toEqual([...UNIFIED_CONTROL_STATUSES].sort());
  });

  it('the unified controls page has a label for every status the API accepts', () => {
    expect(statusKeys(page('unified-controls'))).toEqual([...UNIFIED_CONTROL_STATUSES].sort());
  });

  it('the framework map has a symbol for every status the API accepts', () => {
    const source = block(page('governance', 'framework-map'), 'const STATUS_SYMBOL', '};');
    const keys = [...source.matchAll(/^\s+([A-Z_]+):/gm)].map(m => m[1]).sort();
    expect(keys).toEqual([...UNIFIED_CONTROL_STATUSES].sort());
  });

  it('the demo SoA controls use the codes of the SoA catalogue', () => {
    const seed = readFileSync(join(root, 'backend', 'prisma', 'seed.ts'), 'utf8');
    const catalogue = readFileSync(join(__dirname, 'soa', 'soa.service.ts'), 'utf8');
    const codes = new Set([...block(catalogue, 'const ISO_CONTROLS', '];').matchAll(/code: '([^']+)'/g)].map(m => m[1]));
    const seeded = [...block(seed, 'const soaControls', '];').matchAll(/code: '([^']+)'/g)].map(m => m[1]);
    expect(codes.size).toBe(93);
    expect(seeded.length).toBeGreaterThan(0);
    for (const code of seeded) expect(codes).toContain(code);
  });

  it('the change form offers every risk level the API accepts', () => {
    const select = block(page('itsm'), 'value={form.riskLevel}', '</select>');
    expect([...select.matchAll(/'([A-Z]+)'/g)].map(m => m[1])).toEqual([...RISK_LEVELS]);
  });

  it('the obligations page has a label for every status the API accepts', () => {
    expect(statusKeys(page('governance', 'obligations'))).toEqual([...OBLIGATION_STATUSES].sort());
  });

  it('the framework filter uses the identifiers of the control catalogue', () => {
    const options = [...block(page('unified-controls'), 'const FRAMEWORKS_OPTIONS', '];').matchAll(/value: '([^']+)'/g)].map(m => m[1]);
    const service = readFileSync(join(__dirname, 'unified-controls', 'unified-controls.service.ts'), 'utf8');
    const catalogue = new Set([...service.matchAll(/'([A-Za-z0-9_]+):[^']*'/g)].map(m => m[1]));
    expect(options).toContain('ISO27001');
    for (const value of options) expect(catalogue).toContain(value);
  });
});
