import { matrixLines } from '../ai-labelling.export';
import { printable } from '../ai-labelling.report';
import { AiLabellingService } from '../ai-labelling.service';

// the few prisma calls the service makes, kept in memory
function setup(policy: Record<string, unknown> = {}) {
  const items: any[] = [];
  const versions: any[] = [];
  const match = (row: any, where: any) => Object.entries(where).every(([k, v]) =>
    k === 'versions' ? !versions.some((x) => x.contentId === row.id) : row[k] === v);
  const full = (r: any) => ({
    ...r, owner: null, aiSystem: null, checks: [],
    versions: versions.filter((v) => v.contentId === r.id).sort((a, b) => b.version - a.version).map((v) => ({ ...v })),
  });
  const db: any = {
    aiContentItem: {
      aggregate: async () => ({ _max: { number: items.length || null } }),
      create: async ({ data }: any) => {
        const row = {
          id: `c${items.length + 1}`, status: 'DRAFT', version: 1, revision: 0, plannedAt: null, publishedAt: null,
          publishedUrl: null, withdrawnAt: null, nextCheckAt: null, approvedAt: null, approvedByName: null, editedById: null, ...data,
        };
        items.push(row);
        return row;
      },
      findFirst: async ({ where }: any) => {
        const row = items.find((x) => match(x, where));
        return row ? full(row) : null;
      },
      findMany: async () => items.map(full),
      updateMany: async ({ where, data }: any) => {
        const found = items.filter((x) => match(x, where));
        found.forEach((x) => Object.assign(x, data));
        return { count: found.length };
      },
      deleteMany: async ({ where }: any) => {
        const found = items.filter((x) => match(x, where));
        found.forEach((x) => items.splice(items.indexOf(x), 1));
        return { count: found.length };
      },
    },
    aiContentVersion: {
      create: async ({ data }: any) => { versions.push({ publishedAt: null, publishedUrl: null, withdrawnAt: null, ...data }); },
      updateMany: async ({ where, data }: any) => { versions.filter((x) => match(x, where)).forEach((x) => Object.assign(x, data)); },
    },
    aiLabelPolicy: { findUnique: async () => ({ content: policy }) },
    organization: { findUnique: async () => ({ name: 'Org' }) },
    user: { findFirst: async () => null },
    $transaction: async (run: any) => run(db),
  };
  const service = new AiLabellingService(db, { hasActiveAddon: async () => true } as any);
  return { service, items, versions, db };
}

const ana = { id: 'ana', organizationId: 'o1', firstName: 'Ana' };
const rui = { id: 'rui', organizationId: 'o1', firstName: 'Rui' };
const eva = { id: 'eva', organizationId: 'o1', firstName: 'Eva' };

const NEWS = { role: 'DEPLOYER', aiUse: 'GENERATED', publicInterest: true, humanReview: false };
const LABEL = { disclosureText: 'Gerado por IA', placements: ['TEXT_TOP'], firstExposure: true, clear: true, accessible: true };

async function content(service: AiLabellingService, extra: Record<string, unknown> = {}) {
  const created = await service.create({ title: 'Comunicado', formats: ['TEXT'] }, ana);
  await service.update(created!.id, { assessment: NEWS, treatment: LABEL, ...extra }, ana);
  return created!.id;
}

describe('AI labelling: the second person', () => {
  it('is neither who created the record nor who last changed it', async () => {
    const { service } = setup({ secondPerson: true });
    const id = await content(service);
    await service.update(id, { title: 'Comunicado revisto' }, rui);
    await expect(service.approve(id, {}, ana)).rejects.toThrow('criou ou alterou');
    await expect(service.approve(id, {}, rui)).rejects.toThrow('criou ou alterou');
    await expect(service.approve(id, {}, eva)).resolves.toMatchObject({ status: 'APPROVED' });
  });

  it('can be the original creator on a version someone else wrote', async () => {
    const { service } = setup({ secondPerson: true });
    const id = await content(service);
    await service.approve(id, {}, rui);
    await service.revise(id, rui);
    await service.update(id, { assessment: NEWS, treatment: LABEL }, rui);
    await expect(service.approve(id, {}, rui)).rejects.toThrow('criou ou alterou');
    await expect(service.approve(id, {}, ana)).resolves.toMatchObject({ status: 'APPROVED' });
  });
});

