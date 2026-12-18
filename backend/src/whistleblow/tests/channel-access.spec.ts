// With a designated team, a case is only opened by who has it. Without one, nothing changes.
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { CHANNEL_POLICY, Channel, CaseFacts, canOpen, leads, sameName } from '../channel-policy';
import { WhistleblowService } from '../whistleblow.service';
import { WhistleblowChannelService } from '../whistleblow-channel.service';

const ORG = 'org-1';

const person = (id: string, firstName: string, lastName: string, over: any = {}) => ({
  id, firstName, lastName, email: `${id}@x.pt`, status: 'ACTIVE', totpEnabled: true, role: 'COMPLIANCE_MANAGER', ...over,
});

const PEOPLE = [
  person('officer', 'Ana', 'Costa'),
  person('deputy', 'Bruno', 'Dias'),
  person('handler', 'Carla', 'Esteves'),
  person('other', 'Duarte', 'Faria'),
  person('admin', 'Eva', 'Gomes', { role: 'ADMIN' }),
];

const matches = (row: any, where: any = {}): boolean =>
  Object.entries(where).every(([key, value]: [string, any]) => {
    if (value === undefined) return true;
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      if ('in' in value) return value.in.includes(row[key]);
      if ('notIn' in value) return !value.notIn.includes(row[key]);
      if ('gte' in value) return row[key] >= value.gte;
      return true;
    }
    return row[key] === value;
  });

/** Just enough of the database for these services. */
function make({ team = true }: { team?: boolean } = {}) {
  const db = {
    channel: team ? { organizationId: ORG, officerId: 'officer', deputyId: 'deputy', handlerIds: ['handler', 'other'] } : (null as any),
    users: PEOPLE.map((p) => ({ ...p, organizationId: ORG })),
    reports: [] as any[],
    members: [] as any[],
    audit: [] as any[],
    notices: [] as any[],
  };
  const addReport = (id: string, over: any = {}) => {
    db.reports.push({
      id, organizationId: ORG, referenceCode: `DEN-${id}`, status: 'RECEIVED', assignedToId: null,
      regulatoryNotified: false, reporterName: 'Quem denuncia', reporterEmail: 'q@x.pt', accused: [], ...over,
    });
  };
  const row = (r: any) => ({
    ...r,
    members: db.members.filter((m) => m.reportId === r.id),
    persons: r.accused.map((name: string) => ({ name })),
    timeline: [],
  });
  const prisma: any = {
    whistleblowChannel: {
      findUnique: jest.fn(async () => db.channel),
      upsert: jest.fn(async ({ create, update }: any) => (db.channel = db.channel ? { ...db.channel, ...update } : create)),
    },
    user: {
      findMany: jest.fn(async ({ where }: any) =>
        db.users.filter((u) => matches(u, where))),
      findFirst: jest.fn(async ({ where }: any) => db.users.find((u) => matches(u, where)) ?? null),
      findUnique: jest.fn(async ({ where }: any) => db.users.find((u) => matches(u, where)) ?? null),
    },
    whistleblowReport: {
      findMany: jest.fn(async ({ where }: any) => db.reports.filter((r) => matches(r, where)).map(row)),
      findFirst: jest.fn(async ({ where, select }: any) => {
        const found = db.reports.find((r) => matches(r, where));
        if (!found) return null;
        const full: any = row(found);
        // Only what was asked for, so the tests see what each answer reads.
        return select ? Object.fromEntries(Object.keys(select).map((k) => [k, full[k]])) : full;
      }),
      count: jest.fn(async ({ where }: any) => db.reports.filter((r) => matches(r, where)).length),
      groupBy: jest.fn(async () => []),
      update: jest.fn(async ({ where, data }: any) => Object.assign(db.reports.find((r) => r.id === where.id), data)),
    },
    whistleblowCaseMember: {
      deleteMany: jest.fn(async ({ where }: any) => {
        db.members = db.members.filter((m) => !matches(m, where));
      }),
      createMany: jest.fn(async ({ data }: any) => db.members.push(...data)),
      create: jest.fn(async ({ data }: any) => db.members.push(data)),
    },
    whistleblowTimeline: { create: jest.fn(async () => ({})), createMany: jest.fn(async () => ({})) },
    whistleblowAuditEntry: {
      create: jest.fn(async ({ data }: any) => db.audit.push({ id: `a${db.audit.length}`, createdAt: new Date(), ...data })),
      findFirst: jest.fn(async ({ where }: any) => db.audit.find((e) => matches(e, where)) ?? null),
      findMany: jest.fn(async ({ where }: any) => db.audit.filter((e) => matches(e, where))),
    },
    $transaction: jest.fn(async (steps: Promise<unknown>[]) => Promise.all(steps)),
  };
  const permissions: any = { getUserPermissions: jest.fn(async () => ({ denuncias: 2 })) };
  const alerts: any = {
    send: jest.fn(async (_org: string, people: any[], alert: any) => {
      db.notices.push({ to: people.map((p) => p.id).sort(), ...alert });
    }),
    failed: jest.fn(),
  };
  const channel = new WhistleblowChannelService(prisma, permissions, alerts);
  return { db, addReport, prisma, permissions, channel, service: new WhistleblowService(prisma, channel) };
}

