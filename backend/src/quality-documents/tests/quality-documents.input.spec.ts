import { BadRequestException, NotFoundException } from '@nestjs/common';
import { QualityDocumentsService } from '../quality-documents.service';

const ORG = 'org-1';
const writer = { quality: 2, environment: 2, workforce: 2, soa: 2, bcp: 2, antiBribery: 2, iso27701: 2, aiGovernance: 2, policies: 2 };

function make(doc: any) {
  const prisma: any = {
    qualityDocument: {
      findFirst: jest.fn().mockResolvedValue(doc),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'd1', ...data })),
    },
  };
  const permissions: any = { getUserPermissions: jest.fn().mockResolvedValue(writer) };
  return { service: new QualityDocumentsService(prisma, {} as any, permissions), prisma };
}

const doc = { id: 'd1', organizationId: ORG, standard: 'ISO_9001', status: 'APPROVED', currentVersion: '1.0', versions: [] };

describe('QualityDocumentsService.update input handling', () => {
  it('is scoped to the organisation', async () => {
    const { service, prisma } = make(null);
    await expect(service.update('d1', ORG, 'u', { title: 'x' })).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.qualityDocument.findFirst.mock.calls[0][0].where).toEqual({ id: 'd1', organizationId: ORG });
    expect(prisma.qualityDocument.update).not.toHaveBeenCalled();
  });

  it('only writes whitelisted fields: no status / approver / owner / organisation / version', async () => {
    const { service, prisma } = make(doc);
    await service.update('d1', ORG, 'u', {
      title: ' Novo ', clause: '7.5', tags: 'a, b',
      status: 'APPROVED', approverId: 'me', approvedAt: '2020-01-01', ownerId: 'me', organizationId: 'extra', currentVersion: '9.9', id: 'z',
    });
    const data = prisma.qualityDocument.update.mock.calls[0][0].data;
    expect(data).toEqual({ title: 'Novo', clause: '7.5', tags: ['a', 'b'] });
  });

  it('rejects an empty title and a malformed clause', async () => {
    const { service, prisma } = make(doc);
    await expect(service.update('d1', ORG, 'u', { title: '   ' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.update('d1', ORG, 'u', { clause: 'abc' })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.qualityDocument.update).not.toHaveBeenCalled();
  });
});
