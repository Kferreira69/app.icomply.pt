import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { date, intBetween, oneOf, required, text, webUrl } from '../common/utils/input';
import { queryEnum } from '../common/utils/query';
import { CreateMeetingDto } from './dto/create-meeting.dto';
import { UpdateMeetingDto } from './dto/update-meeting.dto';
import { CreateDecisionDto } from './dto/create-decision.dto';
import { UpdateDecisionDto } from './dto/update-decision.dto';
import { fromBrowserMeeting, MAX_AGENDA_ITEMS, MAX_ATTENDEES, MAX_MINUTES } from './browser-import';

export type AttendanceStatus = 'PRESENT' | 'REMOTE' | 'ABSENT';

export const ATTENDANCE_STATUSES = ['PRESENT', 'REMOTE', 'ABSENT'] as const;
export const MEETING_TYPES = ['ORDINARY', 'EXTRAORDINARY', 'COMMITTEE'] as const;
export const MEETING_STATUSES = ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const;
export const DECISION_STATUSES = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const;
export const ACTION_TYPES = ['APPROVAL', 'AWARENESS', 'TRAINING', 'REVIEW', 'SIGN_OFF'] as const;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Members and actions are typed `any` in the controller, so the ValidationPipe cannot whitelist them. */
const asBody = (dto: unknown): Record<string, any> => {
  if (dto === null || typeof dto !== 'object' || Array.isArray(dto)) throw new BadRequestException('Corpo do pedido inválido');
  return dto as Record<string, any>;
};
const has = (body: Record<string, any>, key: string) => body[key] !== undefined;

const MEETING_INCLUDE = {
  createdBy: { select: { id: true, firstName: true, lastName: true, email: true } },
  attendances: { include: { user: { select: { id: true, firstName: true, lastName: true } } }, orderBy: { name: 'asc' } },
  decisions: { orderBy: { createdAt: 'asc' } },
};

const agendaLines = (agenda: string | null | undefined) =>
  (agenda ?? '').split('\n').map(line => line.trim()).filter(Boolean).map(line => ({ text: line, discussed: false }));

/** Meetings written before `agendaItems` existed only have the agenda text. */
const present = (meeting: any) => ({
  ...meeting,
  agendaItems: Array.isArray(meeting.agendaItems) ? meeting.agendaItems : agendaLines(meeting.agenda),
});

const agendaList = (v: unknown) => {
  if (!Array.isArray(v)) throw new BadRequestException('Agenda deve ser uma lista');
  if (v.length > MAX_AGENDA_ITEMS) throw new BadRequestException(`Agenda: no máximo ${MAX_AGENDA_ITEMS} itens`);
  return v
    .map(item => ({ text: text(item?.text, 2000)?.replace(/\s*[\r\n]+\s*/g, ' ') ?? '', discussed: item?.discussed === true }))
    .filter(item => item.text);
};

type Invitee = { id: string | null; memberId: string | null; name: string };

@Injectable()
export class ManagementBodyService {
  constructor(private prisma: PrismaService) {}

  // ─── Members ────────────────────────────────────────────────

  async getMembers(organizationId: string) {
    return (this.prisma as any).managementBodyMember.findMany({
      where: { organizationId, isActive: true },
      include: { actions: { orderBy: { createdAt: 'desc' } } },
      orderBy: { name: 'asc' },
    });
  }

  /** Editable columns of a member; organisation and timestamps are server-controlled. */
  private memberFields(dto: unknown, creating: boolean) {
    const body = asBody(dto);
    const data: any = {};
    if (creating || has(body, 'name')) data.name = required(body.name, 'Nome', 300);
    if (creating || has(body, 'title')) data.title = required(body.title, 'Cargo', 300);
    if (has(body, 'email')) {
      const email = text(body.email, 320);
      if (email && !EMAIL_RE.test(email)) throw new BadRequestException('Email inválido');
      data.email = email;
    }
    if (has(body, 'isActive')) {
      if (typeof body.isActive !== 'boolean') throw new BadRequestException('isActive deve ser verdadeiro ou falso');
      data.isActive = body.isActive;
    }
    return data;
  }

