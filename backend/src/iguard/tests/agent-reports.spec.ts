/**
 * HTTP level: the network probe and the device agent report without a user session, each authenticated by its own
 * token; everything else in iGuard still asks for a session. Same global guards, pipe, filter and parsers as the
 * application (see main.ts, app.module.ts and auth.module.ts).
 */
import 'reflect-metadata';
import { ForbiddenException, Logger, RequestMethod, ValidationPipe } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PassportModule, PassportStrategy } from '@nestjs/passport';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { useBodyParsers } from '../../common/body-parsers';
import { AllExceptionsFilter } from '../../common/filters/http-exception.filter';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AuditLogInterceptor } from '../../common/interceptors/audit-log.interceptor';
import { AuditInterceptor } from '../../common/interceptors/audit.interceptor';
import { PrismaService } from '../../common/prisma/prisma.service';
import { PermissionsService } from '../../permissions/permissions.service';
import { IGuardController } from '../iguard.controller';
import { IGuardModule } from '../iguard.module';
import { IGuardService } from '../iguard.service';

class TestJwtStrategy extends PassportStrategy(Strategy) {
  constructor() {
    super({ jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(), secretOrKey: 'test-only' });
  }
  validate(payload: any) {
    return payload;
  }
}

const active = { isActive: true };
const PROBES: Record<string, any> = {
  'probe-working': { id: 'p-working', status: 'ACTIVE', lastScannedAt: new Date(), organization: active },
  'probe-new': { id: 'p-new', status: 'INACTIVE', lastScannedAt: null, organization: active },
  'probe-off': { id: 'p-off', status: 'INACTIVE', lastScannedAt: new Date(), organization: active },
  'probe-closed-org': { id: 'p-closed', status: 'ACTIVE', lastScannedAt: new Date(), organization: { isActive: false } },
};

const laptop = { deviceType: 'ENDPOINT', status: 'ACTIVE', agentVersion: '1.0.0', osVersion: '14.4', organization: active };
const DEVICES: Record<string, any> = {
  'device-laptop': { ...laptop, id: 'd-laptop' },
  'device-server': { ...laptop, id: 'd-server', deviceType: 'SERVER' },
  'device-new': { ...laptop, id: 'd-new', status: 'PENDING', agentVersion: null, osVersion: null },
  'device-revoked': { ...laptop, id: 'd-revoked', status: 'REVOKED' },
  'device-closed-org': { ...laptop, id: 'd-closed', organization: { isActive: false } },
};

const prisma: any = {
  networkProbe: {
    findUnique: jest.fn(async ({ where }: any) => PROBES[where.probeToken] ?? null),
    update: jest.fn(async () => ({})),
    create: jest.fn(async ({ data }: any) => ({ id: 'p1', ...data })),
    findMany: jest.fn(async () => [{ id: 'p-working', name: 'Office', probeToken: 'probe-working' }]),
  },
  discoveredDevice: { upsert: jest.fn(async () => ({})) },
  deviceAgent: {
    findUnique: jest.fn(async ({ where }: any) => DEVICES[where.deviceToken] ?? null),
    update: jest.fn(async () => ({})),
    create: jest.fn(async ({ data }: any) => ({ id: 'd1', ...data })),
  },
  deviceReport: { create: jest.fn(async () => ({})) },
  auditLog: { create: jest.fn(async () => ({})) },
};

/** iGuard level of each signed-in user: none, read, write. */
const LEVELS: Record<string, number> = { 'u-none': 0, 'u-read': 1, 'u-write': 2 };
const permissions = {
  getUserPermissions: jest.fn(async (userId: string) => ({ iguard: LEVELS[userId] })),
  checkPermission: jest.fn(async (userId: string, _module: string, level: number) => {
    if (LEVELS[userId] < level) throw new ForbiddenException();
  }),
};

/** Every route of a controller, with `:params` filled in. */
function routes(controller: any) {
  const base = Reflect.getMetadata(PATH_METADATA, controller);
  return Object.getOwnPropertyNames(controller.prototype)
    .filter((name) => Reflect.hasMetadata(METHOD_METADATA, controller.prototype[name]))
    .map((name) => {
      const handler = controller.prototype[name];
      const path = [base, Reflect.getMetadata(PATH_METADATA, handler)].join('/').replace(/\/+/g, '/').replace(/\/$/, '');
      return {
        id: name,
        method: RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler)],
        path: path.replace(/:\w+/g, 'x'),
      };
    });
}

