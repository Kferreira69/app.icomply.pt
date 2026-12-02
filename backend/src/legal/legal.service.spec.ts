import { ConflictException, ForbiddenException } from '@nestjs/common';
import { LegalService, NOTICE_DAYS } from './legal.service';

const DAY = 86_400_000;
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString();
const admin = { userId: 'u1', organizationId: 'org-1', role: 'ADMIN' };

/** A tiny in-memory stand-in for the tables the service touches. */
function setup(opts: { orgName?: string; mailMode?: string; role?: string } = {}) {
  const versions: any[] = [];
  const acceptances: any[] = [];
  const notices: any[] = [];
  const receipts: any[] = [];
  const notifications: any[] = [];
  const sent: any[] = [];
  const byDate = (list: any[]) => [...list].sort((a, b) => b.publishedAt - a.publishedAt);
  const prisma: any = {
    organization: {
      findUnique: async () => ({ id: 'org-1', name: opts.orgName ?? 'Cliente Lda' }),
      findMany: async () => [{ id: 'org-1', name: 'Cliente Lda' }],
    },
    user: {
      findUnique: async ({ where }: any) => ({ id: where.id, email: 'admin@cliente.test', role: opts.role ?? 'SUPER_ADMIN', organization: { name: 'Contemporary Constellation' } }),
      findMany: async () => [{ id: 'u1', email: 'admin@cliente.test', organizationId: 'org-1' }],
    },
    dpaVersion: {
      findFirst: async ({ where }: any = {}) => byDate(versions).find((v) => !where?.requiresAcceptance || v.requiresAcceptance) ?? null,
      findMany: async ({ where }: any = {}) => byDate(versions).filter((v) => !where?.publishedAt || v.publishedAt >= where.publishedAt.gte),
      findUnique: async ({ where }: any) => versions.find((v) => v.version === where.version) ?? null,
      create: async ({ data }: any) => { const row = { ...data, publishedAt: new Date(Date.now() + versions.length) }; versions.push(row); return row; },
    },
    dpaAcceptance: {
      findFirst: async ({ where }: any) => acceptances.find((a) => a.organizationId === where.organizationId && where.version.in.includes(a.version)) ?? null,
      findMany: async () => acceptances,
      create: async ({ data }: any) => { acceptances.push({ signedAt: new Date(), ...data }); return data; },
    },
    legalNotice: {
      create: async ({ data }: any) => { const row = { id: `n${notices.length + 1}`, publishedAt: new Date(), ...data }; notices.push(row); return row; },
      findMany: async () => [],
    },
    legalNoticeReceipt: {
      createMany: async ({ data }: any) => receipts.push(...data.map((d: any, i: number) => ({ id: `r${receipts.length + i}`, readAt: null, objectedAt: null, ...d }))),
      updateMany: async ({ where, data }: any) => receipts.filter((r) => r.noticeId === where.noticeId && r.userId === where.userId).forEach((r) => Object.assign(r, data)),
      count: async () => receipts.filter((r) => !r.readAt).length,
      findUnique: async ({ where }: any) => {
        const r = receipts.find((x) => x.noticeId === where.noticeId_userId.noticeId && x.userId === where.noticeId_userId.userId);
        return r ? { ...r, notice: notices.find((n) => n.id === r.noticeId) } : null;
      },
      update: async ({ where, data }: any) => Object.assign(receipts.find((r) => r.id === where.id), data),
    },
    notification: { createMany: async ({ data }: any) => notifications.push(...data) },
  };
  const mail: any = {
    testConnection: async () => ({ mode: opts.mailMode ?? 'sendgrid' }),
    sendNotification: jest.fn(async (to: string, title: string, message: string) => { sent.push({ to, title, message }); }),
  };
  const service = new LegalService(prisma, mail, { get: () => undefined } as any);
  return { service, versions, acceptances, notices, receipts, notifications, sent };
}

const pdf = { buffer: Buffer.from('%PDF-1.7 teste'), originalname: 'dpa.pdf' };
const notice = (over: object = {}) => ({ kind: 'SUBPROCESSOR' as const, titlePt: 'Novo subcontratante', bodyPt: 'Passamos a usar <X>.', effectiveAt: inDays(NOTICE_DAYS + 1), ...over });