describe('AI labelling: what was published', () => {
  it('keeps what art. 50 asked on the real publication day', async () => {
    const { service } = setup();
    // planned before art. 50 applied, so nothing was asked at approval; it went out after
    const id = await content(service, { plannedAt: '2026-07-15', treatment: { ...LABEL, label: true } });
    await service.approve(id, {}, ana);
    await service.publish(id, { publishedAt: '2026-09-10' }, ana);
    const doc = await service.document(id, '1', 'o1');
    expect(doc.snapshot.outcome.duties).toEqual([]);
    expect(doc.outcomeAtPublication?.duties).toEqual(['PUBLIC_TEXT']);
  });

  it('has its own line in the matrix while a newer version is a draft', async () => {
    const { service, items, db } = setup();
    const id = await content(service);
    await service.approve(id, {}, rui);
    await service.publish(id, { publishedAt: '2026-09-10', publishedUrl: 'https://example.com/a' }, ana);
    await service.revise(id, ana);
    await service.update(id, { treatment: { label: false, rationale: 'Sem aviso nesta versão' } }, ana);

    const [published, draft] = matrixLines((await db.aiContentItem.findMany())[0]);
    expect(published.row).toMatchObject({ version: 1, status: 'PUBLISHED', approvedByName: 'Rui', publishedUrl: 'https://example.com/a' });
    expect(published.t.label).toBeNull();
    expect(draft.row).toMatchObject({ version: 2, status: 'DRAFT', publishedUrl: null, nextCheckAt: null });
    expect(draft.t.label).toBe(false);
    expect(items[0].nextCheckAt).not.toBeNull();
  });

  it('is one line when the latest version is the published one', async () => {
    const { service, db } = setup();
    const id = await content(service);
    await service.approve(id, {}, ana);
    await service.publish(id, { publishedAt: '2026-09-10' }, ana);
    expect(matrixLines((await db.aiContentItem.findMany())[0])).toHaveLength(1);
  });
});

describe('AI labelling: two people at once', () => {
  it('does not withdraw a version opened in the meantime', async () => {
    const { service, items, db } = setup();
    const id = await content(service);
    await service.approve(id, {}, ana);
    await service.publish(id, { publishedAt: '2026-09-10' }, ana);
    const read = db.aiContentItem.findFirst;
    // someone opens a new version right after the record was read
    db.aiContentItem.findFirst = async (args: any) => {
      const row = await read(args);
      Object.assign(items[0], { status: 'DRAFT', version: 2 });
      db.aiContentItem.findFirst = read;
      return row;
    };
    await expect(service.withdraw(id, rui)).rejects.toThrow('alterado entretanto');
    expect(items[0].status).toBe('DRAFT');
  });

  it('does not delete a record approved in the meantime', async () => {
    const { service, items, versions, db } = setup();
    const id = await content(service);
    const read = db.aiContentItem.findFirst;
    db.aiContentItem.findFirst = async (args: any) => {
      const row = await read(args);
      versions.push({ contentId: id, version: 1 });
      db.aiContentItem.findFirst = read;
      return row;
    };
    await expect(service.remove(id, rui)).rejects.toThrow('alterado entretanto');
    expect(items).toHaveLength(1);
  });
});

describe('AI labelling: the PDF text', () => {
  it('keeps what the standard fonts can write and drops the accent of the rest', () => {
    expect(printable('Œuvre « créée » par l’IA™ — 5 €')).toBe('Œuvre « créée » par l’IA™ — 5 €');
    expect(printable('Łódź, Čapek')).toBe('Lódz, Čapek'.normalize('NFC').replace('Č', 'C'));
    expect(printable('日本 🎉')).toBe('?? ?');
  });
});