async function startApp() {
  const providers = Reflect.getMetadata('providers', IGuardModule);
  const module = await Test.createTestingModule({
    imports: [
      PassportModule.register({ defaultStrategy: 'jwt' }),
      ThrottlerModule.forRoot([
        { name: 'short', ttl: 1000, limit: 10 },
        { name: 'medium', ttl: 60000, limit: 100 },
        { name: 'long', ttl: 3600000, limit: 1000 },
      ]),
    ],
    controllers: [IGuardController],
    providers: [
      ...providers,
      TestJwtStrategy,
      { provide: PrismaService, useValue: prisma },
      { provide: PermissionsService, useValue: permissions },
      { provide: APP_GUARD, useClass: ThrottlerGuard },
      { provide: APP_GUARD, useClass: JwtAuthGuard },
      { provide: APP_GUARD, useClass: RolesGuard },
      { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
    ],
  }).compile();
  const app = module.createNestApplication<NestExpressApplication>({ logger: false, rawBody: true });
  app.set('trust proxy', 1);
  useBodyParsers(app);
  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalInterceptors(new AuditLogInterceptor());
  await app.listen(0, '127.0.0.1');
  return { app, url: `${await app.getUrl()}/api/v1` };
}

const send = (url: string, method: string, path: string, headers: Record<string, string> = {}, body?: unknown) =>
  fetch(`${url}/${path}`, {
    method,
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/** Everything written to the log while `run` runs, and everything sent to the audit trail. */
async function traceOf(run: () => Promise<unknown>) {
  const spies = (['log', 'error', 'warn', 'debug', 'verbose'] as const).map((level) =>
    jest.spyOn(Logger.prototype, level),
  );
  await run();
  await new Promise((r) => setTimeout(r, 20));
  const logged = JSON.stringify(spies.flatMap((s) => s.mock.calls));
  spies.forEach((s) => s.mockRestore());
  return { logged, audited: JSON.stringify(prisma.auditLog.create.mock.calls) };
}

describe('POST /iguard/probe-report', () => {
  let app: NestExpressApplication;
  let url: string;
  let address = 0;

  const call = (method: string, path: string, headers?: Record<string, string>, body?: unknown) =>
    send(url, method, path, headers, body);
  // Each call comes from its own address unless one is given, so the limit per address does not get in the way.
  const report = (body: unknown, token: string | null = 'probe-working', ip = `10.1.0.${++address}`) =>
    call(
      'POST',
      'iguard/probe-report',
      { 'X-Forwarded-For': ip, ...(token === null ? {} : { Authorization: `Bearer ${token}` }) },
      body,
    );
  const device = {
    ipAddress: '192.168.1.10',
    hostname: 'sw-01',
    macAddress: 'AA:BB:CC:DD:EE:FF',
    vendor: 'Cisco',
    deviceCategory: 'switch',
    os: 'IOS',
    firmwareVersion: '15.2',
    openPorts: [22, 443],
  };
  const written = () => prisma.discoveredDevice.upsert.mock.calls.map(([args]: any) => args);

  beforeAll(async () => {
    ({ app, url } = await startApp());
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => jest.clearAllMocks());

  it('takes the report of a probe without a user session', async () => {
    const res = await report({ devices: [device, { ipAddress: 'fe80::1' }] });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, upserted: 2 });
    expect(written()[0].where).toEqual({ probeId_ipAddress: { probeId: 'p-working', ipAddress: '192.168.1.10' } });
    expect(written()[0].create).toMatchObject({ probeId: 'p-working', ...device });
    expect(prisma.networkProbe.update).toHaveBeenCalledWith({
      where: { id: 'p-working' },
      data: { lastScannedAt: expect.any(Date), status: 'ACTIVE' },
    });
  });

  it('takes the first report of a probe just created (INACTIVE until it reports)', async () => {
    const res = await report({ devices: [] }, 'probe-new');
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, upserted: 0 });
    expect(prisma.networkProbe.update).toHaveBeenCalled();
  });

  it.each([
    ['no header', null],
    ['an unknown token', 'nope'],
    ['a deactivated probe', 'probe-off'],
    ['an inactive organisation', 'probe-closed-org'],
    ['an oversized token', 'x'.repeat(500)],
  ])('answers 401 for %s, whatever the body, and writes nothing', async (_case, token) => {
    expect((await report({ devices: [device] }, token)).status).toBe(401);
    expect((await report({ devices: 'not even a list' }, token)).status).toBe(401);
    expect(prisma.discoveredDevice.upsert).not.toHaveBeenCalled();
    expect(prisma.networkProbe.update).not.toHaveBeenCalled();
  });

  it('only reads the token from a Bearer header', async () => {
    const headers = { Authorization: 'probe-working', 'X-Forwarded-For': '10.2.0.1' };
    expect((await call('POST', 'iguard/probe-report', headers, { devices: [] })).status).toBe(401);
  });

  it.each<[string, unknown]>([
    ['no devices', {}],
    ['devices that is not a list', { devices: 'x' }],
    ['a single device outside a list', { devices: device }],
    ['a null device', { devices: [null] }],
    ['a list inside the list', { devices: [[device]] }],
    ['a text instead of a device', { devices: ['192.168.1.1'] }],
    ['a device without address', { devices: [{ hostname: 'x' }] }],
    ['an address that is not an IP', { devices: [{ ipAddress: 'router.local' }] }],
    ['a field the probe cannot set', { devices: [{ ...device, isManaged: true }] }],
    ['another probe id', { devices: [{ ...device, probeId: 'p-new' }] }],
    ['a risk score', { devices: [{ ...device, riskScore: 0 }] }],
    ['an extra top level field', { devices: [], organizationId: 'org-2' }],
    ['ports that are not a list', { devices: [{ ...device, openPorts: 22 }] }],
    ['a port out of range', { devices: [{ ...device, openPorts: [70000] }] }],
    ['a port that is not a number', { devices: [{ ...device, openPorts: ['ssh'] }] }],
    ['a port written as text', { devices: [{ ...device, openPorts: ['22'] }] }],
    ['a number where a text goes', { devices: [{ ...device, hostname: 12 }] }],
    ['a very long name', { devices: [{ ...device, hostname: 'h'.repeat(300) }] }],
    ['a NUL character', { devices: [{ ...device, vendor: 'a\u0000b' }] }],
    ['a text field that is an object', { devices: [{ ...device, os: { name: 'x' } }] }],
    ['too many devices', { devices: Array.from({ length: 1025 }, () => ({ ipAddress: '10.0.0.1' })) }],
  ])('refuses %s', async (_case, body) => {
    expect((await report(body)).status).toBe(400);
    expect(prisma.discoveredDevice.upsert).not.toHaveBeenCalled();
    expect(prisma.networkProbe.update).not.toHaveBeenCalled();
  });

  it('takes a full batch', async () => {
    const devices = Array.from({ length: 1024 }, (_, i) => ({ ...device, ipAddress: `10.0.${i >> 8}.${i & 255}` }));
    const res = await report({ devices });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, upserted: 1024 });
  });

  it('takes null for what the probe does not know', async () => {
    const res = await report({ devices: [{ ipAddress: '192.168.1.11', hostname: null, openPorts: null }] });
    expect(res.status).toBe(201);
    // Prisma refuses a plain null on a Json column
    expect(written()[0].create.openPorts).toBeUndefined();
    expect(written()[0].update.openPorts).toBeUndefined();
  });

  it('keeps the token and the network inventory out of the logs and of the audit trail', async () => {
    const { logged, audited } = await traceOf(async () => {
      await report({ devices: [device] }, 'probe-working');
      await report({ devices: [{ ipAddress: 'bad' }] }, 'probe-working');
      await report({ devices: [device] }, 'probe-off');
      prisma.discoveredDevice.upsert.mockRejectedValueOnce(new Error('database is gone'));
      await report({ devices: [device] }, 'probe-working');
    });
    expect(logged).toContain('probe-report'); // the request itself is still logged
    for (const secret of ['probe-working', 'probe-off', '192.168.1.10', 'AA:BB:CC:DD:EE:FF']) {
      expect(logged).not.toContain(secret);
      expect(audited).not.toContain(secret);
    }
  });

  it.each<[string, unknown]>([
    ['an empty list', []],
    ['a list around the report', [{ devices: [] }]],
  ])('refuses %s as the whole body', async (_case, body) => {
    expect((await report(body)).status).toBe(400);
    expect(prisma.networkProbe.update).not.toHaveBeenCalled();
  });

  it('limits how often one address can report, also with wrong tokens', async () => {
    const answers: number[] = [];
    for (let i = 0; i < 4; i++) answers.push((await report({ devices: [] }, 'nope', '10.9.0.1')).status);
    expect(answers.slice(0, 2)).toEqual([401, 401]);
    expect(answers.slice(2)).toEqual([429, 429]);
  });
});

