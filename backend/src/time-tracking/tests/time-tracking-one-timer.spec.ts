import { TimeTrackingService } from '../time-tracking.service';

const clash = () => Object.assign(new Error('unique'), { code: 'P2002' });

const setup = () => {
  const timeEntry = {
    findFirst: jest.fn().mockResolvedValue(null),
    create: jest.fn(async ({ data }: any) => ({ id: 'e1', ...data })),
    update: jest.fn(async ({ data }: any) => data),
    updateMany: jest.fn(async () => ({ count: 0 })),
  };
  const prisma: any = { task: { findFirst: jest.fn().mockResolvedValue({ id: 't1' }) }, timeEntry };
  return { timeEntry, service: new TimeTrackingService(prisma) };
};

describe('one running timer per user', () => {
  it('a running timer carries the key of its user, a stopped one does not', async () => {
    const { service, timeEntry } = setup();
    await service.startTimer({ taskId: 't1' } as any, 'u1', 'o1');
    expect(timeEntry.create.mock.calls[0][0].data.runningKey).toBe('o1:u1');

    timeEntry.findFirst.mockResolvedValue({ id: 'e1', startedAt: new Date(), endedAt: null });
    await service.stopTimer('e1', 'u1', 'o1');
    expect(timeEntry.update.mock.calls[0][0].data.runningKey).toBeNull();
  });

  it('of two starts at the same moment, the second is told about the first', async () => {
    const { service, timeEntry } = setup();
    timeEntry.findFirst.mockResolvedValueOnce(null).mockResolvedValue({ id: 'e-first' });
    timeEntry.create.mockRejectedValue(clash());
    await expect(service.startTimer({ taskId: 't1' } as any, 'u1', 'o1'))
      .rejects.toThrow('You already have a running timer (entry e-first)');
    expect(timeEntry.create).toHaveBeenCalledTimes(1);
  });
});