const facts = (over: Partial<CaseFacts> = {}): CaseFacts => ({ assignedToId: null, support: [], excluded: [], accused: [], ...over });
const team = (over: Record<string, Partial<Channel['team'][number]>> = {}): Channel => ({
  team: (['officer', 'deputy', 'handler'] as const).map((id, i) => ({
    id, role: (['OFFICER', 'DEPUTY', 'HANDLER'] as const)[i], firstName: PEOPLE[i].firstName, lastName: PEOPLE[i].lastName,
    email: `${id}@x.pt`, active: true, twoStep: true, admin: false, ...over[id],
  })),
});

describe('who opens a case', () => {
  const saved = { ...CHANNEL_POLICY };
  afterEach(() => Object.assign(CHANNEL_POLICY, saved));

  it('is the officer or the deputy until it is assigned, then also who has it', () => {
    const t = team();
    expect(['officer', 'deputy', 'handler', 'admin'].map((id) => canOpen(t, id, facts()))).toEqual([true, true, false, false]);
    expect(canOpen(t, 'handler', facts({ assignedToId: 'handler' }))).toBe(true);
    expect(canOpen(t, 'handler', facts({ support: ['handler'] }))).toBe(true);
    expect(canOpen(t, undefined, facts())).toBe(false);
  });

  it('is never who declared a conflict or is named in the report, whatever the role', () => {
    const t = team();
    expect(canOpen(t, 'officer', facts({ excluded: ['officer'] }))).toBe(false);
    expect(canOpen(t, 'officer', facts({ accused: ['Dra. ANA Maria Costa'] }))).toBe(false);
    expect(canOpen(t, 'handler', facts({ assignedToId: 'handler', accused: ['carla esteves'] }))).toBe(false);
    expect(leads(t, 'deputy', facts({ accused: ['Ana Costa'] }))).toBe(true);
  });

  it('compares names without accents and needs both the first and the last', () => {
    expect(sameName({ firstName: 'João', lastName: 'Sá Gonçalves' }, 'Joao Goncalves')).toBe(true);
    expect(sameName({ firstName: 'João', lastName: 'Gonçalves' }, 'João')).toBe(false);
    expect(sameName({ firstName: 'João', lastName: 'Gonçalves' }, 'Maria Gonçalves')).toBe(false);
    expect(sameName({ firstName: '', lastName: '' }, 'Maria')).toBe(false);
  });

  it('needs an active account with two-step verification', () => {
    expect(canOpen(team({ officer: { twoStep: false } }), 'officer', facts())).toBe(false);
    expect(canOpen(team({ officer: { active: false } }), 'officer', facts())).toBe(false);
    CHANNEL_POLICY.requireTwoStep = false;
    expect(canOpen(team({ officer: { twoStep: false } }), 'officer', facts())).toBe(true);
  });

  it('follows the policy for the deputy and for unassigned cases', () => {
    CHANNEL_POLICY.deputyAlwaysActs = false;
    expect(canOpen(team(), 'deputy', facts())).toBe(false);
    expect(canOpen(team(), 'deputy', facts({ excluded: ['officer'] }))).toBe(true);
    expect(canOpen(team({ officer: { active: false } }), 'deputy', facts())).toBe(true);
    CHANNEL_POLICY.handlersSeeUnassigned = true;
    expect(canOpen(team(), 'handler', facts())).toBe(true);
    expect(canOpen(team(), 'handler', facts({ assignedToId: 'other' }))).toBe(false);
  });
});

