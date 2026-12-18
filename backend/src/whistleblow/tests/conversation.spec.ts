// The conversation: the handler writes, who answers for the channel reads, the reporter comes in with their code.
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { CHANNEL_POLICY, CaseFacts, Channel, conversationAccess } from '../channel-policy';
import { PDFDocument } from 'pdf-lib';
import { cleanFile } from '../file-cleaning';
import { WhistleblowChannelService } from '../whistleblow-channel.service';
import { CONVERSATION_LIMITS, WhistleblowConversationService } from '../whistleblow-conversation.service';
import { REMINDERS, WhistleblowRemindersService, reminderDue } from '../whistleblow-reminders.service';
import { open } from '../channel-vault';

const ORG = 'org-1';
const DAY = 86_400_000;

// ── Files ─────────────────────────────────────────────────────

const segment = (marker: number, content: string) => {
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(content.length + 2, 2);
  return Buffer.concat([head, Buffer.from(content, 'latin1')]);
};
const SCAN = Buffer.concat([segment(0xda, 'sos'), Buffer.from([1, 2, 0xff, 0, 3, 0xff, 0xd0, 4])]);
const jpeg = Buffer.concat([
  Buffer.from([0xff, 0xd8]),
  segment(0xe0, 'JFIF\0etc'),
  segment(0xe1, 'Exif\0\0GPS 38.7,-9.1'),
  segment(0xed, 'Photoshop 3.0 author'),
  segment(0xfe, 'comment by Maria'),
  segment(0xdb, 'table'),
  SCAN,
  Buffer.from([0xff, 0xd9]),
  Buffer.from('a second picture with its own Exif'),
]);

const chunk = (type: string, content: string) => {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(content.length, 0);
  head.write(type, 4, 'latin1');
  return Buffer.concat([head, Buffer.from(content, 'latin1'), Buffer.alloc(4)]);
};
const png = Buffer.concat([
  Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
  chunk('IHDR', 'header'),
  chunk('tEXt', 'Author\0Maria'),
  chunk('eXIf', 'GPS'),
  chunk('IDAT', 'pixels'),
  chunk('IEND', ''),
  Buffer.from('trailing'),
]);

let onePage: Buffer;
beforeAll(async () => {
  const doc = await PDFDocument.create();
  doc.addPage([100, 100]);
  onePage = Buffer.from(await doc.save());
});

jest.mock('../../common/scan/virus-scan', () => ({ assertNoVirus: jest.fn(async () => undefined) }));

const upload = (originalname: string, buffer: Buffer = onePage) => ({ originalname, buffer });

describe('what may be attached', () => {
  it('takes out of a picture what says where, when and who', async () => {
    const photo = (await cleanFile(upload('foto.JPG', jpeg))).data.toString('latin1');
    expect(photo).not.toMatch(/Exif|GPS|Maria|Photoshop|second picture/);
    expect(photo).toContain('JFIF');
    expect(photo).toContain('table');
    expect((await cleanFile(upload('foto.jpg', jpeg))).data.includes(SCAN)).toBe(true);

    const image = (await cleanFile(upload('ecra.png', png))).data.toString('latin1');
    expect(image).not.toMatch(/Maria|GPS|trailing/);
    expect(image).toContain('pixels');
  });

  it('refuses other types, and content that is not what the name says', async () => {
    for (const name of ['virus.exe', 'pagina.html', 'macro.doc', 'macro.xlsm', 'sem-extensao', 'x.constructor']) {
      await expect(cleanFile(upload(name))).rejects.toThrow(BadRequestException);
    }
    for (const name of ['falso.jpg', 'falso.png', 'falso.docx']) {
      await expect(cleanFile(upload(name))).rejects.toThrow(BadRequestException);
    }
    await expect(cleanFile(upload('vazio.txt', Buffer.alloc(0)))).rejects.toThrow(BadRequestException);
    await expect(cleanFile(upload('binario.txt', Buffer.from([65, 0, 66])))).rejects.toThrow(BadRequestException);
    expect((await cleanFile(upload('nota.pdf'))).ext).toBe('pdf');
  });
});

// ── Access ────────────────────────────────────────────────────

