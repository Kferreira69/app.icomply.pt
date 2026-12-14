import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { CreateProbeDto, SCANNABLE_SUBNET } from '../dto/create-probe.dto';

const errors = (body: object) =>
  validateSync(plainToInstance(CreateProbeDto, body), { whitelist: true, forbidNonWhitelisted: true });

describe('iGuard: network of a probe', () => {
  it.each(['192.168.1.0/24', '10.0.0.0/22', '172.16.4.0/30', '172.31.255.1/32'])('accepts %s', (subnetCIDR) => {
    expect(errors({ name: 'Lisboa', subnetCIDR })).toEqual([]);
  });

  it.each([
    'escritorio',
    '192.168.1.0',
    '192.168.1.0/16', // too large for one report
    '192.168.300.0/24',
    '8.8.8.0/24', // someone else's network
    '172.32.0.0/24',
    '192.168.1.0/24; rm -rf ~', // the value ends up in a command that people paste
    ' 192.168.1.0/24',
  ])('refuses %s', (subnetCIDR) => {
    expect(errors({ name: 'Lisboa', subnetCIDR })).toHaveLength(1);
  });

  it('refuses a probe without a name', () => {
    expect(errors({ name: '', subnetCIDR: '192.168.1.0/24' })).toHaveLength(1);
  });
});

// the sources below are absent when the backend is built on its own (Docker image)
const root = join(__dirname, '..', '..', '..', '..');
const read = (...path: string[]) => readFileSync(join(root, ...path), 'utf8').replace(/\r\n/g, '\n');
const withRepository = existsSync(join(root, 'iGuard', 'main.go')) ? describe : describe.skip;

withRepository('iGuard: installers', () => {
  const screens = ['frontend', 'src', 'app', '(dashboard)'];

  it('every file the screens offer is one the release builds', () => {
    const workflow = read('.github', 'workflows', 'iguard-release.yml');
    const built = new Set([
      ...[...workflow.matchAll(/build \w+ \w+ (\S+)/g)].map((m) => m[1]),
      ...[...workflow.matchAll(/cp \S+ (?:\.\.\/dist\/)(\S+)/g)].map((m) => m[1]),
    ]);
    const offered = [
      ...read(...screens, 'iguard', 'install', 'page.tsx').matchAll(/\$\{DL\}\/([\w.-]+)/g),
      ...read(...screens, 'docs', 'iguard', 'page.tsx').matchAll(/app\.icomply\.pt\/downloads\/([\w.-]+)/g),
      ...read(...screens, 'iguard', 'page.tsx').matchAll(/app\.icomply\.pt\/downloads\/([\w.-]+)/g),
    ].map((m) => m[1]);

    expect(offered).toContain('probe.sh');
    expect(offered.filter((file) => !built.has(file))).toEqual([]);
    expect(existsSync(join(root, 'iGuard', 'probe.sh'))).toBe(true);
  });

  it('the screens give the agent and the probe the API of this environment', () => {
    for (const page of [read(...screens, 'iguard', 'install', 'page.tsx'), read(...screens, 'iguard', 'page.tsx')]) {
      // the application host does not pass /api/v1 on to the API: every report got 404
      expect(page).not.toContain('app.icomply.pt/api');
      expect(page).toContain('API_BASE_URL');
    }
  });

  it('the commands of Windows Server use the name the file is downloaded with', () => {
    const page = read(...screens, 'iguard', 'install', 'page.tsx');
    const script = page.slice(page.indexOf('const windowsServerScript'), page.indexOf('const DL'));
    expect(script).toContain('.\\\\iguard-server.exe setup');
    expect(script).not.toContain('.\\\\iguard.exe');
  });

  it('the screen checks a network with the same rule as the API', () => {
    expect(read(...screens, 'iguard', 'page.tsx')).toContain(`const SCANNABLE_SUBNET =\n  /${SCANNABLE_SUBNET.source}/;`);
  });

  it('the probe command asks for the token instead of carrying it', () => {
    const page = read(...screens, 'iguard', 'page.tsx');
    const command = page.split('\n').find((line) => line.includes('downloads/probe.sh'))!;
    expect(command).toContain('--subnet');
    expect(command).not.toContain('--token');
  });
});
