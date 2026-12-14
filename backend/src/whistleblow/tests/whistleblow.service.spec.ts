import { BadRequestException, NotFoundException } from '@nestjs/common';
import { readFileSync } from 'fs';
import { join } from 'path';
import { WhistleblowService } from '../whistleblow.service';
import { WhistleblowChannelService } from '../whistleblow-channel.service';
import { open } from '../channel-vault';

const ORG = 'org-1';

function make() {
  const prisma: any = {
    whistleblowReport: {
      count: jest.fn().mockResolvedValue(0),
      findFirst: jest.fn().mockResolvedValue({ id: 'r1', organizationId: ORG, status: 'RECEIVED', regulatoryNotified: false }),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'r1', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'r1', ...data })),
    },
    whistleblowTimeline: {
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 't1', ...data })),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    whistleblowPerson: { createMany: jest.fn().mockResolvedValue({ count: 0 }) },
    // No designated team: access follows the module permissions (see channel-access.spec for the other case).
    whistleblowChannel: { findUnique: jest.fn().mockResolvedValue(null) },
    whistleblowAuditEntry: { create: jest.fn().mockResolvedValue({}), findFirst: jest.fn().mockResolvedValue(null) },
    codeOfConduct: {
      findFirst: jest.fn().mockResolvedValue({ id: 'c1' }),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'c1', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'c1', ...data })),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    codeOfConductAck: { upsert: jest.fn().mockResolvedValue({}) },
    whistleblowTraining: {
      findFirst: jest.fn().mockResolvedValue({ id: 'tr1' }),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'tr1', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'tr1', ...data })),
    },
    whistleblowTrainingAttendee: {
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      upsert: jest.fn().mockResolvedValue({}),
    },
    // The array form: the operations were already started by the mocks, so only their results are gathered.
    $transaction: jest.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
    user: {
      findFirst: jest.fn().mockResolvedValue({ id: 'u1' }),
      findUnique: jest.fn().mockResolvedValue({ role: 'COMPLIANCE_MANAGER' }),
      findMany: jest.fn().mockImplementation(async ({ where }: any) => where.id.in.map((id: string) => ({ id }))),
    },
  };
  const alerts: any = { send: jest.fn().mockResolvedValue(undefined), failed: jest.fn() };
  const channel = new WhistleblowChannelService(prisma, {} as any, alerts);
  return { service: new WhistleblowService(prisma, channel), prisma, alerts };
}

const report = (over: any = {}) => ({
  category: 'FRAUD', subject: 'Assunto da denúncia', description: 'Descrição detalhada', ...over,
});