describe('an organisation without a designated team', () => {
  it('keeps the access it had: module permissions only, without the reporter identity', async () => {
    const t = make({ team: false });
    t.addReport('r1');
    expect((await t.service.listReports(ORG, {}, 'other')).total).toBe(1);
    const report: any = await t.service.getReport(ORG, 'r1', 'other');
    expect(report.reporterName).toBeUndefined();
    expect(report.team).toBeUndefined();
    await t.service.addNote(ORG, 'r1', 'nota', 'other');
    expect(t.db.audit.map((e) => e.action)).toEqual(['READ', 'NOTE']);
  });

  it('gives an administrator the numbers and no report', async () => {
    const t = make({ team: false });
    t.addReport('r1');
    expect((await t.service.listReports(ORG, {}, 'admin')).reports).toEqual([]);
    expect((await t.service.getDashboard(ORG, 'admin')).total).toBe(1);
    await expect(t.service.getReport(ORG, 'r1', 'admin')).rejects.toThrow(NotFoundException);
    await expect(t.service.updateReport(ORG, 'r1', { status: 'ACKNOWLEDGED' }, 'admin')).rejects.toThrow(NotFoundException);
    await expect(t.service.addNote(ORG, 'r1', 'nota', 'admin')).rejects.toThrow(NotFoundException);
    expect(t.db.audit).toEqual([]);
  });

  it('tells the administrators of a new report and asks them to designate', async () => {
    const t = make({ team: false });
    t.addReport('r1');
    await t.channel.newReport(ORG, 'r1', 'DEN-r1', new Date('2026-12-14T10:00:00Z'));
    expect(t.db.notices).toEqual([expect.objectContaining({ to: ['admin'], cta: 'Designar a equipa' })]);
    expect(t.db.notices[0].message).toContain('14/12/2026');
  });
});