  async addMember(organizationId: string, dto: any) {
    const data = this.memberFields(dto, true);
    return (this.prisma as any).managementBodyMember.create({ data: { ...data, organizationId } });
  }

  async updateMember(id: string, organizationId: string, dto: any) {
    const m = await (this.prisma as any).managementBodyMember.findFirst({ where: { id, organizationId } });
    if (!m) throw new NotFoundException();
    const data = this.memberFields(dto, false);
    return (this.prisma as any).managementBodyMember.update({ where: { id }, data });
  }

  async removeMember(id: string, organizationId: string) {
    const m = await (this.prisma as any).managementBodyMember.findFirst({ where: { id, organizationId } });
    if (!m) throw new NotFoundException();
    return (this.prisma as any).managementBodyMember.update({ where: { id }, data: { isActive: false } });
  }

  async addAction(memberId: string, organizationId: string, dto: any) {
    const m = await (this.prisma as any).managementBodyMember.findFirst({ where: { id: memberId, organizationId } });
    if (!m) throw new NotFoundException();
    const body = asBody(dto);
    // `acknowledgedAt` is only set through the acknowledge endpoint; `memberId` comes from the URL.
    const data = {
      type: oneOf(body.type ?? 'APPROVAL', ACTION_TYPES, 'Tipo de ação'),
      title: required(body.title, 'Título', 500),
      description: text(body.description, 10000),
      framework: text(body.framework, 100),
      documentUrl: webUrl(body.documentUrl, 'Link do documento'),
      evidenceRef: text(body.evidenceRef, 500),
    };
    return (this.prisma as any).managementBodyAction.create({ data: { ...data, memberId } });
  }

  async acknowledgeAction(actionId: string, organizationId: string) {
    const action = await (this.prisma as any).managementBodyAction.findFirst({
      where: { id: actionId, member: { organizationId } },
    });
    if (!action) throw new NotFoundException();
    // Acknowledging again keeps the date of the first time: it is the evidence of when it was read.
    if (action.acknowledgedAt) return action;
    return (this.prisma as any).managementBodyAction.update({ where: { id: actionId }, data: { acknowledgedAt: new Date() } });
  }

  async getLiabilitySummary(organizationId: string) {
    const members = await this.getMembers(organizationId);
    return members.map((m: any) => ({
      ...m,
      totalActions: m.actions.length,
      acknowledged: m.actions.filter((a: any) => a.acknowledgedAt).length,
      pending: m.actions.filter((a: any) => !a.acknowledgedAt).length,
      complianceRate: m.actions.length > 0
        ? Math.round((m.actions.filter((a: any) => a.acknowledgedAt).length / m.actions.length) * 100)
        : 0,
    }));
  }

  // ─── Meetings ────────────────────────────────────────────────

  async getMeetings(orgId: string, filters?: { status?: string; type?: string }) {
    const where: any = { organizationId: orgId };
    const status = queryEnum(filters?.status, MEETING_STATUSES, 'Estado');
    const type = queryEnum(filters?.type, MEETING_TYPES, 'Tipo');
    if (status) where.status = status;
    if (type)   where.type   = type;

    const meetings = await (this.prisma as any).meeting.findMany({
      where,
      include: MEETING_INCLUDE,
      orderBy: { scheduledAt: 'desc' },
    });
    return meetings.map(present);
  }

  async getMeeting(id: string, orgId: string) {
    const meeting = await (this.prisma as any).meeting.findFirst({
      where: { id, organizationId: orgId },
      include: MEETING_INCLUDE,
    });
    if (!meeting) throw new NotFoundException(`Meeting ${id} not found`);
    return present(meeting);
  }

