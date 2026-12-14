import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { ManagementBodyService } from '../management-body.service';

const ORG = 'org-1';

function make() {
  const prisma: any = {
    managementBodyMember: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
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
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    meetingDecision: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'd', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'd', ...data })),
    },
    meetingAttendance: {
      upsert: jest.fn().mockResolvedValue({}),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockResolvedValue({}),
    },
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
      const { where, data } = prisma.meeting.updateMany.mock.calls[0][0];
      expect(where).toEqual({ id: 'mt1', organizationId: ORG });
      expect(data).toEqual({ minutes: 'ata', minutesSavedAt: expect.any(Date) });
    });

    it('minutes: what someone else saved in the meantime is not overwritten', async () => {
      const { service, prisma } = make();
      const saved = new Date('2030-01-02T10:00:00Z');
      prisma.meeting.findFirst.mockResolvedValue({ id: 'mt1', minutesSavedAt: saved });
      await expect(service.saveMinutes('mt1', ORG, 'minha', null)).rejects.toBeInstanceOf(ConflictException);
      await expect(service.saveMinutes('mt1', ORG, 'minha', '2030-01-01T10:00:00Z')).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.meeting.updateMany).not.toHaveBeenCalled();

      await service.saveMinutes('mt1', ORG, 'minha', saved.toISOString());
      expect(prisma.meeting.updateMany.mock.calls[0][0].where).toEqual({ id: 'mt1', organizationId: ORG, minutesSavedAt: saved });

      prisma.meeting.updateMany.mockResolvedValue({ count: 0 }); // saved between the read and the write
      await expect(service.saveMinutes('mt1', ORG, 'minha', saved.toISOString())).rejects.toBeInstanceOf(ConflictException);
    });

    it('agenda: the items keep what was discussed, and the plain text follows them', async () => {
      const { service, prisma } = make();
      prisma.meeting.findFirst.mockResolvedValue({ id: 'mt1', agenda: 'A\nB' });
      expect((await service.getMeeting('mt1', ORG)).agendaItems).toEqual([{ text: 'A', discussed: false }, { text: 'B', discussed: false }]);

      await service.updateMeeting('mt1', ORG, { agendaItems: [{ text: 'A', discussed: true }, { text: '  ' }, { text: 'B' }] } as any);
      expect(prisma.meeting.update.mock.calls[0][0].data).toEqual({
        agenda: 'A\nB',
        agendaItems: [{ text: 'A', discussed: true }, { text: 'B', discussed: false }],
      });
    });

    it('invitees: members of another organisation are refused', async () => {
      const { service, prisma } = make();
      await expect(
        service.createMeeting(ORG, 'u1', { title: 'T', scheduledAt: '2030-01-01', invitees: [{ name: 'X', memberId: 'other' }] } as any),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.managementBodyMember.findMany.mock.calls[0][0].where).toEqual({ organizationId: ORG, id: { in: ['other'] } });
      expect(prisma.meeting.create).not.toHaveBeenCalled();
    });

    it('invitees: changing the list keeps the attendance of those who stay', async () => {
      const { service, prisma } = make();
      prisma.meeting.findFirst.mockResolvedValue({
        id: 'mt1',
        attendances: [
          { id: 'a1', name: 'Ana', memberId: 'm1', status: 'PRESENT' },
          { id: 'a2', name: 'Rui', memberId: null, status: 'REMOTE' },
          { id: 'a3', name: 'Eva', memberId: null, status: 'ABSENT' },
        ],
      });
      prisma.managementBodyMember.findMany.mockResolvedValue([{ id: 'm1' }]);
      await service.updateMeeting('mt1', ORG, { invitees: [{ memberId: 'm1', name: 'Ana Silva' }, { name: 'Rui' }, { name: 'Zé' }] } as any);
      const changes = prisma.meeting.update.mock.calls[0][0].data.attendances;
      expect(changes.deleteMany).toEqual({ id: { in: ['a3'] } });
      expect(changes.update).toEqual([
        { where: { id: 'a1' }, data: { name: 'Ana Silva', memberId: 'm1' } },
        { where: { id: 'a2' }, data: { name: 'Rui', memberId: null } },
      ]);
      expect(changes.create).toEqual([{ name: 'Zé', memberId: null }]);
    });

    it('attendee: scoped to the meeting and the organisation', async () => {
      const { service, prisma } = make();
      await expect(service.updateAttendee('mt1', ORG, 'a1', 'PRESENT')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.meetingAttendance.findFirst.mock.calls[0][0].where).toEqual({ id: 'a1', meetingId: 'mt1', meeting: { organizationId: ORG } });
      prisma.meetingAttendance.findFirst.mockResolvedValue({ id: 'a1' });
      await service.updateAttendee('mt1', ORG, 'a1', 'PRESENT');
      expect(prisma.meetingAttendance.update).toHaveBeenCalledWith({ where: { id: 'a1' }, data: { status: 'PRESENT' } });
      await expect(service.updateAttendee('mt1', ORG, 'a1', 'PRESENTE' as any)).rejects.toBeInstanceOf(BadRequestException);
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

  describe('import of the meetings kept in a browser', () => {
    const local = {
      id: 'mtg-abc',
      title: 'Reunião trimestral',
      date: '2026-03-10T10:00:00.000Z',
      type: 'COMISSAO',
      status: 'CONCLUIDA',
      location: 'Sala 1',
      videoUrl: 'sala zoom 4',
      agenda: [{ id: '1', text: 'Riscos', discussed: true }, { id: '2', text: 'Orçamento', discussed: false }],
      minutes: 'Aprovado.',
      minutesSavedAt: '2026-03-10T12:00:00.000Z',
      notes: 'nota',
      invitedNames: ['Ana', 'Eva'],
      attendees: [{ name: 'Ana', status: 'PRESENTE' }, { name: 'Rui', status: 'REMOTO' }],
      decisions: [
        { id: 'dec-1', text: 'Aprovar plano', responsible: 'Ana', deadline: '2026-04-01', status: 'EM_CURSO', meetingId: 'mtg-abc' },
        { id: 'dec-2', text: 'Rever seguro', responsible: '', deadline: '', status: 'PENDENTE', meetingId: 'mtg-abc' },
      ],
      organizationId: 'extra-org',
    };

    it('keeps everything that was recorded, in the organisation of the session', async () => {
      const { service, prisma } = make();
      prisma.managementBodyMember.findMany.mockResolvedValue([{ id: 'm1', name: 'Ana' }]);
      await expect(service.importMeeting(ORG, 'u1', local)).resolves.toEqual({ id: 'mt', imported: true });
      const data = prisma.meeting.create.mock.calls[0][0].data;
      expect(data).toMatchObject({
        organizationId: ORG,
        createdById: 'u1',
        importKey: 'mtg-abc',
        title: 'Reunião trimestral',
        type: 'COMMITTEE',
        status: 'COMPLETED',
        location: 'Sala 1',
        videoUrl: null,
        notes: 'nota\n\nLink: sala zoom 4',
        agenda: 'Riscos\nOrçamento',
        agendaItems: [{ text: 'Riscos', discussed: true }, { text: 'Orçamento', discussed: false }],
        minutes: 'Aprovado.',
        minutesSavedAt: new Date('2026-03-10T12:00:00.000Z'),
        scheduledAt: new Date('2026-03-10T10:00:00.000Z'),
      });
      expect(data.attendances.create).toEqual([
        { name: 'Ana', status: 'PRESENT', memberId: 'm1' },
        { name: 'Rui', status: 'REMOTE', memberId: null },
        { name: 'Eva', status: 'ABSENT', memberId: null },
      ]);
      expect(data.decisions.create).toMatchObject([
        { text: 'Aprovar plano', responsible: 'Ana', deadline: new Date('2026-04-01'), status: 'IN_PROGRESS' },
        { text: 'Rever seguro', responsible: null, deadline: null, status: 'PENDING' },
      ]);
      expect(data.decisions.create[0].createdAt.getTime()).toBeLessThan(data.decisions.create[1].createdAt.getTime());
    });

    it('sending the same record again creates nothing', async () => {
      const { service, prisma } = make();
      prisma.meeting.findFirst.mockResolvedValue({ id: 'already' });
      await expect(service.importMeeting(ORG, 'u1', local)).resolves.toEqual({ id: 'already', imported: false });
      expect(prisma.meeting.findFirst.mock.calls[0][0].where).toEqual({ organizationId: ORG, importKey: 'mtg-abc' });
      expect(prisma.meeting.create).not.toHaveBeenCalled();
    });

    it('two requests at the same time: the loser reports the existing record', async () => {
      const { service, prisma } = make();
      prisma.meeting.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'first' });
      prisma.meeting.create.mockRejectedValue(Object.assign(new Error('unique'), { code: 'P2002' }));
      await expect(service.importMeeting(ORG, 'u1', local)).resolves.toEqual({ id: 'first', imported: false });
    });

    it('a record that cannot be read is refused, never half stored', async () => {
      const { service, prisma } = make();
      for (const broken of [{ ...local, id: '' }, { ...local, date: 'ontem' }, { ...local, decisions: [{ text: '' }] }, 'x']) {
        await expect(service.importMeeting(ORG, 'u1', broken)).rejects.toBeInstanceOf(BadRequestException);
      }
      expect(prisma.meeting.create).not.toHaveBeenCalled();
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