const facts = (over: Partial<CaseFacts> = {}): CaseFacts => ({ assignedToId: null, support: [], excluded: [], accused: [], ...over });
const NAMES = { officer: ['Ana', 'Costa'], deputy: ['Bruno', 'Dias'], handler: ['Carla', 'Esteves'], other: ['Duarte', 'Faria'] };
const team: Channel = {
  team: Object.entries(NAMES).map(([id, [firstName, lastName]]) => ({
    id, firstName, lastName, email: `${id}@x.pt`, active: true, twoStep: true, admin: false,
    role: id === 'officer' ? 'OFFICER' : id === 'deputy' ? 'DEPUTY' : 'HANDLER',
  })),
};

describe('who reads and who writes', () => {
  const saved = { ...CHANNEL_POLICY };
  afterEach(() => Object.assign(CHANNEL_POLICY, saved));

  it('is the handler who writes; the officer and the deputy only read', () => {
    const on = facts({ assignedToId: 'handler', support: ['other'] });
    expect(conversationAccess(team, 'handler', on)).toEqual({ read: true, write: true });
    expect(conversationAccess(team, 'officer', on)).toEqual({ read: true, write: false });
    expect(conversationAccess(team, 'deputy', on)).toEqual({ read: true, write: false });
    expect(conversationAccess(team, 'other', on)).toEqual({ read: false, write: false });
    expect(conversationAccess(team, 'admin', on)).toEqual({ read: false, write: false });
    CHANNEL_POLICY.supportReadsConversation = true;
    expect(conversationAccess(team, 'other', on)).toEqual({ read: true, write: false });
  });

  it('gives nothing to who was set aside, and lets the officer answer a case they took', () => {
    expect(conversationAccess(team, 'officer', facts({ assignedToId: 'officer' }))).toEqual({ read: true, write: true });
    expect(conversationAccess(team, 'handler', facts({ assignedToId: 'handler', excluded: ['handler'] }))).toEqual({ read: false, write: false });
    expect(conversationAccess(team, 'officer', facts({ accused: ['Ana Costa'] }))).toEqual({ read: false, write: false });
  });
});

// ── The conversation ──────────────────────────────────────────

