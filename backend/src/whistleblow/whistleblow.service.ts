import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { emitDomainEvent } from '../common/events/domain-events';
import { WhistleblowStatus, WhistleblowTimelineEvent } from '../generated/prisma/client';
import { boolStrict, date, intBetween, oneOf, required, text, webUrl } from '../common/utils/input';
import { randomBytes, randomInt } from 'crypto';
import { CHANNEL_POLICY, conversationAccess } from './channel-policy';
import { WhistleblowChannelService } from './whistleblow-channel.service';
import { SEALED_FIELDS, hashToken, isHashedToken, open, openFields, seal, sealFields } from './channel-vault';

const WB_CATEGORIES = [
  'CORRUPTION', 'FRAUD', 'BRIBERY', 'CONFLICT_OF_INTEREST', 'ABUSE_OF_POWER', 'EMBEZZLEMENT',
  'MISUSE_OF_INFORMATION', 'DATA_BREACH', 'WORKPLACE_HARASSMENT', 'SAFETY_VIOLATION',
  'ENVIRONMENTAL_VIOLATION', 'OTHER',
] as const;
const WB_STATUSES = ['RECEIVED', 'ACKNOWLEDGED', 'UNDER_INVESTIGATION', 'CONCLUDED', 'UNFOUNDED', 'ARCHIVED'] as const;
const WB_PERSON_ROLES = ['ACCUSED', 'WITNESS', 'OTHER'] as const;
const WB_CONCLUSION_TYPES = ['SUBSTANTIATED', 'UNSUBSTANTIATED', 'INSUFFICIENT_EVIDENCE'] as const;
const MAX_PERSONS = 20;
const MAX_ATTENDEES = 500;

// Once concluded, the reporter reads the outcome; before that, whatever the manager is drafting stays internal.
const WB_CLOSED = ['CONCLUDED', 'UNFOUNDED', 'ARCHIVED'];

// What the management page shows, and nothing more: a column the page starts to use is added here.
const WB_LIST_SELECT = {
  id: true,
  referenceCode: true,
  status: true,
  category: true,
  isAnonymous: true,
  createdAt: true,
  ackDeadline: true,
  resolutionDeadline: true,
  acknowledgedAt: true,
  concludedAt: true,
  internalNotes: true,
  assignedTo: { select: { firstName: true, lastName: true } },
} as const;

const WB_DETAIL_SELECT = {
  id: true,
  referenceCode: true,
  status: true,
  category: true,
  isAnonymous: true,
  createdAt: true,
  resolutionDeadline: true,
  deadlineExtended: true,
  acknowledgedAt: true,
  subject: true,
  description: true,
  incidentDate: true,
  incidentLocation: true,
  repeatOffense: true,
  conclusionSummary: true,
  conclusionType: true,
  persons: { select: { id: true, role: true, name: true, jobTitle: true, department: true } },
  timeline: {
    select: {
      id: true,
      description: true,
      createdAt: true,
      actorRole: true,
      actor: { select: { firstName: true, lastName: true } },
    },
    orderBy: { createdAt: 'asc' },
  },
} as const;

// Added for who has a case, once the organisation has designated its people.
const WB_REPORTER_SELECT = {
  reporterName: true,
  reporterEmail: true,
  reporterPhone: true,
  reporterDept: true,
  reporterRelation: true,
} as const;

/** `null`: no restriction by case. */
const onlyThese = (ids: string[] | null) => (ids ? { id: { in: ids } } : {});

// ── Reference code generator ──────────────────────────────────
// Random, not a counter: the column is unique across every organisation (a per-organisation counter made the second
// organisation collide with the first), and a counter tells an anonymous reporter how many reports there are.
const REFERENCE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // no 0/O or 1/I: people copy it by hand
function generateReferenceCode(): string {
  const suffix = Array.from({ length: 6 }, () => REFERENCE_ALPHABET[randomInt(REFERENCE_ALPHABET.length)]).join('');
  return `DEN-${new Date().getFullYear()}-${suffix}`;
}

function generateSecureToken(): string {
  return randomBytes(32).toString('hex');
}

