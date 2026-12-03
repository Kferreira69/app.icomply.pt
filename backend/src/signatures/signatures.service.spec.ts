import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { SignaturesService } from './signatures.service';
import { sha256, verifyChain } from './signatures.rules';

let seq = 0;
const id = (prefix: string) => `${prefix}-${++seq}`;

/** A small in-memory stand-in for the tables the service touches. */
function setup(opts: { addon?: boolean; mail?: string } = {}) {
  const users = [
    { id: 'u-ana', organizationId: 'org-1', firstName: 'Ana', lastName: 'Silva', email: 'ana@cliente.test', status: 'ACTIVE' },
    { id: 'u-novo', organizationId: 'org-1', firstName: 'Nuno', lastName: 'Novo', email: 'nuno@cliente.test', status: 'INVITED' },
    { id: 'u-fora', organizationId: 'org-2', firstName: 'Outra', lastName: 'Empresa', email: 'x@outra.test', status: 'ACTIVE' },
  ];
  const policies: any[] = [
    { id: 'p-1', organizationId: 'org-1', title: 'Política de IA', version: '1.0', content: 'Regras de uso.', status: 'APPROVED', attachments: [] },
    { id: 'p-draft', organizationId: 'org-1', title: 'Rascunho', version: '1.0', content: '...', status: 'DRAFT', attachments: [] },
  ];
  const requests: any[] = [];
  const recipients: any[] = [];
  const records: any[] = [];
  const emails: any[] = [];

  const withRelations = (r: any) => ({
    ...r,
    request: requests.find((q) => q.id === r.requestId),
    record: records.find((x) => x.recipientId === r.id) ?? null,
  });
  const matchesEmail = (u: any, w: any) => w.email?.equals && u.email.toLowerCase() === w.email.equals.toLowerCase();

  const db: any = {
    user: {
      findMany: async ({ where }: any) => users.filter((u) => u.organizationId === where.organizationId
        && (!where.OR || where.OR.some((w: any) => w.id?.in.includes(u.id) || matchesEmail(u, w)))),
      findUnique: async ({ where }: any) => users.find((u) => u.id === where.id) ?? null,
    },
    organization: { findUnique: async () => ({ name: 'Cliente Lda' }) },
    policy: {
      findFirst: async ({ where }: any) => policies.find((p) => p.id === where.id && p.organizationId === where.organizationId) ?? null,
      findMany: async ({ where }: any) => policies.filter((p) => p.organizationId === where.organizationId),
    },
    policyAcknowledgment: { findMany: async () => [] },
    notification: { create: async () => ({}) },
    signatureRequest: {
      create: async ({ data }: any) => {
        const { recipients: nested, ...rest } = data;
        const request = { id: id('q'), status: 'OPEN', createdAt: new Date(), ...rest };
        requests.push(request);
        const rows = nested.create.map((p: any) => ({ id: id('r'), requestId: request.id, revokedAt: null, sentAt: null, tokenHash: null, ...p }));
        recipients.push(...rows);
        return { ...request, recipients: rows };
      },
      findFirst: async ({ where }: any) => {
        const q = requests.find((x) => x.id === where.id && x.organizationId === where.organizationId);
        if (!q) return null;
        return { ...q, recipients: recipients.filter((r) => r.requestId === q.id).map(withRelations), records: records.filter((r) => r.requestId === q.id) };
      },
      findMany: async ({ where }: any) => requests.filter((q) => q.organizationId === where.organizationId)
        .map((q) => ({ ...q, recipients: recipients.filter((r) => r.requestId === q.id).map(withRelations) })).reverse(),
      update: async ({ where, data }: any) => Object.assign(requests.find((q) => q.id === where.id), data),
    },
    signatureRecipient: {
      findUnique: async ({ where }: any) => {
        const row = recipients.find((r) => (where.tokenHash ? r.tokenHash === where.tokenHash : r.id === where.id));
        return row ? withRelations(row) : null;
      },
      findFirst: async ({ where }: any) => {
        const row = recipients.find((r) => r.id === where.id
          && (!where.userId || r.userId === where.userId)
          && (!where.requestId || r.requestId === where.requestId)
          && (!where.request || requests.find((q) => q.id === r.requestId)?.organizationId === where.request.organizationId));
        return row ? withRelations(row) : null;
      },
      findMany: async ({ where }: any) => recipients.filter((r) => r.userId === where.userId).map(withRelations),
      create: async ({ data }: any) => { const row = { id: id('r'), revokedAt: null, sentAt: null, tokenHash: null, ...data }; recipients.push(row); return row; },
      update: async ({ where, data }: any) => Object.assign(recipients.find((r) => r.id === where.id), data),
    },
    signatureRecord: {
      findFirst: async ({ where }: any) => records.filter((r) => r.requestId === where.requestId).sort((a, b) => b.sequence - a.sequence)[0] ?? null,
      findMany: async ({ where }: any) => records.filter((r) => r.requestId === where.requestId),
      create: async ({ data }: any) => { const row = { id: id('s'), ...data }; records.push(row); return row; },
    },
    $executeRaw: async () => 1,
    $transaction: async (fn: any) => fn(db),
  };

  const mail: any = {
    getMode: () => opts.mail ?? 'smtp',
    sendSignatureRequest: async (email: string, data: any) => {
      if ((opts.mail ?? 'smtp') === 'stub') return false;
      emails.push({ email, ...data });
      return true;
    },
  };
  const storage: any = { readLocalFile: () => Buffer.from('ficheiro'), uploadFile: async () => ({ key: 'signatures/copia' }) };
  const licensing: any = { hasActiveAddon: async () => opts.addon ?? true };
  const config: any = { get: () => 'https://app.test' };
  const service = new SignaturesService(db, mail, storage, licensing, config);

  const create = async (extra: any = {}) => {
    const created = await service.create('org-1', 'u-ana', {
      policyId: 'p-1', kind: 'AI_POLICY', userIds: ['u-ana'],
      external: [{ name: 'Rui Fora', email: 'rui@fora.test' }], ...extra,
    });
    await new Promise((r) => setImmediate(r)); // invitations go in the background
    return created;
  };
  const tokenSentTo = (email: string) => [...emails].reverse().find((e) => e.email === email)!.url.split('#')[1] as string;
  const mineId = () => recipients.find((r) => r.userId === 'u-ana').id as string;

  return { service, create, tokenSentTo, mineId, requests, recipients, records, emails, policies };
}

