import { ExcelImportService } from '../excel-import.service';

// Each template is downloaded and sent back as it is, with the real exceljs.
const TYPES: Array<[string, number]> = [
  ['TASKS', 1],
  ['RISKS', 1],
  ['ROPA', 2],
  ['ASSET_INVENTORY', 3],
  ['TREATMENT_PLAN', 2],
  ['ACTION_PLAN', 2],
  ['POLICIES', 3],
  ['GAP_ANALYSIS_ISO27001', 9],
];

function make() {
  const create = () => jest.fn().mockResolvedValue({ id: 'x' });
  const prisma: any = {
    excelImport: { update: jest.fn().mockResolvedValue({}) },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u1' }) },
    task: { create: create() },
    risk: { create: create(), update: create(), findFirst: jest.fn().mockResolvedValue(null) },
    dataProcessingActivity: { create: create() },
    capa: { create: create() },
    policy: { create: create() },
    soaControl: { upsert: create() },
  };
  return { prisma, service: new ExcelImportService(prisma, {} as any, {} as any) };
}

describe('Excel import templates', () => {
  it.each(TYPES)('%s: the template downloads and its example rows import', async (type, rows) => {
    const { prisma, service } = make();
    const file = await service.downloadTemplate(type);
    expect(file.subarray(0, 2).toString()).toBe('PK'); // an .xlsx is a zip

    await (service as any).processImport('imp-1', file, type, {}, 'org-1', 'p1', 'u1');

    const last = prisma.excelImport.update.mock.calls.at(-1)[0].data;
    expect(last.errors).toBeNull();
    expect(last).toMatchObject({ status: 'COMPLETED', rowsTotal: rows, rowsProcessed: rows, rowsError: 0 });
  });
});