describe('POST /iguard/report', () => {
  let app: NestExpressApplication;
  let url: string;
  let address = 0;

  const report = (body: unknown, token: string | null = 'device-laptop', ip = `10.3.0.${++address}`) =>
    send(
      url,
      'POST',
      'iguard/report',
      { 'X-Forwarded-For': ip, ...(token === null ? {} : { Authorization: `Bearer ${token}` }) },
      body,
    );
  const created = () => prisma.deviceReport.create.mock.calls[0][0].data;
  const updated = () => prisma.deviceAgent.update.mock.calls[0][0];

  // As written by the agent: the JSON tags of ComplianceReport in iGuard/checks/checks.go
  const fromLaptop = {
    agent_version: '0.1.0',
    os: 'windows',
    os_version: '10.0.22631',
    arch: 'amd64',
    disk_encryption: true,
    screen_lock: true,
    antivirus_enabled: true,
    os_up_to_date: false,
    password_manager: true,
    screen_lock_timeout: 120,
    compliance_score: 80,
  };
  const fromServer = {
    agent_version: 'dev',
    os: 'linux',
    os_version: 'Ubuntu 24.04',
    arch: 'amd64',
    disk_encryption: false,
    screen_lock: false,
    antivirus_enabled: false,
    os_up_to_date: true,
    password_manager: false,
    screen_lock_timeout: 0,
    ssh_root_login_disabled: true,
    firewall_active: true,
    pending_patches: -1, // the agent could not count them
    open_ports: ['22/tcp', '443/tcp'],
    compliance_score: 75,
  };

  beforeAll(async () => {
    ({ app, url } = await startApp());
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => jest.clearAllMocks());

  it('takes the report the agent of a laptop sends, without a user session', async () => {
    const res = await report(fromLaptop);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true });
    const checks = {
      agentVersion: '0.1.0',
      osVersion: '10.0.22631',
      diskEncryption: true,
      screenLock: true,
      antivirusEnabled: true,
      osUpToDate: false,
      passwordManager: true,
      screenLockTimeout: 120,
      complianceScore: 80,
    };
    expect(created()).toMatchObject({ deviceId: 'd-laptop', ...checks });
    expect(updated().where).toEqual({ id: 'd-laptop' });
    expect(updated().data).toMatchObject({ status: 'ACTIVE', lastSeenAt: expect.any(Date), ...checks });
  });

  it('takes the report the agent of a server sends', async () => {
    expect((await report(fromServer, 'device-server')).status).toBe(201);
    expect(created()).toMatchObject({
      deviceId: 'd-server',
      sshRootLoginDisabled: true,
      firewallActive: true,
      pendingPatches: -1,
      openPorts: ['22/tcp', '443/tcp'],
      complianceScore: 75,
    });
  });

  it('computes the score itself, whatever the agent says', async () => {
    await report({ ...fromLaptop, compliance_score: 100 });
    expect(created().complianceScore).toBe(80);
  });

  it('takes the documented field names too', async () => {
    const res = await report({ agentVersion: '2.0', diskEncryption: true, rawData: { note: 'x' } });
    expect(res.status).toBe(201);
    expect(created()).toMatchObject({ agentVersion: '2.0', diskEncryption: true, rawData: { note: 'x' } });
  });

  it('takes the first report of a device just registered', async () => {
    expect((await report(fromLaptop, 'device-new')).status).toBe(201);
    expect(updated().data.status).toBe('ACTIVE');
  });

  it('takes a report that leaves checks out or null', async () => {
    const res = await report({ diskEncryption: null, openPorts: null, rawData: null });
    expect(res.status).toBe(201);
    // Required columns of the history, and Prisma refuses a plain null on a Json column
    expect(created()).toMatchObject({ diskEncryption: false, screenLock: false, antivirusEnabled: false, osUpToDate: false });
    expect(created().openPorts).toBeUndefined();
    expect(created().rawData).toBeUndefined();
    expect(updated().data.openPorts).toBeUndefined();
  });

  it.each([
    ['no header', null],
    ['an unknown token', 'nope'],
    ['a revoked device', 'device-revoked'],
    ['an inactive organisation', 'device-closed-org'],
    ['a probe token', 'probe-working'],
    ['an oversized token', 'x'.repeat(500)],
  ])('answers 401 for %s, whatever the body, and writes nothing', async (_case, token) => {
    expect((await report(fromLaptop, token)).status).toBe(401);
    expect((await report({ disk_encryption: 'not even a boolean' }, token)).status).toBe(401);
    expect(prisma.deviceReport.create).not.toHaveBeenCalled();
    expect(prisma.deviceAgent.update).not.toHaveBeenCalled();
  });

  it.each<[string, unknown]>([
    ['an empty list as the whole body', []],
    ['a list around the report', [fromLaptop]],
    ['a field the agent cannot set', { ...fromLaptop, status: 'ACTIVE' }],
    ['another device id', { ...fromLaptop, deviceId: 'd-server' }],
    ['a score under the documented name', { complianceScore: 100 }],
    ['the same check under both names', { diskEncryption: true, disk_encryption: false }],
    ['a boolean written as text', { disk_encryption: 'false' }],
    ['a number where a boolean goes', { firewallActive: 1 }],
    ['a number where a text goes', { agentVersion: 12 }],
    ['a very long version', { os_version: 'v'.repeat(300) }],
    ['a NUL character', { agent_version: 'a\u0000b' }],
    ['a negative timeout', { screen_lock_timeout: -1 }],
    ['a timeout written as text', { screen_lock_timeout: '5' }],
    ['a timeout the database cannot hold', { screen_lock_timeout: 3_000_000_000 }],
    ['a number of patches that means nothing', { pending_patches: -2 }],
    ['half a patch', { pending_patches: 0.5 }],
    ['ports that are not a list', { open_ports: '22' }],
    ['a port that is not a text', { open_ports: [22] }],
    ['a very long port', { open_ports: ['p'.repeat(40)] }],
    ['a NUL character in a port', { open_ports: ['22\u0000'] }],
    ['too many ports', { open_ports: Array.from({ length: 4097 }, (_, i) => `${i}/tcp`) }],
    ['raw data that is a text', { raw_data: 'x' }],
    ['raw data that is a list', { raw_data: [1] }],
    ['too much raw data', { raw_data: { dump: 'x'.repeat(20_000) } }],
    ['a NUL character deep in the raw data', { raw_data: { a: [{ b: '\u0000' }] } }],
    ['a NUL character in a name of the raw data', { raw_data: { ['a\u0000']: 1 } }],
  ])('refuses %s', async (_case, body) => {
    expect((await report(body)).status).toBe(400);
    expect(prisma.deviceReport.create).not.toHaveBeenCalled();
    expect(prisma.deviceAgent.update).not.toHaveBeenCalled();
  });

  it('keeps the token and the state of the device out of the logs and of the audit trail', async () => {
    const { logged, audited } = await traceOf(async () => {
      await report(fromServer, 'device-server');
      await report({ os_version: 'SECRET-BUILD', status: 'x' }, 'device-server');
      await report(fromServer, 'device-revoked');
      prisma.deviceReport.create.mockRejectedValueOnce(new Error('database is gone'));
      await report(fromServer, 'device-server');
    });
    expect(logged).toContain('iguard/report'); // the request itself is still logged
    for (const secret of ['device-server', 'device-revoked', 'Ubuntu 24.04', 'SECRET-BUILD', '443/tcp']) {
      expect(logged).not.toContain(secret);
      expect(audited).not.toContain(secret);
    }
  });

  it('lets the devices of one office report together, and stops a flood from one address', async () => {
    const answers: number[] = [];
    for (let i = 0; i < 6; i++) answers.push((await report({}, 'nope', '10.9.0.2')).status);
    expect(answers.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(answers[5]).toBe(429);
  });
});

