import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ProjectsService } from '../projects.service';

const ORG = 'org-1';

function make() {
  const prisma: any = {
    project: {
      findFirst: jest.fn().mockResolvedValue({ id: 'p1', organizationId: ORG }),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'p-new', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'p1', ...data })),
    },
    task: { count: jest.fn().mockResolvedValue(0), createMany: jest.fn() },
    framework: { findUnique: jest.fn().mockResolvedValue({ id: 'f1' }) },
    template: { findUnique: jest.fn().mockResolvedValue(null) },
    diagnosticRun: { findFirst: jest.fn().mockResolvedValue({ id: 'd1' }) },
    user: { findFirst: jest.fn().mockResolvedValue(null) },
  };
  return { service: new ProjectsService(prisma), prisma };
}

describe('ProjectsService input handling', () => {
  describe('create', () => {
    it('forces organizationId and ignores protected columns that slip into the body', async () => {
      const { service, prisma } = make();
      await service.create({
        name: ' Projeto ', frameworkId: 'f1', status: 'ACTIVE', startDate: '2026-01-01',
        organizationId: 'extra', id: 'z', completedAt: '2020-01-01', complianceScore: 100,
      } as any, ORG);
      const data = prisma.project.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ name: 'Projeto', frameworkId: 'f1', status: 'ACTIVE', organizationId: ORG });
      expect(data.startDate).toBeInstanceOf(Date);
      for (const k of ['id', 'completedAt', 'complianceScore']) expect(data).not.toHaveProperty(k);
    });

    it('validates enum / dates, the framework and the diagnostic run (must be in the organisation)', async () => {
      const { service, prisma } = make();
      await expect(service.create({ name: 'p', frameworkId: 'f1', status: 'NOPE' } as any, ORG)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create({ name: 'p', frameworkId: 'f1', targetDate: 'x' } as any, ORG)).rejects.toBeInstanceOf(BadRequestException);
      prisma.framework.findUnique.mockResolvedValueOnce(null);
      await expect(service.create({ name: 'p', frameworkId: 'ghost' } as any, ORG)).rejects.toBeInstanceOf(BadRequestException);
      prisma.diagnosticRun.findFirst.mockResolvedValue(null);
      await expect(service.create({ name: 'p', frameworkId: 'f1', diagnosticRunId: 'foreign' } as any, ORG)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.diagnosticRun.findFirst.mock.calls[0][0].where).toEqual({ id: 'foreign', organizationId: ORG });
      expect(prisma.project.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('is scoped to the organisation', async () => {
      const { service, prisma } = make();
      prisma.project.findFirst.mockResolvedValue(null);
      await expect(service.update('p1', ORG, { name: 'x' } as any)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.project.findFirst.mock.calls[0][0].where).toEqual({ id: 'p1', organizationId: ORG });
      expect(prisma.project.update).not.toHaveBeenCalled();
    });

    it('cannot move the project to another organisation nor set completion / score columns', async () => {
      const { service, prisma } = make();
      await service.update('p1', ORG, {
        status: 'PAUSED', ragStatus: 'AMBER', statusNarrative: ' ok ', organizationId: 'extra', id: 'z', completedAt: 'x', complianceScore: 5,
      } as any);
      expect(prisma.project.update.mock.calls[0][0].data).toEqual({ status: 'PAUSED', ragStatus: 'AMBER', statusNarrative: 'ok' });
    });

    it('rejects an invalid RAG status / status', async () => {
      const { service } = make();
      await expect(service.update('p1', ORG, { ragStatus: 'BLUE' } as any)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update('p1', ORG, { status: 'DONE' } as any)).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
