import { BadRequestException } from '@nestjs/common';
import { AmlService } from '../aml.service';

const ORG = 'org-1';

function make() {
  const model = () => ({
    count: jest.fn().mockResolvedValue(0),
    findFirst: jest.fn().mockResolvedValue(null),
    findMany: jest.fn().mockResolvedValue([]),
    groupBy: jest.fn().mockResolvedValue([]),
    create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'new', ...data })),
    update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'x', ...data })),
  });
  const prisma: any = {
    amlCase: model(), amlScreening: model(), amlPolicy: model(), amlRiskAssessment: model(),
    amlTrainingRecord: model(), amlRegulatoryUpdate: model(), amlAuditItem: model(),
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u1' }) },
  };
  const identity: any = {};
  return { service: new AmlService(prisma, identity), prisma };
}

describe('AML dashboard counts', () => {
  it('open cases include the ones under review or escalated; high risk includes VERY_HIGH', async () => {
    const { service, prisma } = make();
    await service.getDashboard(ORG);
    const wheres = prisma.amlCase.count.mock.calls.map((c: any[]) => c[0].where);
    expect(wheres).toContainEqual({ organizationId: ORG, status: { in: ['OPEN', 'UNDER_REVIEW', 'ESCALATED'] } });
    expect(wheres).toContainEqual({ organizationId: ORG, riskLevel: { in: ['HIGH', 'VERY_HIGH'] } });
  });
});

describe('AML list filters', () => {
  it('a filter that is an object or a value the model does not have is a 400 and never reaches the database', async () => {
    const { service, prisma } = make();
    await expect(service.listCases(ORG, { contains: 'x' } as any)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.listCases(ORG, ['OPEN', 'CLOSED'] as any)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.listCases(ORG, 'DONE')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.listScreenings(ORG, { in: ['KYC'] } as any)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.listTraining(ORG, 'x')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.listAuditItems(ORG, { not: 'x' } as any)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.amlCase.findMany).not.toHaveBeenCalled();
    expect(prisma.amlAuditItem.findMany).not.toHaveBeenCalled();
  });

  it('a valid filter, or none, is applied inside the organisation', async () => {
    const { service, prisma } = make();
    await service.listCases(ORG, 'OPEN', undefined, '');
    expect(prisma.amlCase.findMany.mock.calls[0][0].where).toEqual({ organizationId: ORG, status: 'OPEN' });
  });
});

describe('AML case number', () => {
  it('is checked against the organisation: a number already in use is not given again', async () => {
    const { service, prisma } = make();
    prisma.amlCase.findFirst.mockResolvedValueOnce({ id: 'taken' }).mockResolvedValue(null);
    await service.createCase(ORG, { subjectName: 'Ana' });
    expect(prisma.amlCase.findFirst).toHaveBeenCalledTimes(2);
    expect(prisma.amlCase.findFirst.mock.calls[0][0].where).toMatchObject({ organizationId: ORG });
    expect(prisma.amlCase.create.mock.calls[0][0].data.caseId).toMatch(/^AML-\d{6}$/);
  });
});

describe('AML case dates', () => {
  const CLOSED = new Date('2026-01-10T10:00:00Z');
  const REPORTED = new Date('2026-01-05T09:00:00Z');

  it('saving a closed and reported case again keeps the dates it already has', async () => {
    const { service, prisma } = make();
    prisma.amlCase.findFirst.mockResolvedValue({ id: 'c1', status: 'CLOSED', closedAt: CLOSED, reportedToFIU: true, reportedAt: REPORTED });
    await service.updateCase('c1', ORG, { status: 'CLOSED', reportedToFIU: true, resolution: 'ok' });
    const data = prisma.amlCase.update.mock.calls[0][0].data;
    expect(data).not.toHaveProperty('closedAt');
    expect(data).not.toHaveProperty('reportedAt');
  });

  it('the first closing and the first report are dated', async () => {
    const { service, prisma } = make();
    prisma.amlCase.findFirst.mockResolvedValue({ id: 'c1', status: 'OPEN', closedAt: null, reportedToFIU: false, reportedAt: null });
    await service.updateCase('c1', ORG, { status: 'CLOSED', reportedToFIU: true });
    const data = prisma.amlCase.update.mock.calls[0][0].data;
    expect(data.closedAt).toBeInstanceOf(Date);
    expect(data.reportedAt).toBeInstanceOf(Date);
  });

  it('a reopened case is no longer closed, and one unmarked as reported loses the report date', async () => {
    const { service, prisma } = make();
    prisma.amlCase.findFirst.mockResolvedValue({ id: 'c1', status: 'CLOSED', closedAt: CLOSED, reportedToFIU: true, reportedAt: REPORTED });
    await service.updateCase('c1', ORG, { status: 'UNDER_REVIEW', reportedToFIU: false });
    const data = prisma.amlCase.update.mock.calls[0][0].data;
    expect(data.closedAt).toBeNull();
    expect(data.reportedAt).toBeNull();
  });
});

describe('AML screening flag', () => {
  it('"automated" is a real boolean: the text "false" is a manual record, anything else unreadable is a 400', async () => {
    const { service, prisma } = make();
    await service.createScreening(ORG, { subjectName: 'Ana', automated: 'false' }, 'u1');
    expect(prisma.amlScreening.create).toHaveBeenCalledTimes(1);
    await expect(service.createScreening(ORG, { subjectName: 'Ana', automated: 'maybe' }, 'u1')).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.amlScreening.create).toHaveBeenCalledTimes(1);
  });
});