describe('the other iGuard routes', () => {
  let app: NestExpressApplication;
  let url: string;

  beforeAll(async () => {
    ({ app, url } = await startApp());
  });

  afterAll(async () => {
    await app?.close();
  });

  const others = routes(IGuardController).filter((r) => !['submitProbeReport', 'submitReport'].includes(r.id));

  it('are all found', () => {
    expect(others.length).toBeGreaterThanOrEqual(10);
  });

  it.each(others)('$id still asks for a session ($method $path)', async ({ method, path }) => {
    expect((await send(url, method, path)).status).toBe(401);
    expect((await send(url, method, path, { Authorization: 'Bearer probe-working' })).status).toBe(401);
    expect((await send(url, method, path, { Authorization: 'Bearer device-laptop' })).status).toBe(401);
  });
});

describe('the probe token', () => {
  let app: NestExpressApplication;
  let url: string;

  const as = (userId: string, method: string, body?: unknown) => {
    const token = new JwtService({ secret: 'test-only' }).sign({ id: userId, organizationId: 'org-1' });
    return send(url, method, 'iguard/probes', { Authorization: `Bearer ${token}` }, body);
  };

  beforeAll(async () => {
    ({ app, url } = await startApp());
  });

  afterAll(async () => {
    await app?.close();
  });

  it('is listed for who can manage iGuard', async () => {
    const res = await as('u-write', 'GET');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ id: 'p-working', name: 'Office', probeToken: 'probe-working' }]);
  });

  it('is not sent to who can only read: with it, reports could be sent in the name of the probe', async () => {
    const res = await as('u-read', 'GET');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ id: 'p-working', name: 'Office' }]);
  });

  it('cannot be had by who can only read, by creating a probe', async () => {
    expect((await as('u-read', 'POST', { name: 'x', subnetCIDR: '10.0.0.0/24' })).status).toBe(403);
    expect((await as('u-none', 'GET')).status).toBe(403);
  });
});

