import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { TasksService } from '../tasks.service';
import { UpdateTaskDto } from '../dto/update-task.dto';
import { CreateTaskDto } from '../dto/create-task.dto';
import { validate } from 'class-validator';
import { onDomainEvent } from '../../common/events/domain-events';

const ORG = 'org-1';

function make() {
  const prisma: any = {
    project: { findFirst: jest.fn().mockResolvedValue({ id: 'p1', name: 'Proj' }) },
    task: {
      findFirst: jest.fn().mockResolvedValue({ id: 't1', status: 'TODO' }),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 't-new', title: data.title, assigneeId: data.assigneeId, project: { name: 'Proj' }, ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 't1', ...data })),
      updateMany: jest.fn().mockResolvedValue({ count: 2 }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u2' }) },
    control: { findUnique: jest.fn().mockResolvedValue({ id: 'c1' }) },
    taskComment: { create: jest.fn().mockImplementation(async ({ data }: any) => data) },
  };
  const notifications: any = { create: jest.fn().mockResolvedValue({}) };
  return { service: new TasksService(prisma, notifications), prisma, notifications };
}

describe('TasksService input handling', () => {
  describe('create', () => {
    it('requires the project to be in the organisation', async () => {
      const { service, prisma } = make();
      prisma.project.findFirst.mockResolvedValue(null);
      await expect(service.create({ projectId: 'foreign', title: 't' } as any, 'me', ORG)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.project.findFirst.mock.calls[0][0].where).toEqual({ id: 'foreign', organizationId: ORG });
      expect(prisma.task.create).not.toHaveBeenCalled();
    });

    it('sets createdById from the session and ignores protected columns in the body', async () => {
      const { service, prisma } = make();
      await service.create({
        projectId: 'p1', title: ' Tarefa ', priority: 'HIGH', tags: ['a', ' b '], dueDate: '2026-05-01',
        createdById: 'extra', completedAt: '2020-01-01', id: 'z', organizationId: 'extra',
      } as any, 'me', ORG);
      const data = prisma.task.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ projectId: 'p1', title: 'Tarefa', priority: 'HIGH', tags: ['a', 'b'], createdById: 'me' });
      expect(data.dueDate).toBeInstanceOf(Date);
      for (const k of ['completedAt', 'id', 'organizationId']) expect(data).not.toHaveProperty(k);
    });

    it('rejects an assignee / parent task from another organisation and bad values', async () => {
      const { service, prisma } = make();
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.create({ projectId: 'p1', title: 't', assigneeId: 'stranger' } as any, 'me', ORG)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({ id: 'stranger', organizationId: ORG });
      prisma.task.findFirst.mockResolvedValue(null);
      await expect(service.create({ projectId: 'p1', title: 't', parentId: 'foreign-task' } as any, 'me', ORG)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.task.findFirst.mock.calls[0][0].where).toEqual({ id: 'foreign-task', project: { organizationId: ORG } });
      await expect(service.create({ projectId: 'p1', title: 't', priority: 'URGENT' } as any, 'me', ORG)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create({ projectId: 'p1', title: 't', dueDate: 'nope' } as any, 'me', ORG)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.task.create).not.toHaveBeenCalled();
    });

    it('still notifies a different assignee', async () => {
      const { service, notifications } = make();
      await service.create({ projectId: 'p1', title: 't', assigneeId: 'u2' } as any, 'me', ORG);
      expect(notifications.create).toHaveBeenCalledTimes(1);
      expect(notifications.create.mock.calls[0][0]).toMatchObject({ organizationId: ORG, userId: 'u2', entityType: 'Task' });
    });
  });

  describe('update', () => {
    it('is scoped to the organisation through the project', async () => {
      const { service, prisma } = make();
      prisma.task.findFirst.mockResolvedValue(null);
      await expect(service.update('t1', ORG, { title: 'x' } as any, 'me')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.task.findFirst.mock.calls[0][0].where).toEqual({ id: 't1', project: { organizationId: ORG } });
      expect(prisma.task.update).not.toHaveBeenCalled();
    });

    it('ignores createdById / id / completedAt from the body and stamps completedAt itself', async () => {
      const { service, prisma } = make();
      await service.update('t1', ORG, { status: 'DONE', createdById: 'extra', id: 'z', completedAt: '2000-01-01' } as any, 'me');
      const data = prisma.task.update.mock.calls[0][0].data;
      expect(data.status).toBe('DONE');
      expect(data.completedAt).toBeInstanceOf(Date);
      expect(data.completedAt.getFullYear()).toBeGreaterThan(2020);
      for (const k of ['createdById', 'id']) expect(data).not.toHaveProperty(k);
    });

    it('clears completedAt when leaving DONE', async () => {
      const { service, prisma } = make();
      await service.update('t1', ORG, { status: 'IN_PROGRESS' } as any, 'me');
      expect(prisma.task.update.mock.calls[0][0].data.completedAt).toBeNull();
    });

    it('cannot move the task to a project of another organisation, nor assign a foreign user', async () => {
      const { service, prisma } = make();
      prisma.project.findFirst.mockResolvedValue(null);
      await expect(service.update('t1', ORG, { projectId: 'foreign' } as any, 'me')).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.project.findFirst.mock.calls[0][0].where).toEqual({ id: 'foreign', organizationId: ORG });
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.update('t1', ORG, { assigneeId: 'stranger' } as any, 'me')).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.task.update).not.toHaveBeenCalled();
    });

    it('rejects a task being its own parent and invalid status / hours', async () => {
      const { service } = make();
      await expect(service.update('t1', ORG, { parentId: 't1' } as any, 'me')).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update('t1', ORG, { status: 'WHATEVER' } as any, 'me')).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update('t1', ORG, { actualHours: 'abc' } as any, 'me')).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('bulkUpdateStatus', () => {
    it('is org-scoped, validates the status and caps the number of ids', async () => {
      const { service, prisma } = make();
      await service.bulkUpdateStatus(['a', 'b'], 'DONE', ORG);
      const call = prisma.task.updateMany.mock.calls[0][0];
      // a task that is already done is left alone, so it keeps the date it was completed on
      expect(call.where).toEqual({ id: { in: ['a', 'b'] }, project: { organizationId: ORG }, status: { not: 'DONE' } });
      expect(call.data.status).toBe('DONE');
      expect(call.data.completedAt).toBeInstanceOf(Date);

      await expect(service.bulkUpdateStatus(['a'], 'NOPE' as any, ORG)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.bulkUpdateStatus([], 'DONE', ORG)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.bulkUpdateStatus('a' as any, 'DONE', ORG)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.bulkUpdateStatus(Array.from({ length: 201 }, (_, i) => `t${i}`), 'DONE', ORG)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.task.updateMany).toHaveBeenCalledTimes(1);
    });
  });

  describe('completion notice', () => {
    it('is given when a task becomes done, not when it already was', async () => {
      const seen: any[] = [];
      const off = onDomainEvent((org, event, data) => { seen.push([org, event, data.id]); });
      const { service, prisma } = make();
      await service.update('t1', ORG, { status: 'DONE' } as any, 'me');
      prisma.task.findFirst.mockResolvedValue({ id: 't1', status: 'DONE' });
      await service.update('t1', ORG, { status: 'DONE' } as any, 'me');
      prisma.task.findMany.mockResolvedValue([{ id: 't2', title: 'b' }]);
      await service.bulkUpdateStatus(['t1', 't2'], 'DONE', ORG);
      await new Promise((resolve) => setImmediate(resolve));
      off();
      expect(seen).toEqual([[ORG, 'task.completed', 't1'], [ORG, 'task.completed', 't2']]);
    });
  });

  describe('addComment', () => {
    it('requires a non-empty comment on a task of the organisation', async () => {
      const { service, prisma } = make();
      await expect(service.addComment('t1', ORG, 'me', '   ')).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.addComment('t1', ORG, 'me', undefined as any)).rejects.toBeInstanceOf(BadRequestException);
      await service.addComment('t1', ORG, 'me', ' olá ');
      expect(prisma.taskComment.create.mock.calls[0][0].data).toEqual({ taskId: 't1', userId: 'me', content: 'olá' });
    });
  });
});