/** Just enough of the database, of the storage and of the alerts. */
function make({ designated = true, anonymous = true } = {}) {
  const db = {
    channel: designated ? { organizationId: ORG, officerId: 'officer', deputyId: 'deputy', handlerIds: ['handler', 'other'] } : null,
    reports: [] as any[],
    threads: [] as any[],
    messages: [] as any[],
    files: [] as any[],
    audit: [] as any[],
    stored: new Map<string, { name: string; data: Buffer }>(),
    notices: [] as any[],
  };
  const addReport = (id: string, over: any = {}) =>
    db.reports.push({
      id, organizationId: ORG, referenceCode: `DEN-${id}`, secureToken: `code-${id}`, status: 'RECEIVED',
      isAnonymous: anonymous, assignedToId: null, accused: [], ackReminderStage: null, resolutionReminderStage: null,
      ackDeadline: new Date(Date.now() + 7 * DAY), resolutionDeadline: new Date(Date.now() + 91 * DAY), ...over,
    });
  const users = Object.entries(NAMES).map(([id, [firstName, lastName]]) => ({
    id, firstName, lastName, email: `${id}@x.pt`, status: 'ACTIVE', totpEnabled: true, role: 'COMPLIANCE_MANAGER', organizationId: ORG,
  }));
  users.push({ id: 'admin', firstName: 'Eva', lastName: 'Gomes', email: 'admin@x.pt', status: 'ACTIVE', totpEnabled: true, role: 'ADMIN', organizationId: ORG });

  const reportOf = (message: any) => db.threads.find((t) => t.id === message.threadId)?.reportId;
  const messagesWhere = (where: any) =>
    db.messages.filter((m) =>
      (where.fromReporter === undefined || m.fromReporter === where.fromReporter) &&
      (where.readAt === undefined || m.readAt === where.readAt) &&
      (!where.thread || reportOf(m) === where.thread.reportId));
  const filesOf = (message: any) => {
    const ids = new Set(messagesWhere(message).map((m) => m.id));
    return db.files.filter((f) => ids.has(f.messageId));
  };
  let next = 0;
  const addMessage = (data: any, threadId: string) => {
    const { files, ...message } = data;
    const id = `m${++next}`;
    db.messages.push({ id, threadId, createdAt: new Date(), readAt: null, ...message });
    for (const file of files.create) db.files.push({ id: `f${++next}`, messageId: id, ...file });
  };

  const prisma: any = {
    whistleblowChannel: { findUnique: jest.fn(async () => db.channel) },
    user: {
      findMany: jest.fn(async ({ where }: any) =>
        users.filter((u) =>
          (!where.id || where.id.in.includes(u.id)) && (!where.role || where.role.in.includes(u.role)))),
      findUnique: jest.fn(async ({ where }: any) => users.find((u) => u.id === where.id) ?? null),
    },
    whistleblowReport: {
      findUnique: jest.fn(async ({ where }: any) => db.reports.find((r) => r.secureToken === where.secureToken) ?? null),
      findFirst: jest.fn(async ({ where }: any) => {
        const r = db.reports.find((x) => x.id === where.id);
        return r ? { ...r, members: [], persons: r.accused.map((name: string) => ({ name })) } : null;
      }),
      findMany: jest.fn(async () => db.reports.filter((r) => !['CONCLUDED', 'UNFOUNDED', 'ARCHIVED'].includes(r.status))),
      update: jest.fn(async ({ where, data }: any) => Object.assign(db.reports.find((r) => r.id === where.id), data)),
    },
    whistleblowThread: {
      findMany: jest.fn(async ({ where }: any) =>
        db.threads.filter((t) => t.reportId === where.reportId).map(({ reportId: _, ...t }) => ({
          ...t,
          messages: db.messages.filter((m) => m.threadId === t.id).map(({ threadId: __, ...m }) => ({
            ...m,
            files: db.files.filter((f) => f.messageId === m.id).map((f) => ({ id: f.id, name: f.name, size: f.size })),
          })),
        }))),
      findFirst: jest.fn(async ({ where }: any) => db.threads.find((t) => t.id === where.id && t.reportId === where.reportId) ?? null),
      count: jest.fn(async ({ where }: any) => db.threads.filter((t) => t.reportId === where.reportId).length),
      create: jest.fn(async ({ data }: any) => {
        const id = `t${++next}`;
        db.threads.push({ id, reportId: data.reportId, subject: data.subject, createdAt: new Date() });
        addMessage(data.messages.create, id);
      }),
    },
    whistleblowMessage: {
      create: jest.fn(async ({ data }: any) => addMessage(data, data.threadId)),
      count: jest.fn(async ({ where }: any) => messagesWhere(where).length),
      updateMany: jest.fn(async ({ where, data }: any) => messagesWhere(where).forEach((m) => Object.assign(m, data))),
    },
    whistleblowFile: {
      count: jest.fn(async ({ where }: any) => filesOf(where.message).length),
      aggregate: jest.fn(async ({ where }: any) => {
        const found = filesOf(where.message);
        return { _count: found.length, _sum: { size: found.length ? found.reduce((n, f) => n + f.size, 0) : null } };
      }),
      findFirst: jest.fn(async ({ where }: any) =>
        filesOf(where.message).find((f) => f.id === where.id) ?? null),
    },
    whistleblowAuditEntry: {
      create: jest.fn(async ({ data }: any) => db.audit.push({ createdAt: new Date(), ...data })),
      findFirst: jest.fn(async ({ where }: any) =>
        db.audit.find((e) => e.actorId === where.actorId && e.action === where.action && e.reportId === where.reportId) ?? null),
    },
  };
  const storage: any = {
    uploadFile: jest.fn(async (data: Buffer, name: string) => {
      const key = `whistleblow/${++next}`;
      db.stored.set(key, { name, data });
      return { key };
    }),
    readFile: jest.fn(async (key: string) => db.stored.get(key)?.data ?? null),
    deleteFile: jest.fn(async (key: string) => void db.stored.delete(key)),
  };
  const alerts: any = {
    send: jest.fn(async (_org: string, people: any[], alert: any) => {
      db.notices.push({ to: people.map((p) => p.id).sort(), ...alert });
    }),
    failed: jest.fn(),
  };
  const channel = new WhistleblowChannelService(prisma, {} as any, alerts);
  return {
    db, prisma, storage, alerts, addReport,
    conversation: new WhistleblowConversationService(prisma, channel, alerts, storage),
    reminders: new WhistleblowRemindersService(prisma, channel, alerts),
  };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));
const first = { subject: 'Mais provas', body: 'Tenho um documento.' };