describe('agent tokens', () => {
  const service = new IGuardService(prisma);

  it('are random for a probe, not the sequential default of the database', async () => {
    const a = await service.createProbe('org-1', 'a', '10.0.0.0/24');
    const b = await service.createProbe('org-1', 'b', '10.0.0.0/24');
    expect(a.probeToken).toMatch(/^[0-9a-f]{64}$/);
    expect(b.probeToken).not.toBe(a.probeToken);
  });

  it('are random for a device too', async () => {
    const a = await service.registerDevice('org-1', 'u1', { deviceName: 'a', os: 'linux' });
    const b = await service.registerDevice('org-1', 'u1', { deviceName: 'b', os: 'linux' });
    expect(a.deviceToken).toMatch(/^[0-9a-f]{64}$/);
    expect(b.deviceToken).not.toBe(a.deviceToken);
  });
});

describe('Network probe and device registration bodies', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { ValidationPipe, BadRequestException } = require('@nestjs/common');
  const { CreateProbeDto } = require('../dto/create-probe.dto');
  const { RegisterDeviceDto } = require('../dto/register-device.dto');
  const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });

  it('accepts a probe with a name and a subnet', async () => {
    await expect(pipe.transform({ name: 'Lisboa', subnetCIDR: '192.168.1.0/24' }, { type: 'body', metatype: CreateProbeDto }))
      .resolves.toMatchObject({ subnetCIDR: '192.168.1.0/24' });
  });

  it.each([
    [{ name: 'Lisboa' }],
    [{ subnetCIDR: '10.0.0.0/24' }],
    [{ name: { a: 1 }, subnetCIDR: '10.0.0.0/24' }],
    [{ name: 'Lisboa', subnetCIDR: 'toda a rede' }],
    [{ name: 'x'.repeat(500), subnetCIDR: '10.0.0.0/24' }],
    [{ name: 'Lisboa', subnetCIDR: '10.0.0.0/24', probeToken: 'mine' }],
  ])('refuses the probe %j, which the database would answer with a 500', async (body) => {
    await expect(pipe.transform(body, { type: 'body', metatype: CreateProbeDto })).rejects.toThrow(BadRequestException);
  });

  it('caps the text of a device registration', async () => {
    await expect(pipe.transform({ deviceName: 'x'.repeat(5000), os: 'linux' }, { type: 'body', metatype: RegisterDeviceDto }))
      .rejects.toThrow(BadRequestException);
  });
});