describe('TasksService assignment', () => {
  it('lists only active people of the organisation, without support agents', async () => {
    const { service, prisma } = make();
    prisma.user.findMany = jest.fn().mockResolvedValue([]);
    await service.assignees(ORG);
    const args = prisma.user.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ organizationId: ORG, status: 'ACTIVE', role: { not: 'SUPPORT' } });
    expect(args.select).toEqual({ id: true, firstName: true, lastName: true });
  });

  it('assigns the whole selection, only inside the organisation', async () => {
    const { service, prisma } = make();
    await service.bulkAssign(['t1', 't2'], 'u2', ORG);
    expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({ id: 'u2', organizationId: ORG });
    expect(prisma.task.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['t1', 't2'] }, project: { organizationId: ORG } },
      data: { assigneeId: 'u2' },
    });
  });

  it('removes the assignee when none is given', async () => {
    const { service, prisma } = make();
    await service.bulkAssign(['t1'], null, ORG);
    expect(prisma.task.updateMany.mock.calls[0][0].data).toEqual({ assigneeId: null });
    await service.update('t1', ORG, { assigneeId: null } as any, 'me');
    expect(prisma.task.update.mock.calls[0][0].data).toEqual({ assigneeId: null });
  });

  it('refuses someone from another organisation and an empty selection', async () => {
    const { service, prisma } = make();
    prisma.user.findFirst.mockResolvedValue(null);
    await expect(service.bulkAssign(['t1'], 'stranger', ORG)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.bulkAssign([], 'u2', ORG)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.task.updateMany).not.toHaveBeenCalled();
  });

  it('keeps "no assignee" apart from "not sent" in the request body', () => {
    const body = (value: unknown) => plainToInstance(UpdateTaskDto, value as object);
    expect(body({ assigneeId: null }).assigneeId).toBeNull();
    expect(body({ assigneeId: '' }).assigneeId).toBeNull();
    expect(body({ title: 't' }).assigneeId).toBeUndefined();
  });
});

