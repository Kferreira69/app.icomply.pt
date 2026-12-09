import { BadRequestException } from '@nestjs/common';
import { RegulatoryChangeService } from '../regulatory-change.service';

const ORG = 'org-1';
const echo = async ({ data }: any) => ({ id: 'x', ...data });
const DAY = 24 * 60 * 60 * 1000;

function make() {
  const prisma: any = {
    regulatoryChange: {
      findMany: jest.fn().mockResolvedValue([]),
      groupBy: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockImplementation(echo),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockImplementation(echo),
    },
    complianceCalendarItem: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockImplementation(echo),
    },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u2' }) },
  };
  return { service: new RegulatoryChangeService(prisma), prisma };
}

describe('regulatory change dashboard', () => {
  it('the totals count every change, not the few that are listed', async () => {
    const { service, prisma } = make();
    prisma.regulatoryChange.groupBy.mockResolvedValue([
      { status: 'DETECTED', _count: { _all: 70 } },
      { status: 'IMPLEMENTED', _count: { _all: 20 } },
      { status: 'NOT_APPLICABLE', _count: { _all: 10 } },
    ]);
    prisma.regulatoryChange.count.mockResolvedValue(33);
    const result = await service.getDashboard(ORG);
    expect(result.summary).toMatchObject({ totalChanges: 100, openChanges: 70, criticalChanges: 33 });
    expect(result.byStatus).toEqual({ DETECTED: 70, IMPLEMENTED: 20, NOT_APPLICABLE: 10 });
    expect(prisma.regulatoryChange.findMany.mock.calls[0][0].take).toBe(10);
    expect(prisma.regulatoryChange.count.mock.calls[0][0].where.impact).toEqual({ in: ['HIGH', 'CRITICAL'] });
  });

  it('completed and cancelled deadlines are neither upcoming nor late; one dated today is still ahead', async () => {
    const { service, prisma } = make();
    const now = new Date();
    const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    prisma.complianceCalendarItem.findMany.mockResolvedValue([
      { id: 'late', status: 'PENDING', eventDate: new Date(todayStart.getTime() - 3 * DAY) },
      { id: 'late-done', status: 'COMPLETED', eventDate: new Date(todayStart.getTime() - 3 * DAY) },
      { id: 'today', status: 'PENDING', eventDate: todayStart },
      { id: 'soon', status: 'UPCOMING', eventDate: new Date(now.getTime() + 5 * DAY) },
      { id: 'soon-cancelled', status: 'CANCELLED', eventDate: new Date(now.getTime() + 5 * DAY) },
      { id: 'far', status: 'PENDING', eventDate: new Date(now.getTime() + 90 * DAY) },
    ]);
    const result = await service.getDashboard(ORG);
    expect(result.overdueCalendar.map((i: any) => i.id)).toEqual(['late']);
    expect(result.upcomingCalendar.map((i: any) => i.id).sort()).toEqual(['soon', 'today']);
    expect(result.summary).toMatchObject({ overdueItems: 1, upcomingDeadlines: 2 });
  });
});

describe('regulatory change lists and references', () => {
  it('filters are plain, known values', async () => {
    const { service, prisma } = make();
    await expect(service.listChanges(ORG, { in: ['DETECTED'] } as any)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.listChanges(ORG, undefined, 'ENORMOUS')).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.regulatoryChange.findMany).not.toHaveBeenCalled();
    await service.listChanges(ORG, 'DETECTED', 'HIGH');
    expect(prisma.regulatoryChange.findMany.mock.calls[0][0].where).toMatchObject({ organizationId: ORG, status: 'DETECTED', impact: 'HIGH' });
  });

  it('a reference already used in the organisation is not given again', async () => {
    const { service, prisma } = make();
    prisma.regulatoryChange.findFirst.mockResolvedValueOnce({ id: 'taken' }).mockResolvedValue(null);
    await service.createChange(ORG, 'u1', { title: 'T', source: 'S' });
    expect(prisma.regulatoryChange.findFirst).toHaveBeenCalledTimes(2);
    expect(prisma.regulatoryChange.create.mock.calls[0][0].data.referenceId).toMatch(/^REG-\d{6}$/);
  });
});

describe('dates follow the status', () => {
  const T = new Date('2026-01-01');

  it('a verified change was also implemented', async () => {
    const { service, prisma } = make();
    prisma.regulatoryChange.findFirst.mockResolvedValue({ id: 'c1', status: 'IMPLEMENTATION_PLANNED', implementedAt: null, verifiedAt: null });
    await service.updateChange(ORG, 'c1', { status: 'VERIFIED' });
    const data = prisma.regulatoryChange.update.mock.calls[0][0].data;
    expect(data.implementedAt).toBeInstanceOf(Date);
    expect(data.verifiedAt).toBeInstanceOf(Date);
  });

  it('saving a verified change again keeps its dates', async () => {
    const { service, prisma } = make();
    prisma.regulatoryChange.findFirst.mockResolvedValue({ id: 'c1', status: 'VERIFIED', implementedAt: T, verifiedAt: T });
    await service.updateChange(ORG, 'c1', { status: 'VERIFIED' });
    const data = prisma.regulatoryChange.update.mock.calls[0][0].data;
    expect(data).not.toHaveProperty('implementedAt');
    expect(data).not.toHaveProperty('verifiedAt');
  });

  it('a change taken back loses the dates of the stages it is no longer in', async () => {
    const { service, prisma } = make();
    prisma.regulatoryChange.findFirst.mockResolvedValue({ id: 'c1', status: 'VERIFIED', implementedAt: T, verifiedAt: T });
    await service.updateChange(ORG, 'c1', { status: 'IMPLEMENTED' });
    expect(prisma.regulatoryChange.update.mock.calls[0][0].data).toMatchObject({ verifiedAt: null });
    expect(prisma.regulatoryChange.update.mock.calls[0][0].data).not.toHaveProperty('implementedAt');
    await service.updateChange(ORG, 'c1', { status: 'UNDER_ANALYSIS' });
    expect(prisma.regulatoryChange.update.mock.calls[1][0].data).toMatchObject({ implementedAt: null, verifiedAt: null });
  });

  it('a reopened calendar item is no longer completed', async () => {
    const { service, prisma } = make();
    prisma.complianceCalendarItem.findFirst.mockResolvedValue({ id: 'i1', status: 'COMPLETED', completedAt: T });
    await service.updateCalendarItem(ORG, 'i1', { status: 'PENDING' });
    expect(prisma.complianceCalendarItem.update.mock.calls[0][0].data).toMatchObject({ status: 'PENDING', completedAt: null });
  });
});