/** Months (1-12, in UTC like the year limits) that have at least one entry, in order. */
function countByMonth(dates: Date[]) {
  const counts = new Map<number, number>();
  for (const date of dates) counts.set(date.getUTCMonth() + 1, (counts.get(date.getUTCMonth() + 1) ?? 0) + 1);
  return [...counts].sort(([a], [b]) => a - b).map(([month, count]) => ({ month, count }));
}

@Injectable()
export class WhistleblowService {
  constructor(
    private prisma: PrismaService,
    private channel: WhistleblowChannelService,
  ) {}

  // ── Public: Submit Report ────────────────────────────────────

  /**
   * The anonymous channel of an organisation. The body is checked before the organisation is looked up, so a
   * request without a valid report does not tell whether a slug exists.
   */
  async submitBySlug(orgSlug: string, dto: any) {
    const input = this.parseReport(dto);
    const org = await this.prisma.organization.findFirst({
      where: { slug: orgSlug, isActive: true },
      select: { id: true },
    });
    // Never answer 2xx here: the page would tell the reporter that the report was received.
    if (!org) throw new NotFoundException('Organização não encontrada.');
    return this.createReport(org.id, input);
  }

  async submitReport(organizationId: string, dto: any) {
    return this.createReport(organizationId, this.parseReport(dto));
  }

  // Validate and normalise the public body: only the fields below are ever read from it. Reporter identity is
  // only ever kept for non-anonymous reports (anonymous is the default, also when the flag is missing).
  private parseReport(dto: any) {
    const isAnonymous = dto?.isAnonymous === undefined || dto?.isAnonymous === null
      ? true
      : boolStrict(dto.isAnonymous, 'isAnonymous');
    return {
      persons: this.cleanPersons(dto?.persons),
      data: {
        isAnonymous,
        category: oneOf(dto?.category, WB_CATEGORIES, 'Categoria'),
        subject: required(dto?.subject, 'Assunto', 300),
        description: required(dto?.description, 'Descrição', 20000),
        incidentDate: date(dto?.incidentDate, 'Data do incidente') ?? undefined,
        incidentLocation: text(dto?.incidentLocation, 300),
        repeatOffense: dto?.repeatOffense === undefined || dto?.repeatOffense === null ? false : boolStrict(dto.repeatOffense, 'repeatOffense'),
        witnesses: text(dto?.witnesses, 2000),
        // Reporter info (only if not anonymous). The relation too: the page only asks for it when identified.
        reporterName: isAnonymous ? null : text(dto?.reporterName, 200),
        reporterEmail: isAnonymous ? null : text(dto?.reporterEmail, 254),
        reporterPhone: isAnonymous ? null : text(dto?.reporterPhone, 50),
        reporterDept: isAnonymous ? null : text(dto?.reporterDept, 200),
        reporterRelation: isAnonymous ? null : text(dto?.reporterRelation, 50),
      },
    };
  }

  private async createReport(organizationId: string, { data, persons }: ReturnType<WhistleblowService['parseReport']>) {
    const { isAnonymous } = data;
    const secureToken = generateSecureToken();

    const now = new Date();
    const ackDeadline = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);   // +7 days
    const resolutionDeadline = new Date(now.getTime() + 91 * 24 * 60 * 60 * 1000); // +3 months

    // One write for the report, its first timeline entry and the persons: either all of it exists or none, so a
    // failure half way never leaves a report the reporter was not given the reference of. The reference is random:
    // on the (very rare) clash with another one a new one is drawn.
    let referenceCode = '';
    let reportId = '';
    for (let attempt = 1; ; attempt++) {
      referenceCode = generateReferenceCode();
      try {
        const created = await this.prisma.whistleblowReport.create({
          data: {
            ...sealFields(organizationId, data, SEALED_FIELDS.report),
            organizationId,
            referenceCode,
            secureToken: hashToken(secureToken),
            ackDeadline,
            resolutionDeadline,
            timeline: {
              create: {
                event: WhistleblowTimelineEvent.SUBMITTED,
                description: seal(organizationId, `Denúncia submetida. Referência: ${referenceCode}. Canal: ${isAnonymous ? 'Anónimo' : 'Identificado'}.`),
                actorRole: 'REPORTER',
              },
            },
            ...(persons.length && {
              persons: { createMany: { data: persons.map((p) => sealFields(organizationId, p, SEALED_FIELDS.person)) } },
            }),
          },
          select: { id: true },
        });
        reportId = created.id;
        break;
      } catch (e: any) {
        if (e?.code === 'P2002' && attempt < 3) continue;
        throw e;
      }
    }

