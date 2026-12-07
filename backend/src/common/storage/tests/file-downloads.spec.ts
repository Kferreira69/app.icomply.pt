import 'reflect-metadata';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { NotFoundException } from '@nestjs/common';
import { StorageService } from '../storage.service';
import { sendAttachment } from '../attachment';
import { EvidenceService } from '../../../evidence/evidence.service';
import { EvidenceController } from '../../../evidence/evidence.controller';
import { AuditorPortalService } from '../../../auditor-portal/auditor-portal.service';
import { AuditorPortalController } from '../../../auditor-portal/auditor-portal.controller';
import { IS_PUBLIC_KEY } from '../../decorators/public.decorator';

const localStorage = (dir: string) =>
  new StorageService({ get: (k: string, d?: any) => (k === 'LOCAL_UPLOAD_DIR' ? dir : d ?? '') } as any);

describe('StorageService without S3', () => {
  let dir: string;
  beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'icomply-storage-')); jest.spyOn(console, 'log').mockImplementation(() => {}); });
  afterAll(() => { rmSync(dir, { recursive: true, force: true }); jest.restoreAllMocks(); });

  it('stores and reads the file back, and offers no URL to it', async () => {
    const storage = localStorage(dir);
    const { key, url } = await storage.uploadFile(Buffer.from('conteudo'), 'a.txt', 'text/plain', 'evidence/org1');
    expect(url).toBeNull();
    expect(await storage.getPresignedUrl(key)).toBeNull();
    expect((await storage.readFile(key))?.toString()).toBe('conteudo');
    expect(await storage.readFile('evidence/org1/nada.txt')).toBeNull();
  });

  it('does not read, write or delete outside its folder, whatever the key says', async () => {
    const outside = mkdtempSync(join(tmpdir(), 'icomply-outside-'));
    try {
      require('fs').writeFileSync(join(outside, 'secret.txt'), 'segredo');
      const storage = localStorage(dir);
      const escape = `../${outside.split(/[\/]/).pop()}/secret.txt`;
      expect(await storage.readFile(escape)).toBeNull();
      await storage.deleteFile(escape);
      expect(readFileSync(join(outside, 'secret.txt'), 'utf8')).toBe('segredo');
      await expect(storage.uploadFile(Buffer.from('x'), 'a.txt', 'text/plain', '../escape')).rejects.toThrow('Invalid storage key');
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it('the application serves no folder of uploads: files only leave through authorised routes', () => {
    const main = readFileSync(join(__dirname, '..', '..', '..', 'main.ts'), 'utf8');
    expect(main).not.toContain('api/v1/uploads');
    expect(main).not.toMatch(/\.static\(/);
  });
});

describe('StorageService with S3', () => {
  const upload = async (name: string) => {
    const storage = new StorageService({ get: (k: string, d?: any) => (({ S3_ACCESS_KEY: 'k', S3_SECRET_KEY: 's' }) as any)[k] ?? d ?? '' } as any);
    const sent: any[] = [];
    (storage as any).s3 = { send: async (command: any) => { sent.push(command.input); return {}; } };
    jest.spyOn(storage, 'getPresignedUrl').mockResolvedValue(null);
    const { key } = await storage.uploadFile(Buffer.from('x'), name, 'application/pdf', 'evidence/org1');
    return { key, input: sent[0] };
  };

  // A real storage server refuses the request when a header is not ASCII.
  it.each([
    'Política de acessos (versão 2) ção.pdf',
    "L'évaluation d'impact 100%.pdf",
    '評価レポート — résumé ✓.pdf',
    `${'ç'.repeat(400)}.pdf`,
  ])('sends only ASCII in the headers for "%s"', async name => {
    const { key, input } = await upload(name);
    const values = Object.entries(input.Metadata as Record<string, string>).flat();
    for (const value of values) expect(value).toMatch(/^[ -~]*$/);
    expect(values.join('').length).toBeLessThan(2000);
    expect(name.startsWith(decodeURIComponent(input.Metadata.originalname))).toBe(true);
    expect(key).toMatch(/^evidence\/org1\/[0-9a-f-]+\.pdf$/);
  });

  it('takes only a plain extension into the key', async () => {
    expect((await upload('LEIAME')).key).toMatch(/\.leiame$/);
    expect((await upload('Declaração de aplicabilidade')).key).toMatch(/\.bin$/);
    expect((await upload('relatorio.versão final')).key).toMatch(/\.bin$/);
  });
});

describe('sendAttachment', () => {
  const disposition = (name: string) => {
    let headers: Record<string, string> = {};
    sendAttachment({ set: (h: Record<string, string>) => { headers = h; } } as any, Buffer.from('x'), name);
    return decodeURIComponent(headers['Content-Disposition'].split("filename*=UTF-8''")[1]);
  };

  it('repairs names stored as multer read them, and leaves correct ones alone', () => {
    expect(disposition(Buffer.from('Política.pdf', 'utf8').toString('latin1'))).toBe('Política.pdf');
    expect(disposition('Política.pdf')).toBe('Política.pdf');
    expect(disposition('Plano — 2026 €.pdf')).toBe('Plano — 2026 €.pdf');
  });

  it('always downloads (never renders) and keeps accented names', () => {
    const headers: Record<string, string> = {};
    const res: any = { set: (h: Record<string, string>) => Object.assign(headers, h) };
    sendAttachment(res, Buffer.from('<script>'), "Relatório d'ação (1).html");
    expect(headers['Content-Type']).toBe('application/octet-stream');
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['Content-Length']).toBe('8');
    expect(headers['Content-Disposition']).toBe(
      "attachment; filename=\"Relatorio_d_acao__1_.html\"; filename*=UTF-8''Relat%C3%B3rio%20d%27a%C3%A7%C3%A3o%20%281%29.html",
    );
  });
});

const EVIDENCE = { id: 'e1', s3Key: 'evidence/org1/x.pdf', s3Url: 'http://minio:9000/bucket/x.pdf', fileName: 'politica.pdf', org: 'org1' };

describe('evidence download', () => {
  const make = (file: Buffer | null = Buffer.from('pdf')) => {
    const prisma: any = {
      evidence: {
        findFirst: jest.fn(async ({ where }: any) => (where.id === EVIDENCE.id && where.uploadedBy.organizationId === EVIDENCE.org ? EVIDENCE : null)),
        findMany: jest.fn().mockResolvedValue([EVIDENCE]),
        count: jest.fn().mockResolvedValue(1),
      },
    };
    const storage: any = { readFile: jest.fn().mockResolvedValue(file) };
    return { service: new EvidenceService(prisma, storage), storage };
  };

  it('gives the file to its organisation', async () => {
    const { service, storage } = make();
    expect(await service.download('e1', 'org1')).toEqual({ buffer: Buffer.from('pdf'), fileName: 'politica.pdf' });
    expect(storage.readFile).toHaveBeenCalledWith(EVIDENCE.s3Key);
  });

  it('refuses another organisation without touching the storage', async () => {
    const { service, storage } = make();
    await expect(service.download('e1', 'org2')).rejects.toBeInstanceOf(NotFoundException);
    expect(storage.readFile).not.toHaveBeenCalled();
  });

  it('is a 404 when the file is gone', async () => {
    await expect(make(null).service.download('e1', 'org1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('never sends the storage address to the browser', async () => {
    const { service } = make();
    expect((await service.findAll('org1')).data[0]).not.toHaveProperty('s3Url');
    expect(await service.findOne('e1', 'org1')).not.toHaveProperty('s3Url');
  });

  it('needs read access to the evidence module', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, EvidenceController.prototype.download)).toBeUndefined();
    const meta = Reflect.getMetadataKeys(EvidenceController.prototype.download)
      .map(k => Reflect.getMetadata(k, EvidenceController.prototype.download));
    expect(meta).toEqual(expect.arrayContaining([expect.objectContaining({ module: 'evidence', minLevel: 1 })]));
  });
});

