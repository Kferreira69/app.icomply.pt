import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ManagementBodyService } from '../management-body.service';

const ORG = 'org-1';

function make() {
  const prisma: any = {
    managementBodyMember: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'm', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'm', ...data })),
    },
    managementBodyAction: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'a', ...data })),
      update: jest.fn().mockResolvedValue({}),
    },
    meeting: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'mt', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'mt', ...data })),
    },
    meetingDecision: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'd', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'd', ...data })),
    },
    meetingAttendance: { upsert: jest.fn().mockResolvedValue({}) },
    user: { findFirst: jest.fn().mockResolvedValue({ firstName: 'A', lastName: 'B' }) },
  };
  return { service: new ManagementBodyService(prisma), prisma };
}

const extra = { organizationId: 'extra-org', id: 'extra-id', createdAt: '2000-01-01', updatedAt: '2000-01-01', memberId: 'extra-member', acknowledgedAt: '2000-01-01' };

describe('ManagementBodyService input handling', () => {
  describe('members', () => {
    it('create: organisation comes from the session; only name/title/email/isActive are accepted', async () => {
      const { service, prisma } = make();
      await service.addMember(ORG, { ...extra, name: ' Ana ', title: 'CEO', email: 'ana@x.pt', isActive: false });
      expect(prisma.managementBodyMember.create.mock.calls[0][0].data).toEqual({
        name: 'Ana', title: 'CEO', email: 'ana@x.pt', isActive: false, organizationId: ORG,
      });
    });

    it('create: name and title are required, email must be valid', async () => {
      const { service, prisma } = make();
      await expect(service.addMember(ORG, { title: 'CEO' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.addMember(ORG, { name: 'Ana' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.addMember(ORG, { name: 'Ana', title: 'CEO', email: 'nope' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.addMember(ORG, { name: 'Ana', title: 'CEO', isActive: 'yes' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.addMember(ORG, null)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.managementBodyMember.create).not.toHaveBeenCalled();
      // an empty e-mail (the page sends '') is fine and stored as null
      await service.addMember(ORG, { name: 'Ana', title: 'CEO', email: '' });
      expect(prisma.managementBodyMember.create.mock.calls[0][0].data.email).toBeNull();
    });

    it('update: org-scoped lookup, foreign member -> 404, protected fields dropped', async () => {
      const { service, prisma } = make();
      await expect(service.updateMember('m1', ORG, { name: 'x' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.managementBodyMember.findFirst.mock.calls[0][0].where).toEqual({ id: 'm1', organizationId: ORG });

      prisma.managementBodyMember.findFirst.mockResolvedValue({ id: 'm1' });
      await service.updateMember('m1', ORG, { ...extra, title: 'CFO' });
      const call = prisma.managementBodyMember.update.mock.calls[0][0];
      expect(call.where).toEqual({ id: 'm1' });
      expect(call.data).toEqual({ title: 'CFO' });
      await expect(service.updateMember('m1', ORG, { name: '' })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('actions', () => {
    it('create: member is verified inside the organisation and taken from the URL, not the body', async () => {
      const { service, prisma } = make();
      await expect(service.addAction('m1', ORG, { title: 'T' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.managementBodyMember.findFirst.mock.calls[0][0].where).toEqual({ id: 'm1', organizationId: ORG });
      expect(prisma.managementBodyAction.create).not.toHaveBeenCalled();

      prisma.managementBodyMember.findFirst.mockResolvedValue({ id: 'm1' });
      await service.addAction('m1', ORG, { ...extra, type: 'TRAINING', title: ' T ', framework: 'NIS2', description: '', documentUrl: 'https://x.pt/doc' });
      const data = prisma.managementBodyAction.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ memberId: 'm1', type: 'TRAINING', title: 'T', framework: 'NIS2', description: null, documentUrl: 'https://x.pt/doc' });
      for (const k of ['id', 'acknowledgedAt', 'createdAt', 'organizationId']) expect(data).not.toHaveProperty(k);
    });

    it('create: invalid type, missing title and non-http links are rejected', async () => {
      const { service, prisma } = make();
      prisma.managementBodyMember.findFirst.mockResolvedValue({ id: 'm1' });
      await expect(service.addAction('m1', ORG, { type: 'X', title: 'T' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.addAction('m1', ORG, { type: 'REVIEW' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.addAction('m1', ORG, { title: 'T', documentUrl: 'javascript:alert(1)' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.addAction('m1', ORG, { title: 'T', documentUrl: 'not a url' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.managementBodyAction.create).not.toHaveBeenCalled();
    });

    it('acknowledge: scoped through the member organisation', async () => {
      const { service, prisma } = make();
      await expect(service.acknowledgeAction('a1', ORG)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.managementBodyAction.findFirst.mock.calls[0][0].where).toEqual({ id: 'a1', member: { organizationId: ORG } });
    });
  });

  describe('meetings (DTO-validated, still re-checked in the service)', () => {
    it('create: organisation and creator come from the session', async () => {
      const { service, prisma } = make();
      await service.createMeeting(ORG, 'u1', { ...extra, title: 'T', scheduledAt: '2030-01-01T10:00:00Z', createdById: 'extra' } as any);
      const data = prisma.meeting.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ organizationId: ORG, createdById: 'u1', title: 'T', type: 'ORDINARY', quorumRequired: 0 });
      expect(data.scheduledAt).toBeInstanceOf(Date);
      for (const k of ['id', 'minutes', 'status']) expect(data).not.toHaveProperty(k);
    });

    it('update: org-scoped, only editable fields reach prisma, enums/dates/urls validated', async () => {
      const { service, prisma } = make();
      await expect(service.updateMeeting('mt1', ORG, { title: 'x' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.meeting.findFirst.mock.calls[0][0].where).toEqual({ id: 'mt1', organizationId: ORG });

      prisma.meeting.findFirst.mockResolvedValue({ id: 'mt1' });
      await service.updateMeeting('mt1', ORG, { ...extra, status: 'CANCELLED', createdById: 'extra', minutes: 'forged', location: 'HQ' } as any);
      const data = prisma.meeting.update.mock.calls[0][0].data;
      expect(data).toEqual({ status: 'CANCELLED', location: 'HQ' });
      await expect(service.updateMeeting('mt1', ORG, { status: 'DONE' } as any)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateMeeting('mt1', ORG, { scheduledAt: 'x' } as any)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateMeeting('mt1', ORG, { quorumRequired: -1 } as any)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateMeeting('mt1', ORG, { videoUrl: 'javascript:alert(1)' } as any)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('minutes: must be text of bounded size', async () => {
      const { service, prisma } = make();
      prisma.meeting.findFirst.mockResolvedValue({ id: 'mt1' });
      await expect(service.saveMinutes('mt1', ORG, { extra: true } as any)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.saveMinutes('mt1', ORG, 'x'.repeat(200_001))).rejects.toBeInstanceOf(BadRequestException);
      await service.saveMinutes('mt1', ORG, 'ata');
      expect(prisma.meeting.update.mock.calls[0][0].data).toMatchObject({ minutes: 'ata', status: 'COMPLETED' });
    });

    it('attendance: the user must belong to the organisation and the status must be valid', async () => {
      const { service, prisma } = make();
      prisma.meeting.findFirst.mockResolvedValue({ id: 'mt1' });
      await service.updateAttendance('mt1', ORG, 'u1', 'REMOTE');
      expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({ id: 'u1', organizationId: ORG });
      expect(prisma.meetingAttendance.upsert.mock.calls[0][0].create).toMatchObject({ meetingId: 'mt1', userId: 'u1', name: 'A B', status: 'REMOTE' });

      await expect(service.updateAttendance('mt1', ORG, 'u1', 'HACKED' as any)).rejects.toBeInstanceOf(BadRequestException);
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.updateAttendance('mt1', ORG, 'stranger', 'PRESENT')).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.meetingAttendance.upsert).toHaveBeenCalledTimes(1);
    });
  });

  describe('decisions', () => {
    it('create: meeting verified in the organisation, meetingId comes from the URL', async () => {
      const { service, prisma } = make();
      await expect(service.addDecision('mt1', ORG, { text: 'T' })).rejects.toBeInstanceOf(NotFoundException);
      prisma.meeting.findFirst.mockResolvedValue({ id: 'mt1' });
      await service.addDecision('mt1', ORG, { ...extra, text: 'T', deadline: '2030-05-05' } as any);
      const data = prisma.meetingDecision.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ meetingId: 'mt1', text: 'T' });
      expect(data.deadline).toBeInstanceOf(Date);
      for (const k of ['id', 'status', 'organizationId', 'createdAt']) expect(data).not.toHaveProperty(k);
    });

    it('update: scoped through the meeting organisation; only editable fields; enums/dates validated', async () => {
      const { service, prisma } = make();
      await expect(service.updateDecision('d1', ORG, { text: 'x' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.meetingDecision.findFirst.mock.calls[0][0].where).toEqual({ id: 'd1', meeting: { organizationId: ORG } });

      prisma.meetingDecision.findFirst.mockResolvedValue({ id: 'd1' });
      await service.updateDecision('d1', ORG, { ...extra, meetingId: 'other', status: 'COMPLETED' } as any);
      expect(prisma.meetingDecision.update.mock.calls[0][0].data).toEqual({ status: 'COMPLETED' });
      await expect(service.updateDecision('d1', ORG, { status: 'DONE' } as any)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateDecision('d1', ORG, { deadline: 'soon' } as any)).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