describe('the conversation', () => {
  it('is not offered until the organisation has designated its people', async () => {
    const t = make({ designated: false });
    t.addReport('r1');
    expect(await t.conversation.forReporter('code-r1')).toEqual({ available: false, canWrite: false, threads: [] });
    await expect(t.conversation.reporterPost('code-r1', first)).rejects.toThrow(BadRequestException);
    await expect(t.conversation.forTeam(ORG, 'r1', 'officer')).rejects.toThrow(BadRequestException);
  });

  it('is reached with the code only, and only a text value is looked up', async () => {
    const t = make();
    t.addReport('r1');
    for (const code of ['nope', undefined, '', { not: '' }, ['code-r1']]) {
      await expect(t.conversation.forReporter(code)).rejects.toThrow(NotFoundException);
    }
  });

  it('goes from the reporter to the handler and back, saying what was read', async () => {
    const t = make();
    t.addReport('r1', { assignedToId: 'handler' });
    await t.conversation.reporterPost('code-r1', first);

    const seenByHandler: any = await t.conversation.forTeam(ORG, 'r1', 'handler');
    expect(seenByHandler.canWrite).toBe(true);
    await t.conversation.teamPost(ORG, 'r1', 'handler', { threadId: seenByHandler.threads[0].id, body: 'Recebido.' });

    const back: any = await t.conversation.forReporter('code-r1');
    expect(back.threads[0].messages.map((m: any) => [m.fromReporter, m.body, !!m.readAt])).toEqual([
      [true, 'Tenho um documento.', true],
      [false, 'Recebido.', false],
    ]);
    // the reporter is not told who writes
    expect(JSON.stringify(back)).not.toMatch(/authorId|author|handler|Carla/);
    expect(((await t.conversation.forTeam(ORG, 'r1', 'handler')) as any).threads[0].messages[1]).toMatchObject({
      author: 'Carla Esteves',
      readAt: expect.any(Date),
    });
  });

  it('is read by the officer without writing, and without counting as read', async () => {
    const t = make();
    t.addReport('r1', { assignedToId: 'handler' });
    await t.conversation.reporterPost('code-r1', first);
    const seen: any = await t.conversation.forTeam(ORG, 'r1', 'officer');
    expect(seen.canWrite).toBe(false);
    expect(t.db.messages[0].readAt).toBeNull();
    await expect(t.conversation.teamPost(ORG, 'r1', 'officer', { subject: 's', body: 'b' })).rejects.toThrow(ForbiddenException);
    // who does not have the case does not even learn that it exists
    for (const userId of ['admin', 'other']) {
      await expect(t.conversation.forTeam(ORG, 'r1', userId)).rejects.toThrow(NotFoundException);
      await expect(t.conversation.teamPost(ORG, 'r1', userId, first)).rejects.toThrow(NotFoundException);
    }
    expect(t.db.audit.map((e) => [e.actorId, e.action])).toEqual([['officer', 'CONVERSATION']]);
  });

  it('tells who handles the case once, until it is read, and never what was written', async () => {
    const t = make();
    t.addReport('r1');
    t.addReport('r2', { assignedToId: 'handler' });
    await t.conversation.reporterPost('code-r1', first);
    await t.conversation.reporterPost('code-r2', first);
    await settle();
    await t.conversation.reporterPost('code-r2', { subject: 'Outro', body: 'Mais.' });
    await settle();
    expect(t.db.notices.map((n) => n.to)).toEqual([['deputy', 'officer'], ['handler']]);
    expect(JSON.stringify(t.db.notices)).not.toMatch(/documento|Mais provas/);

    await t.conversation.forTeam(ORG, 'r2', 'handler');
    await t.conversation.reporterPost('code-r2', { subject: 'Ainda', body: 'Outra.' });
    await settle();
    expect(t.db.notices).toHaveLength(3);
  });

  it('keeps no file name of an anonymous reporter, and never answers with where a file is', async () => {
    const t = make();
    t.addReport('r1', { assignedToId: 'handler' });
    const answer = await t.conversation.reporterPost('code-r1', { subject: 'Provas' }, [
      upload('Contrato de Maria Silva.pdf'),
      upload('foto da Maria.jpg', jpeg),
    ]);
    expect(t.db.files.map((f) => open(ORG, f.name))).toEqual(['anexo-1.pdf', 'anexo-2.jpg']);
    // Neither the names nor the contents are stored as they are.
    expect(JSON.stringify([t.db.files, t.db.messages, t.db.threads])).not.toMatch(/anexo-|Provas/);
    expect([...t.db.stored.values()][0].data.subarray(0, 4).toString()).toBe('WBX1');
    expect(t.storage.uploadFile.mock.calls.map((c: any[]) => [c[1], c[3]])).toEqual([
      ['anexo.pdf', 'whistleblow'], ['anexo.jpg', 'whistleblow'],
    ]);
    expect((await t.conversation.reporterFile('code-r1', t.db.files[1].id)).data.toString('latin1')).not.toContain('GPS');
    expect(JSON.stringify(answer)).not.toMatch(/storageKey|whistleblow\/|Maria/);
  });

  it('keeps the names an identified reporter and the organisation give', async () => {
    const t = make({ anonymous: false });
    t.addReport('r1', { assignedToId: 'handler' });
    await t.conversation.reporterPost('code-r1', { subject: 's' }, [upload('Ata de março.pdf')]);
    await t.conversation.teamPost(ORG, 'r1', 'handler', { subject: 'r' }, [upload('Resposta.pdf')]);
    expect(t.db.files.map((f) => open(ORG, f.name))).toEqual(['Ata de março.pdf', 'Resposta.pdf']);
  });

  it('gives a file only to its own case and to who may read it, and records the download', async () => {
    const t = make();
    t.addReport('r1', { assignedToId: 'handler' });
    t.addReport('r2', { assignedToId: 'handler' });
    await t.conversation.reporterPost('code-r1', { subject: 's' }, [upload('a.pdf')]);
    const fileId = t.db.files[0].id;

    expect((await t.conversation.reporterFile('code-r1', fileId)).name).toBe('anexo-1.pdf');
    await expect(t.conversation.reporterFile('code-r2', fileId)).rejects.toThrow(NotFoundException);
    await expect(t.conversation.teamFile(ORG, 'r2', 'handler', fileId)).rejects.toThrow(NotFoundException);
    await expect(t.conversation.teamFile(ORG, 'r1', 'admin', fileId)).rejects.toThrow(NotFoundException);
    expect((await t.conversation.teamFile(ORG, 'r1', 'officer', fileId)).name).toBe('anexo-1.pdf');
    expect(t.db.audit.map((e) => [e.actorId, e.action])).toEqual([['officer', 'DOWNLOAD']]);
  });

  it('stores nothing when one of the files is refused or the message cannot be saved', async () => {
    const t = make();
    t.addReport('r1');
    await expect(t.conversation.reporterPost('code-r1', { subject: 's' }, [upload('a.pdf'), upload('b.exe')])).rejects.toThrow(BadRequestException);
    expect(t.storage.uploadFile).not.toHaveBeenCalled();

    t.prisma.whistleblowThread.create.mockRejectedValueOnce(new Error('down'));
    await expect(t.conversation.reporterPost('code-r1', { subject: 's' }, [upload('a.pdf')])).rejects.toThrow('down');
    expect(t.db.stored.size).toBe(0);
  });

  it('asks for something to say, closes when archived and has limits', async () => {
    const t = make();
    t.addReport('r1');
    t.addReport('r2', { status: 'ARCHIVED' });
    t.addReport('r3', { status: 'CONCLUDED' });
    await expect(t.conversation.reporterPost('code-r1', { subject: 's' })).rejects.toThrow(BadRequestException);
    await expect(t.conversation.reporterPost('code-r1', { body: 'sem assunto' })).rejects.toThrow(BadRequestException);
    await expect(t.conversation.reporterPost('code-r1', { threadId: 'x', body: 'b' })).rejects.toThrow(NotFoundException);
    await expect(t.conversation.reporterPost('code-r2', first)).rejects.toThrow(BadRequestException);
    expect((await t.conversation.forReporter('code-r2')).canWrite).toBe(false);
    // after the conclusion the reporter may still ask about the result
    await expect(t.conversation.reporterPost('code-r3', first)).resolves.toBeDefined();

    for (let i = 0; i < CONVERSATION_LIMITS.threads; i++) await t.conversation.reporterPost('code-r1', first);
    await expect(t.conversation.reporterPost('code-r1', first)).rejects.toThrow('limite de assuntos');
    const threadId = t.db.threads.find((x) => x.reportId === 'r1').id;
    const six = Array.from({ length: CONVERSATION_LIMITS.filesPerMessage }, (_, i) => upload(`${i}.pdf`));
    for (let i = 0; i < CONVERSATION_LIMITS.reporterFiles / CONVERSATION_LIMITS.filesPerMessage; i++) {
      await t.conversation.reporterPost('code-r1', { threadId }, six);
    }
    await expect(t.conversation.reporterPost('code-r1', { threadId }, [upload('a.pdf')])).rejects.toThrow('limite de ficheiros');
  });
});

