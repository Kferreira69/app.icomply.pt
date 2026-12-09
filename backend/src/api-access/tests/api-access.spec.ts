import { BadRequestException, ForbiddenException, HttpException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ApiKeysService } from '../api-keys.service';
import { ApiKeyGuard } from '../api-key.guard';
import { FIELDS, IntegrationService, only } from '../integration.service';
import { MAX_ACTIVE_KEYS, hashKey } from '../api-access.rules';

const ORG = 'org-1';

function make({ addon = true, key = null as any } = {}) {
  const counters = new Map<string, number>();
  const prisma: any = {
    apiKey: {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'k1', name: data.name, prefix: data.prefix })),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(key),
      findUnique: jest.fn().mockResolvedValue(key),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'k1', ...data })),
    },
    apiKeyRequest: { create: jest.fn().mockResolvedValue({}), findMany: jest.fn().mockResolvedValue([]) },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u1' }) },
  };
  const licensing: any = { hasActiveAddon: jest.fn().mockResolvedValue(addon) };
  const redis: any = {
    incr: jest.fn().mockImplementation(async (k: string) => { counters.set(k, (counters.get(k) ?? 0) + 1); return counters.get(k); }),
    pexpire: jest.fn().mockResolvedValue(1),
  };
  return { service: new ApiKeysService(prisma, licensing, redis), prisma, licensing, redis };
}