  /** The DTO classes already whitelist the body; this still picks the fields explicitly and validates the values. */
  private meetingFields(dto: unknown, creating: boolean) {
    const body = asBody(dto);
    const data: any = {};
    if (creating || has(body, 'title')) data.title = required(body.title, 'Título', 300);
    if (has(body, 'type')) data.type = oneOf(body.type, MEETING_TYPES, 'Tipo');
    if (!creating && has(body, 'status')) data.status = oneOf(body.status, MEETING_STATUSES, 'Estado');
    if (creating || has(body, 'scheduledAt')) {
      const scheduledAt = date(body.scheduledAt, 'Data da reunião');
      if (!scheduledAt) throw new BadRequestException('Data da reunião é obrigatória');
      data.scheduledAt = scheduledAt;
    }
    if (has(body, 'location')) data.location = text(body.location, 500);
    if (has(body, 'videoUrl')) data.videoUrl = webUrl(body.videoUrl, 'Link de vídeo');
    if (has(body, 'agendaItems') && body.agendaItems !== null) {
      data.agendaItems = agendaList(body.agendaItems);
      data.agenda = data.agendaItems.map((item: { text: string }) => item.text).join('\n') || null;
    } else if (has(body, 'agenda')) {
      data.agenda = text(body.agenda, 20000);
      data.agendaItems = agendaLines(data.agenda);
    }
    if (has(body, 'notes')) data.notes = text(body.notes, 20000);
    if (has(body, 'quorumRequired')) data.quorumRequired = intBetween(body.quorumRequired, 0, 10000, 'Quórum');
    return data;
  }

  /** Who is invited. Members of the management body need not be users of the application. */
  private async invitees(orgId: string, dto: unknown): Promise<Invitee[] | null> {
    const raw = asBody(dto).invitees;
    if (raw === undefined || raw === null) return null;
    if (!Array.isArray(raw)) throw new BadRequestException('Convidados deve ser uma lista');
    if (raw.length > MAX_ATTENDEES) throw new BadRequestException(`Convidados: no máximo ${MAX_ATTENDEES} itens`);
    const invitees = raw.map(item => ({
      id: text(item?.id, 100),
      memberId: text(item?.memberId, 100),
      name: required(item?.name, 'Nome do convidado', 300),
    }));
    const memberIds = [...new Set(invitees.map(i => i.memberId).filter((x): x is string => !!x))];
    if (memberIds.length) {
      const found = await (this.prisma as any).managementBodyMember.findMany({
        where: { organizationId: orgId, id: { in: memberIds } },
        select: { id: true },
      });
      if (found.length !== memberIds.length) throw new BadRequestException('Membro inválido (não pertence à organização)');
    }
    return invitees;
  }

  /** Changes the invitation list while keeping the attendance already recorded for those who stay. */
  private inviteeChanges(attendances: any[], invitees: Invitee[]) {
    const free = [...attendances];
    const matched = new Map<Invitee, any>();
    const pass = (same: (row: any, invitee: Invitee) => boolean) => {
      for (const invitee of invitees) {
        if (matched.has(invitee)) continue;
        const i = free.findIndex(row => same(row, invitee));
        if (i >= 0) matched.set(invitee, free.splice(i, 1)[0]);
      }
    };
    pass((row, i) => row.id === i.id);
    pass((row, i) => !!i.memberId && row.memberId === i.memberId);
    pass((row, i) => row.name === i.name);
    return {
      deleteMany: { id: { in: free.map(row => row.id) } },
      update: [...matched].map(([i, row]) => ({ where: { id: row.id }, data: { name: i.name, memberId: i.memberId ?? row.memberId } })),
      create: invitees.filter(i => !matched.has(i)).map(i => ({ name: i.name, memberId: i.memberId })),
    };
  }

  async createMeeting(orgId: string, userId: string, dto: CreateMeetingDto) {
    const data = this.meetingFields(dto, true);
    const invitees = await this.invitees(orgId, dto);
    if (invitees?.length) data.attendances = { create: invitees.map(i => ({ name: i.name, memberId: i.memberId })) };
    const meeting = await (this.prisma as any).meeting.create({
      data: {
        ...data,
        type:           data.type ?? 'ORDINARY',
        quorumRequired: data.quorumRequired ?? 0,
        organizationId: orgId,
        createdById:    userId,
      },
      include: MEETING_INCLUDE,
    });
    return present(meeting);
  }

