// The people of the whistleblowing channel: who is designated, who has each case and who opened it.
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { PermissionsService } from '../permissions/permissions.service';
import { WhistleblowTimelineEvent } from '../generated/prisma/client';
import { required, text } from '../common/utils/input';
import {
  CHANNEL_POLICY,
  CaseFacts,
  Channel,
  ChannelMember,
  ChannelRole,
  canAct,
  canOpen,
  isAdministrator,
  isExcluded,
  leads,
} from './channel-policy';
import { WhistleblowAlertsService } from './whistleblow-alerts.service';
import { open, seal } from './channel-vault';

export interface Actor {
  id: string;
  role: string;
}

const PERSON = { id: true, firstName: true, lastName: true, email: true, status: true, role: true, totpEnabled: true } as const;

const FACTS = {
  id: true,
  referenceCode: true,
  assignedToId: true,
  members: { select: { userId: true, kind: true } },
  persons: { where: { role: 'ACCUSED' }, select: { name: true } },
} as const;

type FactsRow = {
  assignedToId: string | null;
  members: Array<{ userId: string; kind: string }>;
  persons: Array<{ name: string | null }>;
};

// The names are needed to keep who is reported away from the case.
const toFacts = (organizationId: string, row: FactsRow): CaseFacts => ({
  assignedToId: row.assignedToId,
  support: row.members.filter((m) => m.kind === 'SUPPORT').map((m) => m.userId),
  excluded: row.members.filter((m) => m.kind === 'EXCLUDED').map((m) => m.userId),
  accused: row.persons.map((p) => open(organizationId, p.name) ?? '').filter(Boolean),
});

