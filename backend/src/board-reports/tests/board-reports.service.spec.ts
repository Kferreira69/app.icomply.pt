import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { BoardReportsService } from '../board-reports.service';

const ORG = 'org-1';

function make() {
  const prisma: any = {
    boardReport: {
      findFirst: jest.fn().mockResolvedValue({ id: 'r1', organizationId: ORG }),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'r-new', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'r1', ...data })),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    boardReportSignoff: {
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 's', ...data })),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  prisma.$transaction = jest.fn(async (work: any) => (typeof work === 'function' ? work(prisma) : Promise.all(work)));
  // Every other table is empty.
  const everything: any = new Proxy(prisma, {
    get: (target, model: string) => target[model] ?? {
      findMany: async () => [], findFirst: async () => null, findUnique: async () => null, count: async () => 0,
    },
  });
  const mail = { getMode: jest.fn(() => 'smtp'), sendDocument: jest.fn().mockResolvedValue(undefined) };
  const permissions = { getUserPermissions: jest.fn().mockResolvedValue({ reports: 2, risks: 1, audits: 1, vendors: 1, policies: 1, gdpr: 1, nis2: 1, dora: 1, itsm: 1, governance: 1 }) };
  const metrics = { getComplianceScore: async () => 50, getRiskCounts: async () => ({}) };
  const config = { get: (_: string, fallback: string) => fallback };
  const service = new BoardReportsService(everything, metrics as any, mail as any, config as any, permissions as any);
  return { service, prisma, mail, permissions };
}

