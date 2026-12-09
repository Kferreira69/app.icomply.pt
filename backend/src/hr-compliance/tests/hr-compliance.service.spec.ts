import { BadRequestException, NotFoundException } from '@nestjs/common';
import { HrComplianceService } from '../hr-compliance.service';

const ORG = 'org-1';

const model = () => ({
  findFirst: jest.fn().mockResolvedValue(null),
  findUnique: jest.fn().mockResolvedValue(null),
  findMany: jest.fn().mockResolvedValue([]),
  create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'new', ...data })),
  update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'x', ...data })),
  upsert: jest.fn().mockImplementation(async (args: any) => ({ id: 'x', ...args.create })),
  delete: jest.fn().mockResolvedValue({}),
});

function make() {
  const prisma: any = {
    hrSalaryBand: model(),
    hrPayGapAnalysis: model(),
    hrShstIncident: model(),
    hrTraining: model(),
    hrTrainingEnrollment: model(),
    hrContract: model(),
    hrRemoteWorker: model(),
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u1' }) },
  };
  return { service: new HrComplianceService(prisma), prisma };
}

const FORBIDDEN = { organizationId: 'extra', id: 'extra-id', closedAt: '2000-01-01', reportedAt: '2000-01-01', createdAt: '2000-01-01', terminatedAt: undefined };
const expectNoForbidden = (data: any, keep: string[] = []) => {
  for (const k of ['organizationId', 'id', 'closedAt', 'reportedAt', 'createdAt']) {
    if (!keep.includes(k)) expect(data).not.toHaveProperty(k);
  }
};