const fullName = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`.trim();
const named = (m: ChannelMember | undefined) => (m ? { id: m.id, name: fullName(m) } : null);
const NOT_FOUND = 'Denúncia não encontrada.';

@Injectable()
export class WhistleblowChannelService {
  constructor(
    private prisma: PrismaService,
    private permissions: PermissionsService,
    private alerts: WhistleblowAlertsService,
  ) {}

  /**
   * `null` while the organisation has not designated anyone: access then follows the module permissions, as before.
   * Once designated it stays that way, even if those accounts are later disabled: the cases do not open up again.
   */
  async load(organizationId: string): Promise<Channel | null> {
    const row = await this.prisma.whistleblowChannel.findUnique({ where: { organizationId } });
    if (!row) return null;
    const roles = new Map<string, ChannelRole>();
    for (const id of row.handlerIds) roles.set(id, 'HANDLER');
    if (row.deputyId) roles.set(row.deputyId, 'DEPUTY');
    roles.set(row.officerId, 'OFFICER');
    const users = await this.prisma.user.findMany({
      where: { organizationId, id: { in: [...roles.keys()] } },
      select: PERSON,
    });
    return {
      team: users.map((u) => ({
        id: u.id,
        role: roles.get(u.id)!,
        firstName: u.firstName,
        lastName: u.lastName,
        email: u.email,
        active: u.status === 'ACTIVE',
        twoStep: u.totpEnabled,
        admin: isAdministrator(u.role),
      })),
    };
  }

  private async numbersOnly(userId?: string): Promise<boolean> {
    if (!userId) return false;
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    return isAdministrator(user?.role);
  }

  /** The cases this person may open; `ids: null` means no restriction. */
  async scope(organizationId: string, userId?: string): Promise<{ channel: Channel | null; ids: string[] | null }> {
    const channel = await this.load(organizationId);
    if (await this.numbersOnly(userId)) return { channel, ids: [] };
    if (!channel) return { channel, ids: null };
    if (!channel.team.some((m) => m.id === userId)) return { channel, ids: [] };
    const rows = await this.prisma.whistleblowReport.findMany({ where: { organizationId }, select: FACTS });
    return { channel, ids: rows.filter((r) => canOpen(channel, userId, toFacts(organizationId, r))).map((r) => r.id) };
  }

  /** The case, for who may open it. For anyone else it does not exist. */
  async open(organizationId: string, reportId: string, userId?: string) {
    const channel = await this.load(organizationId);
    const row = await this.prisma.whistleblowReport.findFirst({
      where: { id: reportId, organizationId },
      select: FACTS,
    });
    if (!row || (await this.numbersOnly(userId))) throw new NotFoundException(NOT_FOUND);
    if (!channel) return { channel, row, facts: null, lead: false };
    const facts = toFacts(organizationId, row);
    if (!canOpen(channel, userId, facts)) throw new NotFoundException(NOT_FOUND);
    return { channel, row, facts, lead: leads(channel, userId, facts) };
  }

  /** What the screen needs to know about the people of a case. */
  caseTeam(channel: Channel, facts: CaseFacts, lead: boolean) {
    const byId = (id: string) => named(channel.team.find((m) => m.id === id));
    return {
      handler: facts.assignedToId ? byId(facts.assignedToId) : null,
      // A name is only given for people of the team; `assigned` says whether the case has someone either way.
      assigned: !!facts.assignedToId,
      support: facts.support.map(byId).filter(Boolean),
      canAssign: lead,
      // Who can be put on this case. Only given to who assigns.
      available: lead
        ? channel.team.filter((m) => canAct(m) && !isExcluded(m, facts)).map((m) => ({ id: m.id, name: fullName(m) }))
        : [],
    };
  }

  // ── Designation ───────────────────────────────────────────────

  async describe(organizationId: string, actor: Actor) {
    const channel = await this.load(organizationId);
    const me = channel?.team.find((m) => m.id === actor.id);
    const canDesignate = isAdministrator(actor.role);
    return {
      restricted: !!channel,
      canDesignate,
      numbersOnly: isAdministrator(actor.role),
      // Designated before and administrators now: they no longer open anything, so someone else has to be named.
      adminsInTeam: channel?.team.filter((m) => m.admin).map((m) => fullName(m)) ?? [],
      myRole: me?.role ?? null,
      needsTwoStep: !!me && !me.admin && CHANNEL_POLICY.requireTwoStep && !me.twoStep,
      officer: named(channel?.team.find((m) => m.role === 'OFFICER')),
      deputy: named(channel?.team.find((m) => m.role === 'DEPUTY')),
      handlers: (channel?.team.filter((m) => m.role === 'HANDLER') ?? []).map((m) => named(m)!),
      candidates: canDesignate ? await this.candidates(organizationId) : [],
    };
  }

  private async candidates(organizationId: string) {
    const users = await this.prisma.user.findMany({
      where: { organizationId, status: 'ACTIVE', role: { notIn: CHANNEL_POLICY.designatorRoles as any } },
      select: PERSON,
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });
    const eligible = await Promise.all(
      users.map(async (u) => ((await this.permissions.getUserPermissions(u.id)).denuncias ?? 0) >= 2),
    );
    return users
      .filter((_, i) => eligible[i])
      .map((u) => ({ id: u.id, name: fullName(u), twoStep: u.totpEnabled }));
  }

  async designate(organizationId: string, actor: Actor, dto: any) {
    if (!isAdministrator(actor.role)) {
      throw new ForbiddenException('Só um administrador designa a equipa do canal.');
    }
    const officerId = required(dto?.officerId, 'Responsável pelo cumprimento normativo', 100);
    const deputyId = text(dto?.deputyId, 100);
    if (deputyId === officerId) throw new BadRequestException('O suplente tem de ser outra pessoa.');
    const handlerIds = this.ids(dto?.handlerIds, CHANNEL_POLICY.maxHandlers, 'Responsáveis pelo tratamento')
      .filter((id) => id !== officerId && id !== deputyId);

    const administrator = await this.prisma.user.findFirst({
      where: {
        organizationId,
        id: { in: [officerId, ...(deputyId ? [deputyId] : []), ...handlerIds] },
        role: { in: CHANNEL_POLICY.designatorRoles as any },
      },
      select: { id: true },
    });
    if (administrator) {
      throw new BadRequestException('Um administrador não pode fazer parte da equipa do canal. Convide ou escolha outra pessoa.');
    }

    const before = await this.prisma.whistleblowChannel.findUnique({ where: { organizationId } });
    const eligible = new Map((await this.candidates(organizationId)).map((c) => [c.id, c]));
    for (const id of [officerId, ...(deputyId ? [deputyId] : []), ...handlerIds]) {
      const person = eligible.get(id);
      if (!person) {
        throw new BadRequestException('Só pode designar utilizadores ativos com acesso de edição ao Canal de Denúncias.');
      }
      if (CHANNEL_POLICY.requireTwoStep && !person.twoStep) {
        throw new BadRequestException(`${person.name} ainda não ativou a verificação em dois passos.`);
      }
    }

    const data = { officerId, deputyId, handlerIds };
    await this.prisma.whistleblowChannel.upsert({
      where: { organizationId },
      create: { organizationId, ...data },
      update: data,
    });
    await this.record(organizationId, null, actor.id, 'DESIGNATION', {
      before: before ? { officerId: before.officerId, deputyId: before.deputyId, handlerIds: before.handlerIds } : null,
      after: data,
    });

    // The officer and the deputy, new and previous, always learn of a change.
    const told = [officerId, deputyId, before?.officerId, before?.deputyId].filter(Boolean) as string[];
    void this.alerts.send(organizationId, await this.peopleById(organizationId, told), {
      title: 'A equipa do canal de denúncias foi alterada',
      message: 'Um administrador alterou quem trata as denúncias. Confirme a equipa na aplicação.',
      cta: 'Ver a equipa',
    });

    return this.describe(organizationId, actor);
  }

  // ── Who has a case ────────────────────────────────────────────

  async setTeam(organizationId: string, reportId: string, userId: string, dto: any) {
    const { channel, row, facts, lead } = await this.open(organizationId, reportId, userId);
    if (!channel || !facts) throw new BadRequestException('Designe primeiro a equipa do canal.');
    if (!lead) throw new ForbiddenException('Só o responsável pelo cumprimento normativo ou o suplente atribui casos.');

    const handlerId = text(dto?.handlerId, 100);
    const supportIds = handlerId
      ? this.ids(dto?.supportIds, CHANNEL_POLICY.maxSupport, 'Apoio').filter((id) => id !== handlerId)
      : [];
    for (const id of [...(handlerId ? [handlerId] : []), ...supportIds]) {
      const member = channel.team.find((m) => m.id === id);
      if (!member || !canAct(member) || isExcluded(member, facts)) {
        throw new BadRequestException('Essa pessoa não pode ficar com este caso.');
      }
    }

    const handlerChanges = handlerId !== facts.assignedToId;
    const reason = text(dto?.reason, 2000);
    if (handlerChanges && facts.assignedToId && !reason) {
      throw new BadRequestException('Indique o motivo para mudar o responsável.');
    }
    const supportChanges = [...supportIds].sort().join() !== [...facts.support].sort().join();
    if (!handlerChanges && !supportChanges) return { id: row.id };

    await this.prisma.$transaction([
      this.prisma.whistleblowCaseMember.deleteMany({ where: { reportId, kind: 'SUPPORT' } }),
      this.prisma.whistleblowCaseMember.createMany({
        data: supportIds.map((id) => ({ reportId, userId: id, kind: 'SUPPORT' as const, createdById: userId })),
      }),
      this.prisma.whistleblowReport.update({
        where: { id: reportId },
        data: {
          assignedToId: handlerId,
          assignedAt: handlerChanges ? (handlerId ? new Date() : null) : undefined,
        },
        select: { id: true },
      }),
      this.prisma.whistleblowTimeline.create({
        data: {
          reportId,
          event: WhistleblowTimelineEvent.ASSIGNED,
          description: seal(organizationId, handlerId ? 'Equipa do caso definida.' : 'Atribuição removida.'),
          actorId: userId,
          actorRole: 'MANAGER',
        },
      }),
    ]);
    await this.record(organizationId, reportId, userId, 'TEAM', {
      before: { handlerId: facts.assignedToId, supportIds: facts.support },
      after: { handlerId, supportIds },
      reason,
    });

    const added = [handlerId, ...supportIds].filter(
      (id): id is string => !!id && id !== userId && id !== facts.assignedToId && !facts.support.includes(id),
    );
    void this.alerts.send(organizationId, channel.team.filter((m) => added.includes(m.id)), {
      title: 'Foi-lhe atribuído um caso do canal de denúncias',
      message: `Referência ${row.referenceCode}.`,
      facts: [['Referência', row.referenceCode]],
      reportId,
    });
    return { id: row.id };
  }

  /**
   * Sets someone aside from a case: anyone who has it may declare their own conflict; the officer or the deputy
   * may also set aside somebody else (the person reported, for instance). There is no way back from the screen.
   */
  async exclude(organizationId: string, reportId: string, userId: string, dto: any) {
    const { channel, row, facts, lead } = await this.open(organizationId, reportId, userId);
    if (!channel || !facts) throw new BadRequestException('Designe primeiro a equipa do canal.');
    const target = text(dto?.userId, 100) ?? userId;
    if (target !== userId && !lead) {
      throw new ForbiddenException('Só o responsável pelo cumprimento normativo ou o suplente afasta outra pessoa.');
    }
    if (!channel.team.some((m) => m.id === target)) throw new BadRequestException('Utilizador inválido');
    const reason = required(dto?.reason, 'Motivo', 2000);
    const wasHandler = facts.assignedToId === target;

    await this.prisma.$transaction([
      this.prisma.whistleblowCaseMember.deleteMany({ where: { reportId, userId: target } }),
      this.prisma.whistleblowCaseMember.create({
        data: { reportId, userId: target, kind: 'EXCLUDED', reason: seal(organizationId, reason), createdById: userId },
      }),
      this.prisma.whistleblowReport.update({
        where: { id: reportId },
        data: wasHandler ? { assignedToId: null, assignedAt: null } : {},
        select: { id: true },
      }),
      this.prisma.whistleblowTimeline.create({
        data: {
          reportId,
          event: WhistleblowTimelineEvent.ASSIGNED,
          description: seal(organizationId, 'Uma pessoa foi afastada deste caso.'),
          actorId: userId,
          actorRole: 'MANAGER',
        },
      }),
    ]);
    await this.record(organizationId, reportId, userId, 'EXCLUDE', { userId: target, reason, wasHandler });
    await this.warnIfNobody(organizationId, reportId, row.referenceCode);
    // `left`: the person asking no longer has the case.
    return { id: row.id, left: target === userId };
  }

  // ── New report ────────────────────────────────────────────────

  /** Never throws: the report is stored, and a failed alert must not tell the reporter otherwise. */
  async newReport(organizationId: string, reportId: string, referenceCode: string, ackDeadline: Date): Promise<void> {
    try {
      const deadline = ackDeadline.toLocaleDateString('pt-PT', {
        timeZone: 'Europe/Lisbon', day: '2-digit', month: '2-digit', year: 'numeric',
      });
      const alert = {
        title: 'Nova denúncia no canal de denúncias',
        message: `Referência ${referenceCode}. Acusar a receção ao denunciante até ${deadline} (Lei n.º 93/2021).`,
        facts: [['Referência', referenceCode], ['Acusar a receção até', deadline]] as Array<[string, string]>,
        reportId,
      };

      const channel = await this.load(organizationId);
      if (!channel) {
        await this.alerts.send(organizationId, await this.administrators(organizationId), {
          ...alert,
          message: `${alert.message} Designe quem trata as denúncias.`,
          cta: 'Designar a equipa',
        });
        return;
      }

      const row = await this.prisma.whistleblowReport.findFirst({ where: { id: reportId, organizationId }, select: FACTS });
      if (!row) return;
      const facts = toFacts(organizationId, row);
      // The handlers hear of it too: reference and date only, whether or not they can open it yet.
      await this.alerts.send(
        organizationId,
        channel.team.filter((m) => m.active && !isExcluded(m, facts)),
        alert,
      );
      await this.warnIfNobody(organizationId, reportId, referenceCode);
    } catch (e: any) {
      this.alerts.failed(organizationId, e);
    }
  }

  /** A case that neither the officer nor the deputy can take: the administrators are asked to designate someone. */
  private async warnIfNobody(organizationId: string, reportId: string, referenceCode: string) {
    const channel = await this.load(organizationId);
    const row = await this.prisma.whistleblowReport.findFirst({ where: { id: reportId, organizationId }, select: FACTS });
    if (!channel || !row) return;
    const facts = toFacts(organizationId, row);
    if (channel.team.some((m) => leads(channel, m.id, facts))) return;
    await this.alerts.send(organizationId, await this.administrators(organizationId), {
      title: 'Uma denúncia está sem quem a possa tratar',
      message: `Referência ${referenceCode}. Reveja a equipa do canal de denúncias (responsável e suplente).`,
      facts: [['Referência', referenceCode]],
      cta: 'Rever a equipa',
      reportId,
    });
  }

  administrators(organizationId: string) {
    return this.prisma.user.findMany({
      where: { organizationId, status: 'ACTIVE', role: { in: CHANNEL_POLICY.designatorRoles as any } },
      select: { id: true, email: true },
    });
  }

  private peopleById(organizationId: string, ids: string[]) {
    return this.prisma.user.findMany({
      where: { organizationId, status: 'ACTIVE', id: { in: [...new Set(ids)] } },
      select: { id: true, email: true },
    });
  }

  // ── Who is told about a case ──────────────────────────────────

  /**
   * Who has the case now: the handler, and the officer and the deputy who can take it. With `handlerFirst`, the
   * handler alone when there is one. Without a team, or with nobody able to take the case, the administrators.
   */
  async watchers(organizationId: string, reportId: string, handlerFirst = false) {
    const channel = await this.load(organizationId);
    const row = channel
      ? await this.prisma.whistleblowReport.findFirst({ where: { id: reportId, organizationId }, select: FACTS })
      : null;
    if (!channel || !row) return this.administrators(organizationId);
    const facts = toFacts(organizationId, row);
    const handler = channel.team.find((m) => m.id === facts.assignedToId && canOpen(channel, m.id, facts));
    if (handler && handlerFirst) return [handler];
    const people = channel.team.filter((m) => m === handler || leads(channel, m.id, facts));
    return people.length ? people : this.administrators(organizationId);
  }

  // ── Trail ─────────────────────────────────────────────────────

  async record(organizationId: string, reportId: string | null, actorId: string, action: string, details?: object) {
    await this.prisma.whistleblowAuditEntry.create({
      // Details can quote what was written about a case.
      data: { organizationId, reportId, actorId, action, details: details && { sealed: seal(organizationId, JSON.stringify(details)) } },
    });
  }

  /** One entry per person and case every few minutes: the screen asks for the case again while it is open. */
  async recordRead(organizationId: string, reportId: string, actorId: string, action = 'READ') {
    const since = new Date(Date.now() - 5 * 60_000);
    const recent = await this.prisma.whistleblowAuditEntry.findFirst({
      where: { organizationId, reportId, actorId, action, createdAt: { gte: since } },
      select: { id: true },
    });
    if (!recent) await this.record(organizationId, reportId, actorId, action);
  }

  async trail(organizationId: string, reportId: string, userId: string) {
    const { lead } = await this.open(organizationId, reportId, userId);
    if (!lead) throw new ForbiddenException('Só o responsável pelo cumprimento normativo ou o suplente vê o registo.');
    const entries = await this.prisma.whistleblowAuditEntry.findMany({
      where: { organizationId, reportId },
      select: { id: true, actorId: true, action: true, details: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    const people = await this.prisma.user.findMany({
      where: { organizationId, id: { in: [...new Set(entries.map((e) => e.actorId))] } },
      select: { id: true, firstName: true, lastName: true },
    });
    const names = new Map(people.map((p) => [p.id, fullName(p)]));
    return entries.map((e) => ({
      id: e.id,
      action: e.action,
      createdAt: e.createdAt,
      actor: names.get(e.actorId) ?? null,
      reason: this.details(organizationId, e.details)?.reason ?? null,
    }));
  }

  private details(organizationId: string, stored: any): any {
    return stored?.sealed ? JSON.parse(open(organizationId, stored.sealed as string)) : stored;
  }

  private ids(value: unknown, max: number, label: string): string[] {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value)) throw new BadRequestException(`${label}: lista inválida`);
    const ids = [...new Set(value.map((v) => text(v, 100)).filter((v): v is string => !!v))];
    if (ids.length > max) throw new BadRequestException(`${label}: no máximo ${max}`);
    return ids;
  }
}
