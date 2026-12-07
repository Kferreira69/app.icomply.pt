/**
 * HTTP level: the whistleblowing channel and the intake form answer without a session, everything else on those
 * modules still asks for one. Same global guards as the application (see app.module.ts and auth.module.ts).
 */
import 'reflect-metadata';
import { INestApplication, Logger, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { PassportModule, PassportStrategy } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AuditLogInterceptor } from '../../common/interceptors/audit-log.interceptor';
import { AuditInterceptor } from '../../common/interceptors/audit.interceptor';
import { REQUIRE_FEATURE_KEY } from '../../licensing/require-feature.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { IntakePublicController } from '../../intake/intake-public.controller';
import { IntakeController } from '../../intake/intake.controller';
import { IntakeService } from '../../intake/intake.service';
import { PermissionsService } from '../../permissions/permissions.service';
import { WhistleblowController } from '../whistleblow.controller';
import { WhistleblowService } from '../whistleblow.service';
import { WhistleblowChannelService } from '../whistleblow-channel.service';
import { WhistleblowAlertsService } from '../whistleblow-alerts.service';
import { WhistleblowConversationService } from '../whistleblow-conversation.service';
import { StorageService } from '../../common/storage/storage.service';

class TestJwtStrategy extends PassportStrategy(Strategy) {
  constructor() {
    super({ jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(), secretOrKey: 'test-only' });
  }
  validate(payload: any) {
    return payload;
  }
}

const prisma: any = {
  organization: { findFirst: jest.fn(async ({ where }: any) => (where.slug === 'acme' ? { id: 'org-1' } : null)) },
  whistleblowReport: {
    create: jest.fn(async ({ data }: any) => ({ id: 'r1', ...data })),
    findUnique: jest.fn(async ({ where }: any) => (where.secureToken === 'good' ? { referenceCode: 'DEN-2026-ABCDEF', status: 'RECEIVED' } : null)),
  },
  whistleblowTimeline: { create: jest.fn(async () => ({})) },
  whistleblowChannel: { findUnique: jest.fn(async () => null) },
  user: { findMany: jest.fn(async () => []) },
  intakeForm: {
    findUnique: jest.fn(async ({ where }: any) => (where.publicToken === 'good'
      ? { id: 'f1', title: 'Pedido', fields: [], isActive: true, organization: { name: 'Acme', isActive: true } }
      : null)),
  },
  intakeSubmission: { create: jest.fn(async () => ({ id: 's1' })) },
  auditLog: { create: jest.fn(async () => ({})) },
};

const PUBLIC = new Set([
  'WhistleblowController.submit', 'WhistleblowController.checkStatus', 'WhistleblowController.checkStatusByBody',
  'WhistleblowController.reporterConversation', 'WhistleblowController.reporterMessage', 'WhistleblowController.reporterFile',
  'IntakePublicController.getForm', 'IntakePublicController.submit',
]);

/** Every route of a controller, with `:params` filled in. */
function routes(controller: any) {
  const base = Reflect.getMetadata(PATH_METADATA, controller);
  return Object.getOwnPropertyNames(controller.prototype)
    .filter((name) => Reflect.hasMetadata(METHOD_METADATA, controller.prototype[name]))
    .map((name) => {
      const handler = controller.prototype[name];
      const path = [base, Reflect.getMetadata(PATH_METADATA, handler)].join('/').replace(/\/+/g, '/').replace(/\/$/, '');
      return {
        id: `${controller.name}.${name}`,
        method: RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler)],
        path: path.replace(/:\w+/g, 'x'),
      };
    });
}

