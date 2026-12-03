import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Nis2Service } from '../nis2.service';

const ORG = 'org-1';

function make() {
  const model: any = {
    findMany: jest.fn().mockResolvedValue([]),
    findFirst: jest.fn().mockResolvedValue(null),
    createMany: jest.fn().mockResolvedValue({ count: 0 }),
    update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'm', ...data })),
  };
  const prisma: any = { nis2Assessment: model, user: { findFirst: jest.fn().mockResolvedValue({ id: 'u1' }) } };
  return { service: new Nis2Service(prisma), prisma, model };
}

describe('Nis2Service — input handling', () => {
  it('seeds measures with skipDuplicates for the caller organisation', async () => {
    const { service, model } = make();
    await service.initOrganization(ORG);
    const call = model.createMany.mock.calls[0][0];
    expect(call.skipDuplicates).toBe(true);
    expect(call.data.every((d: any) => d.organizationId === ORG)).toBe(true);
  });

  describe('updateMeasure', () => {
    it('is scoped to the organisation; a foreign/unknown measure is a 404', async () => {
      const { service, model } = make();
      await expect(service.updateMeasure(ORG, 'ART21_A', { status: 'COMPLIANT' })).rejects.toBeInstanceOf(NotFoundException);
      expect(model.findFirst.mock.calls[0][0].where).toEqual({ organizationId: ORG, measureCode: 'ART21_A' });
      expect(model.update).not.toHaveBeenCalled();
    });

    it('ignores non-editable fields and updates by the org-scoped compound key', async () => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'm1' });
      await service.updateMeasure(ORG, 'ART21_A', {
        status: 'COMPLIANT', evidence: 'e', notes: 'n', targetDate: '2026-12-31',
        organizationId: 'org-extra', measureCode: 'X', category: 'X', title: 'h', id: 'z', completedAt: '2000-01-01',
      });
      const { where, data } = model.update.mock.calls[0][0];
      expect(where).toEqual({ organizationId_measureCode: { organizationId: ORG, measureCode: 'ART21_A' } });
      expect(Object.keys(data).sort()).toEqual(['completedAt', 'evidence', 'notes', 'status', 'targetDate']);
      expect(data.completedAt.getFullYear()).not.toBe(2000);
      expect(data.targetDate).toEqual(new Date('2026-12-31'));
    });

    it('rejects an invalid status or date, and a responsible from another organisation, with 400', async () => {
      const { service, prisma, model } = make();
      model.findFirst.mockResolvedValue({ id: 'm1' });
      await expect(service.updateMeasure(ORG, 'ART21_A', { status: 'HACKED' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateMeasure(ORG, 'ART21_A', { targetDate: 'nope' })).rejects.toBeInstanceOf(BadRequestException);
      prisma.user.findFirst.mockResolvedValueOnce(null);
      await expect(service.updateMeasure(ORG, 'ART21_A', { responsibleId: 'u-foreign' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({ id: 'u-foreign', organizationId: ORG });
      expect(model.update).not.toHaveBeenCalled();
    });
  });

  describe('bulkUpdateStatus', () => {
    it('writes only the status, scoped by organisation', async () => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'm1' });
      await service.bulkUpdateStatus(ORG, [{ measureCode: 'ART21_A', status: 'PARTIAL', organizationId: 'org-extra' } as any]);
      const { where, data } = model.update.mock.calls[0][0];
      expect(where.organizationId_measureCode.organizationId).toBe(ORG);
      expect(Object.keys(data)).toEqual(['status']);
    });

    it('validates everything before writing, and caps the batch', async () => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'm1' });
      await expect(service.bulkUpdateStatus(ORG, [{ measureCode: 'A', status: 'PARTIAL' as any }, { measureCode: 'B', status: 'NOPE' as any }])).rejects.toBeInstanceOf(BadRequestException);
      expect(model.update).not.toHaveBeenCalled();
      await expect(service.bulkUpdateStatus(ORG, [])).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.bulkUpdateStatus(ORG, Array.from({ length: 101 }, (_, i) => ({ measureCode: 'M' + i, status: 'PARTIAL' as any })))).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
