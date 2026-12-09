import { BadRequestException } from '@nestjs/common';
import { QualityDocumentsService } from '../quality-documents.service';

const ORG = 'org-1';
const writer = { quality: 2, environment: 2, workforce: 2, soa: 2, bcp: 2, antiBribery: 2, iso27701: 2, aiGovernance: 2, policies: 2 };

function make(doc: any, over: { count?: number; deleteFails?: boolean } = {}) {
  const order: string[] = [];
  const prisma: any = {
    qualityDocument: {
      findFirst: jest.fn().mockResolvedValue(doc),
      updateMany: jest.fn().mockResolvedValue({ count: over.count ?? 1 }),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'd1', ...data })),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'd1', ...data })),
      delete: jest.fn().mockImplementation(async () => {
        order.push('db');
        if (over.deleteFails) throw new Error('fk');
        return {};
      }),
    },
  };
  const storage: any = {
    uploadFile: jest.fn().mockResolvedValue({ key: 'k', size: 10 }),
    deleteFile: jest.fn().mockImplementation(async () => { order.push('file'); }),
  };
  const permissions: any = { getUserPermissions: jest.fn().mockResolvedValue(writer) };
  return { service: new QualityDocumentsService(prisma, storage, permissions), prisma, storage, order };
}

const doc = (extra: any = {}) => ({
  id: 'd1', organizationId: ORG, standard: 'ISO_9001', status: 'DRAFT', currentVersion: '1.0',
  versions: [{ id: 'v1', version: '1.0', uploadedById: 'author', s3Key: 'k1', fileName: 'a.docx', mimeType: 'x' }], ...extra,
});
const file = { originalname: 'Relatório Ação.docx', mimetype: 'application/octet-stream', size: 10, buffer: Buffer.from('x') } as any;
const base = { standard: 'ISO_9001', clause: '7.5', title: 'Procedimento' };

describe('QualityDocumentsService — robustness', () => {
  it('a state change is written conditionally on the state it was validated against', async () => {
    const { service, prisma } = make(doc());
    await service.submit('d1', ORG, 'u');
    expect(prisma.qualityDocument.updateMany).toHaveBeenCalledWith({
      where: { id: 'd1', organizationId: ORG, status: { in: ['DRAFT'] } },
      data: { status: 'IN_REVIEW' },
    });
  });

  it('refuses (400) when somebody else changed the state in the meantime', async () => {
    const { service, prisma } = make(doc(), { count: 0 });
    await expect(service.submit('d1', ORG, 'u')).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.qualityDocument.update).not.toHaveBeenCalled();
  });

  it('reverting to draft clears the approval', async () => {
    const { service, prisma } = make(doc({ status: 'APPROVED' }));
    await service.revertToDraft('d1', ORG, 'u');
    expect(prisma.qualityDocument.updateMany.mock.calls[0][0].data).toEqual({ status: 'DRAFT', approverId: null, approvedAt: null });
  });

  it('deletes the record before the files (a record that cannot be deleted keeps its files)', async () => {
    const { service, order, storage } = make(doc());
    await service.remove('d1', ORG, 'u');
    expect(order).toEqual(['db', 'file']);
    expect(storage.deleteFile).toHaveBeenCalledWith('k1');

    const failing = make(doc(), { deleteFails: true });
    await expect(failing.service.remove('d1', ORG, 'u')).rejects.toThrow('fk');
    expect(failing.storage.deleteFile).not.toHaveBeenCalled();
  });

  describe('create()', () => {
    it('rejects a date that is not a date, and a docType that is not known, before storing the file', async () => {
      const { service, storage, prisma } = make(null);
      await expect(service.create(ORG, 'u', { ...base, reviewDate: 'amanhã' }, file)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, 'u', { ...base, effectiveDate: '2026-13-45' }, file)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, 'u', { ...base, docType: 'SECRET' }, file)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, 'u', { ...base, tags: Array.from({ length: 51 }, (_, i) => `t${i}`) }, file)).rejects.toBeInstanceOf(BadRequestException);
      expect(storage.uploadFile).not.toHaveBeenCalled();
      expect(prisma.qualityDocument.create).not.toHaveBeenCalled();
    });

    it('stores a readable file name (accents survive the latin1 multipart decoding) and the default docType', async () => {
      const latin1 = { ...file, originalname: Buffer.from('Relatório Ação.docx', 'utf8').toString('latin1') };
      const { service, prisma } = make(null);
      await service.create(ORG, 'u', { ...base, reviewDate: '2027-01-31' }, latin1);
      const data = prisma.qualityDocument.create.mock.calls[0][0].data;
      expect(data.versions.create.fileName).toBe('Relatório Ação.docx');
      expect(data.docType).toBe('OTHER');
      expect(data.reviewDate).toBeInstanceOf(Date);
    });
  });

  describe('update()', () => {
    it('does not clear a date silently when the value is not a date', async () => {
      const { service, prisma } = make(doc({ reviewDate: new Date('2027-01-01') }));
      await expect(service.update('d1', ORG, 'u', { reviewDate: 'lixo' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.qualityDocument.update).not.toHaveBeenCalled();
    });

    it('clears a date only when it is sent empty', async () => {
      const { service, prisma } = make(doc());
      await service.update('d1', ORG, 'u', { reviewDate: '' });
      expect(prisma.qualityDocument.update.mock.calls[0][0].data.reviewDate).toBeNull();
    });

    it('rejects an unknown docType', async () => {
      const { service } = make(doc());
      await expect(service.update('d1', ORG, 'u', { docType: 'SECRET' })).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