const meta = { ip: '10.0.0.1', userAgent: 'jest' };

describe('signed evidence service', () => {
  it('only creates requests with the add-on, from an approved policy and with people of the organisation', async () => {
    await expect(setup({ addon: false }).create()).rejects.toBeInstanceOf(ForbiddenException);
    await expect(setup().create({ policyId: 'p-draft' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(setup().create({ userIds: ['u-fora'] })).rejects.toBeInstanceOf(BadRequestException);
    await expect(setup().create({ userIds: [], external: [] })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('freezes the document, links the AI controls and invites each person in their own way', async () => {
    const s = setup();
    await s.create({ userIds: ['u-ana', 'u-novo'], controlCodes: ['5.2', '9.9'] });
    const [request] = s.requests;
    expect(request.documentText).toBe('Regras de uso.');
    expect(request.controlCodes).toEqual(['5.2']); // only controls of the kind
    const byEmail = new Map(s.emails.map((e) => [e.email, e]));
    expect(byEmail.get('ana@cliente.test')!.personal).toBe(false);
    expect(byEmail.get('ana@cliente.test')!.url).toBe('https://app.test/signatures');
    expect(byEmail.get('nuno@cliente.test')!.url).toContain('/assinar#'); // account not active yet
    const rui = s.recipients.find((r) => r.email === 'rui@fora.test');
    expect(rui.tokenHash).toBe(sha256(s.tokenSentTo('rui@fora.test'))); // only the hash is kept
  });

  it('records each signature once, in a chain that verifies', async () => {
    const s = setup();
    const { id: requestId } = await s.create();
    await s.service.signMine('org-1', 'u-ana', s.mineId(), { jobTitle: 'CISO', confirm: true }, meta);
    const token = s.tokenSentTo('rui@fora.test');
    const view = await s.service.signLink({ token, name: 'Rui Fora', jobTitle: 'Consultor', confirm: true }, meta);

    expect(view.signed).toMatchObject({ name: 'Rui Fora', role: 'Consultor' });
    expect(s.records.map((r) => [r.sequence, r.method, r.signerEmail])).toEqual([
      [1, 'ACCOUNT', 'ana@cliente.test'], [2, 'LINK', 'rui@fora.test'],
    ]);
    expect(verifyChain(s.records)).toEqual({ ok: true, brokenAt: null });
    await expect(s.service.signLink({ token, name: 'Rui', jobTitle: 'x', confirm: true }, meta)).rejects.toBeInstanceOf(ConflictException);

    const detail = await s.service.detail('org-1', requestId);
    expect(detail).toMatchObject({ signed: 2, total: 2, chain: { ok: true } });
    expect((await s.service.coverage('org-1'))['A.2.2']).toMatchObject({ requestId, signed: 2, total: 2 });
  });

  it('never gives the manager the personal link, nor where files are stored', async () => {
    const s = setup();
    const { id: requestId } = await s.create();
    const seen = JSON.stringify([await s.service.detail('org-1', requestId), await s.service.list('org-1')]);
    expect(seen).not.toContain(s.tokenSentTo('rui@fora.test'));
    expect(seen).not.toContain('tokenHash');
    expect(seen).not.toContain('s3Key');
  });

  it('replaces the link on a reminder and stops it when the person is revoked or the request closed', async () => {
    const s = setup();
    const { id: requestId } = await s.create();
    const first = s.tokenSentTo('rui@fora.test');
    const rui = s.recipients.find((r) => r.email === 'rui@fora.test');

    await s.service.remind('org-1', requestId, rui.id);
    await new Promise((r) => setImmediate(r));
    const second = s.tokenSentTo('rui@fora.test');
    expect(second).not.toBe(first);
    await expect(s.service.linkDocument(first)).rejects.toBeInstanceOf(NotFoundException);

    rui.tokenExpires = new Date(Date.now() - 1000);
    await expect(s.service.linkDocument(second)).rejects.toBeInstanceOf(NotFoundException);
    rui.tokenExpires = new Date(Date.now() + 60_000);

    await s.service.finish('org-1', requestId, 'CLOSED');
    await expect(s.service.linkDocument(second)).rejects.toBeInstanceOf(NotFoundException);
    await expect(s.service.signMine('org-1', 'u-ana', s.mineId(), { jobTitle: 'CISO', confirm: true }, meta))
      .rejects.toBeInstanceOf(ConflictException);

    const other = setup();
    const created = await other.create();
    const target = other.recipients.find((r) => r.email === 'rui@fora.test');
    await other.service.revoke('org-1', created.id, target.id);
    await expect(other.service.linkDocument(other.tokenSentTo('rui@fora.test'))).rejects.toBeInstanceOf(NotFoundException);
    expect(await other.service.detail('org-1', created.id)).toMatchObject({ signed: 0, total: 1 });
  });

  it('keeps requests of one organisation away from the others', async () => {
    const s = setup();
    const { id: requestId } = await s.create();
    await expect(s.service.detail('org-2', requestId)).rejects.toBeInstanceOf(NotFoundException);
    await expect(s.service.myDocument('org-1', 'u-novo', s.mineId())).rejects.toBeInstanceOf(NotFoundException);
  });

  it('leaves no link behind when there is no email provider', async () => {
    const s = setup({ mail: 'stub' });
    const { id: requestId } = await s.create({ userIds: [] });
    expect(s.recipients[0].tokenHash).toBeNull();
    expect(s.recipients[0].sentAt).toBeNull();
    await expect(s.service.remind('org-1', requestId)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('says when the policy has a newer version than the one being signed', async () => {
    const s = setup();
    await s.create();
    s.policies[0].version = '1.1';
    expect((await s.service.list('org-1'))[0]).toMatchObject({ version: '1.0', newerPolicyVersion: '1.1' });
  });
});
