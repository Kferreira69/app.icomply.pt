import { BadRequestException } from '@nestjs/common';
import { ManagementBodyService } from '../management-body.service';

const ORG = 'org-1';

function make() {
  const prisma: any = {
    managementBodyAction: {
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'a', ...data })),
    },
    meeting: {
      findFirst: jest.fn().mockResolvedValue({ id: 'mt1', status: 'SCHEDULED' }),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'mt1', ...data })),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    meetingDecision: { findMany: jest.fn().mockResolvedValue([]) },
  };
  return { service: new ManagementBodyService(prisma), prisma };
}

describe('acknowledging an action', () => {
  it('the first time is dated; acknowledging again keeps that date', async () => {
    const { service, prisma } = make();
    prisma.managementBodyAction.findFirst.mockResolvedValue({ id: 'a1', acknowledgedAt: null });
    await service.acknowledgeAction('a1', ORG);
    expect(prisma.managementBodyAction.update.mock.calls[0][0].data.acknowledgedAt).toBeInstanceOf(Date);

    const first = new Date('2026-03-01T10:00:00Z');
    prisma.managementBodyAction.findFirst.mockResolvedValue({ id: 'a1', acknowledgedAt: first });
    const again = await service.acknowledgeAction('a1', ORG);
    expect(again.acknowledgedAt).toBe(first);
    expect(prisma.managementBodyAction.update).toHaveBeenCalledTimes(1);
  });
});

describe('minutes', () => {
  it('a cancelled meeting does not come back to life as completed', async () => {
    const { service, prisma } = make();
    prisma.meeting.findFirst.mockResolvedValue({ id: 'mt1', status: 'CANCELLED' });
    await expect(service.saveMinutes('mt1', ORG, 'ata')).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.meeting.updateMany).not.toHaveBeenCalled();
  });

  it('the NUL character, which the database does not store, is dropped', async () => {
    const { service, prisma } = make();
    await service.saveMinutes('mt1', ORG, 'a\u0000b');
    expect(prisma.meeting.updateMany.mock.calls[0][0].data.minutes).toBe('ab');
  });
});

describe('list filters', () => {
  it('meetings and decisions only accept plain, known values', async () => {
    const { service, prisma } = make();
    await expect(service.getMeetings(ORG, { status: { contains: 'x' } as any })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.getMeetings(ORG, { type: 'PARTY' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.getDecisions(ORG, { status: ['PENDING'] as any })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.meeting.findMany).not.toHaveBeenCalled();
    expect(prisma.meetingDecision.findMany).not.toHaveBeenCalled();

    await service.getMeetings(ORG, { status: 'SCHEDULED', type: '' });
    expect(prisma.meeting.findMany.mock.calls[0][0].where).toEqual({ organizationId: ORG, status: 'SCHEDULED' });
  });
});
