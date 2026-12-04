/**
 * HTTP level: the network probe reports without a user session, authenticated by its own token; everything else in
 * iGuard still asks for a session. Same global guards, pipe, filter and parsers as the application (see main.ts,
 * app.module.ts and auth.module.ts).
 */
import 'reflect-metadata';
import { Logger, RequestMethod, ValidationPipe } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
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

const prisma: any = {
  networkProbe: {
    findUnique: jest.fn(async ({ where }: any) => PROBES[where.probeToken] ?? null),
    update: jest.fn(async () => ({})),
    create: jest.fn(async ({ data }: any) => ({ id: 'p1', ...data })),
  },
  discoveredDevice: { upsert: jest.fn(async () => ({})) },
  deviceAgent: { findUnique: jest.fn(async () => null) },
  auditLog: { create: jest.fn(async () => ({})) },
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

describe('POST /iguard/probe-report', () => {
  let app: NestExpressApplication;
  let url: string;
  let address = 0;

  const call = (method: string, path: string, headers: Record<string, string> = {}, body?: unknown) =>
    fetch(`${url}/${path}`, {
      method,
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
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
        { provide: PermissionsService, useValue: { checkPermission: jest.fn() } },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
      ],
    }).compile();
    app = module.createNestApplication<NestExpressApplication>({ logger: false, rawBody: true });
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
    url = `${await app.getUrl()}/api/v1`;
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
    const spies = (['log', 'error', 'warn', 'debug', 'verbose'] as const).map((level) =>
      jest.spyOn(Logger.prototype, level),
    );
    await report({ devices: [device] }, 'probe-working');
    await report({ devices: [{ ipAddress: 'bad' }] }, 'probe-working');
    await report({ devices: [device] }, 'probe-off');
    prisma.discoveredDevice.upsert.mockRejectedValueOnce(new Error('database is gone'));
    await report({ devices: [device] }, 'probe-working');
    await new Promise((r) => setTimeout(r, 20));

    const logged = JSON.stringify(spies.flatMap((s) => s.mock.calls));
    expect(logged).toContain('probe-report'); // the request itself is still logged
    for (const secret of ['probe-working', 'probe-off', '192.168.1.10', 'AA:BB:CC:DD:EE:FF']) {
      expect(logged).not.toContain(secret);
      expect(JSON.stringify(prisma.auditLog.create.mock.calls)).not.toContain(secret);
    }
    spies.forEach((s) => s.mockRestore());
  });

  const others = routes(IGuardController).filter((r) => r.id !== 'submitProbeReport');

  it('finds the other routes it is about to check', () => {
    expect(others.length).toBeGreaterThanOrEqual(11);
  });

  it.each(others)('$id still asks for a session ($method $path)', async ({ method, path }) => {
    expect((await call(method, path)).status).toBe(401);
    expect((await call(method, path, { Authorization: 'Bearer probe-working' })).status).toBe(401);
  });

  it('limits how often one address can report, also with wrong tokens', async () => {
    const answers: number[] = [];
    for (let i = 0; i < 4; i++) answers.push((await report({ devices: [] }, 'nope', '10.9.0.1')).status);
    expect(answers.slice(0, 2)).toEqual([401, 401]);
    expect(answers.slice(2)).toEqual([429, 429]);
  });
});

describe('probe tokens', () => {
  it('are random, not the sequential default of the database', async () => {
    const service = new IGuardService(prisma);
    const a = await service.createProbe('org-1', 'a', '10.0.0.0/24');
    const b = await service.createProbe('org-1', 'b', '10.0.0.0/24');
    expect(a.probeToken).toMatch(/^[0-9a-f]{64}$/);
    expect(b.probeToken).not.toBe(a.probeToken);
  });
});