describe('auditor portal evidence download', () => {
  const session = (over: any = {}) => ({
    id: 's1', token: 'tok', organizationId: 'org1', isActive: true,
    expiresAt: new Date(Date.now() + 86400000), permissions: ['EVIDENCE'], ...over,
  });
  const make = (s: any) => {
    const prisma: any = {
      auditorSession: { findUnique: jest.fn().mockResolvedValue(s), update: jest.fn().mockResolvedValue({}) },
      evidence: {
        findFirst: jest.fn(async ({ where }: any) => (where.id === EVIDENCE.id && where.project.organizationId === EVIDENCE.org ? EVIDENCE : null)),
      },
    };
    const storage: any = { readFile: jest.fn().mockResolvedValue(Buffer.from('pdf')) };
    return { service: new AuditorPortalService(prisma, {} as any, storage), prisma, storage };
  };

  it('gives the file to an open session of the same organisation', async () => {
    const { service } = make(session());
    expect(await service.getEvidenceFile('tok', 'e1')).toEqual({ buffer: Buffer.from('pdf'), fileName: 'politica.pdf' });
  });

  it.each([
    ['an unknown token', null, NotFoundException],
    ['a deactivated session', session({ isActive: false }), NotFoundException],
    ['an expired session', session({ expiresAt: new Date(Date.now() - 1000) }), NotFoundException],
    ['a session without the EVIDENCE permission', session({ permissions: ['CONTROLS'] }), NotFoundException],
    ['a session of another organisation', session({ organizationId: 'org2' }), NotFoundException],
  ])('refuses %s', async (_name, s, error) => {
    const { service, storage } = make(s);
    await expect(service.getEvidenceFile('tok', 'e1')).rejects.toBeInstanceOf(error);
    expect(storage.readFile).not.toHaveBeenCalled();
  });

  it('is reachable without an account (the token is the credential)', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, AuditorPortalController.prototype.downloadEvidence)).toBe(true);
  });
});
