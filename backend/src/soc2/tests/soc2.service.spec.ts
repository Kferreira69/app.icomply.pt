import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Soc2Service, soc2Status } from '../soc2.service';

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
    expect(call.data.every((d: any) => d.organizationId === ORG && d.status === 'NOT_ASSESSED')).toBe(true);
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
  const rows = (statuses: string[], category = 'CC') =>
    statuses.map((status, i) => ({ id: String(i), criterionCode: `${category}${i}`, category, status }));

  async function dashboardOf(criteria: any[]) {
    const { service, model } = make();
    model.findMany.mockResolvedValue(criteria);
    return service.getDashboard(ORG) as Promise<any>;
  }

  it('counts every status that means done, including the one the page saves', async () => {
    const dashboard = await dashboardOf(rows(['COMPLIANT', 'IMPLEMENTED', 'VERIFIED', 'NOT_STARTED']));
    expect(dashboard.score).toBe(75);
    expect(dashboard.compliant).toBe(3);
  });

  it('gives half to a partial criterion', async () => {
    const dashboard = await dashboardOf(rows(['COMPLIANT', 'PARTIAL', 'NON_COMPLIANT', 'NOT_ASSESSED']));
    // (1 + 0.5) / 4
    expect(dashboard.score).toBe(38);
    expect(dashboard).toMatchObject({ total: 4, applicable: 4, compliant: 1, partial: 1 });
  });

  it('leaves the criteria that do not apply out of the denominator', async () => {
    const dashboard = await dashboardOf(rows(['COMPLIANT', 'NOT_APPLICABLE', 'NOT_APPLICABLE', 'NON_COMPLIANT']));
    // 1 of the 2 that apply, not 1 of 4
    expect(dashboard.score).toBe(50);
    expect(dashboard).toMatchObject({ total: 4, applicable: 2 });
  });

  it('is 0, not a division by zero, when nothing applies or there is nothing', async () => {
    expect((await dashboardOf(rows(['NOT_APPLICABLE', 'NOT_APPLICABLE']))).score).toBe(0);
    const empty = await dashboardOf([]);
    expect(empty).toMatchObject({ score: 0, total: 0, applicable: 0 });
  });

  it('is 100 when everything that applies is compliant', async () => {
    expect((await dashboardOf(rows(['IMPLEMENTED', 'COMPLIANT', 'NOT_APPLICABLE']))).score).toBe(100);
  });

  it('reports the same vocabulary for old and new records, and a score per category', async () => {
    const dashboard = await dashboardOf([
      ...rows(['IMPLEMENTED', 'PARTIAL', 'NOT_STARTED'], 'CC'),
      ...rows(['VERIFIED', 'NOT_APPLICABLE'], 'A'),
    ]);
    expect(dashboard.criteria.map((c: any) => c.status)).toEqual(
      ['COMPLIANT', 'PARTIAL', 'NOT_ASSESSED', 'COMPLIANT', 'NOT_APPLICABLE'],
    );
    expect(dashboard.byStatus).toEqual({ COMPLIANT: 2, PARTIAL: 1, NOT_ASSESSED: 1, NOT_APPLICABLE: 1 });
    expect(dashboard.byCategory).toMatchObject({ CC: 3, A: 2, PI: 0 });
    // CC: (1 + 0.5) / 3, A: 1 of the 1 that applies, PI: nothing there
    expect(dashboard.categories.CC).toMatchObject({ total: 3, applicable: 3, compliant: 1, partial: 1, score: 50 });
    expect(dashboard.categories.A).toMatchObject({ total: 2, applicable: 1, compliant: 1, score: 100 });
    expect(dashboard.categories.PI).toMatchObject({ total: 0, score: 0 });
  });

  it('writes the current vocabulary when an old value is sent, and keeps accepting it', async () => {
    const { service, model } = make();
    model.findFirst.mockResolvedValue({ id: 'x', completedAt: null });
    for (const [sent, stored] of [['IMPLEMENTED', 'COMPLIANT'], ['VERIFIED', 'COMPLIANT'], ['NOT_STARTED', 'NOT_ASSESSED'], ['PARTIAL', 'PARTIAL']]) {
      model.update.mockClear();
      await service.updateCriterion(ORG, 'CC1.1', { status: sent });
      expect(model.update.mock.calls[0][0].data.status).toBe(stored);
    }
    expect(soc2Status('IN_PROGRESS')).toBe('NOT_ASSESSED');
    expect(soc2Status('NON_COMPLIANT')).toBe('NON_COMPLIANT');
  });

  it('dates the completion only for compliant, and clears it when it stops being so', async () => {
    const { service, model } = make();
    model.findFirst.mockResolvedValue({ id: 'x', completedAt: null });
    await service.updateCriterion(ORG, 'CC1.1', { status: 'PARTIAL' });
    expect(model.update.mock.calls[0][0].data.completedAt).toBeNull();
    model.update.mockClear();
    await service.updateCriterion(ORG, 'CC1.1', { status: 'IMPLEMENTED' });
    expect(model.update.mock.calls[0][0].data.completedAt).toBeInstanceOf(Date);
  });
});
