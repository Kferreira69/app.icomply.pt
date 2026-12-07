import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ProgramTemplatesService } from './program-templates.service';

const TEMPLATE = {
  id: 't1', name: 'ISO', description: 'd', tasks: [
    { title: 'A', description: 'a', durationDays: 5, order: 0 },
    { title: 'B', description: 'b', durationDays: 3, order: 1 },
  ],
};

function setup(template: unknown = TEMPLATE) {
  const tx = {
    actionPlan: { create: jest.fn(async (_args: any) => ({ id: 'p1' })) },
    programActivation: { create: jest.fn(async ({ data }: any) => ({ id: 'a1', ...data })) },
  };
  const prisma: any = {
    programTemplate: { findFirst: jest.fn().mockResolvedValue(template) },
    $transaction: jest.fn(async (fn: any) => fn(tx)),
  };
  return { prisma, tx, service: new ProgramTemplatesService(prisma) };
}

describe('ProgramTemplatesService.activate', () => {
  it('looks the template up among the catalogue and the own templates only', async () => {
    const { prisma, service } = setup();
    await service.activate('t1', 'o1', 'u1', { startDate: '2027-01-10' });
    expect(prisma.programTemplate.findFirst.mock.calls[0][0].where).toEqual({
      id: 't1', OR: [{ isGlobal: true }, { organizationId: 'o1' }],
    });
  });

  it('does not find the template of another organisation', async () => {
    const { tx, service } = setup(null);
    await expect(service.activate('t-other', 'o1', 'u1', { startDate: '2027-01-10' })).rejects.toThrow(NotFoundException);
    expect(tx.actionPlan.create).not.toHaveBeenCalled();
  });

  it.each([['no date', undefined], ['a date that is not one', 'amanhã']])('refuses %s, and creates nothing', async (_n, startDate) => {
    const { prisma, tx, service } = setup();
    await expect(service.activate('t1', 'o1', 'u1', { startDate } as any)).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.actionPlan.create).not.toHaveBeenCalled();
  });

  it('creates the plan and the activation in one transaction, with the tasks one after the other', async () => {
    const { prisma, tx, service } = setup();
    await service.activate('t1', 'o1', 'u1', { startDate: '2027-01-10' });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    const tasks = tx.actionPlan.create.mock.calls[0][0].data.tasks.create;
    expect(tasks[1].startDate.getTime()).toBe(tasks[0].dueDate.getTime());
    expect(tx.programActivation.create.mock.calls[0][0].data).toMatchObject({ organizationId: 'o1', actionPlanId: 'p1' });
  });
});