describe('HrComplianceService input handling', () => {
  describe('salary bands', () => {
    it('create forces the organisation and coerces what the pay form sends (numeric strings)', async () => {
      const { service, prisma } = make();
      await service.createSalaryBand(ORG, { jobFamily: ' Eng ', jobLevel: 'Senior', minSalary: '30000', maxSalary: '50000', currency: 'eur', ...FORBIDDEN });
      const data = prisma.hrSalaryBand.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ organizationId: ORG, jobFamily: 'Eng', jobLevel: 'Senior', minSalary: 30000, maxSalary: 50000, currency: 'EUR' });
      expectNoForbidden(data, ['organizationId']);
    });

    it('rejects missing, non numeric, negative and inverted salaries', async () => {
      const { service, prisma } = make();
      const ok = { jobFamily: 'a', jobLevel: 'b', minSalary: 1, maxSalary: 2 };
      await expect(service.createSalaryBand(ORG, { ...ok, jobFamily: '' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createSalaryBand(ORG, { ...ok, minSalary: '' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createSalaryBand(ORG, { ...ok, maxSalary: 'lots' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createSalaryBand(ORG, { ...ok, minSalary: -5 })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createSalaryBand(ORG, { ...ok, minSalary: 10, maxSalary: 5 })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createSalaryBand(ORG, { ...ok, effectiveFrom: 'x' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.hrSalaryBand.create).not.toHaveBeenCalled();
    });

    it('update / delete are scoped to the organisation and ignore protected fields', async () => {
      const { service, prisma } = make();
      await expect(service.updateSalaryBand(ORG, 'b1', { jobLevel: 'x' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.hrSalaryBand.findFirst.mock.calls[0][0].where).toEqual({ id: 'b1', organizationId: ORG });
      await expect(service.deleteSalaryBand(ORG, 'b1')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.hrSalaryBand.delete).not.toHaveBeenCalled();

      prisma.hrSalaryBand.findFirst.mockResolvedValue({ id: 'b1' });
      await service.updateSalaryBand(ORG, 'b1', { jobLevel: 'Lead', isActive: false, ...FORBIDDEN });
      expect(prisma.hrSalaryBand.update.mock.calls[0][0].data).toEqual({ jobLevel: 'Lead', isActive: false });
    });

    it('pay gap: verifies the band, validates the year and computes the gap on the server', async () => {
      const { service, prisma } = make();
      await expect(service.upsertPayGap(ORG, 'b1', { year: 2025 })).rejects.toBeInstanceOf(NotFoundException);
      prisma.hrSalaryBand.findFirst.mockResolvedValue({ id: 'b1' });
      await expect(service.upsertPayGap(ORG, 'b1', { year: 'x' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.upsertPayGap(ORG, 'b1', { year: 2025, maleCount: -1 })).rejects.toBeInstanceOf(BadRequestException);

      await service.upsertPayGap(ORG, 'b1', { year: 2025, maleAvgSalary: 1000, femaleAvgSalary: 900, gapPercentage: 77, salaryBandId: 'other', id: 'z' });
      const call = prisma.hrPayGapAnalysis.upsert.mock.calls[0][0];
      expect(call.where).toEqual({ salaryBandId_year: { salaryBandId: 'b1', year: 2025 } });
      expect(call.create).toMatchObject({ salaryBandId: 'b1', year: 2025, gapPercentage: 10 });
      expect(call.create).not.toHaveProperty('id');
      expect(call.update).not.toHaveProperty('salaryBandId');
    });
  });

  describe('SHST incidents', () => {
    it('create forces the organisation, parses the date and ignores server-managed columns', async () => {
      const { service, prisma } = make();
      await service.createShstIncident(ORG, {
        title: 'Fall', description: 'desc', incidentDate: '2026-05-01', severity: 'SERIOUS', injuredWorkers: '2', lostDays: 3, ...FORBIDDEN,
      });
      const data = prisma.hrShstIncident.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ organizationId: ORG, title: 'Fall', severity: 'SERIOUS', injuredWorkers: 2, lostDays: 3 });
      expect(data.incidentDate).toBeInstanceOf(Date);
      expectNoForbidden(data, ['organizationId']);
    });

    it('accepts a blank description (the form allows it) but not a missing one', async () => {
      const { service, prisma } = make();
      await service.createShstIncident(ORG, { title: 't', description: '', incidentDate: '2026-05-01' });
      expect(prisma.hrShstIncident.create.mock.calls[0][0].data.description).toBe('');
      await expect(service.createShstIncident(ORG, { title: 't', incidentDate: '2026-05-01' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects invalid dates, enums and numbers with a 400', async () => {
      const { service, prisma } = make();
      const ok = { title: 't', description: 'd', incidentDate: '2026-05-01' };
      await expect(service.createShstIncident(ORG, { ...ok, incidentDate: 'garbage' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createShstIncident(ORG, { ...ok, incidentDate: undefined })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createShstIncident(ORG, { ...ok, severity: 'LOW' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createShstIncident(ORG, { ...ok, status: 'OPEN' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createShstIncident(ORG, { ...ok, injuredWorkers: -1 })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createShstIncident(ORG, { ...ok, injuredWorkers: NaN })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.hrShstIncident.create).not.toHaveBeenCalled();
    });

    it('update is org-scoped; closedAt is set by the server from the status', async () => {
      const { service, prisma } = make();
      await expect(service.updateShstIncident(ORG, 'i1', { status: 'CLOSED' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.hrShstIncident.findFirst.mock.calls[0][0].where).toEqual({ id: 'i1', organizationId: ORG });

      prisma.hrShstIncident.findFirst.mockResolvedValue({ id: 'i1' });
      await service.updateShstIncident(ORG, 'i1', { status: 'CLOSED', ...FORBIDDEN });
      const data = prisma.hrShstIncident.update.mock.calls[0][0].data;
      expect(data.status).toBe('CLOSED');
      expect(data.closedAt.getFullYear()).toBeGreaterThan(2000);
      for (const k of ['organizationId', 'id', 'reportedAt', 'createdAt']) expect(data).not.toHaveProperty(k);
    });

    it('list clamps paging coming from the query string', async () => {
      const { service, prisma } = make();
      await service.listShstIncidents(ORG, { page: '-3', limit: 'abc' });
      const call = prisma.hrShstIncident.findMany.mock.calls[0][0];
      expect(call.where.organizationId).toBe(ORG);
      expect(call.skip).toBe(0);
      expect(call.take).toBe(20);
    });
  });

  describe('trainings', () => {
    it('create forces the organisation and parses the training date', async () => {
      const { service, prisma } = make();
      await service.createTraining(ORG, { title: 'Safety', category: 'SAFETY', trainingDate: '2026-06-01', durationHours: '2.5', mandatory: true, ...FORBIDDEN });
      const data = prisma.hrTraining.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ organizationId: ORG, title: 'Safety', category: 'SAFETY', durationHours: 2.5, mandatory: true });
      expect(data.trainingDate).toBeInstanceOf(Date);
      expectNoForbidden(data, ['organizationId']);
    });

    it('an invalid or missing training date is a 400 (not an Invalid Date that Prisma turns into a 500)', async () => {
      const { service, prisma } = make();
      await expect(service.createTraining(ORG, { title: 't', trainingDate: 'not-a-date' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createTraining(ORG, { title: 't' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createTraining(ORG, { title: 't', trainingDate: '' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createTraining(ORG, { trainingDate: '2026-01-01' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createTraining(ORG, { title: 't', trainingDate: '2026-01-01', durationHours: 'long' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createTraining(ORG, { title: 't', trainingDate: '2026-01-01', expiresAfterMonths: 0 })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.hrTraining.create).not.toHaveBeenCalled();
    });

    it('update is org-scoped, ignores protected fields and rejects a bad date', async () => {
      const { service, prisma } = make();
      await expect(service.updateTraining(ORG, 't1', { category: 'x' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.hrTraining.findFirst.mock.calls[0][0].where).toEqual({ id: 't1', organizationId: ORG });
      prisma.hrTraining.findFirst.mockResolvedValue({ id: 't1' });
      await expect(service.updateTraining(ORG, 't1', { trainingDate: 'x' })).rejects.toBeInstanceOf(BadRequestException);
      await service.updateTraining(ORG, 't1', { instructor: 'Ana', ...FORBIDDEN });
      expect(prisma.hrTraining.update.mock.calls[0][0].data).toEqual({ instructor: 'Ana' });
    });

    it('enrol checks the training and that the user belongs to the organisation', async () => {
      const { service, prisma } = make();
      await expect(service.enrollUser(ORG, 't1', 'u1')).rejects.toBeInstanceOf(NotFoundException);
      prisma.hrTraining.findFirst.mockResolvedValue({ id: 't1' });
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.enrollUser(ORG, 't1', 'stranger')).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({ id: 'stranger', organizationId: ORG });
      expect(prisma.hrTrainingEnrollment.upsert).not.toHaveBeenCalled();

      prisma.user.findFirst.mockResolvedValue({ id: 'u1' });
      await service.enrollUser(ORG, 't1', 'u1');
      expect(prisma.hrTrainingEnrollment.upsert.mock.calls[0][0].where).toEqual({ trainingId_userId: { trainingId: 't1', userId: 'u1' } });
    });

    it('completing an enrolment is scoped through the training organisation', async () => {
      const { service, prisma } = make();
      await expect(service.completeEnrollment(ORG, 'e1', { score: 90 })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.hrTrainingEnrollment.findFirst.mock.calls[0][0].where).toEqual({ id: 'e1', training: { organizationId: ORG } });
      expect(prisma.hrTrainingEnrollment.update).not.toHaveBeenCalled();

      prisma.hrTrainingEnrollment.findFirst.mockResolvedValue({ id: 'e1' });
      await service.completeEnrollment(ORG, 'e1', { score: '90', notes: 'ok', expiresAfterMonths: 12, userId: 'extra', trainingId: 'extra', status: 'FAILED', completedAt: '2000-01-01' });
      const data = prisma.hrTrainingEnrollment.update.mock.calls[0][0].data;
      expect(data).toMatchObject({ status: 'COMPLETED', score: 90, notes: 'ok' });
      expect(data.completedAt.getFullYear()).toBeGreaterThan(2000);
      expect(data.expiresAt).toBeInstanceOf(Date);
      for (const k of ['userId', 'trainingId']) expect(data).not.toHaveProperty(k);

      await expect(service.completeEnrollment(ORG, 'e1', { score: 101 })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.completeEnrollment(ORG, 'e1', { certificateUrl: 'javascript:alert(1)' })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('contracts', () => {
    const ok = { employeeName: 'Ana', jobTitle: 'Dev', startDate: '2026-01-01' };

    it('create forces the organisation and parses dates and numbers', async () => {
      const { service, prisma } = make();
      await service.createContract(ORG, {
        ...ok, contractType: 'FIXED_TERM', status: 'ACTIVE', endDate: '2026-12-31', probationEndDate: '', salary: '2500.50', weeklyHours: 35, ...FORBIDDEN,
      });
      const data = prisma.hrContract.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ organizationId: ORG, employeeName: 'Ana', contractType: 'FIXED_TERM', salary: 2500.5, weeklyHours: 35, probationEndDate: null });
      expect(data.startDate).toBeInstanceOf(Date);
      expect(data.endDate).toBeInstanceOf(Date);
      expectNoForbidden(data, ['organizationId']);
    });

    it('rejects invalid enums, dates and numbers, and a user from another organisation', async () => {
      const { service, prisma } = make();
      await expect(service.createContract(ORG, { ...ok, startDate: 'x' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createContract(ORG, { employeeName: 'Ana', jobTitle: 'Dev' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createContract(ORG, { ...ok, contractType: 'SLAVERY' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createContract(ORG, { ...ok, status: 'X' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createContract(ORG, { ...ok, salary: 'much' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createContract(ORG, { ...ok, weeklyHours: 200 })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createContract(ORG, { ...ok, noticePeriodDays: -1 })).rejects.toBeInstanceOf(BadRequestException);
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.createContract(ORG, { ...ok, userId: 'stranger' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({ id: 'stranger', organizationId: ORG });
      expect(prisma.hrContract.create).not.toHaveBeenCalled();
    });

    it('update is org-scoped and ignores protected fields', async () => {
      const { service, prisma } = make();
      await expect(service.updateContract(ORG, 'k1', { status: 'TERMINATED' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.hrContract.findFirst.mock.calls[0][0].where).toEqual({ id: 'k1', organizationId: ORG });
      prisma.hrContract.findFirst.mockResolvedValue({ id: 'k1' });
      await service.updateContract(ORG, 'k1', { status: 'TERMINATED', ...FORBIDDEN });
      expect(prisma.hrContract.update.mock.calls[0][0].data).toEqual({ status: 'TERMINATED' });
    });
  });

  describe('remote workers', () => {
    it('create forces the organisation and accepts what the remote form sends', async () => {
      const { service, prisma } = make();
      await service.createRemoteWorker(ORG, {
        employeeName: 'Rui', country: 'PT', startDate: '2026-02-01', endDate: undefined, taxCompliant: true, notes: '', ...FORBIDDEN,
      });
      const data = prisma.hrRemoteWorker.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ organizationId: ORG, employeeName: 'Rui', country: 'PT', taxCompliant: true, notes: null });
      expect(data.startDate).toBeInstanceOf(Date);
      expectNoForbidden(data, ['organizationId']);
    });

    it('rejects invalid enums / dates / numbers and a user from another organisation', async () => {
      const { service, prisma } = make();
      const ok = { employeeName: 'Rui', startDate: '2026-02-01' };
      await expect(service.createRemoteWorker(ORG, { ...ok, startDate: 'x' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createRemoteWorker(ORG, { employeeName: 'Rui' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createRemoteWorker(ORG, { ...ok, remoteType: 'ALWAYS' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createRemoteWorker(ORG, { ...ok, internetAllowance: 'x' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createRemoteWorker(ORG, { ...ok, taxCompliant: 'yes' })).rejects.toBeInstanceOf(BadRequestException);
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.createRemoteWorker(ORG, { ...ok, userId: 'stranger' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.hrRemoteWorker.create).not.toHaveBeenCalled();
    });

    it('update is org-scoped and ignores protected fields', async () => {
      const { service, prisma } = make();
      await expect(service.updateRemoteWorker(ORG, 'w1', { city: 'Porto' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.hrRemoteWorker.findFirst.mock.calls[0][0].where).toEqual({ id: 'w1', organizationId: ORG });
      prisma.hrRemoteWorker.findFirst.mockResolvedValue({ id: 'w1' });
      await service.updateRemoteWorker(ORG, 'w1', { city: 'Porto', ...FORBIDDEN });
      expect(prisma.hrRemoteWorker.update.mock.calls[0][0].data).toEqual({ city: 'Porto' });
    });
  });
});

describe('HrComplianceService pay gap typed by the user', () => {
  const run = async (dto: any) => {
    const { service, prisma } = make();
    prisma.hrSalaryBand.findFirst.mockResolvedValue({ id: 'b1' });
    await service.upsertPayGap(ORG, 'b1', { year: 2026, ...dto });
    return prisma.hrPayGapAnalysis.upsert.mock.calls[0][0];
  };

  it('stores a typed percentage and lets an empty one clear it', async () => {
    expect((await run({ gapPercentage: '3.456' })).update).toEqual({ gapPercentage: 3.46 });
    expect((await run({ gapPercentage: '' })).update).toEqual({ gapPercentage: null });
  });

  it('prefers the value computed from both averages and leaves the gap alone otherwise', async () => {
    expect((await run({ maleAvgSalary: 100, femaleAvgSalary: 90, gapPercentage: 50 })).update.gapPercentage).toBe(10);
    expect((await run({ gapCause: 'x' })).update).toEqual({ gapCause: 'x' });
  });

  it('rejects a percentage that does not fit the column', async () => {
    await expect(run({ gapPercentage: 1000 })).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('HrComplianceService training records and enrolments', () => {
  const record = {
    title: 'Primeiros socorros', trainingDate: '2026-11-01', employeeName: ' Ana Silva ', status: 'COMPLETED',
    completedAt: '2026-11-01', expiresAt: '2027-11-01', certificateNumber: ' C-1 ',
  };

  it('stores the employee, status, dates and certificate on create and update', async () => {
    const { service, prisma } = make();
    prisma.hrTraining.findFirst.mockResolvedValue({ id: 't1' });
    await service.createTraining(ORG, record);
    const stored = { employeeName: 'Ana Silva', status: 'COMPLETED', completedAt: new Date('2026-11-01'), expiresAt: new Date('2027-11-01'), certificateNumber: 'C-1' };
    expect(prisma.hrTraining.create.mock.calls[0][0].data).toMatchObject({ ...stored, organizationId: ORG });

    await service.updateTraining(ORG, 't1', { status: 'IN_PROGRESS', completedAt: '', employeeName: 'Rui' });
    expect(prisma.hrTraining.update.mock.calls[0][0].data).toEqual({ status: 'IN_PROGRESS', completedAt: null, employeeName: 'Rui' });
  });

  it('refuses an unknown status or an invalid date', async () => {
    const { service, prisma } = make();
    await expect(service.createTraining(ORG, { ...record, status: 'DONE' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.createTraining(ORG, { ...record, expiresAt: 'x' })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.hrTraining.create).not.toHaveBeenCalled();
  });

  it('lists every enrolment with who it is, not only the completed ones', async () => {
    const { service, prisma } = make();
    await service.listTrainings(ORG);
    const { enrollments } = prisma.hrTraining.findMany.mock.calls[0][0].include;
    expect(enrollments.where).toBeUndefined();
    expect(enrollments.select).toMatchObject({ userId: true, status: true, user: { select: { firstName: true, lastName: true } } });
  });

  it('offers only names of current people of the organisation for enrolment', async () => {
    const { service, prisma } = make();
    prisma.user.findMany = jest.fn().mockResolvedValue([]);
    await service.listEnrollableUsers(ORG);
    const query = prisma.user.findMany.mock.calls[0][0];
    expect(query.where).toEqual({ organizationId: ORG, status: { in: ['ACTIVE', 'INVITED'] } });
    expect(query.select).toEqual({ id: true, firstName: true, lastName: true });
  });
});
