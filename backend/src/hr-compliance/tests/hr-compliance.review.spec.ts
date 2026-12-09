import { BadRequestException } from '@nestjs/common';
import { HrComplianceService } from '../hr-compliance.service';

const ORG = 'org-1';

function make() {
  const model = () => ({
    count: jest.fn().mockResolvedValue(0),
    groupBy: jest.fn().mockResolvedValue([]),
    findFirst: jest.fn().mockResolvedValue(null),
    findUnique: jest.fn().mockResolvedValue(null),
    findMany: jest.fn().mockResolvedValue([]),
    update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'x', ...data })),
    upsert: jest.fn().mockImplementation(async (a: any) => ({ id: 'x', ...a.create })),
  });
  const prisma: any = {
    hrSalaryBand: model(), hrShstIncident: model(), hrContract: model(), hrRemoteWorker: model(), hrTraining: model(),
    hrTrainingEnrollment: model(), hrPayGapAnalysis: model(),
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u1' }) },
  };
  return { service: new HrComplianceService(prisma), prisma };
}

describe('HR dashboard', () => {
  it('an incident is open until it is closed (investigating and waiting for the corrective action count)', async () => {
    const { service, prisma } = make();
    prisma.hrShstIncident.groupBy.mockResolvedValue([
      { status: 'REPORTED', _count: { id: 1 } },
      { status: 'INVESTIGATING', _count: { id: 2 } },
      { status: 'CORRECTIVE_ACTION', _count: { id: 3 } },
      { status: 'CLOSED', _count: { id: 10 } },
    ]);
    expect((await service.getDashboard(ORG)).shstOpenIncidents).toBe(6);
  });
});

describe('HR list filters and paging', () => {
  it('refuse objects, lists and unknown values; read page and limit safely', async () => {
    const { service, prisma } = make();
    await expect(service.listShstIncidents(ORG, { status: { contains: 'x' } })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.listShstIncidents(ORG, { severity: 'HUGE' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.listContracts(ORG, { contractType: ['PERMANENT'] })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.listTrainings(ORG, { category: { in: ['A'] } })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.hrShstIncident.findMany).not.toHaveBeenCalled();
    expect(prisma.hrContract.findMany).not.toHaveBeenCalled();
    expect(prisma.hrTraining.findMany).not.toHaveBeenCalled();

    await service.listContracts(ORG, { status: 'ACTIVE', page: 'abc', limit: '999999' });
    expect(prisma.hrContract.findMany.mock.calls[0][0]).toMatchObject({ where: { organizationId: ORG, status: 'ACTIVE' }, skip: 0, take: 200 });
    await service.listContracts(ORG, { page: '99999999999' });
    expect(prisma.hrContract.findMany.mock.calls[1][0].skip).toBeLessThan(2 ** 31);
  });
});

describe('salary bands', () => {
  it('changing one end of a band cannot invert it against the stored other end', async () => {
    const { service, prisma } = make();
    prisma.hrSalaryBand.findFirst.mockResolvedValue({ minSalary: 1000, maxSalary: 2000 });
    await expect(service.updateSalaryBand(ORG, 'b1', { minSalary: 3000 })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.updateSalaryBand(ORG, 'b1', { maxSalary: 500 })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.hrSalaryBand.update).not.toHaveBeenCalled();
    await service.updateSalaryBand(ORG, 'b1', { maxSalary: 2500 });
    expect(prisma.hrSalaryBand.update.mock.calls[0][0].data).toEqual({ maxSalary: 2500 });
  });
});

describe('training enrolments', () => {
  beforeEach(() => jest.useFakeTimers().setSystemTime(new Date('2026-12-05T12:00:00Z')));
  afterEach(() => jest.useRealTimers());

  it('enrolling someone who has completed the course (still valid) keeps the completion', async () => {
    const { service, prisma } = make();
    prisma.hrTraining.findFirst.mockResolvedValue({ id: 't1' });
    const done = { id: 'e1', status: 'COMPLETED', expiresAt: new Date('2027-06-01') };
    prisma.hrTrainingEnrollment.findUnique.mockResolvedValue(done);
    expect(await service.enrollUser(ORG, 't1', 'u1')).toBe(done);
    expect(prisma.hrTrainingEnrollment.upsert).not.toHaveBeenCalled();

    // an expired completion may be taken again
    prisma.hrTrainingEnrollment.findUnique.mockResolvedValue({ id: 'e1', status: 'COMPLETED', expiresAt: new Date('2026-01-01') });
    await service.enrollUser(ORG, 't1', 'u1');
    expect(prisma.hrTrainingEnrollment.upsert).toHaveBeenCalledTimes(1);
  });

  it('the expiry is in calendar months, and the course validity is used when the request has none', async () => {
    const { service, prisma } = make();
    prisma.hrTrainingEnrollment.findFirst.mockResolvedValue({ id: 'e1', training: { expiresAfterMonths: 24 } });
    await service.completeEnrollment(ORG, 'e1', {});
    expect(prisma.hrTrainingEnrollment.update.mock.calls[0][0].data.expiresAt.toISOString()).toBe('2028-12-05T12:00:00.000Z');

    prisma.hrTrainingEnrollment.findFirst.mockResolvedValue({ id: 'e1', training: { expiresAfterMonths: null } });
    await service.completeEnrollment(ORG, 'e1', { expiresAfterMonths: 3 });
    expect(prisma.hrTrainingEnrollment.update.mock.calls[1][0].data.expiresAt.toISOString()).toBe('2027-03-05T12:00:00.000Z');

    await service.completeEnrollment(ORG, 'e1', {});
    expect(prisma.hrTrainingEnrollment.update.mock.calls[2][0].data.expiresAt).toBeUndefined();
  });

  it('31 January plus one month is the end of February, not March', async () => {
    jest.setSystemTime(new Date('2027-01-31T08:00:00Z'));
    const { service, prisma } = make();
    prisma.hrTrainingEnrollment.findFirst.mockResolvedValue({ id: 'e1', training: { expiresAfterMonths: 1 } });
    await service.completeEnrollment(ORG, 'e1', {});
    expect(prisma.hrTrainingEnrollment.update.mock.calls[0][0].data.expiresAt.toISOString()).toBe('2027-02-28T08:00:00.000Z');
  });
});
