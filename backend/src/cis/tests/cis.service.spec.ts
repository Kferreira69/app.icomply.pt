import { BadRequestException, NotFoundException } from '@nestjs/common';
import { CisService } from '../cis.service';

const ORG = 'org-1';

function make() {
  const prisma: any = {
    cisControl: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'c', ...data })),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      upsert: jest.fn().mockResolvedValue({}),
    },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u1' }) },
    $transaction: jest.fn().mockImplementation(async (ops: any[]) => Promise.all(ops)),
  };
  return { service: new CisService(prisma), prisma, model: prisma.cisControl };
}

describe('CisService — input handling', () => {
  describe('updateControl', () => {
    it('is scoped to the organisation and a foreign control is a 404', async () => {
      const { service, model } = make();
      await expect(service.updateControl(ORG, 'c1', { status: 'IMPLEMENTED' })).rejects.toBeInstanceOf(NotFoundException);
      expect(model.findFirst.mock.calls[0][0].where).toEqual({ id: 'c1', organizationId: ORG });
      expect(model.update).not.toHaveBeenCalled();
    });

    it('ignores fields that are not editable (organisation, ids, codes, framework…)', async () => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'c1', completedAt: null });
      await service.updateControl(ORG, 'c1', {
        status: 'IMPLEMENTED', notes: 'n', evidence: 'e',
        organizationId: 'org-extra', id: 'other', controlId: 'X', controlCode: 'X', safeGuardId: 'X',
        framework: 'X', implementationGroup: 'IG3', title: 'X', completedAt: '2000-01-01',
      });
      const { where, data } = model.update.mock.calls[0][0];
      expect(where).toEqual({ id: 'c1' });
      expect(Object.keys(data).sort()).toEqual(['completedAt', 'evidence', 'notes', 'status']);
      expect(data.status).toBe('IMPLEMENTED');
      expect(data.completedAt).toBeInstanceOf(Date); // computed, not taken from the body
      expect(data.completedAt.getFullYear()).not.toBe(2000);
    });

    it('clears completedAt when the control leaves the done state', async () => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'c1', completedAt: new Date('2025-01-01') });
      await service.updateControl(ORG, 'c1', { status: 'PARTIAL' });
      expect(model.update.mock.calls[0][0].data.completedAt).toBeNull();
    });

    it('accepts what the page sends (status, notes, evidence, ISO targetDate; null clears)', async () => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'c1', completedAt: null });
      await service.updateControl(ORG, 'c1', { status: 'PARTIAL', notes: null, evidence: '', targetDate: '2026-12-31T00:00:00.000Z' });
      const { data } = model.update.mock.calls[0][0];
      expect(data.notes).toBeNull();
      expect(data.evidence).toBeNull();
      expect(data.targetDate).toEqual(new Date('2026-12-31T00:00:00.000Z'));
    });

    it('rejects an invalid status or date with 400', async () => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'c1', completedAt: null });
      await expect(service.updateControl(ORG, 'c1', { status: 'HACKED' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateControl(ORG, 'c1', { targetDate: 'not-a-date' })).rejects.toBeInstanceOf(BadRequestException);
      expect(model.update).not.toHaveBeenCalled();
    });

    it('only accepts a responsible user from the same organisation', async () => {
      const { service, prisma, model } = make();
      model.findFirst.mockResolvedValue({ id: 'c1', completedAt: null });
      prisma.user.findFirst.mockResolvedValueOnce(null);
      await expect(service.updateControl(ORG, 'c1', { responsibleId: 'u-foreign' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({ id: 'u-foreign', organizationId: ORG });
      await service.updateControl(ORG, 'c1', { responsibleId: 'u1' });
      expect(model.update.mock.calls[0][0].data.responsibleId).toBe('u1');
    });
  });

  describe('bulkUpdate', () => {
    it('scopes every write by organisation and only forwards whitelisted fields', async () => {
      const { service, model } = make();
      const res = await service.bulkUpdate(ORG, [
        { id: 'a', status: 'IMPLEMENTED', organizationId: 'org-extra', controlCode: 'X', title: 'h' } as any,
        { id: 'b', status: 'PARTIAL', notes: 'n' },
      ]);
      expect(res).toEqual({ updated: 2 });
      for (const [{ where, data }] of model.updateMany.mock.calls) {
        expect(where.organizationId).toBe(ORG);
        expect(Object.keys(data).every((k: string) => ['status', 'evidence', 'notes', 'targetDate', 'responsibleId', 'completedAt'].includes(k))).toBe(true);
      }
      expect(model.updateMany.mock.calls[0][0].where).toEqual({ id: 'a', organizationId: ORG });
    });

    it('rejects an invalid status before writing anything', async () => {
      const { service, model } = make();
      await expect(service.bulkUpdate(ORG, [{ id: 'a', status: 'IMPLEMENTED' }, { id: 'b', status: 'NOPE' }])).rejects.toBeInstanceOf(BadRequestException);
      expect(model.updateMany).not.toHaveBeenCalled();
    });

    it('rejects empty, non-array, id-less and oversized batches', async () => {
      const { service } = make();
      await expect(service.bulkUpdate(ORG, [])).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.bulkUpdate(ORG, undefined as any)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.bulkUpdate(ORG, [{ status: 'IMPLEMENTED' } as any])).rejects.toBeInstanceOf(BadRequestException);
      const many = Array.from({ length: 201 }, (_, i) => ({ id: 'x' + i, status: 'IMPLEMENTED' }));
      await expect(service.bulkUpdate(ORG, many)).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});

describe('CisService — responsible', () => {
  it('returns who is responsible with each control', async () => {
    const { service, model } = make();
    model.findMany.mockResolvedValue([{ id: 'c1', status: 'PARTIAL', implementationGroup: 'IG1' }]);
    await service.getDashboard(ORG);
    expect(model.findMany.mock.calls[0][0].include).toEqual({
      responsible: { select: { id: true, firstName: true, lastName: true } },
    });
  });

  it('saves and clears the responsible', async () => {
    const { service, model } = make();
    model.findFirst.mockResolvedValue({ id: 'c1', completedAt: null });
    await service.updateControl(ORG, 'c1', { responsibleId: 'u1' });
    await service.updateControl(ORG, 'c1', { responsibleId: null });
    expect(model.update.mock.calls.map((c: any) => c[0].data)).toEqual([{ responsibleId: 'u1' }, { responsibleId: null }]);
  });
});
