import { BadRequestException, NotFoundException } from '@nestjs/common';
import { readFileSync } from 'fs';
import { join } from 'path';
import * as ts from 'typescript';
import { FeatureFlagsService } from '../feature-flags.service';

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
