import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { date, intBetween, oneOf, required, text, webUrl } from '../common/utils/input';
import { queryEnum } from '../common/utils/query';
import { CreateMeetingDto } from './dto/create-meeting.dto';
import { UpdateMeetingDto } from './dto/update-meeting.dto';
import { CreateDecisionDto } from './dto/create-decision.dto';
import { UpdateDecisionDto } from './dto/update-decision.dto';

export type AttendanceStatus = 'PRESENT' | 'REMOTE' | 'ABSENT';

export const ATTENDANCE_STATUSES = ['PRESENT', 'REMOTE', 'ABSENT'] as const;
export const MEETING_TYPES = ['ORDINARY', 'EXTRAORDINARY', 'COMMITTEE'] as const;
export const MEETING_STATUSES = ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const;
export const DECISION_STATUSES = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const;
export const ACTION_TYPES = ['APPROVAL', 'AWARENESS', 'TRAINING', 'REVIEW', 'SIGN_OFF'] as const;
const MAX_MINUTES = 200_000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Members and actions are typed `any` in the controller, so the ValidationPipe cannot whitelist them. */
const asBody = (dto: unknown): Record<string, any> => {
  if (dto === null || typeof dto !== 'object' || Array.isArray(dto)) throw new BadRequestException('Corpo do pedido inválido');
  return dto as Record<string, any>;
};
const has = (body: Record<string, any>, key: string) => body[key] !== undefined;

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

    return (this.prisma as any).meeting.findMany({
      where,
      include: {
        createdBy: { select: { id: true, firstName: true, lastName: true, email: true } },
        attendances: { include: { user: { select: { id: true, firstName: true, lastName: true } } } },
        decisions: { orderBy: { createdAt: 'asc' } },
      },
      orderBy: { scheduledAt: 'desc' },
    });
  }

  async getMeeting(id: string, orgId: string) {
    const meeting = await (this.prisma as any).meeting.findFirst({
      where: { id, organizationId: orgId },
      include: {
        createdBy: { select: { id: true, firstName: true, lastName: true, email: true } },
        attendances: { include: { user: { select: { id: true, firstName: true, lastName: true } } } },
        decisions: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!meeting) throw new NotFoundException(`Meeting ${id} not found`);
    return meeting;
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
    if (has(body, 'agenda')) data.agenda = text(body.agenda, 20000);
    if (has(body, 'notes')) data.notes = text(body.notes, 20000);
    if (has(body, 'quorumRequired')) data.quorumRequired = intBetween(body.quorumRequired, 0, 10000, 'Quórum');
    return data;
  }

  async createMeeting(orgId: string, userId: string, dto: CreateMeetingDto) {
    const data = this.meetingFields(dto, true);
    return (this.prisma as any).meeting.create({
      data: {
        ...data,
        type:           data.type ?? 'ORDINARY',
        quorumRequired: data.quorumRequired ?? 0,
        organizationId: orgId,
        createdById:    userId,
      },
      include: {
        createdBy: { select: { id: true, firstName: true, lastName: true, email: true } },
        attendances: true,
        decisions:   true,
      },
    });
  }

  async updateMeeting(id: string, orgId: string, dto: UpdateMeetingDto) {
    await this.getMeeting(id, orgId); // throws if not found / wrong org
    const data = this.meetingFields(dto, false);
    return (this.prisma as any).meeting.update({ where: { id }, data });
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

  async saveMinutes(id: string, orgId: string, minutes: string) {
    const meeting = await this.getMeeting(id, orgId);
    if (typeof minutes !== 'string') throw new BadRequestException('A ata deve ser texto');
    if (minutes.length > MAX_MINUTES) throw new BadRequestException(`A ata não pode exceder ${MAX_MINUTES} caracteres`);
    // Minutes of a meeting that did not take place would bring it back to life as "completed".
    if (meeting.status === 'CANCELLED') throw new BadRequestException('Reunião cancelada: não é possível guardar a ata');
    return (this.prisma as any).meeting.update({
      where: { id },
      data: {
        // the database does not store the NUL character
        minutes: minutes.replace(/\u0000/g, ''),
        minutesSavedAt: new Date(),
        status: 'COMPLETED',
      },
    });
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
