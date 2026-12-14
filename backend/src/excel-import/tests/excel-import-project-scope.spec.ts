import { NotFoundException } from '@nestjs/common';
import { ExcelImportService } from '../excel-import.service';

const setup = () => {
  const prisma = {
    project: { findFirst: jest.fn().mockResolvedValue(null) },
    excelImport: { create: jest.fn().mockResolvedValue({ id: 'imp-1' }), update: jest.fn().mockResolvedValue({}) },
  };
  const storage = { uploadFile: jest.fn().mockResolvedValue({ key: 'k' }) };
  return { prisma, storage, service: new ExcelImportService(prisma as any, storage as any, { assert: jest.fn() } as any) };
};

const file = { buffer: Buffer.from(''), originalname: 'a.xlsx', mimetype: 'x', size: 0 } as any;

describe('An import only goes into a project of the organisation', () => {
  it('refuses another organisation project before storing the file', async () => {
    const { prisma, storage, service } = setup();
    await expect(service.importFile(file, 'TASKS', {}, 'org-1', 'p-other', 'u1')).rejects.toThrow(NotFoundException);
    expect(prisma.project.findFirst).toHaveBeenCalledWith({ where: { id: 'p-other', organizationId: 'org-1' }, select: { id: true } });
    expect(storage.uploadFile).not.toHaveBeenCalled();
    expect(prisma.excelImport.create).not.toHaveBeenCalled();
  });

  it('refuses a project id that is not a string', async () => {
    const { prisma, service } = setup();
    await expect(service.importFile(file, 'TASKS', {}, 'org-1', { not: 'x' } as any, 'u1')).rejects.toThrow(NotFoundException);
    expect(prisma.project.findFirst).not.toHaveBeenCalled();
  });
});
