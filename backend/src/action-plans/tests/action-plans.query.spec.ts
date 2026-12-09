import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ActionPlansService } from '../action-plans.service';

const ORG = 'org-1';

function make(task: any = { id: 't1', status: 'TODO' }) {
  const prisma: any = {
    actionPlan: { findMany: jest.fn().mockResolvedValue([]) },
    actionTask: {
      findFirst: jest.fn().mockResolvedValue(task),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 't1', ...data })),
      delete: jest.fn().mockResolvedValue({}),
    },
    user: { count: jest.fn() },
  };
  return { service: new ActionPlansService(prisma), prisma };
}

describe('ActionPlansService — filters and nested tasks', () => {
  it('filters by a known status only', async () => {
    const { service, prisma } = make();
    await service.findAll(ORG, 'ACTIVE');
    expect(prisma.actionPlan.findMany.mock.calls[0][0].where).toEqual({ organizationId: ORG, status: 'ACTIVE' });
    await service.findAll(ORG);
    expect(prisma.actionPlan.findMany.mock.calls[1][0].where).toEqual({ organizationId: ORG });
  });

  it('refuses a status that is an operator, a list or unknown', async () => {
    const { service, prisma } = make();
    await expect(service.findAll(ORG, { not: 'DRAFT' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.findAll(ORG, ['ACTIVE', 'DRAFT'])).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.findAll(ORG, 'NOPE')).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.actionPlan.findMany).not.toHaveBeenCalled();
  });

  it('a task reached through a plan has to belong to that plan (edit and delete)', async () => {
    const { service, prisma } = make();
    await service.updateTask('t1', ORG, { status: 'DONE' }, 'plan-1');
    expect(prisma.actionTask.findFirst.mock.calls[0][0].where).toEqual({ id: 't1', actionPlanId: 'plan-1', plan: { organizationId: ORG } });
    await service.removeTask('t1', ORG, 'plan-1');
    expect(prisma.actionTask.findFirst.mock.calls[1][0].where).toEqual({ id: 't1', actionPlanId: 'plan-1', plan: { organizationId: ORG } });

    const { service: other, prisma: p2 } = make(null);
    await expect(other.updateTask('t1', ORG, { status: 'DONE' }, 'another-plan')).rejects.toBeInstanceOf(NotFoundException);
    await expect(other.removeTask('t1', ORG, 'another-plan')).rejects.toBeInstanceOf(NotFoundException);
    expect(p2.actionTask.update).not.toHaveBeenCalled();
    expect(p2.actionTask.delete).not.toHaveBeenCalled();
  });
});
