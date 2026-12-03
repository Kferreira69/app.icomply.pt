import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ActionPlansService } from '../action-plans.service';

const ORG = 'org-1';

function make() {
  const prisma: any = {
    actionPlan: {
      findFirst: jest.fn().mockResolvedValue({ id: 'p1', organizationId: ORG }),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'p-new', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'p1', ...data })),
    },
    actionTask: {
      findFirst: jest.fn().mockResolvedValue({ id: 't1', status: 'TODO' }),
      count: jest.fn().mockResolvedValue(3),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 't-new', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 't1', ...data })),
    },
    user: { count: jest.fn().mockImplementation(async ({ where }: any) => where.id.in.length) },
  };
  return { service: new ActionPlansService(prisma), prisma };
}

describe('ActionPlansService input handling', () => {
  describe('create', () => {
    it('forces organizationId / ownerId from the session and ignores status, id and other body fields', async () => {
      const { service, prisma } = make();
      await service.create(ORG, 'me', {
        title: ' Plano ', description: 'd', startDate: '2026-01-01', organizationId: 'extra', ownerId: 'extra',
        status: 'COMPLETED', id: 'x', createdAt: '2020-01-01',
      });
      const data = prisma.actionPlan.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ title: 'Plano', description: 'd', organizationId: ORG, ownerId: 'me' });
      expect(data.startDate).toBeInstanceOf(Date);
      for (const k of ['status', 'id', 'createdAt']) expect(data).not.toHaveProperty(k);
    });

    it('requires a title, validates dates and caps/validates the nested tasks', async () => {
      const { service, prisma } = make();
      await expect(service.create(ORG, 'me', {})).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, 'me', { title: 't', endDate: 'nope' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, 'me', { title: 't', tasks: 'x' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, 'me', { title: 't', tasks: Array.from({ length: 201 }, () => ({ title: 'a' })) })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, 'me', { title: 't', tasks: [{ title: '' }] })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.actionPlan.create).not.toHaveBeenCalled();
    });

    it('rejects a task assignee from another organisation', async () => {
      const { service, prisma } = make();
      prisma.user.count.mockResolvedValue(0);
      await expect(service.create(ORG, 'me', { title: 't', tasks: [{ title: 'a', assigneeId: 'stranger' }] })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.user.count.mock.calls[0][0].where).toEqual({ id: { in: ['stranger'] }, organizationId: ORG });
    });

    it('numbers the tasks and only keeps whitelisted task fields', async () => {
      const { service, prisma } = make();
      await service.create(ORG, 'me', { title: 't', tasks: [{ title: 'a', status: 'DONE', completedAt: 'x', actionPlanId: 'extra' }, { title: 'b' }] });
      const tasks = prisma.actionPlan.create.mock.calls[0][0].data.tasks.create;
      expect(tasks.map((t: any) => t.sortOrder)).toEqual([0, 1]);
      for (const t of tasks) for (const k of ['status', 'completedAt', 'actionPlanId']) expect(t).not.toHaveProperty(k);
    });
  });

  describe('update', () => {
    it('is scoped to the organisation', async () => {
      const { service, prisma } = make();
      prisma.actionPlan.findFirst.mockResolvedValue(null);
      await expect(service.update('p1', ORG, { title: 'x' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.actionPlan.findFirst.mock.calls[0][0].where).toEqual({ id: 'p1', organizationId: ORG });
      expect(prisma.actionPlan.update).not.toHaveBeenCalled();
    });

    it('cannot move the plan to another organisation or change protected columns', async () => {
      const { service, prisma } = make();
      await service.update('p1', ORG, { status: 'ACTIVE', title: 'T', endDate: null, organizationId: 'extra', id: 'z', entityId: 'e', createdAt: 'x' });
      const data = prisma.actionPlan.update.mock.calls[0][0].data;
      expect(data).toEqual({ status: 'ACTIVE', title: 'T', endDate: null });
    });

    it('rejects an invalid status and an owner from another organisation', async () => {
      const { service, prisma } = make();
      await expect(service.update('p1', ORG, { status: 'DONE' })).rejects.toBeInstanceOf(BadRequestException);
      prisma.user.count.mockResolvedValue(0);
      await expect(service.update('p1', ORG, { ownerId: 'stranger' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.actionPlan.update).not.toHaveBeenCalled();
    });
  });

  describe('tasks', () => {
    it('createTask verifies the plan is in the organisation and sets actionPlanId from the route', async () => {
      const { service, prisma } = make();
      prisma.actionPlan.findFirst.mockResolvedValueOnce(null);
      await expect(service.createTask('p1', ORG, { title: 'a' })).rejects.toBeInstanceOf(NotFoundException);
      await service.createTask('p1', ORG, { title: 'a', actionPlanId: 'extra', status: 'DONE', progress: 100 });
      const data = prisma.actionTask.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ title: 'a', actionPlanId: 'p1', sortOrder: 3 });
      for (const k of ['status', 'progress']) expect(data).not.toHaveProperty(k);
    });

    it('updateTask is scoped through the plan and ignores actionPlanId / completedAt in the body', async () => {
      const { service, prisma } = make();
      prisma.actionTask.findFirst.mockResolvedValueOnce(null);
      await expect(service.updateTask('t1', ORG, { progress: 10 })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.actionTask.findFirst.mock.calls[0][0].where).toEqual({ id: 't1', plan: { organizationId: ORG } });

      await service.updateTask('t1', ORG, { status: 'DONE', progress: 100, actionPlanId: 'extra', completedAt: '2000-01-01', id: 'z' });
      const data = prisma.actionTask.update.mock.calls[0][0].data;
      expect(data).toMatchObject({ status: 'DONE', progress: 100 });
      expect(data.completedAt).toBeInstanceOf(Date);
      expect(data.completedAt.getFullYear()).toBeGreaterThan(2020);
      for (const k of ['actionPlanId', 'id']) expect(data).not.toHaveProperty(k);
    });

    it('updateTask validates status, progress and assignee', async () => {
      const { service, prisma } = make();
      await expect(service.updateTask('t1', ORG, { status: 'WHATEVER' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateTask('t1', ORG, { progress: 101 })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateTask('t1', ORG, { dueDate: 'nope' })).rejects.toBeInstanceOf(BadRequestException);
      prisma.user.count.mockResolvedValue(0);
      await expect(service.updateTask('t1', ORG, { assigneeId: 'stranger' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.actionTask.update).not.toHaveBeenCalled();
    });
  });
});
