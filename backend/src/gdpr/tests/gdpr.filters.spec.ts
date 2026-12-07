import { BadRequestException } from '@nestjs/common';
import { GdprService } from '../gdpr.service';

const ORG = 'org-1';

function make() {
  const list = () => ({ findMany: jest.fn().mockResolvedValue([]) });
  const prisma: any = {
    dataProcessingActivity: list(),
    dpia: list(),
    consentRecord: list(),
    dataSubjectRequest: {
      ...list(),
      findFirst: jest.fn().mockResolvedValue({ id: 'r1', status: 'RECEIVED', receivedAt: new Date('2026-01-01') }),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'new', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'r1', ...data })),
    },
    dsarEvent: { create: jest.fn().mockResolvedValue({}) },
  };
  const licensing: any = { hasActiveAddon: jest.fn().mockResolvedValue(false) };
  return { service: new GdprService(prisma, {} as any, licensing), prisma };
}

describe('status filters of the GDPR lists', () => {
  it('pass a valid status to the database, scoped by organisation, and no status at all when it is empty', async () => {
    const { service, prisma } = make();
    await service.findAllDsars(ORG, 'IN_PROGRESS');
    expect(prisma.dataSubjectRequest.findMany.mock.calls[0][0].where).toEqual({ organizationId: ORG, status: 'IN_PROGRESS' });
    await service.findAllDsars(ORG, '');
    expect(prisma.dataSubjectRequest.findMany.mock.calls[1][0].where).toEqual({ organizationId: ORG });
    await service.findAllConsents(ORG, 'WITHDRAWN');
    expect(prisma.consentRecord.findMany.mock.calls[0][0].where).toEqual({ organizationId: ORG, status: 'WITHDRAWN' });
    await service.findAllActivities(ORG, 'UNDER_REVIEW');
    expect(prisma.dataProcessingActivity.findMany.mock.calls[0][0].where).toEqual({ organizationId: ORG, status: 'UNDER_REVIEW' });
  });

  it('maps the names an older screen used for the assessments, so a saved link or bookmark still works', async () => {
    const { service, prisma } = make();
    await service.findAllDpias(ORG, 'IN_PROGRESS');
    await service.findAllDpias(ORG, 'APPROVED');
    expect(prisma.dpia.findMany.mock.calls[0][0].where.status).toBe('IN_REVIEW');
    expect(prisma.dpia.findMany.mock.calls[1][0].where.status).toBe('COMPLETED');
  });

  it('answer 400, not 500, to a value that is not a status or not even a text', async () => {
    const { service, prisma } = make();
    const bad: unknown[] = ['BOGUS', 'constructor', { contains: 'x' }, ['ACTIVE'], 7];
    for (const status of bad) {
      await expect(service.findAllDsars(ORG, status)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.findAllDpias(ORG, status)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.findAllConsents(ORG, status)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.findAllActivities(ORG, status)).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(prisma.dataSubjectRequest.findMany).not.toHaveBeenCalled();
    expect(prisma.dpia.findMany).not.toHaveBeenCalled();
  });
});

describe('data subject request: the name of the person is required', () => {
  const base = { requestType: 'ACCESS', subjectEmail: 'ana@example.pt' };

  it('create without a name (or with a blank one) is a 400 that says which field, never a 500', async () => {
    const { service, prisma } = make();
    for (const subjectName of [undefined, null, '', '   ']) {
      await expect(service.createDsar({ ...base, subjectName }, ORG)).rejects.toThrow('Nome do titular é obrigatório');
      await expect(service.createDsar({ ...base, subjectName }, ORG)).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(prisma.dataSubjectRequest.create).not.toHaveBeenCalled();
  });

  it('create without an email or with a wrong one is a 400 too', async () => {
    const { service } = make();
    await expect(service.createDsar({ requestType: 'ACCESS', subjectName: 'Ana' }, ORG)).rejects.toThrow('Email do titular é obrigatório');
    await expect(service.createDsar({ requestType: 'ACCESS', subjectName: 'Ana', subjectEmail: 'ana' }, ORG)).rejects.toThrow('Email do titular inválido');
  });

  it('update cannot empty the name, but leaves it alone when the screen does not send it', async () => {
    const { service, prisma } = make();
    await expect(service.updateDsar('r1', ORG, { subjectName: '  ' })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.dataSubjectRequest.update).not.toHaveBeenCalled();
    await service.updateDsar('r1', ORG, { responseNotes: 'n' });
    expect(prisma.dataSubjectRequest.update.mock.calls[0][0].data).not.toHaveProperty('subjectName');
  });
});