describe('WhistleblowService', () => {
  describe('submitReport (public)', () => {
    it('keeps reporter identity out of anonymous reports (also when the flag is missing)', async () => {
      const { service, prisma } = make();
      await service.submitReport(ORG, report({ reporterName: 'Ana', reporterEmail: 'a@x.pt', reporterPhone: '1', reporterDept: 'IT', reporterRelation: 'EMPLOYEE' }));
      const data = prisma.whistleblowReport.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ organizationId: ORG, isAnonymous: true, reporterName: null, reporterEmail: null, reporterPhone: null, reporterDept: null, reporterRelation: null });
    });

    it('stores identity only for identified reports, and ignores protected columns', async () => {
      const { service, prisma } = make();
      await service.submitReport(ORG, report({
        isAnonymous: false, reporterName: ' Ana ', reporterEmail: 'a@x.pt',
        status: 'CONCLUDED', organizationId: 'org-2', referenceCode: 'DEN-0000', secureToken: 'mine', assignedToId: 'u9',
      }));
      const data = prisma.whistleblowReport.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ organizationId: ORG, isAnonymous: false });
      expect([open(ORG, data.reporterName), open(ORG, data.reporterEmail)]).toEqual(['Ana', 'a@x.pt']);
      // Stored encrypted, and the reporter's code only as a hash.
      expect(JSON.stringify(data)).not.toMatch(/"Ana"|a@x\.pt/);
      expect(data.secureToken).toMatch(/^sha256:[0-9a-f]{64}$/);
      expect(data.referenceCode).toMatch(/^DEN-\d{4}-[2-9A-HJ-NP-Z]{6}$/);
      expect(data.secureToken).not.toBe('mine');
      for (const k of ['status', 'assignedToId']) expect(data).not.toHaveProperty(k);
    });

    it('validates category, required texts, dates and booleans', async () => {
      const { service } = make();
      await expect(service.submitReport(ORG, report({ category: 'NOPE' }))).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.submitReport(ORG, report({ subject: '' }))).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.submitReport(ORG, report({ incidentDate: 'garbage' }))).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.submitReport(ORG, report({ isAnonymous: 'maybe' }))).rejects.toBeInstanceOf(BadRequestException);
    });

    it('validates and caps the persons list', async () => {
      const { service, prisma } = make();
      await service.submitReport(ORG, report({ persons: [{ role: 'ACCUSED', name: ' Rui ', reportId: 'other', id: 'x' }] }));
      // persons and the first timeline entry are written together with the report (one atomic write)
      const persons = prisma.whistleblowReport.create.mock.calls[0][0].data.persons.createMany.data;
      expect(persons.map((p: any) => ({ ...p, name: open(ORG, p.name) }))).toEqual([
        { role: 'ACCUSED', name: 'Rui', jobTitle: null, department: null, notes: null },
      ]);
      expect(persons[0].name).not.toContain('Rui');
      expect(prisma.whistleblowReport.create.mock.calls[0][0].data.timeline.create).toMatchObject({ event: 'SUBMITTED', actorRole: 'REPORTER' });
      expect(prisma.whistleblowPerson.createMany).not.toHaveBeenCalled();
      await expect(service.submitReport(ORG, report({ persons: [{ role: 'BOSS' }] }))).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.submitReport(ORG, report({ persons: 'x' }))).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.submitReport(ORG, report({ persons: Array(21).fill({ role: 'WITNESS' }) }))).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('submitBySlug (anonymous channel)', () => {
    const withOrg = (org: any) => {
      const t = make();
      t.prisma.organization = { findFirst: jest.fn().mockResolvedValue(org) };
      return t;
    };

    it('records the report in the active organisation of the slug', async () => {
      const { service, prisma } = withOrg({ id: ORG });
      const res = await service.submitBySlug('acme', report({ organizationId: 'org-2' }));
      expect(prisma.organization.findFirst.mock.calls[0][0].where).toEqual({ slug: 'acme', isActive: true });
      expect(prisma.whistleblowReport.create.mock.calls[0][0].data.organizationId).toBe(ORG);
      expect(Object.keys(res).sort()).toEqual(['ackDeadline', 'message', 'referenceCode', 'secureToken']);
    });

    it('is a 404, not a 2xx with an error inside, when there is no such organisation', async () => {
      const { service, prisma } = withOrg(null);
      await expect(service.submitBySlug('nope', report())).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.whistleblowReport.create).not.toHaveBeenCalled();
    });

    it('does not look the slug up for an invalid report', async () => {
      const { service, prisma } = withOrg({ id: ORG });
      await expect(service.submitBySlug('acme', {})).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.submitBySlug('acme', undefined)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.organization.findFirst).not.toHaveBeenCalled();
    });
  });

  describe('getStatusByToken', () => {
    const stored = { referenceCode: 'DEN-2026-ABCDEF', status: 'UNDER_INVESTIGATION', conclusionSummary: 'rascunho', conclusionType: 'SUBSTANTIATED' };

    it('never selects identity, internal notes or ids, and keeps a draft outcome internal', async () => {
      const { service, prisma } = make();
      prisma.whistleblowReport.findUnique = jest.fn().mockResolvedValue(stored);
      expect(await service.getStatusByToken('tok')).toMatchObject({ conclusionSummary: null, conclusionType: null });
      expect(Object.keys(prisma.whistleblowReport.findUnique.mock.calls[0][0].select).sort()).toEqual([
        'acknowledgedAt', 'ackDeadline', 'category', 'concludedAt', 'conclusionSummary', 'conclusionType',
        'createdAt', 'organizationId', 'referenceCode', 'resolutionDeadline', 'status', 'subject',
      ].sort());
    });

    it('shows the outcome once the report is closed', async () => {
      const { service, prisma } = make();
      prisma.whistleblowReport.findUnique = jest.fn().mockResolvedValue({ ...stored, status: 'CONCLUDED' });
      expect(await service.getStatusByToken('tok')).toMatchObject({ conclusionSummary: 'rascunho', conclusionType: 'SUBSTANTIATED' });
      prisma.whistleblowReport.findUnique.mockResolvedValue(null);
      await expect(service.getStatusByToken('tok')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('updateReport', () => {
    it('is scoped to the organisation', async () => {
      const { service, prisma } = make();
      prisma.whistleblowReport.findFirst.mockResolvedValue(null);
      await expect(service.updateReport(ORG, 'r1', { status: 'ARCHIVED' }, 'u1')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.whistleblowReport.findFirst.mock.calls[0][0].where).toEqual({ id: 'r1', organizationId: ORG });
    });

    it('writes only manager-editable fields and keeps the status timeline', async () => {
      const { service, prisma } = make();
      await service.updateReport(ORG, 'r1', {
        status: 'CONCLUDED', conclusionSummary: ' feito ', conclusionType: 'SUBSTANTIATED',
        organizationId: 'org-2', secureToken: 'x', referenceCode: 'x', reporterName: 'leak', ackDeadline: '2000-01-01', isAnonymous: false,
      }, 'u1');
      const data = prisma.whistleblowReport.update.mock.calls[0][0].data;
      expect(data).toMatchObject({ status: 'CONCLUDED', conclusionType: 'SUBSTANTIATED' });
      expect(open(ORG, data.conclusionSummary)).toBe('feito');
      expect(data.concludedAt).toBeInstanceOf(Date);
      for (const k of ['organizationId', 'secureToken', 'referenceCode', 'reporterName', 'ackDeadline', 'isAnonymous']) expect(data).not.toHaveProperty(k);
      // the trace is part of the same write as the change
      expect(data.timeline.createMany.data[0]).toMatchObject({ event: 'CONCLUDED', actorId: 'u1', actorRole: 'MANAGER' });
      expect(prisma.whistleblowTimeline.createMany).not.toHaveBeenCalled();
      expect(prisma.whistleblowReport.update.mock.calls[0][0].select).toEqual({ id: true, status: true });
    });

    it('rejects an invalid status/conclusion and an assignee from another organisation', async () => {
      const { service, prisma } = make();
      await expect(service.updateReport(ORG, 'r1', { status: 'DONE' }, 'u1')).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateReport(ORG, 'r1', { conclusionType: 'WHATEVER' }, 'u1')).rejects.toBeInstanceOf(BadRequestException);
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.updateReport(ORG, 'r1', { assignedToId: 'stranger' }, 'u1')).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({ id: 'stranger', organizationId: ORG });
      expect(prisma.whistleblowReport.update).not.toHaveBeenCalled();
    });
  });

  describe('addNote', () => {
    it('only writes to reports of the caller organisation', async () => {
      const { service, prisma } = make();
      prisma.whistleblowReport.findFirst.mockResolvedValue(null);
      await expect(service.addNote(ORG, 'foreign', 'nota', 'u1')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.whistleblowTimeline.create).not.toHaveBeenCalled();
      const ok = make();
      await ok.service.addNote(ORG, 'r1', ' nota ', 'u1');
      const note = ok.prisma.whistleblowTimeline.create.mock.calls[0][0].data;
      expect(note).toMatchObject({ reportId: 'r1', event: 'NOTE_ADDED' });
      expect(open(ORG, note.description)).toBe('nota');
    });
  });

  describe('code of conduct', () => {
    it('create forces the organisation and only keeps editable fields', async () => {
      const { service, prisma } = make();
      await service.upsertCodeOfConduct(ORG, { title: 'Código', content: 'texto', publish: true, organizationId: 'org-2', id: 'x', publishedAt: '2000-01-01' });
      const data = prisma.codeOfConduct.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ organizationId: ORG, title: 'Código', content: 'texto', version: '1.0', requiresAck: true });
      expect(data.publishedAt).toBeInstanceOf(Date);
      expect(data).not.toHaveProperty('id');
      await expect(service.upsertCodeOfConduct(ORG, { content: 'x' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('update is scoped and ignores organizationId', async () => {
      const { service, prisma } = make();
      await service.upsertCodeOfConduct(ORG, { title: 'Novo', organizationId: 'org-2' }, 'c1');
      expect(prisma.codeOfConduct.findFirst.mock.calls[0][0].where).toEqual({ id: 'c1', organizationId: ORG });
      expect(prisma.codeOfConduct.update.mock.calls[0][0].data).not.toHaveProperty('organizationId');
      prisma.codeOfConduct.findFirst.mockResolvedValue(null);
      await expect(service.upsertCodeOfConduct(ORG, { title: 'x' }, 'foreign')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('acknowledge only works for a code of conduct of the organisation', async () => {
      const { service, prisma } = make();
      prisma.codeOfConduct.findFirst.mockResolvedValue(null);
      await expect(service.acknowledgeCodeOfConduct(ORG, 'foreign', 'u1', '1.1.1.1')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.codeOfConduct.findFirst.mock.calls[0][0].where).toEqual({ id: 'foreign', organizationId: ORG });
      expect(prisma.codeOfConductAck.upsert).not.toHaveBeenCalled();
    });
  });

  describe('trainings', () => {
    it('createTraining enrols only users of the organisation and caps the list', async () => {
      const { service, prisma } = make();
      await service.createTraining(ORG, { title: 'RGPC', trainingDate: '2026-12-01', attendeeIds: ['u1', 'u2', 'u1'], organizationId: 'org-2', id: 'x' });
      expect(prisma.user.findMany.mock.calls[0][0].where).toEqual({ id: { in: ['u1', 'u2'] }, organizationId: ORG });
      expect(prisma.whistleblowTraining.create.mock.calls[0][0].data).toMatchObject({ organizationId: ORG, title: 'RGPC', durationMinutes: 60, mandatory: true });
      expect(prisma.whistleblowTraining.create.mock.calls[0][0].data).not.toHaveProperty('id');
      expect(prisma.whistleblowTrainingAttendee.createMany.mock.calls[0][0].data).toEqual([
        { trainingId: 'tr1', userId: 'u1' }, { trainingId: 'tr1', userId: 'u2' },
      ]);

      prisma.user.findMany.mockResolvedValue([{ id: 'u1' }]); // u2 is from another org
      await expect(service.createTraining(ORG, { title: 'x', trainingDate: '2026-12-01', attendeeIds: ['u1', 'u2'] })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createTraining(ORG, { title: 'x', trainingDate: '2026-12-01', attendeeIds: Array.from({ length: 501 }, (_, i) => `u${i}`) })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createTraining(ORG, { title: 'x', trainingDate: 'bad' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createTraining(ORG, { title: 'x', trainingDate: '2026-12-01', durationMinutes: -5 })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createTraining(ORG, { title: 'x', trainingDate: '2026-12-01', materialUrl: 'javascript:alert(1)' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('updateTraining is scoped to the organisation', async () => {
      const { service, prisma } = make();
      prisma.whistleblowTraining.findFirst.mockResolvedValue(null);
      await expect(service.updateTraining(ORG, 'foreign', { title: 'x' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.whistleblowTraining.findFirst.mock.calls[0][0].where).toEqual({ id: 'foreign', organizationId: ORG });
      expect(prisma.whistleblowTraining.update).not.toHaveBeenCalled();
    });

    it('markAttendance requires both the training and the user to be in the organisation', async () => {
      const { service, prisma } = make();
      await service.markAttendance(ORG, 'tr1', 'u1', true, 90);
      expect(prisma.whistleblowTraining.findFirst.mock.calls[0][0].where).toEqual({ id: 'tr1', organizationId: ORG });
      expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({ id: 'u1', organizationId: ORG });
      expect(prisma.whistleblowTrainingAttendee.upsert).toHaveBeenCalledTimes(1);

      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.markAttendance(ORG, 'tr1', 'stranger', true)).rejects.toBeInstanceOf(BadRequestException);
      prisma.whistleblowTraining.findFirst.mockResolvedValue(null);
      await expect(service.markAttendance(ORG, 'foreign', 'u1', true)).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.markAttendance(ORG, 'tr1', 'u1', true, 500)).rejects.toBeInstanceOf(NotFoundException); // training check first
      expect(prisma.whistleblowTrainingAttendee.upsert).toHaveBeenCalledTimes(1);
    });
  });
});

describe('annual report', () => {
  it('counts the entries of each month of the year asked for', async () => {
    const { service, prisma } = make();
    prisma.whistleblowReport.count.mockResolvedValue(3);
    prisma.whistleblowReport.groupBy = jest.fn().mockResolvedValue([]);
    prisma.whistleblowReport.findMany = jest.fn().mockResolvedValue(
      ['2026-11-30T23:30:00Z', '2026-01-01T00:00:00Z', '2026-11-02T10:00:00Z'].map((d) => ({ createdAt: new Date(d) })),
    );
    prisma.whistleblowTraining.findMany = jest.fn().mockResolvedValue([]);

    const result = await service.getMenacReport(ORG, 2026);

    expect(result.byMonth).toEqual([{ month: 1, count: 1 }, { month: 11, count: 2 }]);
    expect(prisma.whistleblowReport.findMany.mock.calls[0][0].where).toEqual({
      organizationId: ORG,
      createdAt: { gte: new Date('2026-01-01T00:00:00Z'), lt: new Date('2027-01-01T00:00:00Z') },
    });
  });
});

// A stored report with every column of the model, read the way Prisma reads it: `select` picks, otherwise all
// columns come back (plus the relations asked in `include`).
function pick(row: any, args: any = {}): any {
  if (Array.isArray(row)) return row.map((r) => pick(r, args));
  if (!row) return row;
  const columns = Object.fromEntries(Object.entries(row).filter(([, v]) => !v || typeof v !== 'object' || v instanceof Date));
  const shape = args.select ?? args.include;
  const out: any = args.select ? {} : columns;
  for (const [key, value] of Object.entries(shape ?? {})) {
    out[key] = value === true ? row[key] : pick(row[key], value);
  }
  return out;
}

describe('management answers', () => {
  const when = new Date('2026-01-10T10:00:00Z');
  const user = { id: 'u1', firstName: 'Eva', lastName: 'Reis', email: 'eva@x.pt' };
  // The column names come from the schema, so that a new column is covered without touching this test.
  const schema = readFileSync(join(__dirname, '../../../prisma/schema.prisma'), 'utf8');
  const columns = schema
    .split(/^model WhistleblowReport \{/m)[1]
    .split(/^\}/m)[0]
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .filter(([name, type]) => /^[a-z]\w*$/.test(name ?? '') && /^(String|Boolean|DateTime|Int|Whistleblow(Category|Status))\??$/.test(type ?? ''))
    .map(([name]) => name);
  const stored = {
    ...Object.fromEntries(columns.map((name) => [name, `value of ${name}`])),
    status: 'RECEIVED',
    ackDeadline: when,
    resolutionDeadline: when,
    createdAt: when,
    assignedTo: user,
    persons: [{ id: 'p1', reportId: 'r1', role: 'ACCUSED', name: 'Rui', jobTitle: 'x', department: 'y', notes: 'z' }],
    evidences: [{ id: 'e1', reportId: 'r1', fileUrl: 'u' }],
    timeline: [{ id: 't1', reportId: 'r1', event: 'SUBMITTED', description: 'd', actorId: 'u1', actorRole: 'MANAGER', metadata: { a: 1 }, createdAt: when, actor: user }],
  };
  const keys = (o: object) => Object.keys(o).sort();
  const setup = () => {
    const t = make();
    t.prisma.whistleblowReport.findMany = jest.fn().mockImplementation(async (args: any) => [pick(stored, args)]);
    t.prisma.whistleblowReport.findFirst.mockImplementation(async (args: any) => pick(stored, args));
    t.prisma.whistleblowReport.update.mockImplementation(async (args: any) => pick({ ...stored, ...args.data }, args));
    return t;
  };

  it('reads the columns of the model', () => {
    expect(columns).toEqual(expect.arrayContaining(['id', 'organizationId', 'subject', 'updatedAt']));
    expect(columns.length).toBeGreaterThan(30);
  });

  it('lists with the fields the page uses', async () => {
    const { service, prisma } = setup();
    const { reports } = await service.listReports(ORG);
    expect(prisma.whistleblowReport.findMany.mock.calls[0][0].where).toEqual({ organizationId: ORG });
    expect(keys(reports[0])).toEqual([
      'ackDeadline', 'ackOverdue', 'acknowledgedAt', 'assignedTo', 'category', 'concludedAt', 'createdAt', 'id',
      'internalNotes', 'isAnonymous', 'referenceCode', 'resolutionDeadline', 'resolutionOverdue', 'status',
    ]);
    expect(keys(reports[0].assignedTo!)).toEqual(['firstName', 'lastName']);
    expect(reports[0]).toMatchObject({ ackOverdue: true, resolutionOverdue: true });
  });

  it('opens one report with the fields the page uses', async () => {
    const { service, prisma } = setup();
    const report: any = await service.getReport(ORG, 'r1', 'u1');
    expect(prisma.whistleblowReport.findFirst.mock.calls[0][0].where).toEqual({ id: 'r1', organizationId: ORG });
    expect(keys(report)).toEqual([
      'acknowledgedAt', 'category', 'conclusionSummary', 'conclusionType', 'createdAt', 'deadlineExtended',
      'description', 'id', 'incidentDate', 'incidentLocation', 'isAnonymous', 'persons', 'referenceCode',
      'repeatOffense', 'resolutionDeadline', 'status', 'subject', 'timeline',
    ]);
    expect(keys(report.persons[0])).toEqual(['department', 'id', 'jobTitle', 'name', 'role']);
    expect(keys(report.timeline[0])).toEqual(['actor', 'actorRole', 'createdAt', 'description', 'id']);
    expect(keys(report.timeline[0].actor)).toEqual(['firstName', 'lastName']);
  });

  it('answers an update with the id and the status', async () => {
    const { service } = setup();
    expect(await service.updateReport(ORG, 'r1', { status: 'UNDER_INVESTIGATION' }, 'u1')).toEqual({
      id: 'value of id',
      status: 'UNDER_INVESTIGATION',
    });
  });
});

describe('whistleblowing — robustness and confidentiality', () => {
  it('never hands the reporter token to the people who manage the reports', async () => {
    const { service, prisma } = make();
    prisma.whistleblowReport.findMany = jest.fn().mockResolvedValue([]);
    await service.listReports(ORG, {});
    expect(prisma.whistleblowReport.findMany.mock.calls[0][0].select).not.toHaveProperty('secureToken');
    await service.getReport(ORG, 'r1', 'u1');
    expect(prisma.whistleblowReport.findFirst.mock.calls[0][0].select).not.toHaveProperty('secureToken');
  });

  it('draws another reference when the first one clashes, and gives up on other errors', async () => {
    const { service, prisma } = make();
    prisma.whistleblowReport.create
      .mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 'P2002' }))
      .mockImplementation(async ({ data }: any) => ({ id: 'r1', ...data }));
    const res = await service.submitReport(ORG, report());
    expect(prisma.whistleblowReport.create).toHaveBeenCalledTimes(2);
    expect(res.referenceCode).toMatch(/^DEN-\d{4}-/);
    const failing = make();
    failing.prisma.whistleblowReport.create.mockRejectedValue(new Error('db down'));
    await expect(failing.service.submitReport(ORG, report())).rejects.toThrow('db down');
    expect(failing.prisma.whistleblowReport.create).toHaveBeenCalledTimes(1);
  });

  it('answers a bad year of the annual report with a 400', async () => {
    const { service, prisma } = make();
    for (const year of ['abc', NaN, 99999, 1, undefined, '2026-01-01']) {
      await expect(service.getMenacReport(ORG, year as any)).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(prisma.whistleblowReport.count).not.toHaveBeenCalled();
  });

  it('keeps one active code of conduct: a new version (active by default) and an activated one end the others', async () => {
    const { service, prisma } = make();
    await service.upsertCodeOfConduct(ORG, { title: 'Código', content: 'texto' });
    expect(prisma.codeOfConduct.updateMany.mock.calls[0][0]).toEqual({ where: { organizationId: ORG, isActive: true }, data: { isActive: false } });
    expect(prisma.codeOfConduct.create.mock.calls[0][0].data.isActive).toBe(true);
    prisma.codeOfConduct.updateMany.mockClear();
    await service.upsertCodeOfConduct(ORG, { title: 'Rascunho', content: 'texto', isActive: false });
    expect(prisma.codeOfConduct.updateMany).not.toHaveBeenCalled();

    await service.upsertCodeOfConduct(ORG, { isActive: true }, 'c1');
    expect(prisma.codeOfConduct.updateMany.mock.calls[0][0]).toEqual({ where: { organizationId: ORG, isActive: true, id: { not: 'c1' } }, data: { isActive: false } });
  });

  it('clears the completion date when somebody is marked as not attended', async () => {
    const { service, prisma } = make();
    await service.markAttendance(ORG, 'tr1', 'u1', false);
    expect(prisma.whistleblowTrainingAttendee.upsert.mock.calls[0][0].update.completedAt).toBeNull();
    await service.markAttendance(ORG, 'tr1', 'u1', true);
    expect(prisma.whistleblowTrainingAttendee.upsert.mock.calls[1][0].update.completedAt).toBeInstanceOf(Date);
  });
});
