import {
  ChainedRecord, canonical, documentHash, linkExpiry, looksLikeAiPolicy, mergePeople, recordHash, verifyChain,
} from './signatures.rules';

const DAY = 86_400_000;

const base = (sequence: number, previousHash: string | null): ChainedRecord => ({
  organizationId: 'org', requestId: 'req', recipientId: `r${sequence}`, sequence, method: 'LINK',
  signerName: `Pessoa ${sequence}`, signerEmail: `p${sequence}@cliente.test`, signerRole: 'Analista', userId: null,
  sourceVersion: '1.0', documentSha256: 'abc', statement: 'Declaro', signedAt: new Date('2026-12-03T10:00:00.123Z'),
  ip: '10.0.0.1', userAgent: 'test', previousHash,
});

const chain = (n: number) => {
  const rows: (ChainedRecord & { hash: string; id?: string })[] = [];
  for (let i = 1; i <= n; i++) {
    const data = base(i, rows[i - 2]?.hash ?? null);
    rows.push({ ...data, hash: recordHash(data), id: `row-${i}` });
  }
  return rows;
};

describe('signed evidence rules', () => {
  it('gives the same hash whatever the order of the keys', () => {
    expect(canonical({ b: 1, a: [new Date(0), null] })).toBe(canonical({ a: [new Date(0), undefined], b: 1 }));
  });

  it('changes the document hash when the text, the statement or a file changes', () => {
    const doc = { title: 'Política de IA', version: '1.0', statement: 'Declaro', text: 'texto', attachments: [{ fileName: 'a.pdf', sha256: '1' }] };
    const original = documentHash(doc);
    expect(documentHash({ ...doc })).toBe(original);
    expect(documentHash({ ...doc, text: 'texto.' })).not.toBe(original);
    expect(documentHash({ ...doc, statement: 'Declaro que não' })).not.toBe(original);
    expect(documentHash({ ...doc, attachments: [{ fileName: 'a.pdf', sha256: '2' }] })).not.toBe(original);
  });

  it('accepts an intact chain, in any order and with the extra fields of a database row', () => {
    expect(verifyChain(chain(3).reverse())).toEqual({ ok: true, brokenAt: null });
    expect(verifyChain([])).toEqual({ ok: true, brokenAt: null });
  });

  it('detects a changed, a removed and an inserted record', () => {
    const changed = chain(3);
    changed[1].signerName = 'Outra Pessoa';
    expect(verifyChain(changed)).toEqual({ ok: false, brokenAt: 2 });

    const removed = chain(3);
    removed.splice(1, 1);
    expect(verifyChain(removed)).toEqual({ ok: false, brokenAt: 2 });

    const rehashed = chain(3);
    rehashed[0] = { ...rehashed[0], signerRole: 'Direção' };
    rehashed[0].hash = recordHash(rehashed[0]); // consistent on its own, but the next one points elsewhere
    expect(verifyChain(rehashed)).toEqual({ ok: false, brokenAt: 2 });
  });

  it('keeps a link for 30 days and at least a week past the deadline', () => {
    const now = new Date('2026-12-03T00:00:00Z');
    expect(linkExpiry(null, now).getTime()).toBe(now.getTime() + 30 * DAY);
    const far = new Date(now.getTime() + 60 * DAY);
    expect(linkExpiry(far, now).getTime()).toBe(far.getTime() + 7 * DAY);
  });

  it('keeps one entry per email, the account first', () => {
    const people = mergePeople(
      [{ userId: 'u1', name: 'Ana', email: 'Ana@Cliente.test', jobTitle: null }],
      [
        { userId: null, name: 'Ana outra vez', email: 'ana@cliente.test ', jobTitle: null },
        { userId: null, name: 'Rui', email: 'rui@fora.test', jobTitle: 'Consultor' },
      ],
    );
    expect(people.map((p) => [p.email, p.userId])).toEqual([['ana@cliente.test', 'u1'], ['rui@fora.test', null]]);
  });

  it('recognises an AI policy by its title', () => {
    for (const title of ['Política de IA', 'AI Acceptable Use Policy', 'Utilização de inteligência artificial']) {
      expect(looksLikeAiPolicy(title)).toBe(true);
    }
    for (const title of ['Política de Segurança', 'Política de Viagens', 'Maintenance plan']) {
      expect(looksLikeAiPolicy(title)).toBe(false);
    }
  });
});
