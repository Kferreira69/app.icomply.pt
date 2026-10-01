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
  const prisma: any = { iso27701Control: model };
  return { service: new Iso27701Service(prisma), model };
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
    it('writes only the status, scoped by organisation', async () => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'x', completedAt: null });
      await service.bulkUpdateStatus(ORG, [{ controlCode: 'A.7.2.1', status: 'PLANNED', organizationId: 'org-extra' } as any]);
      const { where, data } = model.update.mock.calls[0][0];
      expect(where.organizationId_controlCode.organizationId).toBe(ORG);
      expect(Object.keys(data)).toEqual(['status', 'completedAt']);
    });

    it('validates everything before writing, and caps the batch', async () => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'x', completedAt: null });
      await expect(service.bulkUpdateStatus(ORG, [{ controlCode: 'A', status: 'PLANNED' }, { controlCode: 'B', status: 'NOPE' }])).rejects.toBeInstanceOf(BadRequestException);
      expect(model.update).not.toHaveBeenCalled();
      await expect(service.bulkUpdateStatus(ORG, [])).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.bulkUpdateStatus(ORG, Array.from({ length: 201 }, (_, i) => ({ controlCode: 'C' + i, status: 'PLANNED' })))).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
