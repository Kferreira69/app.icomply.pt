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
  const prisma: any = {
    nis2Assessment: model,
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u1' }) },
    $transaction: jest.fn(async (ops: Promise<any>[]) => Promise.all(ops)),
  };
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
    const exist = (model: any, ...codes: string[]) => model.findMany.mockResolvedValue(codes.map(c => ({ id: 'id-' + c, measureCode: c, status: 'NOT_ASSESSED', completedAt: null })));

    it('writes only the status (and the completion date it implies), scoped by organisation', async () => {
      const { service, model } = make();
      exist(model, 'ART21_A');
      await service.bulkUpdateStatus(ORG, [{ measureCode: 'ART21_A', status: 'PARTIAL', organizationId: 'org-extra' } as any]);
      expect(model.findMany.mock.calls[0][0].where).toEqual({ organizationId: ORG, measureCode: { in: ['ART21_A'] } });
      const { where, data } = model.update.mock.calls[0][0];
      expect(where).toEqual({ id: 'id-ART21_A' });
      expect(Object.keys(data).sort()).toEqual(['completedAt', 'status']);
      expect(data.completedAt).toBeNull();
    });

    it('validates everything before writing, and caps the batch', async () => {
      const { service, model } = make();
      exist(model, 'A', 'B');
      await expect(service.bulkUpdateStatus(ORG, [{ measureCode: 'A', status: 'PARTIAL' as any }, { measureCode: 'B', status: 'NOPE' as any }])).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.bulkUpdateStatus(ORG, [{ measureCode: 'A' } as any])).rejects.toBeInstanceOf(BadRequestException); // no status
      expect(model.update).not.toHaveBeenCalled();
      await expect(service.bulkUpdateStatus(ORG, [])).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.bulkUpdateStatus(ORG, Array.from({ length: 101 }, (_, i) => ({ measureCode: 'M' + i, status: 'PARTIAL' as any })))).rejects.toBeInstanceOf(BadRequestException);
    });

    it('is all or nothing: one unknown code and none of the others is written', async () => {
      const { service, model, prisma } = make();
      exist(model, 'ART21_A');
      await expect(service.bulkUpdateStatus(ORG, [
        { measureCode: 'ART21_A', status: 'COMPLIANT' }, { measureCode: 'NOPE', status: 'COMPLIANT' },
      ])).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(model.update).not.toHaveBeenCalled();
    });
  });

  describe('completedAt', () => {
    const DAY = new Date('2026-01-10T00:00:00Z');

    it('is stamped when a measure becomes compliant, kept when it is saved again, and cleared when it stops being', async () => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'm1', status: 'PARTIAL', completedAt: null });
      await service.updateMeasure(ORG, 'ART21_A', { status: 'COMPLIANT' });
      expect(model.update.mock.calls[0][0].data.completedAt).toBeInstanceOf(Date);
      expect(model.update.mock.calls[0][0].data.completedAt.getTime()).toBeGreaterThan(DAY.getTime());

      model.findFirst.mockResolvedValue({ id: 'm1', status: 'COMPLIANT', completedAt: DAY });
      await service.updateMeasure(ORG, 'ART21_A', { status: 'COMPLIANT', notes: 'x' });
      expect(model.update.mock.calls[1][0].data.completedAt).toBe(DAY);

      await service.updateMeasure(ORG, 'ART21_A', { status: 'PARTIAL' });
      expect(model.update.mock.calls[2][0].data.completedAt).toBeNull();

      await service.updateMeasure(ORG, 'ART21_A', { notes: 'only a note' }); // no status: the date is not touched
      expect(model.update.mock.calls[3][0].data).not.toHaveProperty('completedAt');
    });
  });
});