describe('routes open to visitors without account', () => {
  let app: INestApplication;
  let url: string;

  const call = (method: string, path: string, body?: unknown) =>
    fetch(`${url}/${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  const report = { category: 'FRAUD', subject: 'Assunto', description: 'Descrição' };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        PassportModule.register({ defaultStrategy: 'jwt' }),
        ThrottlerModule.forRoot([{ name: 'short', ttl: 1000, limit: 10 }]),
      ],
      controllers: [WhistleblowController, IntakeController, IntakePublicController],
      providers: [
        WhistleblowService,
        WhistleblowChannelService,
        { provide: WhistleblowAlertsService, useValue: { send: jest.fn(async () => undefined), failed: jest.fn() } },
        WhistleblowConversationService,
        { provide: StorageService, useValue: {} },
        IntakeService,
        TestJwtStrategy,
        { provide: PrismaService, useValue: prisma },
        { provide: PermissionsService, useValue: { checkPermission: jest.fn() } },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false });
    app.setGlobalPrefix('api/v1');
    app.useGlobalInterceptors(new AuditLogInterceptor());
    await app.listen(0, '127.0.0.1');
    url = `${await app.getUrl()}/api/v1`;
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => jest.clearAllMocks());

  it('answers the reporter and the form without a session', async () => {
    const sent = await call('POST', 'whistleblow/submit/acme', report);
    expect(sent.status).toBe(201);
    expect((await sent.json()).secureToken).toMatch(/^[0-9a-f]{64}$/);

    const status = await call('GET', 'whistleblow/status/good');
    expect(status.status).toBe(200);
    expect(status.headers.get('cache-control')).toBe('no-store');
    expect((await call('GET', 'whistleblow/status/unknown')).status).toBe(404);

    const checked = await call('POST', 'whistleblow/status/check', { token: 'good' });
    expect(checked.status).toBe(200);
    expect(checked.headers.get('cache-control')).toBe('no-store');
    expect(await checked.json()).toEqual(await (await call('GET', 'whistleblow/status/good')).json());
    expect((await call('POST', 'whistleblow/status/check', { token: 'unknown' })).status).toBe(404);

    // only a text value is looked up
    prisma.whistleblowReport.findUnique.mockClear();
    for (const token of [undefined, '', 1, ['good'], { not: '' }]) {
      expect((await call('POST', 'whistleblow/status/check', { token })).status).toBe(404);
    }
    expect(prisma.whistleblowReport.findUnique).not.toHaveBeenCalled();

    const form = await call('GET', 'public/intake/good');
    expect(form.status).toBe(200);
    expect(await form.json()).not.toHaveProperty('id');
    expect((await call('GET', 'public/intake/unknown')).status).toBe(404);

    const answered = await call('POST', 'public/intake/good/submit', { answers: {} });
    expect(answered.status).toBe(201);
    expect(await answered.json()).toEqual({ id: 's1' });
  });

  it('does not say 201 for an organisation that does not exist', async () => {
    const res = await call('POST', 'whistleblow/submit/nope', report);
    expect(res.status).toBe(404);
    expect(prisma.whistleblowReport.create).not.toHaveBeenCalled();
  });

  it('keeps no audit entry nor request log of the reporter', async () => {
    const log = jest.spyOn(Logger.prototype, 'log');
    const error = jest.spyOn(Logger.prototype, 'error');
    await call('POST', 'whistleblow/submit/acme', report);
    await call('POST', 'Whistleblow/Submit/acme', report); // Express routes ignore case
    await call('GET', 'whistleblow/status/good');
    await call('GET', 'whistleblow/status/unknown');
    await call('POST', 'whistleblow/status/check', { token: 'good' });
    await call('POST', 'Whistleblow/Status/Check', { token: 'unknown' });
    await new Promise((r) => setTimeout(r, 20));
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
    expect(JSON.stringify([...log.mock.calls, ...error.mock.calls]).toLowerCase()).not.toContain('whistleblow');

    // the intake form is audited as before, but what was answered is not written to the log
    await call('POST', 'public/intake/good/submit', { answers: { q: 'segredo' } });
    await new Promise((r) => setTimeout(r, 20));
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(log.mock.calls)).not.toContain('segredo');
    log.mockRestore();
    error.mockRestore();
  });

  const management = [WhistleblowController, IntakeController, IntakePublicController]
    .flatMap(routes)
    .filter((r) => !PUBLIC.has(r.id));

  it('finds the management routes it is about to check', () => {
    expect(management.length).toBeGreaterThanOrEqual(22);
    expect(management.map((r) => r.id)).toEqual(expect.arrayContaining(['WhistleblowController.listReports', 'IntakeController.getSubmissions']));
  });

  it.each(management)('$id still asks for a session ($method $path)', async ({ method, path }) => {
    expect((await call(method, path)).status).toBe(401);
  });

  // A received report has legal deadlines: reading and handling it must not depend on the plan.
  it('keeps every route on reports open to whoever has received one', () => {
    const onReports = routes(WhistleblowController).filter((r) => /whistleblow\/(dashboard|reports|channel|menac)/.test(r.path));
    expect(onReports.length).toBeGreaterThanOrEqual(11);
    for (const { id } of onReports) {
      const handler = (WhistleblowController.prototype as any)[id.split('.')[1]];
      expect([id, Reflect.getMetadata(REQUIRE_FEATURE_KEY, handler)]).toEqual([id, ['whistleblow_reports']]);
    }
  });

  // Last: it uses up the allowance of this address on the submission route.
  it('limits how many reports one address can send', async () => {
    const answers: number[] = [];
    for (let i = 0; i < 11; i++) answers.push((await call('POST', 'whistleblow/submit/nope', report)).status);
    expect(answers).toContain(429);
    expect(answers.filter((s) => s !== 429).length).toBeLessThanOrEqual(10);
  });
});