describe('API keys', () => {
  const ok = { name: 'ERP', scopes: ['risks:read'] };

  it('can only be created with the add-on', async () => {
    const { service, prisma } = make({ addon: false });
    await expect(service.create(ORG, 'u1', ok)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.apiKey.create).not.toHaveBeenCalled();
  });

  it('returns the key once and stores only its digest', async () => {
    const { service, prisma } = make();
    const created = await service.create(ORG, 'u1', { ...ok, organizationId: 'org-2', requestCount: 5 });
    const { data, select } = prisma.apiKey.create.mock.calls[0][0];
    expect(created.key).toMatch(/^icp_[A-Za-z0-9_-]{43}$/);
    expect(data).toMatchObject({ organizationId: ORG, createdById: 'u1', ratePerMinute: 60, keyHash: hashKey(created.key), prefix: created.key.slice(0, 12) });
    expect(Object.values(data)).not.toContain(created.key);
    expect(data).not.toHaveProperty('requestCount');
    expect(select).not.toHaveProperty('keyHash');
    await service.list(ORG);
    expect(prisma.apiKey.findMany.mock.calls[0][0].select).not.toHaveProperty('keyHash');
  });

  it('validates name, permissions, expiry, rate and the number of active keys', async () => {
    const { service, prisma } = make();
    for (const bad of [{ scopes: ['risks:read'] }, { name: 'x', scopes: [] }, { name: 'x', scopes: ['users:write'] },
      { ...ok, expiresAt: '2000-01-01' }, { ...ok, ratePerMinute: 0 }, { ...ok, ratePerMinute: 100000 }]) {
      await expect(service.create(ORG, 'u1', bad)).rejects.toBeInstanceOf(BadRequestException);
    }
    prisma.apiKey.count.mockResolvedValue(MAX_ACTIVE_KEYS);
    await expect(service.create(ORG, 'u1', ok)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.apiKey.create).not.toHaveBeenCalled();
  });

  it('can be revoked even without the add-on, inside the organisation only', async () => {
    const { service, prisma } = make({ addon: false, key: { id: 'k1', revokedAt: null } });
    await service.revoke(ORG, 'k1', 'u2');
    expect(prisma.apiKey.findFirst.mock.calls[0][0].where).toEqual({ id: 'k1', organizationId: ORG });
    expect(prisma.apiKey.update.mock.calls[0][0].data).toMatchObject({ revokedById: 'u2' });
    const other = make();
    await expect(other.service.revoke(ORG, 'k9', 'u2')).rejects.toBeInstanceOf(NotFoundException);
    await expect(other.service.requests(ORG, 'k9')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('refuses unknown, revoked and expired keys', async () => {
    const live = { id: 'k1', revokedAt: null, expiresAt: null };
    await expect(make({ key: live }).service.identify('icp_abc')).resolves.toBe(live);
    for (const key of [null, { ...live, revokedAt: new Date() }, { ...live, expiresAt: new Date(Date.now() - 1000) }]) {
      await expect(make({ key }).service.identify('icp_abc')).rejects.toBeInstanceOf(UnauthorizedException);
    }
    for (const raw of [undefined, '', 'abc', 'icp_' + 'a'.repeat(200)]) {
      await expect(make({ key: live }).service.identify(raw)).rejects.toBeInstanceOf(UnauthorizedException);
    }
  });

  it('limits requests per minute and stops when the add-on ends', async () => {
    const key = { id: 'k1', organizationId: ORG, ratePerMinute: 2 };
    const { service, redis } = make();
    await service.assertUsable(key);
    await service.assertUsable(key);
    await expect(service.assertUsable(key)).rejects.toMatchObject({ status: 429 });
    await expect(service.assertUsable(key)).rejects.toBeInstanceOf(HttpException);
    expect(redis.pexpire).toHaveBeenCalledTimes(1);
    await expect(make({ addon: false }).service.assertUsable(key)).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('ApiKeyGuard', () => {
  const key = { id: 'k1', organizationId: ORG, createdById: 'u1', scopes: ['risks:read'], ratePerMinute: 60 };

  function run(headers: Record<string, string>, scope?: string, found: any = key) {
    const keys: any = {
      identify: jest.fn().mockImplementation(async (raw?: string) => { if (!raw) throw new UnauthorizedException(); return found; }),
      assertUsable: jest.fn().mockResolvedValue(undefined),
      assertAuthor: jest.fn().mockResolvedValue(undefined),
      record: jest.fn().mockResolvedValue(undefined),
    };
    const request: any = { headers, method: 'GET', originalUrl: '/api/v1/integration/risks?limit=5' };
    let finish = () => {};
    const response = { statusCode: 200, on: (_: string, cb: () => void) => { finish = cb; } };
    const guard = new ApiKeyGuard(keys, { getAllAndOverride: () => scope } as any);
    const context: any = {
      switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
      getHandler: () => null, getClass: () => null,
    };
    return { result: guard.canActivate(context), keys, request, finish: () => finish() };
  }

  it('accepts the key in either header and acts only for its organisation', async () => {
    for (const headers of [{ 'x-api-key': 'icp_1' }, { authorization: 'Bearer icp_1' }] as Record<string, string>[]) {
      const call = run(headers, 'risks:read');
      await expect(call.result).resolves.toBe(true);
      expect(call.keys.identify).toHaveBeenCalledWith('icp_1');
      expect(call.request.user).toEqual({ organizationId: ORG });
      call.finish();
      expect(call.keys.record).toHaveBeenCalledWith('k1', 'GET', '/api/v1/integration/risks', 200);
    }
  });

  it('does not take a user session token for a key', async () => {
    const call = run({ authorization: 'Bearer eyJhbGciOi' });
    await expect(call.result).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('needs the permission of the route, and a living author to write', async () => {
    const denied = run({ 'x-api-key': 'icp_1' }, 'tasks:write');
    await expect(denied.result).rejects.toBeInstanceOf(ForbiddenException);
    expect(denied.request.user).toBeUndefined();
    const writer = run({ 'x-api-key': 'icp_1' }, 'risks:write', { ...key, scopes: ['risks:write'] });
    await writer.result;
    expect(writer.keys.assertAuthor).toHaveBeenCalled();
    const reader = run({ 'x-api-key': 'icp_1' }, 'risks:read');
    await reader.result;
    expect(reader.keys.assertAuthor).not.toHaveBeenCalled();
  });
});

describe('what the integration API shows', () => {
  it('keeps only the listed fields', () => {
    const out = only({ id: 'r1', title: 't', owner: { email: 'a@b.pt' }, organizationId: ORG }, FIELDS.risk);
    expect(Object.keys(out)).toEqual(Object.keys(FIELDS.risk));
    expect(out).not.toHaveProperty('owner');
    expect(out).not.toHaveProperty('organizationId');
  });

  it('never selects people or file addresses', () => {
    const names = Object.values(FIELDS).flatMap((f) => Object.keys(f));
    for (const forbidden of ['ownerId', 'assigneeId', 'reporterId', 'uploadedById', 'fileUrl', 'organizationId']) expect(names).not.toContain(forbidden);
  });

  it('stays inside the organisation of the key and caps the page', async () => {
    const delegate = () => ({ findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) });
    const prisma: any = { risk: delegate(), task: delegate(), evidence: delegate(), project: delegate(), itsmIncident: delegate() };
    const service = new IntegrationService(prisma);
    await service.risks(ORG, { limit: '100000', offset: '-3' });
    await service.tasks(ORG, {});
    await service.evidences(ORG, { updatedSince: '2026-01-01' });
    expect(prisma.risk.findMany.mock.calls[0][0]).toMatchObject({ where: { organizationId: ORG }, take: 200, skip: 0 });
    expect(prisma.task.findMany.mock.calls[0][0]).toMatchObject({ where: { project: { organizationId: ORG } }, take: 50 });
    expect(prisma.evidence.findMany.mock.calls[0][0].where).toEqual({ uploadedBy: { organizationId: ORG }, updatedAt: { gte: new Date('2026-01-01') } });
  });
});

describe('writing through a key', () => {
  it('needs the author to be an active administrator of the same organisation', async () => {
    const { service, prisma } = make();
    await service.assertAuthor({ organizationId: ORG, createdById: 'u1' });
    expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({ id: 'u1', organizationId: ORG, status: 'ACTIVE', role: { in: ['ADMIN', 'SUPER_ADMIN'] } });
    prisma.user.findFirst.mockResolvedValue(null); // suspended, removed or demoted
    await expect(service.assertAuthor({ organizationId: ORG, createdById: 'u1' })).rejects.toBeInstanceOf(ForbiddenException);
  });
});
