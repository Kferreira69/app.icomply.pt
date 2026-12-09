import { BadRequestException } from '@nestjs/common';
import { EvidenceService } from '../evidence.service';

const file = { buffer: Buffer.from('x'), originalname: 'a.txt', mimetype: 'text/plain' } as Express.Multer.File;

function setup() {
  const prisma = {
    evidence: {
      create: jest.fn(async ({ data }: any) => ({ id: 'e1', ...data })),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      findFirst: jest.fn().mockResolvedValue({ id: 'e1', status: 'PENDING' }),
      update: jest.fn(async () => ({ id: 'e1' })),
    },
  };
  const storage = { uploadFile: jest.fn(async () => ({ key: 'evidence/org1/a.txt', url: null, size: 1 })) };
  return { prisma, storage, service: new EvidenceService(prisma as any, storage as any) };
}

describe('EvidenceService.upload: the form fields', () => {
  it('stores the title trimmed, the tags as a list and the date as a date', async () => {
    const { prisma, service } = setup();
    await service.upload(file, { title: '  Relatório  ', tags: 'a, b,,a', expiresAt: '2027-01-31' } as any, 'u1', 'org1');
    expect(prisma.evidence.create.mock.calls[0][0].data).toMatchObject({
      title: 'Relatório', tags: ['a', 'b'], expiresAt: new Date('2027-01-31'), description: null,
    });
  });

  it.each([
    ['no title', {}],
    ['a blank title', { title: '   ' }],
    ['a title sent twice', { title: ['a', 'b'] }],
    ['a date that is not one', { title: 'T', expiresAt: 'ontem' }],
    ['a description sent as an object', { title: 'T', description: { a: 1 } }],
    ['too many tags', { title: 'T', tags: Array.from({ length: 51 }, (_, i) => `t${i}`) }],
  ])('refuses %s, and stores no file', async (_name, metadata) => {
    const { storage, prisma, service } = setup();
    await expect(service.upload(file, metadata as any, 'u1', 'org1')).rejects.toThrow(BadRequestException);
    expect(storage.uploadFile).not.toHaveBeenCalled();
    expect(prisma.evidence.create).not.toHaveBeenCalled();
  });
});

describe('EvidenceService.findAll: the query string', () => {
  it('keeps the page and the page size within bounds', async () => {
    const { prisma, service } = setup();
    await service.findAll('org1', undefined, undefined, undefined, -3, 100000);
    expect(prisma.evidence.findMany.mock.calls[0][0]).toMatchObject({ skip: 0, take: 100 });
    await service.findAll('org1', undefined, undefined, undefined, 2, 0);
    expect(prisma.evidence.findMany.mock.calls[1][0]).toMatchObject({ skip: 20, take: 20 });
  });

  it.each([
    ['a status that does not exist', 'TALVEZ', undefined],
    ['a project given as an object (?projectId[not]=x)', undefined, { not: 'x' }],
  ])('refuses %s', async (_name, status, projectId) => {
    const { prisma, service } = setup();
    await expect(service.findAll('org1', projectId as any, undefined, status as any)).rejects.toThrow(BadRequestException);
    expect(prisma.evidence.findMany).not.toHaveBeenCalled();
  });
});

describe('EvidenceService.updateStatus', () => {
  it('refuses a status that does not exist instead of failing in the database', async () => {
    const { prisma, service } = setup();
    await expect(service.updateStatus('e1', 'TALVEZ' as any, 'org1')).rejects.toThrow(BadRequestException);
    await expect(service.updateStatus('e1', undefined as any, 'org1')).rejects.toThrow(BadRequestException);
    expect(prisma.evidence.update).not.toHaveBeenCalled();
  });
});
