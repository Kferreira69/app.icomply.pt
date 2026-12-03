import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Soc2Service } from '../soc2.service';

const ORG = 'org-1';

function make() {
  const model: any = {
    count: jest.fn().mockResolvedValue(1),
    findMany: jest.fn().mockResolvedValue([]),
    findFirst: jest.fn().mockResolvedValue(null),
    createMany: jest.fn().mockResolvedValue({ count: 0 }),
    update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'c', ...data })),
  };
  const prisma: any = { soc2Criterion: model, user: { findFirst: jest.fn().mockResolvedValue({ id: 'u1' }) } };
  return { service: new Soc2Service(prisma), prisma, model };
}

describe('Soc2Service — input handling', () => {
  it('seeds with createMany/skipDuplicates, always for the caller organisation', async () => {
    const { service, model } = make();
    model.count.mockResolvedValue(0);
    await service.getDashboard(ORG);
    const call = model.createMany.mock.calls[0][0];
    expect(call.skipDuplicates).toBe(true);
    expect(call.data.length).toBeGreaterThan(10);
    expect(call.data.every((d: any) => d.organizationId === ORG && d.status === 'NOT_STARTED')).toBe(true);
  });

  describe('updateCriterion', () => {
    it('is scoped to the organisation; an unknown code (or another org) is a 404', async () => {
      const { service, model } = make();
      await expect(service.updateCriterion(ORG, 'CC1.1', { status: 'IMPLEMENTED' })).rejects.toBeInstanceOf(NotFoundException);
      expect(model.findFirst.mock.calls[0][0].where).toEqual({ organizationId: ORG, criterionCode: 'CC1.1' });
      expect(model.update).not.toHaveBeenCalled();
    });

    it('ignores non-editable fields (organizationId, code, category, id…)', async () => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'x', completedAt: null });
      await service.updateCriterion(ORG, 'CC1.1', {
        status: 'COMPLIANT', evidence: 'e', notes: null,
        organizationId: 'org-extra', criterionCode: 'CC9.9', category: 'P', id: 'z', title: 'h', completedAt: '2000-01-01',
      });
      const { where, data } = model.update.mock.calls[0][0];
      expect(where).toEqual({ organizationId_criterionCode: { organizationId: ORG, criterionCode: 'CC1.1' } });
      expect(Object.keys(data).sort()).toEqual(['completedAt', 'evidence', 'notes', 'status']);
      expect(data.completedAt.getFullYear()).not.toBe(2000);
    });

    it('rejects an invalid status, date, or foreign responsible with 400', async () => {
      const { service, prisma, model } = make();
      model.findFirst.mockResolvedValue({ id: 'x', completedAt: null });
      await expect(service.updateCriterion(ORG, 'CC1.1', { status: 'HACKED' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateCriterion(ORG, 'CC1.1', { targetDate: 'nope' })).rejects.toBeInstanceOf(BadRequestException);
      prisma.user.findFirst.mockResolvedValueOnce(null);
      await expect(service.updateCriterion(ORG, 'CC1.1', { responsibleId: 'u-foreign' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({ id: 'u-foreign', organizationId: ORG });
      expect(model.update).not.toHaveBeenCalled();
    });
  });

  describe('bulkUpdate', () => {
    it('writes only the status, scoped by organisation', async () => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'x', completedAt: null });
      await service.bulkUpdate(ORG, [{ criterionCode: 'CC1.1', status: 'PARTIAL', organizationId: 'org-extra', title: 'h' } as any]);
      const { where, data } = model.update.mock.calls[0][0];
      expect(where.organizationId_criterionCode.organizationId).toBe(ORG);
      expect(Object.keys(data)).toEqual(['status', 'completedAt']);
    });

    it('rejects an invalid item before writing anything, and empty/oversized batches', async () => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'x', completedAt: null });
      await expect(service.bulkUpdate(ORG, [{ criterionCode: 'CC1.1', status: 'PARTIAL' }, { criterionCode: 'CC1.2', status: 'NOPE' }])).rejects.toBeInstanceOf(BadRequestException);
      expect(model.update).not.toHaveBeenCalled();
      await expect(service.bulkUpdate(ORG, [])).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.bulkUpdate(ORG, Array.from({ length: 201 }, (_, i) => ({ criterionCode: 'C' + i, status: 'PARTIAL' })))).rejects.toBeInstanceOf(BadRequestException);
    });

    it('a foreign criterion is a 404', async () => {
      const { service } = make();
      await expect(service.bulkUpdate(ORG, [{ criterionCode: 'CC1.1', status: 'PARTIAL' }])).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});

describe('Soc2Service — score', () => {
  it('counts every status that means done, including the one the page saves', async () => {
    const { service, model } = make();
    model.findMany.mockResolvedValue(
      ['COMPLIANT', 'IMPLEMENTED', 'VERIFIED', 'NOT_STARTED'].map((status, i) => ({ id: String(i), category: 'CC', status })),
    );
    const dashboard: any = await service.getDashboard(ORG);
    expect(dashboard.score).toBe(75);
  });
});
