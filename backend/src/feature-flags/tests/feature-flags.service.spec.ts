import { BadRequestException, NotFoundException } from '@nestjs/common';
import { readFileSync } from 'fs';
import { join } from 'path';
import * as ts from 'typescript';
import { DEFAULT_FLAGS, FeatureFlagsService } from '../feature-flags.service';

function make() {
  const prisma: any = {
    planFeatureFlag: {
      // every key exists unless the test says otherwise
      findUnique: jest.fn().mockImplementation(async ({ where }: any) => (where.key === 'missing' ? null : { key: where.key })),
      findMany: jest.fn().mockImplementation(async ({ where }: any) => where.key.in.filter((k: string) => k !== 'missing').map((key: string) => ({ key }))),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ key: 'k', ...data })),
    },
    $transaction: jest.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
  };
  return { service: new FeatureFlagsService(prisma), prisma };
}

/** The frontend has no test runner: its menu filter is compiled and run here. */
function menuFilter() {
  const source = readFileSync(join(__dirname, '../../../../frontend/src/lib/nav-flags.ts'), 'utf8');
  const exports: any = {};
  new Function('exports', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(exports);
  return exports.splitDisabled;
}

describe('a switched-off feature', () => {
  it('is answered as DISABLED, not left out as if it needed no plan', async () => {
    const findMany = jest.fn(async () => [
      { key: 'ai_assistant', requiredPlan: 'ENTERPRISE', isActive: false },
      { key: 'audits', requiredPlan: 'STARTER', isActive: true },
    ]);
    const service = new FeatureFlagsService({ planFeatureFlag: { findMany } } as any);
    await expect(service.getPublic()).resolves.toEqual({ ai_assistant: 'DISABLED', audits: 'STARTER' });
  });

  it('leaves the menu, with the groups it empties; other items stay', () => {
    const { sections, disabledHrefs } = menuFilter()([
      { key: 'tools', items: [{ href: '/ai-assistant', flagKey: 'ai_assistant' }, { href: '/excel-import' }, { href: '/x', flagKey: 'unknown' }] },
      { key: 'domains', domains: [{ key: 'a', items: [{ href: '/aml', flagKey: 'aml' }] }, { key: 'b', items: [{ href: '/esg', flagKey: 'esg' }] }] },
      { key: 'only-off', items: [{ href: '/identity-verification', flagKey: 'aml' }] },
    ], { ai_assistant: 'DISABLED', aml: 'DISABLED', esg: 'FREE' });

    expect(sections.map((s: any) => s.key)).toEqual(['tools', 'domains']);
    expect(sections[0].items.map((i: any) => i.href)).toEqual(['/excel-import', '/x']);
    expect(sections[1].domains.map((d: any) => d.key)).toEqual(['b']);
    expect(disabledHrefs).toEqual(['/ai-assistant', '/aml', '/identity-verification']);
  });
});

describe('FeatureFlagsService', () => {
  describe('updateFlag', () => {
    it('only writes editable columns (key/category/sortOrder/id in the body are ignored)', async () => {
      const { service, prisma } = make();
      await service.updateFlag('audits', {
        requiredPlan: 'PROFESSIONAL', isActive: true, label: ' Auditorias ',
        key: 'other', category: 'X', sortOrder: 99, id: 'z',
      } as any);
      const call = prisma.planFeatureFlag.update.mock.calls[0][0];
      expect(call.where).toEqual({ key: 'audits' });
      expect(call.data).toEqual({ requiredPlan: 'PROFESSIONAL', isActive: true, label: 'Auditorias' });
    });

    it('rejects an unknown plan, a non-boolean isActive and an empty label', async () => {
      const { service } = make();
      await expect(service.updateFlag('a', { requiredPlan: 'GOLD' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateFlag('a', { isActive: 'yes' as any })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateFlag('a', { label: '  ' })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('unknown keys', () => {
    it('answer 404 (not a 500) and change nothing', async () => {
      const { service, prisma } = make();
      await expect(service.updateFlag('missing', { isActive: false })).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.bulkUpdate([{ key: 'a', requiredPlan: 'FREE' }, { key: 'missing', requiredPlan: 'FREE' }])).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.planFeatureFlag.update).not.toHaveBeenCalled();
    });
  });

  describe('bulkUpdate', () => {
    it('validates every item before writing anything', async () => {
      const { service, prisma } = make();
      await expect(
        service.bulkUpdate([{ key: 'a', requiredPlan: 'FREE' }, { key: 'b', requiredPlan: 'NOPE' }]),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.planFeatureFlag.update).not.toHaveBeenCalled();
    });

    it('applies only requiredPlan and returns the count', async () => {
      const { service, prisma } = make();
      const r = await service.bulkUpdate([{ key: 'a', requiredPlan: 'STARTER', isActive: false } as any]);
      expect(r).toEqual({ updated: 1 });
      expect(prisma.planFeatureFlag.update.mock.calls[0][0].data).toEqual({ requiredPlan: 'STARTER' });
    });

    it('rejects empty, malformed and oversized requests', async () => {
      const { service } = make();
      await expect(service.bulkUpdate([])).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.bulkUpdate('x' as any)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.bulkUpdate([{ requiredPlan: 'FREE' } as any])).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.bulkUpdate(Array.from({ length: 201 }, (_, i) => ({ key: `k${i}`, requiredPlan: 'FREE' }))),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});

describe('plans that now sell what was free', () => {
  const T0 = new Date('2026-01-01T10:00:00Z');
  /** A database with every flag at its default, except the ones given. */
  function start(opts: { flags?: Record<string, any>; withData?: Record<string, string[]>; orgs?: any[] } = {}) {
    const existing: Record<string, any> = {};
    for (const f of DEFAULT_FLAGS) existing[f.key] = { ...f, createdAt: T0, updatedAt: T0 };
    // before this change: two were free, the reporting channel and the Trust Center had no flag at all
    for (const k of ['policies', 'gdpr_basic']) existing[k].requiredPlan = 'FREE';
    delete existing.whistleblow;
    delete existing.trust_center;
    Object.assign(existing, opts.flags);
    const rows = (key: string) => (opts.withData?.[key] ?? []).map(organizationId => ({ organizationId }));
    const grants: any[] = [];
    const prisma: any = {
      planFeatureFlag: {
        findUnique: jest.fn(async ({ where }: any) => existing[where.key] ?? null),
        create: jest.fn(async ({ data }: any) => { existing[data.key] = { ...data, createdAt: T0, updatedAt: T0 }; }),
        update: jest.fn(async ({ where, data }: any) => { Object.assign(existing[where.key], data); }),
      },
      policy: { findMany: jest.fn(async () => rows('policy')) },
      dataProcessingActivity: { findMany: jest.fn(async () => rows('ropa')) },
      dpia: { findMany: jest.fn(async () => []) },
      breachNotification: { findMany: jest.fn(async () => []) },
      dataSubjectRequest: { findMany: jest.fn(async () => []) },
      whistleblowReport: { findMany: jest.fn(async () => rows('whistle')) },
      trustCenterSettings: { findMany: jest.fn(async () => rows('trust')) },
      organization: { findMany: jest.fn(async ({ where }: any) => (opts.orgs ?? []).filter(o => where.id.in.includes(o.id))) },
      featureFlag: {
        upsert: jest.fn(async (a: any) => { grants.push(a.create); }),
        findFirst: jest.fn(async ({ where }: any) => grants.find(g => g.organizationId === where.organizationId && g.key === where.key) ?? null),
        create: jest.fn(async ({ data }: any) => { grants.push(data); }),
      },
    };
    return { service: new FeatureFlagsService(prisma), prisma, existing, grants };
  }
  const org = (id: string, plan: string, license: any = { id: `l-${id}`, modules: [] }) => ({ id, plan, license });

  it('moves the three flags and creates the Trust Center one, with the plan the commercial rule asks', async () => {
    const { service, existing } = start();
    await service.onModuleInit();
    expect([existing.policies.requiredPlan, existing.gdpr_basic.requiredPlan, existing.whistleblow.requiredPlan, existing.trust_center.requiredPlan])
      .toEqual(['PROFESSIONAL', 'PROFESSIONAL', 'ENTERPRISE', 'ENTERPRISE']);
  });

  it('keeps what the organisations that already use it have, only below the new plan', async () => {
    const { service, grants, prisma } = start({
      withData: { policy: ['free', 'pro'], whistle: ['starter'], trust: ['free'] },
      orgs: [org('free', 'FREE'), org('pro', 'PROFESSIONAL'), org('starter', 'STARTER'), org('nolicence', 'FREE', null)],
    });
    await service.onModuleInit();
    expect(grants.map(g => `${g.organizationId}:${g.key}`).sort()).toEqual(['free:policies', 'starter:whistleblow']);
    expect(grants.every(g => g.licenseId === `l-${g.organizationId}`)).toBe(true);
    expect(prisma.trustCenterSettings.findMany).not.toHaveBeenCalled(); // sold on its own: having used it keeps nothing
    expect(grants.every(g => g.enabled)).toBe(true);
  });

  it('keeps it on the organisation itself when there is no licence record, only once', async () => {
    const { service, grants } = start({ withData: { whistle: ['nolicence'] }, orgs: [org('nolicence', 'PROFESSIONAL', null)] });
    await service.onModuleInit();
    expect(grants).toEqual([expect.objectContaining({ organizationId: 'nolicence', key: 'whistleblow', licenseId: null, enabled: true })]);
  });

  it('leaves a flag edited in the backoffice as it is, and does not repeat on the next start', async () => {
    const edited = start({
      flags: { policies: { key: 'policies', requiredPlan: 'FREE', createdAt: T0, updatedAt: new Date(T0.getTime() + 60_000) } },
      withData: { policy: ['free'] }, orgs: [org('free', 'FREE')],
    });
    await edited.service.onModuleInit();
    expect(edited.existing.policies.requiredPlan).toBe('FREE');
    expect(edited.grants).toEqual([]);

    const again = start({ withData: { whistle: ['free'] }, orgs: [org('free', 'FREE')] });
    await again.service.onModuleInit();
    const first = again.grants.length;
    await again.service.onModuleInit();
    expect(again.grants.length).toBe(first); // the flag is no longer at its old plan: nothing is given again
  });
});
