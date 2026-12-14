import { BadRequestException } from '@nestjs/common';
import { ExcelImportService } from '../excel-import.service';
import { ExcelImportController, parseMapping } from '../excel-import.controller';

const setup = () => {
  const prisma = {
    project: { findFirst: jest.fn() },
    excelImport: { create: jest.fn().mockResolvedValue({ id: 'imp-1' }), update: jest.fn().mockResolvedValue({}) },
  };
  const storage = { uploadFile: jest.fn().mockResolvedValue({ key: 'k' }) };
  return { prisma, storage, service: new ExcelImportService(prisma as any, storage as any, { assert: jest.fn() } as any) };
};
const file = (originalname: string) => ({ buffer: Buffer.from(''), originalname, mimetype: 'x', size: 0 }) as any;

describe('parseMapping', () => {
  it('reads a JSON object and takes a missing mapping as empty', () => {
    expect(parseMapping('{"Title":"A"}')).toEqual({ Title: 'A' });
    expect(parseMapping(undefined)).toEqual({});
    expect(parseMapping('')).toEqual({});
  });

  it.each(['{not json', '[1,2]', '"text"', 'null', '7'])('answers 400, not 500, for %s', (raw) => {
    expect(() => parseMapping(raw)).toThrow(BadRequestException);
  });
});

describe('ExcelImportService.importFile: what is imported', () => {
  it('refuses an import type it cannot read, before storing the file', async () => {
    const { prisma, storage, service } = setup();
    await expect(service.importFile(file('a.xlsx'), 'ALGO', {}, 'org-1')).rejects.toThrow(BadRequestException);
    await expect(service.importFile(file('a.xlsx'), undefined as any, {}, 'org-1')).rejects.toThrow(BadRequestException);
    expect(storage.uploadFile).not.toHaveBeenCalled();
    expect(prisma.excelImport.create).not.toHaveBeenCalled();
  });

  it('refuses a file that is not a workbook', async () => {
    const { storage, service } = setup();
    await expect(service.importFile(file('a.exe'), 'TASKS', {}, 'org-1')).rejects.toThrow(BadRequestException);
    expect(storage.uploadFile).not.toHaveBeenCalled();
  });
});

describe('GET /excel-import/template', () => {
  it('writes only a plain name in the file name of the download', async () => {
    const service = { downloadTemplate: jest.fn().mockResolvedValue(Buffer.from('x')) };
    const res = { set: jest.fn(), send: jest.fn() };
    await new ExcelImportController(service as any).downloadTemplate('x"\r\nSet-Cookie: a=b', res as any);
    expect(res.set.mock.calls[0][0]['Content-Disposition']).toBe('attachment; filename="icomply_TASKS_template.xlsx"');
  });
});

describe('Import history and status', () => {
  const row = { id: 'imp-1', organizationId: 'org-1', s3Key: 'imports/org-1/x.xlsx', status: 'COMPLETED' };

  it('never shows the storage key of the uploaded file', async () => {
    const prisma = { excelImport: { findFirst: jest.fn().mockResolvedValue(row), findMany: jest.fn().mockResolvedValue([row]) } };
    const service = new ExcelImportService(prisma as any, {} as any, {} as any);
    expect(await service.getStatus('imp-1', 'org-1')).not.toHaveProperty('s3Key');
    expect((await service.getHistory('org-1'))[0]).not.toHaveProperty('s3Key');
  });

  it('answers 404 for an import that is not found, instead of an empty 200', async () => {
    const prisma = { excelImport: { findFirst: jest.fn().mockResolvedValue(null) } };
    await expect(new ExcelImportService(prisma as any, {} as any, {} as any).getStatus('x', 'org-1')).rejects.toThrow('não encontrada');
  });
});
