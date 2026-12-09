import { BadRequestException } from '@nestjs/common';
import { TimeTrackingService } from '../time-tracking.service';

function setup() {
  const prisma = {
    task: { findFirst: jest.fn().mockResolvedValue({ id: 't1' }) },
    timeEntry: {
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(async ({ data }: any) => ({ id: 'e1', ...data })),
    },
  };
  return { prisma, service: new TimeTrackingService(prisma as any) };
}

describe('TimeTrackingService.getMyTimeEntries', () => {
  it('keeps the page and the page size within bounds', async () => {
    const { prisma, service } = setup();
    expect(await service.getMyTimeEntries('u1', 'o1', -2, 10_000)).toMatchObject({ page: 1, limit: 100 });
    expect(prisma.timeEntry.findMany.mock.calls[0][0]).toMatchObject({ skip: 0, take: 100 });
    await service.getMyTimeEntries('u1', 'o1', 2, -5);
    expect(prisma.timeEntry.findMany.mock.calls[1][0]).toMatchObject({ skip: 1, take: 1 });
  });
});

describe('TimeTrackingService.createManualEntry', () => {
  const entry = (startedAt: string, endedAt: string) => ({ taskId: 't1', startedAt, endedAt } as any);

  it('saves a normal entry', async () => {
    const { prisma, service } = setup();
    await service.createManualEntry(entry('2027-01-10T09:00:00Z', '2027-01-10T11:30:00Z'), 'u1', 'o1');
    expect(prisma.timeEntry.create.mock.calls[0][0].data.durationMinutes).toBe(150);
  });

  it('refuses an entry that lasts for years, instead of overflowing the column', async () => {
    const { prisma, service } = setup();
    await expect(service.createManualEntry(entry('1900-01-01T00:00:00Z', '2900-01-01T00:00:00Z'), 'u1', 'o1'))
      .rejects.toThrow(BadRequestException);
    expect(prisma.timeEntry.create).not.toHaveBeenCalled();
  });
});