describe('an organisation with a designated team', () => {
  it('shows each person their cases, and nothing to the administrator', async () => {
    const t = make();
    t.addReport('r1');
    t.addReport('r2', { assignedToId: 'handler' });
    const seen = async (userId: string) => (await t.service.listReports(ORG, {}, userId)).reports.map((r: any) => r.id);
    expect(await seen('officer')).toEqual(['r1', 'r2']);
    expect(await seen('handler')).toEqual(['r2']);
    expect(await seen('other')).toEqual([]);
    expect(await seen('admin')).toEqual([]);
    expect((await t.service.getDashboard(ORG, 'admin')).total).toBe(2);
    expect((await t.service.getDashboard(ORG, 'admin')).recentReports).toEqual([]);
  });

  it('answers as if the case did not exist to who does not have it', async () => {
    const t = make();
    t.addReport('r1');
    for (const userId of ['admin', 'handler']) {
      await expect(t.service.getReport(ORG, 'r1', userId)).rejects.toThrow(NotFoundException);
      await expect(t.service.updateReport(ORG, 'r1', { status: 'ACKNOWLEDGED' }, userId)).rejects.toThrow(NotFoundException);
      await expect(t.service.addNote(ORG, 'r1', 'nota', userId)).rejects.toThrow(NotFoundException);
    }
    expect(t.db.audit).toEqual([]);
  });

  it('gives who has the case the reporter identity and records the reading once', async () => {
    const t = make();
    t.addReport('r1');
    const report: any = await t.service.getReport(ORG, 'r1', 'officer');
    expect(report).toMatchObject({ reporterName: 'Quem denuncia', reporterEmail: 'q@x.pt' });
    expect(report.team).toMatchObject({ handler: null, canAssign: true });
    expect(report.secureToken).toBeUndefined();
    await t.service.getReport(ORG, 'r1', 'officer');
    expect(t.db.audit.map((e) => [e.actorId, e.action])).toEqual([['officer', 'READ']]);
  });

  it('assigns through the assignment only, by the officer or the deputy', async () => {
    const t = make();
    t.addReport('r1');
    await expect(t.service.updateReport(ORG, 'r1', { assignedToId: 'admin' }, 'officer')).rejects.toThrow(BadRequestException);
    await expect(t.channel.setTeam(ORG, 'r1', 'officer', { handlerId: 'admin' })).rejects.toThrow(BadRequestException);

    await t.channel.setTeam(ORG, 'r1', 'officer', { handlerId: 'handler', supportIds: ['other'] });
    expect(t.db.reports[0].assignedToId).toBe('handler');
    expect(t.db.notices[0].to).toEqual(['handler', 'other']);
    await expect(t.channel.setTeam(ORG, 'r1', 'handler', { handlerId: 'other' })).rejects.toThrow(ForbiddenException);
    await expect(t.channel.trail(ORG, 'r1', 'handler')).rejects.toThrow(ForbiddenException);

    await expect(t.channel.setTeam(ORG, 'r1', 'deputy', { handlerId: 'other' })).rejects.toThrow(/motivo/);
    await t.channel.setTeam(ORG, 'r1', 'deputy', { handlerId: 'other', reason: 'férias' });
    await expect(t.service.getReport(ORG, 'r1', 'handler')).rejects.toThrow(NotFoundException);
    expect((await t.channel.trail(ORG, 'r1', 'officer')).map((e) => e.reason)).toEqual([null, 'férias']);
  });

  it('says whether a case is assigned after a change of team, and reassigns it with the reason', async () => {
    const t = make();
    t.addReport('r1', { assignedToId: 'handler' });
    t.addReport('r2');
    t.db.channel = { ...t.db.channel, handlerIds: ['other'] };

    const report: any = await t.service.getReport(ORG, 'r1', 'officer');
    expect(report.team).toMatchObject({ handler: null, assigned: true });
    expect(report.team.available.map((m: any) => m.id)).toEqual(['officer', 'deputy', 'other']);
    expect(((await t.service.getReport(ORG, 'r2', 'officer')) as any).team.assigned).toBe(false);

    await expect(t.channel.setTeam(ORG, 'r1', 'officer', { handlerId: 'other' })).rejects.toThrow(/motivo/);
    await t.channel.setTeam(ORG, 'r1', 'officer', { handlerId: 'other', reason: 'Saiu da equipa.' });
    expect(t.db.reports[0].assignedToId).toBe('other');
  });

  it('sets aside who declares a conflict, and warns when nobody is left to lead', async () => {
    const t = make();
    t.addReport('r1', { assignedToId: 'handler' });
    await expect(t.channel.exclude(ORG, 'r1', 'handler', {})).rejects.toThrow(BadRequestException);
    await expect(t.channel.exclude(ORG, 'r1', 'handler', { userId: 'officer', reason: 'x' })).rejects.toThrow(ForbiddenException);
    expect(await t.channel.exclude(ORG, 'r1', 'handler', { reason: 'parentesco' })).toMatchObject({ left: true });
    expect(t.db.reports[0].assignedToId).toBeNull();
    await expect(t.service.getReport(ORG, 'r1', 'handler')).rejects.toThrow(NotFoundException);
    await expect(t.channel.setTeam(ORG, 'r1', 'officer', { handlerId: 'handler' })).rejects.toThrow(BadRequestException);

    await t.channel.exclude(ORG, 'r1', 'officer', { userId: 'deputy', reason: 'visado' });
    expect(t.db.notices).toEqual([]);
    await t.channel.exclude(ORG, 'r1', 'officer', { reason: 'também' });
    expect(t.db.notices).toEqual([expect.objectContaining({ to: ['admin'] })]);
  });

  it('tells the team of a new report, except who is named in it', async () => {
    const t = make();
    t.addReport('r1', { accused: ['Carla Esteves'] });
    await t.channel.newReport(ORG, 'r1', 'DEN-r1', new Date('2026-12-14T10:00:00Z'));
    expect(t.db.notices).toEqual([expect.objectContaining({ to: ['deputy', 'officer', 'other'] })]);
    expect(JSON.stringify(t.db.notices)).not.toContain('Quem denuncia');
  });

  it('never counts an administrator as part of the team, even one designated before', async () => {
    const t = make();
    t.addReport('r1', { assignedToId: 'handler' });
    t.db.users.find((u) => u.id === 'officer')!.role = 'ADMIN';
    await expect(t.service.getReport(ORG, 'r1', 'officer')).rejects.toThrow(NotFoundException);
    expect((await t.service.listReports(ORG, {}, 'officer')).reports).toEqual([]);
    const described = await t.channel.describe(ORG, { id: 'officer', role: 'ADMIN' });
    expect(described).toMatchObject({ numbersOnly: true, needsTwoStep: false, adminsInTeam: ['Ana Costa'] });
    const report: any = await t.service.getReport(ORG, 'r1', 'deputy');
    expect(report.team.available.map((m: any) => m.id)).toEqual(['deputy', 'handler', 'other']);
  });

  it('cannot have an administrator designated', async () => {
    const t = make({ team: false });
    const actor = { id: 'admin', role: 'ADMIN' };
    for (const input of [{ officerId: 'admin' }, { officerId: 'officer', deputyId: 'admin' }, { officerId: 'officer', handlerIds: ['admin'] }]) {
      await expect(t.channel.designate(ORG, actor, input)).rejects.toThrow(/administrador não pode/);
    }
    expect(t.db.channel).toBeNull();
    expect((await t.channel.describe(ORG, actor)).candidates.map((c) => c.id)).not.toContain('admin');
  });

  it('is designated by an administrator, among people who can act', async () => {
    const t = make({ team: false });
    const admin = { id: 'admin', role: 'ADMIN' };
    const input = { officerId: 'officer', deputyId: 'deputy', handlerIds: ['handler', 'officer'] };
    await expect(t.channel.designate(ORG, { id: 'officer', role: 'COMPLIANCE_MANAGER' }, input)).rejects.toThrow(ForbiddenException);
    await expect(t.channel.designate(ORG, admin, { ...input, deputyId: 'officer' })).rejects.toThrow(BadRequestException);
    await expect(t.channel.designate(ORG, admin, { officerId: 'stranger' })).rejects.toThrow(BadRequestException);
    t.db.users.find((u) => u.id === 'handler')!.totpEnabled = false;
    await expect(t.channel.designate(ORG, admin, input)).rejects.toThrow(/dois passos/);
    expect(t.db.channel).toBeNull();

    t.db.users.find((u) => u.id === 'handler')!.totpEnabled = true;
    const described = await t.channel.designate(ORG, admin, input);
    expect(t.db.channel).toMatchObject({ officerId: 'officer', deputyId: 'deputy', handlerIds: ['handler'] });
    expect(described).toMatchObject({ restricted: true, myRole: null, officer: { id: 'officer', name: 'Ana Costa' } });
    expect(t.db.notices[0].to).toEqual(['deputy', 'officer']);
    expect(t.db.audit.map((e) => e.action)).toEqual(['DESIGNATION']);

    // A change reaches the officer there was before.
    await t.channel.designate(ORG, admin, { officerId: 'other' });
    expect(t.db.notices[1].to).toEqual(['deputy', 'officer', 'other']);
  });
});