// ── Deadlines ─────────────────────────────────────────────────

describe('deadline reminders', () => {
  const now = new Date('2026-12-07T07:40:00Z');
  const inDays = (days: number) => new Date(now.getTime() + days * DAY);

  it('goes once at each stage and does not go back', () => {
    const due = (days: number, sent: string | null, ahead = REMINDERS.resolution) =>
      reminderDue(inDays(days), sent, ahead, now)?.split('@')[0] ?? null;
    const at = (code: string, days: number) => `${code}@${inDays(days).toISOString().slice(0, 10)}`;
    expect(due(40, null)).toBeNull();
    expect(due(25, null)).toBe('D30');
    expect(due(10, at('D30', 10))).toBe('D14');
    expect(due(10, at('D14', 10))).toBeNull();
    expect(due(2, at('D7', 2))).toBe('D3');
    expect(due(5, null, REMINDERS.ack)).toBeNull();
    expect(due(3, null, REMINDERS.ack)).toBe('D4');
    expect(due(0.5, at('D2', 0.5), REMINDERS.ack)).toBe('D1');
  });

  it('insists every day for a week once late, then once a week', () => {
    let sent: string | null = null;
    const days: number[] = [];
    const deadline = inDays(-0.5);
    for (let day = 0; day <= 30; day++) {
      const next = reminderDue(deadline, sent, REMINDERS.resolution, new Date(now.getTime() + day * DAY));
      if (next) days.push(day);
      sent = next ?? sent;
    }
    expect(days).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 14, 21, 28]);
  });

  it('starts again when the deadline is moved', () => {
    const sent = reminderDue(inDays(-2), null, REMINDERS.resolution, now);
    expect(reminderDue(inDays(60), sent, REMINDERS.resolution, now)).toBeNull();
    expect(reminderDue(inDays(20), sent, REMINDERS.resolution, now)).toMatch(/^D30@/);
  });

  it('tells who has the case, with the reference and the date only', async () => {
    const t = make();
    t.addReport('r1', { ackDeadline: inDays(1), resolutionDeadline: inDays(80) });
    t.addReport('r2', { assignedToId: 'handler', status: 'UNDER_INVESTIGATION', ackDeadline: inDays(-60), resolutionDeadline: inDays(-1) });
    t.addReport('r3', { status: 'CONCLUDED', ackDeadline: inDays(-60), resolutionDeadline: inDays(-1) });

    expect(await t.reminders.remind(now)).toBe(2);
    expect(t.db.notices.map((n) => [n.reportId, n.to])).toEqual([
      ['r1', ['deputy', 'officer']],
      ['r2', ['deputy', 'handler', 'officer']],
    ]);
    expect(t.db.notices[1].message).toBe('Referência DEN-r2. Informar o denunciante até 06/12/2026.');
    expect(await t.reminders.remind(now)).toBe(0);
  });

  it('counts from the extended deadline', async () => {
    const t = make();
    t.addReport('r1', {
      status: 'UNDER_INVESTIGATION', resolutionDeadline: inDays(-3), deadlineExtended: true, extendedUntil: inDays(80),
    });
    expect(await t.reminders.remind(now)).toBe(0);
  });

  it('tells the administrators too after a week late', async () => {
    const t = make();
    t.addReport('r1', { status: 'UNDER_INVESTIGATION', resolutionDeadline: inDays(-8) });
    await t.reminders.remind(now);
    expect(t.db.notices.map((n) => n.to)).toEqual([['admin', 'deputy', 'officer']]);
  });

  it('goes to the administrators while there is no team', async () => {
    const t = make({ designated: false });
    t.addReport('r1', { ackDeadline: inDays(-1), resolutionDeadline: inDays(80) });
    await t.reminders.remind(now);
    expect(t.db.notices.map((n) => n.to)).toEqual([['admin']]);
  });
});
