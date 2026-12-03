import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AutomationService } from '../automation.service';

const ORG = 'org-1';

function make(existing: any = { id: 'r1', organizationId: ORG }) {
  const prisma: any = {
    automationRule: {
      findFirst: jest.fn().mockResolvedValue(existing),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'r1', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'r1', ...data })),
    },
  };
  return { service: new AutomationService(prisma), prisma };
}

const valid = {
  name: 'Regra', trigger: 'CAPA_OVERDUE', conditions: [],
  actions: [{ type: 'CREATE_TASK', params: { title: 'x' } }],
};

describe('AutomationService', () => {
  describe('create', () => {
    it('forces organisation and creator; ignores protected columns', async () => {
      const { service, prisma } = make();
      await service.create(ORG, 'user-1', { ...valid, organizationId: 'org-2', createdById: 'x', runCount: 99, lastRunAt: 'x', id: 'z' });
      const data = prisma.automationRule.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ organizationId: ORG, createdById: 'user-1', name: 'Regra', trigger: 'CAPA_OVERDUE' });
      for (const k of ['runCount', 'lastRunAt', 'id']) expect(data).not.toHaveProperty(k);
    });

    it('rejects invalid trigger / action type / shapes and oversize lists', async () => {
      const { service } = make();
      await expect(service.create(ORG, 'u', { ...valid, trigger: 'NOPE' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, 'u', { ...valid, actions: [{ type: 'DROP_TABLE' }] })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, 'u', { ...valid, actions: 'x' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, 'u', { ...valid, conditions: ['str'] })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, 'u', { ...valid, actions: Array(21).fill({ type: 'CREATE_TASK' }) })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, 'u', { ...valid, name: '' })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('update', () => {
    it('is scoped to the organisation', async () => {
      const { service, prisma } = make(null);
      await expect(service.update('r1', ORG, { isActive: false })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.automationRule.findFirst.mock.calls[0][0].where).toEqual({ id: 'r1', organizationId: ORG });
      expect(prisma.automationRule.update).not.toHaveBeenCalled();
    });

    it('only writes whitelisted fields (no organisation move, creator or counters)', async () => {
      const { service, prisma } = make();
      await service.update('r1', ORG, { isActive: false, name: 'Novo', organizationId: 'org-2', createdById: 'x', runCount: 5, id: 'y' });
      expect(prisma.automationRule.update.mock.calls[0][0].data).toEqual({ isActive: false, name: 'Novo' });
    });

    it('validates what it accepts', async () => {
      const { service } = make();
      await expect(service.update('r1', ORG, { trigger: 'NOPE' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update('r1', ORG, { isActive: 'no' })).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