    // Carries nothing about the report: it only tells the app that this organisation now has one.
    emitDomainEvent(organizationId, 'whistleblow.received', {});

    // Not awaited: the reporter's answer does not wait for the mail server.
    void this.channel.newReport(organizationId, reportId, referenceCode, ackDeadline);

    return {
      referenceCode,
      secureToken,
      ackDeadline,
      message:
        'A sua denúncia foi recebida. Guarde o código de referência e o token para acompanhar o estado.',
    };
  }

  private cleanPersons(v: unknown) {
    if (v === undefined || v === null) return [];
    if (!Array.isArray(v)) throw new BadRequestException('persons deve ser uma lista');
    if (v.length > MAX_PERSONS) throw new BadRequestException(`No máximo ${MAX_PERSONS} pessoas`);
    return v.map((p: any) => ({
      role: oneOf(p?.role, WB_PERSON_ROLES, 'Papel da pessoa') as any,
      name: text(p?.name, 200),
      jobTitle: text(p?.jobTitle, 200),
      department: text(p?.department, 200),
      notes: text(p?.notes, 2000),
    }));
  }

  // The user must belong to the same organisation (assignees, training attendees…).
  private async assertOrgUser(organizationId: string, userId: string, label = 'Utilizador') {
    const user = await this.prisma.user.findFirst({ where: { id: userId, organizationId }, select: { id: true } });
    if (!user) throw new BadRequestException(`${label} inválido`);
  }

  // ── Public: Check Status by Token ────────────────────────────

  async getStatusByToken(token: unknown) {
    // Only a plain text value ever reaches the query.
    if (typeof token !== 'string' || !token || isHashedToken(token)) throw new NotFoundException('Denúncia não encontrada.');
    const find = (secureToken: string) => this.prisma.whistleblowReport.findUnique({
      where: { secureToken },
      select: {
        organizationId: true,
        referenceCode: true,
        status: true,
        category: true,
        subject: true,
        createdAt: true,
        ackDeadline: true,
        resolutionDeadline: true,
        acknowledgedAt: true,
        concludedAt: true,
        conclusionSummary: true,
        conclusionType: true,
      },
    });
    // The second look is for a code stored before it was hashed, until the start of the server converts it.
    const found = (await find(hashToken(token))) ?? (await find(token));
    if (!found) throw new NotFoundException('Denúncia não encontrada.');
    const { organizationId, ...report } = found;
    if (!WB_CLOSED.includes(report.status)) {
      return { ...report, subject: open(organizationId, report.subject), conclusionSummary: null, conclusionType: null };
    }
    return openFields(organizationId, report, SEALED_FIELDS.report);
  }

  // ── Management: List Reports ──────────────────────────────────

  async listReports(organizationId: string, filters?: any, userId?: string) {
    const { ids } = await this.channel.scope(organizationId, userId);
    const where: any = { organizationId, ...onlyThese(ids) };
    if (filters?.status) where.status = oneOf(filters.status, WB_STATUSES, 'Estado');
    if (filters?.category) where.category = oneOf(filters.category, WB_CATEGORIES, 'Categoria');

    const [reports, total] = await Promise.all([
      this.prisma.whistleblowReport.findMany({
        where,
        select: WB_LIST_SELECT,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.whistleblowReport.count({ where }),
    ]);

    const now = new Date();
    return {
      reports: reports.map(r => ({
        ...openFields(organizationId, r, SEALED_FIELDS.report),
        ackOverdue: r.status === 'RECEIVED' && r.ackDeadline < now,
        resolutionOverdue:
          !['CONCLUDED', 'UNFOUNDED', 'ARCHIVED'].includes(r.status) &&
          r.resolutionDeadline < now,
      })),
      total,
    };
  }

  // ── Management: Get Single Report ────────────────────────────

  async getReport(organizationId: string, id: string, userId: string) {
    const { channel, facts, lead } = await this.channel.open(organizationId, id, userId);
    const withReporter = !!channel && CHANNEL_POLICY.showReporterToCaseTeam;
    const report = await this.prisma.whistleblowReport.findFirst({
      where: { id, organizationId },
      select: { ...WB_DETAIL_SELECT, ...(withReporter ? WB_REPORTER_SELECT : {}) },
    });
    if (!report) throw new NotFoundException('Denúncia não encontrada.');
    // Written before answering: a case is not shown without a record of who saw it.
    await this.channel.recordRead(organizationId, id, userId);
    const readable: any = openFields(organizationId, report, SEALED_FIELDS.report);
    if (readable.persons) readable.persons = readable.persons.map((p: any) => openFields(organizationId, p, SEALED_FIELDS.person));
    if (readable.timeline) readable.timeline = readable.timeline.map((e: any) => openFields(organizationId, e, SEALED_FIELDS.timeline));
    if (!channel || !facts) return readable;
    return {
      ...readable,
      team: this.channel.caseTeam(channel, facts, lead),
      conversation: conversationAccess(channel, userId, facts),
    };
  }

  // ── Management: Update Report Status ─────────────────────────

  async updateReport(organizationId: string, id: string, dto: any, userId: string) {
    const { channel } = await this.channel.open(organizationId, id, userId);
    // With a designated team, a case changes hands only through the assignment, which checks conflicts.
    if (channel && dto?.assignedToId !== undefined) {
      throw new BadRequestException('Use a atribuição do caso para mudar o responsável.');
    }
    const stored = await this.prisma.whistleblowReport.findFirst({
      where: { id, organizationId },
    });
    if (!stored) throw new NotFoundException('Denúncia não encontrada.');
    const report: any = openFields(organizationId, stored, SEALED_FIELDS.report);

    // Only the fields below can be changed by a manager; organizationId, referenceCode, secureToken, the
    // reporter's data, deadlines and timestamps are never taken from the body.
    const data: any = {};
    const timelineEntries: any[] = [];
    const newStatus = dto?.status ? oneOf(dto.status, WB_STATUSES, 'Estado') : undefined;

    if (newStatus && newStatus !== report.status) {
      data.status = newStatus;
      timelineEntries.push({
        event: WhistleblowTimelineEvent.STATUS_CHANGED,
        description: `Estado alterado: ${report.status} → ${newStatus}`,
        actorId: userId,
        actorRole: 'MANAGER',
      });

      if (newStatus === WhistleblowStatus.ACKNOWLEDGED && !report.acknowledgedAt) {
        data.acknowledgedAt = new Date();
        timelineEntries[timelineEntries.length - 1].event =
          WhistleblowTimelineEvent.ACKNOWLEDGED;
      }
      if (newStatus === WhistleblowStatus.CONCLUDED) {
        data.concludedAt = new Date();
        timelineEntries[timelineEntries.length - 1].event =
          WhistleblowTimelineEvent.CONCLUDED;
      }
    }

    if (dto?.assignedToId !== undefined) {
      const assignee = text(dto.assignedToId, 100);
      if (assignee) await this.assertOrgUser(organizationId, assignee, 'Responsável');
      data.assignedToId = assignee;
      data.assignedAt = assignee ? new Date() : null;
      timelineEntries.push({
        event: WhistleblowTimelineEvent.ASSIGNED,
        description: assignee ? 'Denúncia atribuída a responsável.' : 'Atribuição removida.',
        actorId: userId,
        actorRole: 'MANAGER',
      });
    }

    if (dto?.internalNotes !== undefined) data.internalNotes = text(dto.internalNotes, 20000);
    if (dto?.conclusionSummary !== undefined) data.conclusionSummary = text(dto.conclusionSummary, 20000);
    if (dto?.conclusionType !== undefined) {
      data.conclusionType = dto.conclusionType === null || dto.conclusionType === ''
        ? null
        : oneOf(dto.conclusionType, WB_CONCLUSION_TYPES, 'Tipo de conclusão');
    }
    if (dto?.actionsTaken !== undefined) data.actionsTaken = text(dto.actionsTaken, 20000);
    if (dto?.regulatoryNotified !== undefined) {
      const notified = boolStrict(dto.regulatoryNotified, 'regulatoryNotified');
      data.regulatoryNotified = notified;
      if (notified && !report.regulatoryNotified) {
        data.regulatoryNotifiedAt = new Date();
        timelineEntries.push({
          event: WhistleblowTimelineEvent.REGULATORY_NOTIFIED,
          description: 'Entidade reguladora notificada.',
          actorId: userId,
          actorRole: 'MANAGER',
        });
      }
    }
    if (dto?.deadlineExtended !== undefined) {
      data.deadlineExtended = boolStrict(dto.deadlineExtended, 'deadlineExtended');
      const extendedUntil = date(dto.extendedUntil, 'Prazo prorrogado');
      if (extendedUntil) data.extendedUntil = extendedUntil;
      const reason = text(dto.extensionReason, 2000);
      if (reason) data.extensionReason = reason;
    }

    const changed = Object.keys(data).filter((key) => data[key] !== undefined);

    // The change and its timeline entries (immutable) are one write: a status never changes without its trace.
    const updated = await this.prisma.whistleblowReport.update({
      where: { id },
      data: {
        ...sealFields(organizationId, data, SEALED_FIELDS.report),
        ...(timelineEntries.length && {
          timeline: { createMany: { data: timelineEntries.map((e) => sealFields(organizationId, e, SEALED_FIELDS.timeline)) } },
        }),
      },
      // The page reads the report again after saving.
      select: { id: true, status: true },
    });

    if (changed.length) {
      const pick = (source: any) => Object.fromEntries(changed.map((key) => [key, source[key] ?? null]));
      await this.channel.record(organizationId, id, userId, 'UPDATE', { before: pick(report), after: pick(data) });
    }

    return updated;
  }

  // ── Management: Add Internal Note ────────────────────────────

  async addNote(organizationId: string, reportId: string, note: string, userId: string) {
    const { row } = await this.channel.open(organizationId, reportId, userId);
    const created = await this.prisma.whistleblowTimeline.create({
      data: {
        reportId: row.id,
        event: WhistleblowTimelineEvent.NOTE_ADDED,
        description: seal(organizationId, required(note, 'Nota', 5000)),
        actorId: userId,
        actorRole: 'MANAGER',
      },
    });
    await this.channel.record(organizationId, row.id, userId, 'NOTE');
    return openFields(organizationId, created, SEALED_FIELDS.timeline);
  }

  // ── Dashboard ─────────────────────────────────────────────────

  async getDashboard(organizationId: string, userId?: string) {
    // The totals are of the whole channel; the two lists only name cases the person may open.
    const { ids } = await this.channel.scope(organizationId, userId);
    const now = new Date();
    const [
      total,
      byStatus,
      byCategory,
      ackOverdue,
      resolutionOverdue,
      recentReports,
      upcomingDeadlines,
    ] = await Promise.all([
      this.prisma.whistleblowReport.count({ where: { organizationId } }),
      this.prisma.whistleblowReport.groupBy({
        by: ['status'],
        where: { organizationId },
        _count: { _all: true },
      }),
      this.prisma.whistleblowReport.groupBy({
        by: ['category'],
        where: { organizationId },
        _count: { _all: true },
      }),
      this.prisma.whistleblowReport.count({
        where: {
          organizationId,
          status: 'RECEIVED',
          ackDeadline: { lt: now },
        },
      }),
      this.prisma.whistleblowReport.count({
        where: {
          organizationId,
          status: { notIn: ['CONCLUDED', 'UNFOUNDED', 'ARCHIVED'] },
          resolutionDeadline: { lt: now },
        },
      }),
      this.prisma.whistleblowReport.findMany({
        where: { organizationId, ...onlyThese(ids) },
        select: {
          id: true,
          referenceCode: true,
          category: true,
          status: true,
          isAnonymous: true,
          createdAt: true,
          ackDeadline: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
      this.prisma.whistleblowReport.findMany({
        where: {
          organizationId,
          ...onlyThese(ids),
          status: { notIn: ['CONCLUDED', 'UNFOUNDED', 'ARCHIVED'] },
          resolutionDeadline: {
            gte: now,
            lte: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
          },
        },
        select: {
          id: true,
          referenceCode: true,
          status: true,
          resolutionDeadline: true,
          deadlineExtended: true,
        },
        orderBy: { resolutionDeadline: 'asc' },
        take: 5,
      }),
    ]);

    const open = byStatus
      .filter(s => !['CONCLUDED', 'UNFOUNDED', 'ARCHIVED'].includes(s.status))
      .reduce((sum, s) => sum + s._count._all, 0);

    return {
      total,
      open,
      ackOverdue,
      resolutionOverdue,
      byStatus: byStatus.map(s => ({ status: s.status, count: s._count._all })),
      byCategory: byCategory.map(c => ({ category: c.category, count: c._count._all })),
      recentReports,
      upcomingDeadlines,
      complianceHealth: this.calcComplianceScore(ackOverdue, resolutionOverdue, total),
    };
  }

  private calcComplianceScore(ackOverdue: number, resOverdue: number, total: number): number {
    if (total === 0) return 100;
    const penalty = (ackOverdue * 20 + resOverdue * 10) / total;
    return Math.max(0, Math.round(100 - penalty));
  }

  // ── MENAC Annual Report ───────────────────────────────────────

  async getMenacReport(organizationId: string, yearParam: unknown) {
    // Comes from the query string: `year=abc` is a 400, not an invalid date reaching the database.
    const year = intBetween(yearParam, 2000, 2100, 'Ano');
    const start = new Date(`${year}-01-01T00:00:00Z`);
    const end = new Date(`${year + 1}-01-01T00:00:00Z`);

    const [reports, byStatus, byCategory, received, trainings] = await Promise.all([
      this.prisma.whistleblowReport.count({
        where: { organizationId, createdAt: { gte: start, lt: end } },
      }),
      this.prisma.whistleblowReport.groupBy({
        by: ['status'],
        where: { organizationId, createdAt: { gte: start, lt: end } },
        _count: { _all: true },
      }),
      this.prisma.whistleblowReport.groupBy({
        by: ['category'],
        where: { organizationId, createdAt: { gte: start, lt: end } },
        _count: { _all: true },
      }),
      this.prisma.whistleblowReport.findMany({
        where: { organizationId, createdAt: { gte: start, lt: end } },
        select: { createdAt: true },
      }),
      this.prisma.whistleblowTraining.findMany({
        where: {
          organizationId,
          trainingDate: { gte: start, lt: end },
        },
        include: {
          _count: { select: { attendees: true } },
        },
      }),
    ]);

    const concluded = byStatus.find(s => s.status === 'CONCLUDED')?._count._all ?? 0;
    const unfounded = byStatus.find(s => s.status === 'UNFOUNDED')?._count._all ?? 0;
    const open = byStatus
      .filter(s => !['CONCLUDED', 'UNFOUNDED', 'ARCHIVED'].includes(s.status))
      .reduce((sum, s) => sum + s._count._all, 0);

    return {
      year,
      reportingPeriod: `${year}-01-01 a ${year}-12-31`,
      totalReports: reports,
      concluded,
      unfounded,
      open,
      byCategory: byCategory.map(c => ({
        category: c.category,
        count: c._count._all,
      })),
      byMonth: countByMonth(received.map(r => r.createdAt)),
      trainings: trainings.map(t => ({
        id: t.id,
        title: t.title,
        date: t.trainingDate,
        attendees: t._count.attendees,
        mandatory: t.mandatory,
      })),
      totalTrainingAttendees: trainings.reduce(
        (sum, t) => sum + t._count.attendees,
        0,
      ),
    };
  }

  // ── Code of Conduct ───────────────────────────────────────────

  async listCodesOfConduct(organizationId: string) {
    return this.prisma.codeOfConduct.findMany({
      where: { organizationId },
      include: {
        _count: { select: { acknowledgments: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getCodeOfConduct(organizationId: string, id: string) {
    const doc = await this.prisma.codeOfConduct.findFirst({
      where: { id, organizationId },
      include: {
        acknowledgments: {
          include: {
            user: { select: { id: true, firstName: true, lastName: true, email: true } },
          },
          orderBy: { acknowledgedAt: 'desc' },
        },
      },
    });
    if (!doc) throw new NotFoundException('Código de conduta não encontrado.');
    return doc;
  }

  async upsertCodeOfConduct(organizationId: string, dto: any, id?: string) {
    // Only these fields can be written from a request; organizationId, id, publishedAt and the rest are ignored.
    const bool = (v: unknown, label: string) => (v === undefined || v === null ? undefined : boolStrict(v, label));
    if (id) {
      const existing = await this.prisma.codeOfConduct.findFirst({
        where: { id, organizationId },
      });
      if (!existing) throw new NotFoundException('Código de conduta não encontrado.');
      const changes = {
          title: dto?.title !== undefined ? required(dto.title, 'Título', 300) : undefined,
          content: dto?.content !== undefined ? required(dto.content, 'Conteúdo', 200000) : undefined,
          version: text(dto?.version, 50) ?? undefined,
          requiresAck: bool(dto?.requiresAck, 'requiresAck'),
          reviewDate: date(dto?.reviewDate, 'Data de revisão') ?? undefined,
          publishedAt: bool(dto?.publish, 'publish') ? new Date() : undefined,
          isActive: bool(dto?.isActive, 'isActive'),
      };
      // One active version at a time: making this one active ends the others, in the same step.
      if (changes.isActive) {
        const [, updated] = await this.prisma.$transaction([
          this.prisma.codeOfConduct.updateMany({ where: { organizationId, isActive: true, id: { not: id } }, data: { isActive: false } }),
          this.prisma.codeOfConduct.update({ where: { id }, data: changes }),
        ]);
        return updated;
      }
      return this.prisma.codeOfConduct.update({ where: { id }, data: changes });
    }
    const title = required(dto?.title, 'Título', 300);
    const content = required(dto?.content, 'Conteúdo', 200000);
    // A new version is active unless it is said otherwise (the column defaults to it): the previous active versions
    // stop being it, in the same step as the new one is written.
    const isActive = bool(dto?.isActive, 'isActive') ?? true;
    const created = this.prisma.codeOfConduct.create({
      data: {
        organizationId,
        title,
        content,
        version: text(dto?.version, 50) ?? '1.0',
        requiresAck: bool(dto?.requiresAck, 'requiresAck') ?? true,
        isActive,
        reviewDate: date(dto?.reviewDate, 'Data de revisão') ?? undefined,
        publishedAt: bool(dto?.publish, 'publish') ? new Date() : undefined,
      },
    });
    if (!isActive) return created;
    const [, version] = await this.prisma.$transaction([
      this.prisma.codeOfConduct.updateMany({ where: { organizationId, isActive: true }, data: { isActive: false } }),
      created,
    ]);
    return version;
  }

  async acknowledgeCodeOfConduct(organizationId: string, conductId: string, userId: string, ipAddress?: string) {
    // The code of conduct must belong to the caller's organisation.
    const conduct = await this.prisma.codeOfConduct.findFirst({ where: { id: conductId, organizationId }, select: { id: true } });
    if (!conduct) throw new NotFoundException('Código de conduta não encontrado.');
    return this.prisma.codeOfConductAck.upsert({
      where: { conductId_userId: { conductId, userId } },
      create: { conductId, userId, ipAddress },
      update: { acknowledgedAt: new Date(), ipAddress },
    });
  }

  // ── Training Plans ────────────────────────────────────────────

  async listTrainings(organizationId: string) {
    return this.prisma.whistleblowTraining.findMany({
      where: { organizationId },
      include: {
        _count: { select: { attendees: true } },
        attendees: {
          include: {
            user: { select: { id: true, firstName: true, lastName: true } },
          },
        },
      },
      orderBy: { trainingDate: 'desc' },
    });
  }

  // Only these fields can be written from a request; organizationId, id and the rest are ignored.
  private trainingChanges(dto: any, creating: boolean) {
    const data: any = {};
    if (creating || dto?.title !== undefined) data.title = required(dto?.title, 'Título', 300);
    if (dto?.description !== undefined) data.description = text(dto.description, 4000);
    if (creating || dto?.trainingDate !== undefined) {
      const d = date(dto?.trainingDate, 'Data da formação');
      if (!d) throw new BadRequestException('Data da formação é obrigatória');
      data.trainingDate = d;
    }
    // 0 is what the page sends for an emptied field.
    if (dto?.durationMinutes !== undefined && dto.durationMinutes !== null && dto.durationMinutes !== '' && Number(dto.durationMinutes) !== 0) {
      data.durationMinutes = intBetween(dto.durationMinutes, 1, 1440, 'Duração (minutos)');
    }
    if (dto?.instructor !== undefined) data.instructor = text(dto.instructor, 200);
    if (dto?.location !== undefined) data.location = text(dto.location, 500);
    if (dto?.mandatory !== undefined) data.mandatory = boolStrict(dto.mandatory, 'mandatory');
    if (dto?.materialUrl !== undefined) data.materialUrl = webUrl(dto.materialUrl, 'URL do material');
    return data;
  }

  async createTraining(organizationId: string, dto: any) {
    const data = this.trainingChanges(dto, true);

    // Attendees, when given, must all be users of this organisation.
    let attendeeIds: string[] = [];
    if (dto?.attendeeIds !== undefined && dto?.attendeeIds !== null) {
      if (!Array.isArray(dto.attendeeIds)) throw new BadRequestException('attendeeIds deve ser uma lista');
      if (dto.attendeeIds.length > MAX_ATTENDEES) throw new BadRequestException(`No máximo ${MAX_ATTENDEES} participantes`);
      attendeeIds = [...new Set(dto.attendeeIds.map((uid: unknown) => text(uid, 100)).filter((x: string | null): x is string => !!x))] as string[];
      if (attendeeIds.length) {
        const found = await this.prisma.user.findMany({
          where: { id: { in: attendeeIds }, organizationId },
          select: { id: true },
        });
        if (found.length !== attendeeIds.length) throw new BadRequestException('Participante inválido');
      }
    }

    const training = await this.prisma.whistleblowTraining.create({
      data: {
        ...data,
        organizationId,
        durationMinutes: data.durationMinutes ?? 60,
        mandatory: data.mandatory ?? true,
      },
    });

    // Auto-enroll the given org users
    if (attendeeIds.length) {
      await this.prisma.whistleblowTrainingAttendee.createMany({
        data: attendeeIds.map(uid => ({
          trainingId: training.id,
          userId: uid,
        })),
        skipDuplicates: true,
      });
    }

    return training;
  }

  async updateTraining(organizationId: string, id: string, dto: any) {
    const existing = await this.prisma.whistleblowTraining.findFirst({
      where: { id, organizationId },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException('Formação não encontrada.');
    return this.prisma.whistleblowTraining.update({
      where: { id },
      data: this.trainingChanges(dto, false),
    });
  }

  async markAttendance(
    organizationId: string,
    trainingId: string,
    userId: string,
    attended: boolean,
    score?: number,
    certificateUrl?: string,
  ) {
    // Both the training and the attendee must belong to the caller's organisation.
    const training = await this.prisma.whistleblowTraining.findFirst({
      where: { id: trainingId, organizationId },
      select: { id: true },
    });
    if (!training) throw new NotFoundException('Formação não encontrada.');
    await this.assertOrgUser(organizationId, userId, 'Participante');

    attended = boolStrict(attended, 'attended');
    const scoreValue = score === undefined || score === null ? undefined : intBetween(score, 0, 100, 'Pontuação');
    const certificate = certificateUrl === undefined ? undefined : webUrl(certificateUrl, 'URL do certificado');
    score = scoreValue;
    certificateUrl = certificate as any;

    return this.prisma.whistleblowTrainingAttendee.upsert({
      where: { trainingId_userId: { trainingId, userId } },
      create: {
        trainingId,
        userId,
        attended,
        completedAt: attended ? new Date() : undefined,
        score,
        certificateUrl,
      },
      update: {
        attended,
        // Not attended any more: the completion date goes with it.
        completedAt: attended ? new Date() : null,
        score,
        certificateUrl,
      },
    });
  }
}
