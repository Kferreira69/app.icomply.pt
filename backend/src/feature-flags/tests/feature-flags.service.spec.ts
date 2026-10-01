import { BadRequestException } from '@nestjs/common';
import { FeatureFlagsService } from '../feature-flags.service';

function make() {
  const prisma: any = {
    planFeatureFlag: {
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ key: 'k', ...data })),
    },
  };
  return { service: new FeatureFlagsService(prisma), prisma };
}

describe('FeatureFlagsService', () => {
  describe('updateFlag', () => {
    it('only writes editable columns (key/category/sortOrder/id in the body are ignored)', async () => {
      const { service, prisma } = make();
      await service.updateFlag('audits', {
        requiredPlan: 'PROFESSIONAL', isActive: true, label: ' Auditorias ',
        key: 'other', category: 'X', sortOrder: 99, id: 'z',
      } as any);
      const call = prisma.planFeatureFlag.update.mock.calls[0][0];
      expect(call.where).toEqual({ key: 'audits' });
      expect(call.data).toEqual({ requiredPlan: 'PROFESSIONAL', isActive: true, label: 'Auditorias' });
    });

    it('rejects an unknown plan, a non-boolean isActive and an empty label', async () => {
      const { service } = make();
      await expect(service.updateFlag('a', { requiredPlan: 'GOLD' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateFlag('a', { isActive: 'yes' as any })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateFlag('a', { label: '  ' })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('bulkUpdate', () => {
    it('validates every item before writing anything', async () => {
      const { service, prisma } = make();
      await expect(
        service.bulkUpdate([{ key: 'a', requiredPlan: 'FREE' }, { key: 'b', requiredPlan: 'NOPE' }]),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.planFeatureFlag.update).not.toHaveBeenCalled();
    });

    it('applies only requiredPlan and returns the count', async () => {
      const { service, prisma } = make();
      const r = await service.bulkUpdate([{ key: 'a', requiredPlan: 'STARTER', isActive: false } as any]);
      expect(r).toEqual({ updated: 1 });
      expect(prisma.planFeatureFlag.update.mock.calls[0][0].data).toEqual({ requiredPlan: 'STARTER' });
    });

    it('rejects empty, malformed and oversized requests', async () => {
      const { service } = make();
      await expect(service.bulkUpdate([])).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.bulkUpdate('x' as any)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.bulkUpdate([{ requiredPlan: 'FREE' } as any])).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.bulkUpdate(Array.from({ length: 201 }, (_, i) => ({ key: `k${i}`, requiredPlan: 'FREE' }))),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
