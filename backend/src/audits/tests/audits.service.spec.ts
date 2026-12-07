import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AuditsService } from '../audits.service';

const ORG = 'org-1';

function make() {
  const prisma: any = {
    audit: {
      findFirst: jest.fn().mockResolvedValue({ id: 'a1', organizationId: ORG, participants: [], findings: [] }),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'a-new', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'a1', ...data })),
    },
    project: { findFirst: jest.fn().mockResolvedValue({ id: 'p1' }) },
    control: { findUnique: jest.fn().mockResolvedValue({ id: 'c1' }) },
    finding: {
      findFirst: jest.fn().mockResolvedValue({ id: 'f1' }),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'f-new', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'f1', ...data })),
    },
    capa: { create: jest.fn().mockResolvedValue({}) },
  };
  return { service: new AuditsService(prisma, {} as any), prisma };
}

describe('AuditsService input handling', () => {
  describe('update', () => {
    it('is scoped to the organisation (foreign audit -> 404, nothing written)', async () => {
      const { service, prisma } = make();
      prisma.audit.findFirst.mockResolvedValue(null);
      await expect(service.update('a1', { title: 'x' }, ORG)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.audit.findFirst.mock.calls[0][0].where).toEqual({ id: 'a1', organizationId: ORG });
      expect(prisma.audit.update).not.toHaveBeenCalled();
    });

    it('only writes whitelisted fields (no organizationId, id, status, completedAt…)', async () => {
      const { service, prisma } = make();
      await service.update('a1', {
        title: ' Auditoria ', type: 'EXTERNAL', scope: 'ISO 27001', score: 80, ragStatus: 'GREEN',
        organizationId: 'extra', id: 'z', status: 'COMPLETED', completedAt: '2020-01-01', createdAt: 'x',
      }, ORG);
      const data = prisma.audit.update.mock.calls[0][0].data;
      expect(data).toMatchObject({ title: 'Auditoria', type: 'EXTERNAL', scope: 'ISO 27001', score: 80, ragStatus: 'GREEN' });
      for (const k of ['organizationId', 'id', 'status', 'completedAt', 'createdAt']) expect(data).not.toHaveProperty(k);
    });

    it('rejects an invalid type / score / date and a project from another organisation', async () => {
      const { service, prisma } = make();
      await expect(service.update('a1', { type: 'NOPE' }, ORG)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update('a1', { score: 150 }, ORG)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update('a1', { startDate: 'not-a-date' }, ORG)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update('a1', { title: '  ' }, ORG)).rejects.toBeInstanceOf(BadRequestException);
      prisma.project.findFirst.mockResolvedValue(null);
      await expect(service.update('a1', { projectId: 'foreign' }, ORG)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.project.findFirst.mock.calls[0][0].where).toEqual({ id: 'foreign', organizationId: ORG });
      expect(prisma.audit.update).not.toHaveBeenCalled();
    });
  });

  describe('updateStatus', () => {
    it('validates the status and the score and stamps completedAt', async () => {
      const { service, prisma } = make();
      await expect(service.updateStatus('a1', 'DONE' as any, ORG)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateStatus('a1', 'COMPLETED', ORG, 'ok', 'abc' as any)).rejects.toBeInstanceOf(BadRequestException);
      await service.updateStatus('a1', 'COMPLETED', ORG, ' resumo ', 90);
      const data = prisma.audit.update.mock.calls[0][0].data;
      expect(data).toMatchObject({ status: 'COMPLETED', summary: 'resumo', score: 90 });
      expect(data.completedAt).toBeInstanceOf(Date);
    });
  });

  describe('createFinding', () => {
    it('requires the audit to belong to the organisation', async () => {
      const { service, prisma } = make();
      prisma.audit.findFirst.mockResolvedValue(null);
      await expect(service.createFinding('a1', { title: 't', description: 'd' }, ORG, 'u1')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.audit.findFirst.mock.calls[0][0].where).toEqual({ id: 'a1', organizationId: ORG });
      expect(prisma.finding.create).not.toHaveBeenCalled();
    });

    it('takes auditId from the route and ignores status / id / closedAt in the body', async () => {
      const { service, prisma } = make();
      await service.createFinding('a1', {
        title: 'T', description: 'D', severity: 'MAJOR', auditId: 'other', status: 'CLOSED', id: 'x', closedAt: '2020-01-01',
      } as any, ORG, 'u1');
      const data = prisma.finding.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ auditId: 'a1', title: 'T', description: 'D', severity: 'MAJOR' });
      for (const k of ['status', 'id', 'closedAt']) expect(data).not.toHaveProperty(k);
    });

    it('rejects an unknown severity / control / date', async () => {
      const { service, prisma } = make();
      await expect(service.createFinding('a1', { title: 'T', description: 'D', severity: 'HIGH' } as any, ORG)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createFinding('a1', { title: 'T', description: 'D', dueDate: 'zzz' } as any, ORG)).rejects.toBeInstanceOf(BadRequestException);
      prisma.control.findUnique.mockResolvedValue(null);
      await expect(service.createFinding('a1', { title: 'T', description: 'D', controlId: 'nope' } as any, ORG)).rejects.toBeInstanceOf(BadRequestException);
    });

    it.each(['MAJOR', 'CRITICAL'] as const)('auto-creates a CAPA for %s findings, using only Capa columns', async severity => {
      const { service, prisma } = make();
      await service.createFinding('a1', { title: 'T', description: 'D', severity, dueDate: '2026-12-31' }, ORG, 'u1');
      expect(prisma.capa.create).toHaveBeenCalledTimes(1);
      const data = prisma.capa.create.mock.calls[0][0].data;
      expect(Object.keys(data).sort()).toEqual(['createdById', 'description', 'dueDate', 'findingId', 'title']);
      expect(data).toMatchObject({ createdById: 'u1', findingId: 'f-new' });
    });

    it('does not create a CAPA for lower severities', async () => {
      const { service, prisma } = make();
      await service.createFinding('a1', { title: 'T', description: 'D', severity: 'MINOR' }, ORG, 'u1');
      expect(prisma.capa.create).not.toHaveBeenCalled();
    });
  });

  describe('updateFinding', () => {
    it('is scoped to the organisation through the parent audit', async () => {
      const { service, prisma } = make();
      prisma.finding.findFirst.mockResolvedValue(null);
      await expect(service.updateFinding('f1', { title: 'x' }, ORG)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.finding.findFirst.mock.calls[0][0].where).toEqual({ id: 'f1', audit: { organizationId: ORG } });
      expect(prisma.finding.update).not.toHaveBeenCalled();
    });

    it('cannot move the finding to another audit nor touch protected columns', async () => {
      const { service, prisma } = make();
      await service.updateFinding('f1', { status: 'RESOLVED', severity: 'MINOR', auditId: 'other', id: 'z', closedAt: 'x', createdAt: 'y' } as any, ORG);
      const data = prisma.finding.update.mock.calls[0][0].data;
      expect(data).toEqual({ status: 'RESOLVED', severity: 'MINOR' });
    });

    it('rejects an invalid status', async () => {
      const { service } = make();
      await expect(service.updateFinding('f1', { status: 'WHATEVER' } as any, ORG)).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});

describe('AuditsService period', () => {
  const stored = { id: 'a1', startDate: new Date('2026-03-10'), endDate: new Date('2026-03-12') };
  const make = (existing: any = stored) => {
    const prisma: any = {
      audit: {
        findFirst: jest.fn().mockResolvedValue(existing),
        create: jest.fn().mockResolvedValue({ id: 'a2' }),
        update: jest.fn().mockResolvedValue({ id: 'a1' }),
      },
    };
    return { service: new AuditsService(prisma, {} as any), prisma };
  };

  it('refuses a new audit that ends before it starts, and accepts a one-day audit', async () => {
    const { service, prisma } = make();
    await expect(service.create({ title: 'T', startDate: '2026-03-10', endDate: '2026-03-09' }, 'org-1')).rejects.toThrow('data de fim');
    expect(prisma.audit.create).not.toHaveBeenCalled();
    await service.create({ title: 'T', startDate: '2026-03-10', endDate: '2026-03-10' }, 'org-1');
    expect(prisma.audit.create).toHaveBeenCalledTimes(1);
  });

  it('compares a changed date with the stored one', async () => {
    const { service, prisma } = make();
    await expect(service.update('a1', { endDate: '2026-03-01' }, 'org-1')).rejects.toThrow('data de fim');
    await expect(service.update('a1', { startDate: '2026-03-20' }, 'org-1')).rejects.toThrow('data de fim');
    expect(prisma.audit.update).not.toHaveBeenCalled();
  });

  it('still edits other fields of an older audit with bad dates', async () => {
    const { service, prisma } = make({ ...stored, endDate: new Date('2026-03-01') });
    await service.update('a1', { title: 'Novo' }, 'org-1');
    expect(prisma.audit.update).toHaveBeenCalledWith({ where: { id: 'a1' }, data: { title: 'Novo' } });
  });
});