describe('TasksService — query string, paging, robustness', () => {
  const lastWhere = (prisma: any) => prisma.task.findMany.mock.calls[0][0];

  it('only plain strings and known values become filters (?status[not]=DONE is a 400, never a Prisma operator)', async () => {
    const { service, prisma } = make();
    prisma.task.count = jest.fn().mockResolvedValue(0);
    await expect(service.findAll(ORG, { in: ['a'] } as any)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.findAll(ORG, undefined, ['a', 'b'] as any)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.findAll(ORG, undefined, undefined, { not: 'DONE' } as any)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.findAll(ORG, undefined, undefined, 'NOPE' as any)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.findAll(ORG, undefined, undefined, undefined, 'URGENT' as any)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.findAll(ORG, undefined, undefined, undefined, undefined, false, 1, 50, { contains: 'x' } as any)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.task.findMany).not.toHaveBeenCalled();
    await service.findAll(ORG, 'p1', 'u1', 'TODO', 'HIGH', false, 1, 50, ' ISO ');
    expect(lastWhere(prisma).where).toEqual({
      project: { organizationId: ORG }, projectId: 'p1', assigneeId: 'u1', status: 'TODO', priority: 'HIGH',
      title: { contains: 'ISO', mode: 'insensitive' },
    });
  });

  it('page 0, a negative page, a huge limit or NaN never reach Prisma as a negative skip / unbounded take', async () => {
    const { service, prisma } = make();
    prisma.task.count = jest.fn().mockResolvedValue(0);
    const r = await service.findAll(ORG, undefined, undefined, undefined, undefined, false, 0, 1_000_000);
    expect(lastWhere(prisma)).toMatchObject({ skip: 0, take: 200 });
    expect(r).toMatchObject({ page: 1, limit: 200 });
    await service.findAll(ORG, undefined, undefined, undefined, undefined, false, -5, NaN);
    expect(prisma.task.findMany.mock.calls[1][0]).toMatchObject({ skip: 0, take: 50 });
    await service.findAll(ORG, undefined, undefined, undefined, undefined, false, 3, 10);
    expect(prisma.task.findMany.mock.calls[2][0]).toMatchObject({ skip: 20, take: 10 });
  });

  it('overdue keeps only open tasks, even when a finished status is asked for', async () => {
    const { service, prisma } = make();
    prisma.task.count = jest.fn().mockResolvedValue(0);
    await service.findAll(ORG, undefined, undefined, 'DONE', undefined, true);
    expect(lastWhere(prisma).where.status).toEqual({ notIn: ['DONE', 'CANCELLED'] });
    await service.findAll(ORG, undefined, undefined, 'TODO', undefined, true);
    expect(prisma.task.findMany.mock.calls[1][0].where.status).toBe('TODO');
  });

  it('saving a task that is already done keeps its completion date', async () => {
    const { service, prisma } = make();
    const done = new Date('2026-01-10T00:00:00Z');
    prisma.task.findFirst.mockResolvedValue({ id: 't1', status: 'DONE', completedAt: done });
    await service.update('t1', ORG, { status: 'DONE', title: 'x' } as any, 'me');
    expect(prisma.task.update.mock.calls[0][0].data.completedAt).toBe(done);
  });

  it('bulk assignment has to say who (null / empty = nobody): a request that forgets the field unassigns nothing', async () => {
    const { service, prisma } = make();
    await expect(service.bulkAssign(['t1'], undefined, ORG)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.task.updateMany).not.toHaveBeenCalled();
    await service.bulkAssign(['t1'], '', ORG);
    expect(prisma.task.updateMany.mock.calls[0][0].data).toEqual({ assigneeId: null });
  });

  it('the ids of a bulk request must be strings, and repeated ones count once', async () => {
    const { service, prisma } = make();
    await expect(service.bulkUpdateStatus([{ a: 1 }] as any, 'DONE', ORG)).rejects.toBeInstanceOf(BadRequestException);
    await service.bulkUpdateStatus(['a', 'a', 'b'], 'TODO', ORG);
    expect(prisma.task.updateMany.mock.calls[0][0].where.id).toEqual({ in: ['a', 'b'] });
  });

  it('refuses negative or absurd hours and an order that does not fit the column', async () => {
    const { service } = make();
    await expect(service.update('t1', ORG, { estimatedHours: -1 } as any, 'me')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.update('t1', ORG, { actualHours: 1e12 } as any, 'me')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.update('t1', ORG, { sortOrder: 1e12 } as any, 'me')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.update('t1', ORG, { sortOrder: 1.5 } as any, 'me')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('a comment has to be text', async () => {
    const { service, prisma } = make();
    await expect(service.addComment('t1', ORG, 'me', { x: 1 } as any)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.taskComment.create).not.toHaveBeenCalled();
  });

  it('a task whose notification fails is still saved and returned (the request is not an error)', async () => {
    const { service, notifications } = make();
    notifications.create.mockRejectedValue(new Error('db down'));
    await expect(service.create({ projectId: 'p1', title: 't', assigneeId: 'u2' } as any, 'me', ORG)).resolves.toMatchObject({ id: 't-new' });
  });

  describe('parent task', () => {
    it('cannot be one of its own descendants (A under B under A would vanish from the Gantt)', async () => {
      const { service, prisma } = make();
      // asked parent = b; b's parent = c; c's parent = t1 (the task being edited)
      const rows: Record<string, any> = { b: { id: 'b', parentId: 'c' }, c: { parentId: 't1' } };
      prisma.task.findFirst.mockImplementation(async ({ where }: any) => {
        if (where.project) return where.id === 't1' ? { id: 't1', status: 'TODO' } : rows[where.id] ?? null;
        return rows[where.id] ?? null;
      });
      await expect(service.update('t1', ORG, { parentId: 'b' } as any, 'me')).rejects.toThrow('subtarefas');
      expect(prisma.task.update).not.toHaveBeenCalled();
    });

    it('a normal chain is accepted', async () => {
      const { service, prisma } = make();
      const rows: Record<string, any> = { b: { id: 'b', parentId: 'c' }, c: { parentId: null } };
      prisma.task.findFirst.mockImplementation(async ({ where }: any) => (where.id === 't1' ? { id: 't1', status: 'TODO' } : rows[where.id] ?? null));
      await service.update('t1', ORG, { parentId: 'b' } as any, 'me');
      expect(prisma.task.update.mock.calls[0][0].data.parentId).toBe('b');
    });
  });

  describe('dependencies', () => {
    it('adding the same dependency twice is a 409, not a 500', async () => {
      const { service, prisma } = make();
      prisma.task.findFirst.mockResolvedValue({ id: 'x' });
      prisma.taskDependency = {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockRejectedValue(Object.assign(new Error('unique'), { code: 'P2002' })),
      };
      await expect(service.addDependency('a', 'b', ORG)).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('request body', () => {
    const errors = async (body: object) => (await validate(Object.assign(new CreateTaskDto(), body))).map(e => e.property);

    it('accepts the id of the demonstration project (not a UUID) and still refuses an empty or absurd one', async () => {
      expect(await errors({ projectId: 'demo-project-001', title: 't' })).toEqual([]);
      expect(await errors({ projectId: '', title: 't' })).toContain('projectId');
      expect(await errors({ projectId: 'x'.repeat(101), title: 't' })).toContain('projectId');
      expect(await errors({ projectId: 123 as any, title: 't' })).toContain('projectId');
    });
  });
});