  async updateMeeting(id: string, orgId: string, dto: UpdateMeetingDto) {
    const current = await this.getMeeting(id, orgId); // throws if not found / wrong org
    const data = this.meetingFields(dto, false);
    const invitees = await this.invitees(orgId, dto);
    if (invitees) data.attendances = this.inviteeChanges(current.attendances ?? [], invitees);
    const meeting = await (this.prisma as any).meeting.update({ where: { id }, data, include: MEETING_INCLUDE });
    return present(meeting);
  }

  /** Brings one meeting kept only in a browser into the database. Sending it again creates nothing. */
  async importMeeting(orgId: string, userId: string, dto: unknown) {
    const { importKey, meeting, attendees, decisions } = fromBrowserMeeting(asBody(dto));
    const where = { organizationId: orgId, importKey };
    const existing = await (this.prisma as any).meeting.findFirst({ where, select: { id: true } });
    if (existing) return { id: existing.id, imported: false };

    const members = await (this.prisma as any).managementBodyMember.findMany({
      where: { organizationId: orgId },
      select: { id: true, name: true },
    });
    const memberByName = new Map<string, string>(members.map((m: any) => [m.name, m.id]));
    const now = Date.now();
    try {
      const created = await (this.prisma as any).meeting.create({
        data: {
          ...meeting,
          importKey,
          organizationId: orgId,
          createdById: userId,
          attendances: { create: attendees.map(a => ({ ...a, memberId: memberByName.get(a.name) ?? null })) },
          // One millisecond apart, so the decisions keep the order they were written in.
          decisions: { create: decisions.map((d, i) => ({ ...d, createdAt: new Date(now + i) })) },
        },
        select: { id: true },
      });
      return { id: created.id, imported: true };
    } catch (e: any) {
      if (e?.code !== 'P2002') throw e; // another request imported it in the meantime
      const other = await (this.prisma as any).meeting.findFirst({ where, select: { id: true } });
      if (!other) throw e;
      return { id: other.id, imported: false };
    }
  }

  async deleteMeeting(id: string, orgId: string) {
    await this.getMeeting(id, orgId);
    return (this.prisma as any).meeting.delete({ where: { id } });
  }

  async cancelMeeting(id: string, orgId: string) {
    await this.getMeeting(id, orgId);
    return (this.prisma as any).meeting.update({ where: { id }, data: { status: 'CANCELLED' } });
  }

  // ─── Minutes ─────────────────────────────────────────────────

  /**
   * `baseSavedAt` is the `minutesSavedAt` the editor started from (null when there were no minutes yet).
   * When sent, minutes saved by someone else in the meantime are not overwritten. The meeting status is
   * left as it is: saving a draft of the minutes does not conclude a meeting.
   */
  async saveMinutes(id: string, orgId: string, minutes: string, baseSavedAt?: unknown) {
    const current = await this.getMeeting(id, orgId);
    if (typeof minutes !== 'string') throw new BadRequestException('A ata deve ser texto');
    if (minutes.length > MAX_MINUTES) throw new BadRequestException(`A ata não pode exceder ${MAX_MINUTES} caracteres`);
    // Minutes of a meeting that did not take place are refused.
    if (current.status === 'CANCELLED') throw new BadRequestException('Reunião cancelada: não é possível guardar a ata');
    const where: any = { id, organizationId: orgId };
    const changed = () => new ConflictException('A ata foi alterada por outra pessoa. Carregue a versão atual antes de guardar.');
    if (baseSavedAt !== undefined) {
      const base = date(baseSavedAt, 'Data da ata')?.getTime() ?? null;
      if ((current.minutesSavedAt?.getTime() ?? null) !== base) throw changed();
      where.minutesSavedAt = current.minutesSavedAt ?? null;
    }
    const { count } = await (this.prisma as any).meeting.updateMany({ where, data: { minutes: minutes.replace(/\u0000/g, ''), minutesSavedAt: new Date() } }); // the database does not store NUL
    if (!count) throw changed();
    return this.getMeeting(id, orgId);
  }

