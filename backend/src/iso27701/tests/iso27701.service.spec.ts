import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Iso27701Service } from '../iso27701.service';

const ORG = 'org-1';

function make() {
  const model: any = {
    count: jest.fn().mockResolvedValue(1),
    findMany: jest.fn().mockResolvedValue([]),
    findFirst: jest.fn().mockResolvedValue(null),
    createMany: jest.fn().mockResolvedValue({ count: 0 }),
    update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'c', ...data })),
  };
  const prisma: any = { iso27701Control: model, $transaction: jest.fn(async (ops: Promise<any>[]) => Promise.all(ops)) };
  return { service: new Iso27701Service(prisma), model, prisma };
}

describe('Iso27701Service — input handling', () => {
  it('seeds with createMany/skipDuplicates, always for the caller organisation', async () => {
    const { service, model } = make();
    model.count.mockResolvedValue(0);
    await service.getDashboard(ORG);
    const call = model.createMany.mock.calls[0][0];
    expect(call.skipDuplicates).toBe(true);
    expect(call.data.every((d: any) => d.organizationId === ORG && d.status === 'NOT_STARTED')).toBe(true);
  });

  describe('updateControl', () => {
    it('is scoped to the organisation; a foreign/unknown control is a 404', async () => {
      const { service, model } = make();
      await expect(service.updateControl(ORG, 'A.7.2.1', { status: 'IMPLEMENTED' })).rejects.toBeInstanceOf(NotFoundException);
      expect(model.findFirst.mock.calls[0][0].where).toEqual({ organizationId: ORG, controlCode: 'A.7.2.1' });
      expect(model.update).not.toHaveBeenCalled();
    });

    it('ignores non-editable fields and stores only the whitelisted ones', async () => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'x', completedAt: null });
      await service.updateControl(ORG, 'A.7.2.1', {
        status: 'IMPLEMENTED', applicable: true, justification: 'j', implementationNotes: 'n', owner: 'Ana',
        targetDate: '2026-12-31', organizationId: 'org-extra', controlCode: 'X', clause: 'X', title: 'h', applicableTo: 'X', id: 'z', completedAt: '2000-01-01',
      });
      const { where, data } = model.update.mock.calls[0][0];
      expect(where).toEqual({ organizationId_controlCode: { organizationId: ORG, controlCode: 'A.7.2.1' } });
      expect(Object.keys(data).sort()).toEqual(['applicable', 'completedAt', 'implementationNotes', 'justification', 'owner', 'status', 'targetDate']);
      expect(data.completedAt.getFullYear()).not.toBe(2000);
    });

    it('rejects an invalid status, boolean or date with 400', async () => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'x', completedAt: null });
      await expect(service.updateControl(ORG, 'A.7.2.1', { status: 'HACKED' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateControl(ORG, 'A.7.2.1', { applicable: 'maybe' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateControl(ORG, 'A.7.2.1', { targetDate: 'nope' })).rejects.toBeInstanceOf(BadRequestException);
      expect(model.update).not.toHaveBeenCalled();
    });
  });

  describe('bulkUpdateStatus', () => {
    const exist = (model: any, ...codes: string[]) => model.findMany.mockResolvedValue(codes.map(c => ({ id: 'id-' + c, controlCode: c, completedAt: null })));

    it('writes only the status (and its completion date), scoped by organisation', async () => {
      const { service, model } = make();
      exist(model, 'A.7.2.1');
      await service.bulkUpdateStatus(ORG, [{ controlCode: 'A.7.2.1', status: 'PLANNED', organizationId: 'org-extra' } as any]);
      expect(model.findMany.mock.calls[0][0].where).toEqual({ organizationId: ORG, controlCode: { in: ['A.7.2.1'] } });
      const { where, data } = model.update.mock.calls[0][0];
      expect(where).toEqual({ id: 'id-A.7.2.1' });
      expect(Object.keys(data).sort()).toEqual(['completedAt', 'status']);
    });

    it('validates everything before writing, and caps the batch', async () => {
      const { service, model } = make();
      exist(model, 'A', 'B');
      await expect(service.bulkUpdateStatus(ORG, [{ controlCode: 'A', status: 'PLANNED' }, { controlCode: 'B', status: 'NOPE' }])).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.bulkUpdateStatus(ORG, [{ controlCode: 'A' } as any])).rejects.toBeInstanceOf(BadRequestException); // no status
      expect(model.update).not.toHaveBeenCalled();
      await expect(service.bulkUpdateStatus(ORG, [])).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.bulkUpdateStatus(ORG, Array.from({ length: 201 }, (_, i) => ({ controlCode: 'C' + i, status: 'PLANNED' })))).rejects.toBeInstanceOf(BadRequestException);
    });

    it('is all or nothing: one unknown code and none of the others is written', async () => {
      const { service, model, prisma } = make();
      exist(model, 'A.7.2.1');
      await expect(service.bulkUpdateStatus(ORG, [
        { controlCode: 'A.7.2.1', status: 'IMPLEMENTED' }, { controlCode: 'Z.9.9', status: 'IMPLEMENTED' },
      ])).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(model.update).not.toHaveBeenCalled();
    });
  });

  describe('score', () => {
    const dashboard = async (rows: any[]) => {
      const { service, model } = make();
      model.findMany.mockResolvedValue(rows.map(r => ({ applicableTo: 'BOTH', applicable: true, ...r })));
      return service.getDashboard(ORG);
    };

    it('counts verified controls as implemented (as the screen does) and leaves not-applicable ones out', async () => {
      const d = await dashboard([
        { status: 'IMPLEMENTED' }, { status: 'VERIFIED' }, { status: 'IN_PROGRESS' }, { status: 'NOT_STARTED' },
        { status: 'NOT_APPLICABLE' }, { status: 'NOT_STARTED', applicable: false },
      ]);
      expect(d.score).toBe(50); // 2 done of the 4 that apply
      expect(d.total).toBe(6);
    });

    it('is 0 (not NaN) when nothing applies', async () => {
      expect((await dashboard([{ status: 'NOT_APPLICABLE' }])).score).toBe(0);
      expect((await dashboard([])).score).toBe(0);
    });

    it('a status of "not applicable" also marks the control as not applicable', async () => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'x', completedAt: null });
      await service.updateControl(ORG, 'A.7.2.1', { status: 'NOT_APPLICABLE' });
      expect(model.update.mock.calls[0][0].data).toMatchObject({ status: 'NOT_APPLICABLE', applicable: false, completedAt: null });
    });
  });
});
