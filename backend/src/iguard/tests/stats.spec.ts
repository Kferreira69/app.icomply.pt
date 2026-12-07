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

  it('spreads by score only the devices in use that have reported', async () => {
    const scored = (status: string, complianceScore: number | null) => ({ status, complianceScore });
    let where: unknown;
    const rows = [
      scored('ACTIVE', 100),
      scored('ACTIVE', 80),
      scored('ACTIVE', 79),
      scored('ACTIVE', 50),
      scored('ACTIVE', 0),
      scored('PENDING', null), // never reported: not a critical device
    ];
    const service = new IGuardService({
      deviceAgent: { findMany: async (args: any) => { where = args.where; return rows; } },
    } as any);

    const stats = await service.getOrgStats('org-1');

    expect(where).toEqual({ organizationId: 'org-1', status: { not: 'REVOKED' } });
    expect(stats.scoreDistribution).toEqual({ critical: 1, medium: 2, compliant: 2 });
  });

  (existsSync(screen) ? it : it.skip)('the screen takes the distribution from the statistics, not from the whole list', () => {
    const source = readFileSync(screen, 'utf8');
    const tab = source.slice(source.indexOf('function StatsTab'), source.indexOf('function ProbesTab'));
    expect(tab).toContain('stats.scoreDistribution');
    // the list includes revoked devices
    expect(tab).not.toContain('devices.filter(d => (d.complianceScore ?? 0)');
    expect(tab).toContain("d.status !== 'REVOKED' && d.complianceScore != null && d.complianceScore < 80");
  });

  const install = join(__dirname, '..', '..', '..', '..', 'frontend', 'src', 'app', '(dashboard)', 'iguard', 'install', 'page.tsx');

  (existsSync(install) ? it : it.skip)('the screen of my device reads the date of the last report under the name the API gives', () => {
    const source = readFileSync(install, 'utf8');
    expect(source).toContain('myDevice.lastSeenAt');
    expect(source).not.toMatch(/\blastSeen\b/);
  });
});

describe('iGuard device list', () => {
  const row = {
    id: 'd1',
    deviceName: 'Portátil',
    deviceToken: 'segredo',
    user: { firstName: 'Ana', lastName: 'Silva', email: 'ana@exemplo.pt' },
  };

  it('says whose each device is, without the token and without other data of the user', async () => {
    let args: any;
    const service = new IGuardService({
      deviceAgent: { findMany: async (a: any) => { args = a; return [row]; } },
    } as any);

    const [device] = await service.listDevices('org-1');

    expect(args.include).toEqual({ user: { select: { firstName: true, lastName: true, email: true } } });
    expect(args.where).toEqual({ organizationId: 'org-1' });
    expect(device).toEqual({ id: 'd1', deviceName: 'Portátil', user: row.user });
  });
});