describe('notices to customers', () => {
  it('require 30 days for a new subprocessor, a DPA or a privacy change', async () => {
    const { service, notices } = setup();
    for (const kind of ['SUBPROCESSOR', 'DPA', 'PRIVACY'] as const) {
      await expect(service.publishNotice('root', notice({ kind, effectiveAt: inDays(15) }))).rejects.toThrow(/30 dias/);
    }
    expect(notices).toHaveLength(0);
    await expect(service.publishNotice('root', notice({ kind: 'OTHER', effectiveAt: inDays(1) }))).resolves.toMatchObject({ recipients: 1 });
  });

  it('reach each administrator in the application and by email, escaped', async () => {
    const t = setup();
    await expect(t.service.publishNotice('root', notice())).resolves.toMatchObject({ recipients: 1, emailsSent: 1, emailsFailed: 0 });
    expect(t.notifications).toEqual([expect.objectContaining({ userId: 'u1', type: 'SYSTEM', entityType: 'LegalNotice' })]);
    expect(t.sent[0].message).toContain('&lt;X&gt;');
    expect(t.sent[0].message).toContain('dpo@icomply.pt');
    expect(t.receipts[0].emailSentAt).toBeInstanceOf(Date);
  });

  it('do not claim an email was sent where email is not configured', async () => {
    const t = setup({ mailMode: 'stub' });
    await expect(t.service.publishNotice('root', notice())).resolves.toMatchObject({ emailsSent: 0, emailsFailed: 1 });
    expect(t.receipts[0].emailSentAt).toBeUndefined();
    expect(t.receipts[0].emailError).toMatch(/não configurado/);
  });

  it('record reading and a single objection, and tell the data protection contact', async () => {
    const t = setup();
    const { id } = await t.service.publishNotice('root', notice());
    await t.service.markRead(admin, id);
    expect(t.receipts[0].readAt).toBeInstanceOf(Date);
    await t.service.objectTo(admin, id, 'Não aceitamos.');
    expect(t.sent.at(-1).to).toBe('dpo@icomply.pt');
    await expect(t.service.objectTo(admin, id, 'outra vez')).rejects.toBeInstanceOf(ConflictException);
  });

  it('can only be published by the platform', async () => {
    const t = setup({ role: 'ADMIN' });
    await expect(t.service.publishNotice('someone', notice())).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('data processing agreement', () => {
  it('is asked of the customer administrator until accepted, with proof of what was accepted', async () => {
    const t = setup();
    expect((await t.service.status(admin)).dpa.required).toBe(false); // nothing published yet
    await t.service.publishDpa('root', { version: '1.3' }, pdf);
    expect((await t.service.status(admin)).dpa).toMatchObject({ required: true, version: '1.3' });
    expect((await t.service.status({ ...admin, role: 'VIEWER' })).dpa.required).toBe(false);

    await t.service.acceptDpa(admin, { version: '1.3', signerName: 'Ana', signerRole: 'Gerente', confirm: true }, { ip: '10.0.0.1' });
    expect((await t.service.status(admin)).dpa.required).toBe(false);
    expect(t.acceptances[0]).toMatchObject({ method: 'IN_APP', sha256: t.versions[0].sha256, ip: '10.0.0.1' });
  });

  it('refuses an outdated version, and anyone who is not the customer’s administrator', async () => {
    const t = setup();
    await t.service.publishDpa('root', { version: '1.3' }, pdf);
    await t.service.publishDpa('root', { version: '2.0' }, pdf);
    const dto = { version: '1.3', signerName: 'Ana', signerRole: 'Gerente', confirm: true };
    await expect(t.service.acceptDpa(admin, dto, {})).rejects.toBeInstanceOf(ConflictException);
    await expect(t.service.acceptDpa({ ...admin, role: 'VIEWER' }, { ...dto, version: '2.0' }, {})).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('does not ask again for a minor version, and does for a new one that requires it', async () => {
    const t = setup();
    await t.service.publishDpa('root', { version: '1.3' }, pdf);
    await t.service.recordSignedDpa('root', { organizationId: 'org-1', version: '1.3', signerName: 'Rui', signerRole: 'CEO', signedAt: inDays(-2), reference: 'arquivo/2026/DPA-cliente.pdf' });
    expect((await t.service.status(admin)).dpa.required).toBe(false);
    await t.service.publishDpa('root', { version: '1.4', requiresAcceptance: false }, pdf);
    expect((await t.service.status(admin)).dpa.required).toBe(false);
    await t.service.publishDpa('root', { version: '2.0' }, pdf);
    expect((await t.service.status(admin)).dpa).toMatchObject({ required: true, version: '2.0' });
  });

  it('must be a PDF and is never published twice with the same number', async () => {
    const t = setup();
    await expect(t.service.publishDpa('root', { version: '1.3' }, { buffer: Buffer.from('nope'), originalname: 'x' })).rejects.toThrow(/PDF/);
    await t.service.publishDpa('root', { version: '1.3' }, pdf);
    await expect(t.service.publishDpa('root', { version: '1.3' }, pdf)).rejects.toBeInstanceOf(ConflictException);
  });

  it('is not asked of the platform’s own organisation', async () => {
    const t = setup({ orgName: 'Contemporary Constellation' });
    await t.service.publishDpa('root', { version: '1.3' }, pdf);
    expect((await t.service.status({ ...admin, role: 'SUPER_ADMIN' })).dpa.required).toBe(false);
  });
});
