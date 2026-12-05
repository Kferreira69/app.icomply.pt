import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { IGuardService } from '../iguard.service';

const device = (status: string, checks: Record<string, boolean>) => ({ status, complianceScore: 50, ...checks });

describe('iGuard statistics', () => {
  it('gives each check as the percentage of the active devices that pass it', async () => {
    const devices = [
      device('ACTIVE', { diskEncryption: true, screenLock: true, antivirusEnabled: false, osUpToDate: true }),
      device('ACTIVE', { diskEncryption: true, screenLock: true, antivirusEnabled: false, osUpToDate: false }),
      device('ACTIVE', { diskEncryption: false, screenLock: true, antivirusEnabled: false, osUpToDate: false }),
      device('PENDING', {}), // has not reported yet: not counted
    ];
    const service = new IGuardService({ deviceAgent: { findMany: async () => devices } } as any);

    const stats = await service.getOrgStats('org-1');

    expect(stats.active).toBe(3);
    expect(stats.checkStats).toEqual({ diskEncryption: 67, screenLock: 100, antivirusEnabled: 0, osUpToDate: 33 });
  });

  const screen = join(__dirname, '..', '..', '..', '..', 'frontend', 'src', 'app', '(dashboard)', 'iguard', 'page.tsx');

  // the frontend is absent when the backend is built on its own (Docker image)
  (existsSync(screen) ? it : it.skip)('the screen shows those percentages as received', () => {
    const source = readFileSync(screen, 'utf8');
    const start = source.indexOf('function StatsTab');
    const end = source.indexOf('function ProbesTab');
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    // dividing them again by the number of devices showed 3 devices passing as 3333%
    expect(source.slice(start, end)).toContain('const pct = stats.checkStats?.[c.key] ?? 0;');
  });

  (existsSync(screen) ? it : it.skip)('the screen shows a risk score only for a device that has one', () => {
    const source = readFileSync(screen, 'utf8');
    // a probe sends no risk score, so the API gives null: testing only for undefined left a lone "%"
    expect(source).toContain('{d.riskScore != null && (');
    expect(source).not.toContain('d.riskScore !== undefined');
  });
});
