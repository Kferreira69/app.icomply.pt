import { ForbiddenException } from '@nestjs/common';
import { ExcelImportService, IMPORT_FEATURE, IMPORT_TYPES } from '../excel-import.service';
import { EntitlementsService } from '../../licensing/entitlements.service';

const FLAGS = [
  { key: 'tasks', requiredPlan: 'FREE', isActive: true },
  { key: 'risks_basic', requiredPlan: 'FREE', isActive: true },
  { key: 'capa', requiredPlan: 'STARTER', isActive: true },
  { key: 'audits', requiredPlan: 'STARTER', isActive: true },
  { key: 'policies', requiredPlan: 'PROFESSIONAL', isActive: true },
  { key: 'gdpr_basic', requiredPlan: 'PROFESSIONAL', isActive: true },
  { key: 'unified_controls', requiredPlan: 'PROFESSIONAL', isActive: true },
];

function setup(plan: string, mode = 'all', license: any = null) {
  const prisma: any = {
    planFeatureFlag: { findMany: jest.fn().mockResolvedValue(FLAGS) },
    featureFlag: { findMany: jest.fn().mockResolvedValue([]) },
    whistleblowReport: { findFirst: jest.fn().mockResolvedValue(null) },
    dataSubjectRequest: { findFirst: jest.fn().mockResolvedValue(null) },
    organization: { findUnique: jest.fn().mockResolvedValue({ name: 'Cliente', plan, isDemoMode: false, license }) },
    excelImport: { create: jest.fn().mockResolvedValue({ id: 'imp-1' }), update: jest.fn().mockResolvedValue({}) },
  };
  const storage = { uploadFile: jest.fn().mockResolvedValue({ key: 'k' }) };
  const entitlements = new EntitlementsService(prisma, { get: () => mode } as any);
  jest.spyOn((entitlements as any).logger, 'warn').mockImplementation(() => undefined);
  const service = new ExcelImportService(prisma, storage as any, entitlements);
  jest.spyOn(service as any, 'processImport').mockResolvedValue(undefined);
  return { prisma, storage, service };
}
const file = { buffer: Buffer.from(''), originalname: 'a.xlsx', mimetype: 'x', size: 0 } as any;

describe('Excel import and the plan', () => {
  it('says which feature every import type needs', () => {
    expect(Object.keys(IMPORT_FEATURE).sort()).toEqual([...IMPORT_TYPES].sort());
  });

  it.each(['POLICIES', 'ROPA', 'ACTION_PLAN', 'GAP_ANALYSIS_ISO27001'])(
    'refuses %s on a plan without it, before anything is stored', async (type) => {
      const { storage, prisma, service } = setup('FREE');
      await expect(service.importFile(file, type, {}, 'org-1')).rejects.toThrow(ForbiddenException);
      expect(storage.uploadFile).not.toHaveBeenCalled();
      expect(prisma.excelImport.create).not.toHaveBeenCalled();
    });

  it.each(['TASKS', 'RISKS', 'ASSET_INVENTORY', 'TREATMENT_PLAN'])('keeps %s open to the free plan', async (type) => {
    const { service } = setup('FREE');
    await expect(service.importFile(file, type, {}, 'org-1')).resolves.toMatchObject({ id: 'imp-1' });
  });

  it('imports what the plan or a licence module includes', async () => {
    await expect(setup('PROFESSIONAL').service.importFile(file, 'POLICIES', {}, 'org-1')).resolves.toMatchObject({ id: 'imp-1' });
    const bought = setup('FREE', 'all', { modules: [{ module: 'gdpr' }], addons: [], featureFlags: [] });
    await expect(bought.service.importFile(file, 'ROPA', {}, 'org-1')).resolves.toMatchObject({ id: 'imp-1' });
  });

  it('only records while the rule is not applied', async () => {
    const { service } = setup('FREE', 'log');
    await expect(service.importFile(file, 'POLICIES', {}, 'org-1')).resolves.toMatchObject({ id: 'imp-1' });
  });
});