describe('BoardReportsService input handling', () => {
  describe('create', () => {
    it('forces organizationId, createdById and status DRAFT regardless of the body', async () => {
      const { service, prisma } = make();
      await service.create(ORG, 'me', {
        title: ' Q3 ', period: 'Q3 2026', sections: ['risks', 'audits'],
        organizationId: 'extra', createdById: 'extra', status: 'APPROVED', approvedAt: '2020-01-01', pdfUrl: 'http://x', id: 'z',
      });
      const data = prisma.boardReport.create.mock.calls[0][0].data;
      expect(data).toEqual({
        title: 'Q3', period: 'Q3 2026', sections: ['risks', 'audits'], organizationId: ORG, createdById: 'me', status: 'DRAFT',
      });
    });

    it('requires a title and a list of sections', async () => {
      const { service } = make();
      await expect(service.create(ORG, 'me', { period: 'x' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, 'me', { title: 't', sections: 'risks' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, 'me', { title: 't', sections: Array.from({ length: 51 }, () => 's') })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('update', () => {
    it('is scoped to the organisation', async () => {
      const { service, prisma } = make();
      prisma.boardReport.findFirst.mockResolvedValue(null);
      await expect(service.update('r1', ORG, { title: 'x' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.boardReport.findFirst.mock.calls[0][0].where).toEqual({ id: 'r1', organizationId: ORG });
      expect(prisma.boardReport.updateMany).not.toHaveBeenCalled();
    });

    it('cannot change the status (workflow), the owner, the organisation or the approval columns', async () => {
      const { service, prisma } = make();
      await service.update('r1', ORG, {
        title: 'Novo', period: 'Q4', organizationId: 'extra', createdById: 'extra', status: 'APPROVED',
        approvedById: 'me', approvedAt: '2020-01-01', publishedAt: '2020-01-01', pdfUrl: 'x', id: 'z',
      });
      expect(prisma.boardReport.updateMany.mock.calls[0][0]).toEqual({
        where: { id: 'r1', organizationId: ORG, status: 'DRAFT' }, data: { title: 'Novo', period: 'Q4' },
      });
    });
  });

  describe('requestSignoff', () => {
    it('is scoped to the organisation', async () => {
      const { service, prisma } = make();
      prisma.boardReport.findFirst.mockResolvedValue(null);
      await expect(service.requestSignoff('r1', ORG, 'me', [{ name: 'A', email: 'a@x.pt' }])).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.boardReportSignoff.create).not.toHaveBeenCalled();
    });

    it('only takes name / email / role from each signer and caps the list', async () => {
      const { service, prisma } = make();
      await service.requestSignoff('r1', ORG, 'me', [
        { name: 'Ana', email: 'ana@x.pt', role: 'CEO', reportId: 'other', signedAt: '2020-01-01', ipAddress: '1.1.1.1' } as any,
      ]);
      expect(prisma.boardReportSignoff.create.mock.calls[0][0].data).toEqual({ reportId: 'r1', name: 'Ana', email: 'ana@x.pt', role: 'CEO', createdAt: expect.any(Date) });
      expect(prisma.boardReport.updateMany.mock.calls[0][0].data.status).toBe('PENDING_APPROVAL');

      await expect(service.requestSignoff('r1', ORG, 'me', Array.from({ length: 51 }, (_, i) => ({ name: 'n', email: `a${i}@x.pt` })))).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.requestSignoff('r1', ORG, 'me', [])).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.requestSignoff('r1', ORG, 'me', [{ name: 'n', email: 'not-an-email' }])).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.requestSignoff('r1', ORG, 'me', [{ name: 'n', email: 'a@x.pt' }, { name: 'm', email: 'A@X.pt' }])).rejects.toBeInstanceOf(BadRequestException);
    });

    it('fixes the document in four languages and writes only to signatories with an account', async () => {
      const { service, prisma, mail } = make();
      prisma.user = {
        findMany: jest.fn().mockResolvedValue([{ email: 'ana@x.pt' }]),
        findFirst: jest.fn().mockResolvedValue({ firstName: 'Rui', lastName: 'Melo' }),
      };
      const result = await service.requestSignoff('r1', ORG, 'me', [{ name: 'Ana', email: 'Ana@x.pt' }, { name: 'Eva', email: 'eva@fora.pt' }], 'en');

      const data = prisma.boardReport.update.mock.calls[0][0].data;
      expect(Object.keys(data.snapshot)).toEqual(['pt', 'en', 'es', 'fr']);
      expect(data.snapshotHash).toHaveLength(64);
      expect(result).toMatchObject({ emailConfigured: true, notified: ['Ana@x.pt'], withoutAccount: ['eva@fora.pt'], failed: [] });
      expect(mail.sendDocument).toHaveBeenCalledTimes(1);
      expect(mail.sendDocument.mock.calls[0][1]).toContain('Approval request');
    });

    it('leaves the pack in draft when the request cannot be completed', async () => {
      const { service, prisma } = make();
      prisma.$transaction.mockRejectedValueOnce(new Error('database unavailable'));
      await expect(service.requestSignoff('r1', ORG, 'me', [{ name: 'A', email: 'a@x.pt' }])).rejects.toThrow('database unavailable');
      expect(prisma.boardReport.updateMany.mock.calls.at(-1)[0].data).toMatchObject({ status: 'DRAFT', snapshotAt: null, snapshotHash: null });
    });

    it('can be taken back while it waits, which removes the signatures', async () => {
      const { service, prisma } = make();
      prisma.boardReport.findFirst.mockResolvedValue({ id: 'r1', status: 'PENDING_APPROVAL', signoffs: [{ name: 'Ana', email: 'ana@x.pt', role: null, signedAt: new Date() }] });
      await expect(service.withdraw('r1', ORG)).resolves.toEqual({ signers: [{ name: 'Ana', email: 'ana@x.pt', role: '' }] });
      expect(prisma.boardReport.updateMany.mock.calls[0][0].where).toEqual({ id: 'r1', organizationId: ORG, status: 'PENDING_APPROVAL' });
      expect(prisma.boardReportSignoff.deleteMany).toHaveBeenCalledWith({ where: { reportId: 'r1' } });
      prisma.boardReport.findFirst.mockResolvedValue({ id: 'r1', status: 'APPROVED', signoffs: [] });
      await expect(service.withdraw('r1', ORG)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('needs the modules the document shows, and a draft', async () => {
      const { service, prisma, permissions } = make();
      permissions.getUserPermissions.mockResolvedValue({ reports: 2 });
      await expect(service.requestSignoff('r1', ORG, 'me', [{ name: 'A', email: 'a@x.pt' }])).rejects.toBeInstanceOf(ForbiddenException);
      prisma.boardReport.findFirst.mockResolvedValue({ id: 'r1', organizationId: ORG, status: 'PENDING_APPROVAL' });
      await expect(service.requestSignoff('r1', ORG, 'me', [{ name: 'A', email: 'a@x.pt' }])).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update('r1', ORG, { title: 'x' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.boardReport.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('pdf', () => {
    const report = { id: 'r1', organizationId: ORG, title: 'Pacote: 3.º trimestre', period: 'Q3', sections: ['vendor_risk'], signoffs: [{ name: 'Ana', email: 'ana@x.pt', signedAt: null }] };

    it('writes a draft for who has the modules, and refuses who does not', async () => {
      const { service, prisma, permissions } = make();
      prisma.boardReport.findFirst.mockResolvedValue({ ...report, signoffs: [] });
      const file = await service.pdf('r1', ORG, { id: 'me' }, 'fr');
      expect(file.buffer.subarray(0, 4).toString()).toBe('%PDF');
      expect(file.filename).toMatch(/^\d{8}_BoardPack_Pacote_3\.º_trimestre\.pdf$/);
      permissions.getUserPermissions.mockResolvedValue({ reports: 1 });
      await expect(service.pdf('r1', ORG, { id: 'me' }, 'pt')).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('lets a signatory read the document fixed for signature', async () => {
      const { service, prisma, permissions } = make();
      const doc = { type: 'BOARD_PACK', lang: 'pt', title: 'T', organization: 'O', generatedAt: new Date().toISOString(), filters: [], summary: [], kpis: [], sections: [], notes: [] };
      prisma.boardReport.findFirst.mockResolvedValue({ ...report, snapshot: { pt: doc }, snapshotAt: new Date('2026-12-04T10:00:00Z'), snapshotHash: 'a'.repeat(64) });
      permissions.getUserPermissions.mockResolvedValue({});
      await expect(service.pdf('r1', ORG, { id: 'u', email: 'ANA@x.pt' }, 'es')).resolves.toMatchObject({ filename: expect.stringContaining('20261204_') });
      await expect(service.pdf('r1', ORG, { id: 'u', email: 'other@x.pt' }, 'es')).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('sign', () => {
    it('needs the email of who is signed in', async () => {
      const { service, prisma } = make();
      await expect(service.sign('r1', 'org-1', undefined as any)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.boardReportSignoff.findMany).not.toHaveBeenCalled();
    });

    it('keeps the first signature and announces the approval once', async () => {
      const { service, prisma, mail } = make();
      const first = new Date('2026-01-01');
      prisma.boardReportSignoff.findMany.mockResolvedValueOnce([{ id: 's', email: 'ana@x.pt', signedAt: first }]);
      await expect(service.sign('r1', ORG, 'Ana@x.pt')).resolves.toEqual({ id: 's', signedAt: first });
      expect(prisma.boardReportSignoff.updateMany).not.toHaveBeenCalled();

      const waiting = [{ id: 's', email: 'ana@x.pt', signedAt: null, report: { id: 'r1', title: 'T', createdById: null } }];
      prisma.boardReportSignoff.findMany.mockResolvedValueOnce(waiting);
      await expect(service.sign('r1', ORG, 'rui@x.pt')).rejects.toBeInstanceOf(NotFoundException);

      prisma.boardReportSignoff.findMany.mockImplementation(async ({ include }: any) =>
        include ? waiting : [{ email: 'ana@x.pt', signedAt: new Date() }]);
      prisma.user = { findMany: jest.fn().mockResolvedValue([{ email: 'ana@x.pt' }]) };
      await service.sign('r1', ORG, 'ana@x.pt');
      expect(prisma.boardReportSignoff.updateMany.mock.calls[0][0].where).toEqual({ id: { in: ['s'] }, signedAt: null });
      expect(mail.sendDocument).toHaveBeenCalledTimes(1);
      prisma.boardReport.updateMany.mockResolvedValue({ count: 0 });
      await service.sign('r1', ORG, 'ana@x.pt');
      expect(mail.sendDocument).toHaveBeenCalledTimes(1);
    });
  });

  describe('sign — only for the own email, only on the own organisation', () => {
    const row = (email: string, signedAt: Date | null = null, id = email) => ({ id, email, signedAt, report: { id: 'r1', title: 'T', createdById: null } });

    it('looks only at the signatories of that report, inside the organisation of the session', async () => {
      const { service, prisma } = make();
      prisma.boardReportSignoff.findMany.mockResolvedValue([]);
      await expect(service.sign('r1', ORG, 'ana@x.pt')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.boardReportSignoff.findMany.mock.calls[0][0].where).toEqual({ reportId: 'r1', report: { organizationId: ORG } });
      expect(prisma.boardReportSignoff.updateMany).not.toHaveBeenCalled();
    });

    it('does not sign for somebody else, with or without an email', async () => {
      const { service, prisma } = make();
      prisma.boardReportSignoff.findMany.mockResolvedValue([row('ana@x.pt'), row('rui@x.pt')]);
      for (const email of ['', undefined, null, '   ', 'ana@outra.pt', 'ana@x.pt.evil.com', 'xana@x.pt']) {
        await expect(service.sign('r1', ORG, email as any)).rejects.toBeInstanceOf(NotFoundException);
      }
      expect(prisma.boardReportSignoff.updateMany).not.toHaveBeenCalled();
      expect(prisma.boardReport.updateMany).not.toHaveBeenCalled();
    });

    it('matches the email whatever the case or the spaces, and writes only the own signature', async () => {
      const { service, prisma } = make();
      prisma.boardReportSignoff.findMany.mockResolvedValue([row('Ana@X.pt', null, 's-ana'), row('rui@x.pt', null, 's-rui')]);
      await expect(service.sign('r1', ORG, '  ANA@x.PT ')).resolves.toMatchObject({ id: 's-ana' });
      expect(prisma.boardReportSignoff.updateMany.mock.calls[0][0]).toMatchObject({ where: { id: { in: ['s-ana'] }, signedAt: null } });
    });

    it('leaves the report waiting while someone else has not signed', async () => {
      const { service, prisma } = make();
      const waiting = [row('ana@x.pt', null, 's-ana'), row('rui@x.pt', null, 's-rui')];
      prisma.boardReportSignoff.findMany.mockImplementation(async ({ include }: any) => (include ? waiting : waiting));
      await service.sign('r1', ORG, 'ana@x.pt');
      expect(prisma.boardReport.updateMany).not.toHaveBeenCalled();
    });

    it('does not move the date of a signature that already exists', async () => {
      const { service, prisma } = make();
      const first = new Date('2026-01-01');
      prisma.boardReportSignoff.findMany.mockResolvedValue([row('ana@x.pt', first, 's-ana')]);
      await expect(service.sign('r1', ORG, 'ana@x.pt')).resolves.toEqual({ id: 's-ana', signedAt: first });
      await expect(service.sign('r1', ORG, 'ana@x.pt')).resolves.toEqual({ id: 's-ana', signedAt: first });
      expect(prisma.boardReportSignoff.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('reading', () => {
    const mine = { id: 'r1', status: 'PENDING_APPROVAL', signoffs: [{ email: 'ana@x.pt' }] };
    const other = { id: 'r2', status: 'DRAFT', signoffs: [] };

    it('shows a signatory without access to Reports only what they are asked to sign', async () => {
      const { service, prisma, permissions } = make();
      prisma.boardReport.findMany = jest.fn().mockResolvedValue([mine, other]);
      permissions.getUserPermissions.mockResolvedValue({});
      await expect(service.list(ORG, { id: 'u', email: 'Ana@x.pt' })).resolves.toMatchObject([{ id: 'r1' }]);
      await expect(service.list(ORG, { id: 'u', email: 'eva@x.pt' })).rejects.toBeInstanceOf(ForbiddenException);
      prisma.boardReport.findFirst.mockResolvedValue(other);
      await expect(service.get('r2', ORG, { id: 'u', email: 'ana@x.pt' })).rejects.toBeInstanceOf(ForbiddenException);
      permissions.getUserPermissions.mockResolvedValue({ reports: 1 });
      await expect(service.list(ORG, { id: 'u', email: 'eva@x.pt' })).resolves.toHaveLength(2);
    });

    it('applies to the current figures the same rule as to the document', async () => {
      const { service, prisma, permissions } = make();
      prisma.boardReport.findFirst.mockResolvedValue({ id: 'r1', sections: ['vendor_risk'], signoffs: [] });
      permissions.getUserPermissions.mockResolvedValue({ reports: 1 });
      await expect(service.generatePackData('r1', ORG, { id: 'u' })).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('resend', () => {
    it('writes again to who has not signed, not twice in a row', async () => {
      const { service, prisma, mail } = make();
      prisma.user = { findMany: jest.fn().mockResolvedValue([{ email: 'ana@x.pt' }]), findFirst: jest.fn().mockResolvedValue(null) };
      const pending = (notifiedAt: Date | null) => ({ id: 'r1', status: 'PENDING_APPROVAL', title: 'T', signoffs: [{ id: 's', email: 'ana@x.pt', signedAt: null, notifiedAt }] });
      prisma.boardReport.findFirst.mockResolvedValue(pending(new Date()));
      await expect(service.resend('r1', ORG, 'me')).rejects.toBeInstanceOf(BadRequestException);
      prisma.boardReport.findFirst.mockResolvedValue(pending(new Date(Date.now() - 3_600_000)));
      await expect(service.resend('r1', ORG, 'me')).resolves.toMatchObject({ notified: ['ana@x.pt'] });
      expect(mail.sendDocument).toHaveBeenCalledTimes(1);
      prisma.boardReport.findFirst.mockResolvedValue({ id: 'r1', status: 'APPROVED', signoffs: [] });
      await expect(service.resend('r1', ORG, 'me')).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
