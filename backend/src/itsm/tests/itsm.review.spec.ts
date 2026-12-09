import { BadRequestException } from '@nestjs/common';
import { ItsmService } from '../itsm.service';

const ORG = 'org-1';

function make() {
  const model = () => ({
    findFirst: jest.fn().mockResolvedValue(null),
    findMany: jest.fn().mockResolvedValue([]),
    create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'new', ...data })),
    update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'x', ...data })),
  });
  const prisma: any = {
    itsmChangeRequest: model(), itsmIncident: model(), itsmProblem: model(),
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u2' }) },
  };
  return { service: new ItsmService(prisma), prisma };
}

describe('ITSM list filters', () => {
  it('only plain, known values filter; anything else is a 400 before the database', async () => {
    const { service, prisma } = make();
    await expect(service.listChanges(ORG, { contains: 'x' } as any)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.listChanges(ORG, 'DONE')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.listIncidents(ORG, undefined, ['P1', 'P2'] as any)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.listIncidents(ORG, 'NOPE')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.listProblems(ORG, { in: ['NEW'] } as any)).rejects.toBeInstanceOf(BadRequestException);
    for (const m of ['itsmChangeRequest', 'itsmIncident', 'itsmProblem']) expect(prisma[m].findMany).not.toHaveBeenCalled();

    await service.listIncidents(ORG, 'NEW', 'P1');
    expect(prisma.itsmIncident.findMany.mock.calls[0][0].where).toEqual({ organizationId: ORG, status: 'NEW', priority: 'P1' });
    await service.listProblems(ORG, '');
    expect(prisma.itsmProblem.findMany.mock.calls[0][0].where).toEqual({ organizationId: ORG });
  });
});

describe('ITSM references', () => {
  it('a reference already used in the organisation is not given again', async () => {
    const { service, prisma } = make();
    prisma.itsmIncident.findFirst.mockResolvedValueOnce({ id: 'taken' }).mockResolvedValue(null);
    await service.createIncident(ORG, { title: 'T', description: 'D' }, 'u1');
    expect(prisma.itsmIncident.findFirst).toHaveBeenCalledTimes(2);
    expect(prisma.itsmIncident.create.mock.calls[0][0].data.incidentId).toMatch(/^INC-\d{6}$/);

    await service.createChange(ORG, { title: 'T', description: 'D' }, 'u1');
    expect(prisma.itsmChangeRequest.create.mock.calls[0][0].data.changeId).toMatch(/^CHG-\d{6}$/);
    await service.createProblem(ORG, { title: 'T', description: 'D' }, 'u1');
    expect(prisma.itsmProblem.create.mock.calls[0][0].data.problemId).toMatch(/^PRB-\d{6}$/);
  });
});

describe('ITSM approver and reopening', () => {
  it('whoever approves the change is recorded as its approver; the body cannot name one', async () => {
    const { service, prisma } = make();
    prisma.itsmChangeRequest.findFirst.mockResolvedValue({ id: 'c1', status: 'UNDER_REVIEW' });
    await service.updateChange('c1', ORG, { status: 'CAB_APPROVED', approverId: 'someone-else' }, 'approver-1');
    const data = prisma.itsmChangeRequest.update.mock.calls[0][0].data;
    expect(data.approverId).toBe('approver-1');
    expect(data.approvedAt).toBeInstanceOf(Date);
  });

  it('a change sent back for review loses its approval; a reopened incident or problem is no longer resolved or closed', async () => {
    const { service, prisma } = make();
    const T = new Date('2026-01-01');
    prisma.itsmChangeRequest.findFirst.mockResolvedValue({ id: 'c1', status: 'CAB_APPROVED', approvedAt: T, approverId: 'a' });
    await service.updateChange('c1', ORG, { status: 'UNDER_REVIEW' }, 'u1');
    expect(prisma.itsmChangeRequest.update.mock.calls[0][0].data).toMatchObject({ approvedAt: null, approverId: null });

    prisma.itsmIncident.findFirst.mockResolvedValue({ id: 'i1', status: 'CLOSED', resolvedAt: T, closedAt: T });
    await service.updateIncident('i1', ORG, { status: 'IN_PROGRESS' });
    expect(prisma.itsmIncident.update.mock.calls[0][0].data).toMatchObject({ resolvedAt: null, closedAt: null });

    prisma.itsmProblem.findFirst.mockResolvedValue({ id: 'p1', status: 'RESOLVED', resolvedAt: T, closedAt: null });
    await service.updateProblem('p1', ORG, { status: 'UNDER_INVESTIGATION' });
    expect(prisma.itsmProblem.update.mock.calls[0][0].data).toEqual({ status: 'UNDER_INVESTIGATION', resolvedAt: null });
  });
});
