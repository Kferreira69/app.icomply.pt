import { BadRequestException } from '@nestjs/common';
import { ProjectsService } from '../projects.service';

const ORG = 'org-1';

function make(template?: any) {
  const prisma: any = {
    project: {
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      findFirst: jest.fn().mockResolvedValue({ id: 'p1', organizationId: ORG, startDate: null, targetDate: null }),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'p-new', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'p1', ...data })),
    },
    task: { count: jest.fn().mockResolvedValue(0), createMany: jest.fn().mockResolvedValue({ count: 1 }) },
    framework: { findUnique: jest.fn().mockResolvedValue({ id: 'f1' }) },
    template: { findUnique: jest.fn().mockResolvedValue(template ?? { id: 't1', content: null }) },
    diagnosticRun: { findFirst: jest.fn() },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'admin' }) },
    auditLog: { findMany: jest.fn().mockResolvedValue([]) },
    risk: { groupBy: jest.fn().mockResolvedValue([]) },
    evidence: { groupBy: jest.fn().mockResolvedValue([]) },
    audit: { count: jest.fn().mockResolvedValue(0) },
  };
  prisma.task.groupBy = jest.fn().mockResolvedValue([]);
  return { service: new ProjectsService(prisma), prisma };
}

describe('ProjectsService — listing', () => {
  it('keeps skip / take sane for page 0, negative, NaN and huge values', async () => {
    const { service, prisma } = make();
    for (const [page, limit] of [[0, 20], [-5, 20], ['abc', 'xyz'], [1, 0], [1, 10_000], [1e12, 20]] as const) {
      await service.findAll(ORG, page, limit);
    }
    for (const [args] of prisma.project.findMany.mock.calls) {
      expect(args.skip).toBeGreaterThanOrEqual(0);
      expect(Number.isSafeInteger(args.skip)).toBe(true);
      expect(args.take).toBeGreaterThanOrEqual(1);
      expect(args.take).toBeLessThanOrEqual(200);
    }
  });

  it('filters by a known status only', async () => {
    const { service, prisma } = make();
    await service.findAll(ORG, 1, 20, 'ACTIVE');
    expect(prisma.project.findMany.mock.calls[0][0].where).toEqual({ organizationId: ORG, status: 'ACTIVE' });
    await expect(service.findAll(ORG, 1, 20, { not: 'ACTIVE' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.findAll(ORG, 1, 20, 'NOPE')).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('ProjectsService — period, RAG and template', () => {
  it('refuses a target date before the start date, and only when a date changes on update', async () => {
    const { service, prisma } = make();
    await expect(service.create({ name: 'P', frameworkId: 'f1', startDate: '2026-05-01', targetDate: '2026-04-01' } as any, ORG)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.project.create).not.toHaveBeenCalled();

    prisma.project.findFirst.mockResolvedValue({ id: 'p1', organizationId: ORG, startDate: new Date('2026-05-01'), targetDate: new Date('2026-04-01') });
    await expect(service.update('p1', ORG, { name: 'Novo nome' } as any)).resolves.toBeDefined(); // older record, other field
    await expect(service.update('p1', ORG, { targetDate: '2026-04-15' } as any)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('an empty RAG clears it', async () => {
    const { service, prisma } = make();
    await service.update('p1', ORG, { ragStatus: '' } as any);
    expect(prisma.project.update.mock.calls[0][0].data.ragStatus).toBeNull();
  });

  it('the project is created even if the template cannot be expanded', async () => {
    const { service, prisma } = make();
    prisma.template.findUnique.mockResolvedValue({ id: 't1', content: { tasks: [{ title: 'a' }] } });
    prisma.task.createMany.mockRejectedValue(new Error('boom'));
    await expect(service.create({ name: 'P', frameworkId: 'f1', templateId: 't1' } as any, ORG)).resolves.toMatchObject({ id: 'p-new' });
  });

  it('only well-formed template tasks become tasks', async () => {
    const { service, prisma } = make();
    prisma.template.findUnique.mockResolvedValue({
      id: 't1',
      content: { tasks: [null, 5, { title: '   ' }, { title: ' Boa ', priority: 'URGENT', dueDaysFromNow: 'x', tags: ['a', 3] }, { title: 'x'.repeat(400), priority: 'HIGH', dueDaysFromNow: 7 }] },
    });
    await service.create({ name: 'P', frameworkId: 'f1', templateId: 't1' } as any, ORG);
    const rows = prisma.task.createMany.mock.calls[0][0].data;
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ title: 'Boa', priority: 'MEDIUM', dueDate: null, tags: ['a'] });
    expect(rows[1].title).toHaveLength(300);
    expect(rows[1].priority).toBe('HIGH');
    expect(rows[1].dueDate).toBeInstanceOf(Date);
  });

  it('the activity of a project comes only from the caller organisation', async () => {
    const { service, prisma } = make();
    await service.getStats('p1', ORG);
    expect(prisma.auditLog.findMany.mock.calls[0][0].where.organizationId).toBe(ORG);
  });
});
