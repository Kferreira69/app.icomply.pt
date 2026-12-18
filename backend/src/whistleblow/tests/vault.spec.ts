// What is written in the channel is stored encrypted, and what was stored before is converted.
import { ServiceUnavailableException } from '@nestjs/common';
import { hashToken, open, openFile, seal, sealFile } from '../channel-vault';
import { WhistleblowSealingService } from '../whistleblow-sealing.service';

describe('the vault', () => {
  it('gives back what was sealed, only to the same organisation', () => {
    const sealed = seal('org-1', 'Foi o chefe.');
    expect(sealed).not.toContain('chefe');
    expect(seal('org-1', 'Foi o chefe.')).not.toBe(sealed);
    expect(open('org-1', sealed)).toBe('Foi o chefe.');
    expect(() => open('org-2', sealed)).toThrow();
    const file = sealFile('org-1', Buffer.from('conteúdo'));
    expect(file.toString()).not.toContain('conteúdo');
    expect(openFile('org-1', file).toString()).toBe('conteúdo');
    expect(() => openFile('org-2', file)).toThrow();
  });

  it('reads as it is what was stored before encryption, and leaves empty values alone', () => {
    expect(open('org-1', 'texto antigo')).toBe('texto antigo');
    expect(openFile('org-1', Buffer.from('antigo')).toString()).toBe('antigo');
    expect([seal('org-1', null), seal('org-1', undefined), seal('org-1', '')]).toEqual([null, undefined, '']);
  });

  it('stores nothing without a key', () => {
    const key = process.env.APP_ENCRYPTION_KEY;
    delete process.env.APP_ENCRYPTION_KEY;
    try {
      expect(() => seal('org-1', 'x')).toThrow(ServiceUnavailableException);
      expect(() => sealFile('org-1', Buffer.from('x'))).toThrow(ServiceUnavailableException);
    } finally {
      process.env.APP_ENCRYPTION_KEY = key;
    }
  });
});

describe('what was stored before encryption', () => {
  const table = (rows: any[]) => ({
    rows,
    findMany: jest.fn(async ({ cursor, take }: any) => {
      const from = cursor ? rows.findIndex((r) => r.id === cursor.id) + 1 : 0;
      return rows.slice(from, from + take);
    }),
    update: jest.fn(async ({ where, data }: any) => Object.assign(rows.find((r) => r.id === where.id), data)),
  });

  it('is converted once', async () => {
    const report = { organizationId: 'org-1' };
    const db = {
      whistleblowReport: table([{ id: 'r1', organizationId: 'org-1', subject: 'Assunto', description: 'Texto', internalNotes: null, secureToken: 'a'.repeat(64), status: 'RECEIVED' }]),
      whistleblowPerson: table([{ id: 'p1', name: 'Rui', notes: null, report }]),
      whistleblowTimeline: table([{ id: 't1', description: 'nota', report }]),
      whistleblowCaseMember: table([{ id: 'm1', reason: 'parente', report }]),
      whistleblowThread: table([]),
      whistleblowMessage: table([]),
      whistleblowFile: table([]),
      whistleblowAuditEntry: table([{ id: 'a1', organizationId: 'org-1', details: { reason: 'férias' } }]),
    };
    const service = new WhistleblowSealingService(db as any);

    expect(await service.sealAll()).toBe(5);
    const stored = db.whistleblowReport.rows[0];
    expect([open('org-1', stored.subject), open('org-1', stored.description)]).toEqual(['Assunto', 'Texto']);
    expect(stored).toMatchObject({ internalNotes: null, status: 'RECEIVED', secureToken: hashToken('a'.repeat(64)) });
    expect(JSON.stringify(Object.values(db).map((t) => t.rows))).not.toMatch(/Assunto|"Texto"|Rui|nota|parente|férias/);
    expect(await service.sealAll()).toBe(0);
  });
});