  // ─── Attendance ───────────────────────────────────────────────

  async updateAttendance(meetingId: string, orgId: string, userId: string, status: AttendanceStatus) {
    await this.getMeeting(meetingId, orgId);
    const validStatus = oneOf(status, ATTENDANCE_STATUSES, 'Estado de presença');

    // The attendee must be a user of this organisation (also used for the denormalised name).
    const user = await (this.prisma as any).user.findFirst({
      where: { id: userId, organizationId: orgId },
      select: { firstName: true, lastName: true },
    });
    if (!user) throw new BadRequestException('Utilizador inválido (não pertence à organização)');
    const name = `${user.firstName} ${user.lastName}`;

    return (this.prisma as any).meetingAttendance.upsert({
      where: { meetingId_userId: { meetingId, userId } },
      create: { meetingId, userId, name, status: validStatus },
      update: { status: validStatus },
    });
  }

  /** Attendance of someone on the invitation list, with or without a user account. */
  async updateAttendee(meetingId: string, orgId: string, attendeeId: string, status: AttendanceStatus) {
    const validStatus = oneOf(status, ATTENDANCE_STATUSES, 'Estado de presença');
    const attendee = await (this.prisma as any).meetingAttendance.findFirst({
      where: { id: attendeeId, meetingId, meeting: { organizationId: orgId } },
    });
    if (!attendee) throw new NotFoundException(`Attendee ${attendeeId} not found`);
    return (this.prisma as any).meetingAttendance.update({ where: { id: attendeeId }, data: { status: validStatus } });
  }

  // ─── Decisions ────────────────────────────────────────────────

  async getDecisions(orgId: string, filters?: { status?: string }) {
    const where: any = { meeting: { organizationId: orgId } };
    const status = queryEnum(filters?.status, DECISION_STATUSES, 'Estado');
    if (status) where.status = status;

    return (this.prisma as any).meetingDecision.findMany({
      where,
      include: {
        meeting: { select: { id: true, title: true, scheduledAt: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  private decisionFields(dto: unknown, creating: boolean) {
    const body = asBody(dto);
    const data: any = {};
    if (creating || has(body, 'text')) data.text = required(body.text, 'Texto', 10000);
    if (has(body, 'responsible')) data.responsible = text(body.responsible, 300);
    if (has(body, 'deadline')) data.deadline = date(body.deadline, 'Prazo');
    if (!creating && has(body, 'status')) data.status = oneOf(body.status, DECISION_STATUSES, 'Estado');
    return data;
  }

  async addDecision(meetingId: string, orgId: string, dto: CreateDecisionDto) {
    await this.getMeeting(meetingId, orgId);
    const data = this.decisionFields(dto, true);
    return (this.prisma as any).meetingDecision.create({
      data: { ...data, meetingId, deadline: data.deadline ?? undefined },
    });
  }

  async updateDecision(id: string, orgId: string, dto: UpdateDecisionDto) {
    const decision = await (this.prisma as any).meetingDecision.findFirst({
      where: { id, meeting: { organizationId: orgId } },
    });
    if (!decision) throw new NotFoundException(`Decision ${id} not found`);

    const data = this.decisionFields(dto, false);
    return (this.prisma as any).meetingDecision.update({ where: { id }, data });
  }

  async deleteDecision(id: string, orgId: string) {
    const decision = await (this.prisma as any).meetingDecision.findFirst({
      where: { id, meeting: { organizationId: orgId } },
    });
    if (!decision) throw new NotFoundException(`Decision ${id} not found`);
    return (this.prisma as any).meetingDecision.delete({ where: { id } });
  }
}
