import { BadRequestException, NotFoundException } from '@nestjs/common';
import { SoaService } from '../soa.service';

const ORG = 'org-1';

function make() {
  const model: any = {
    count: jest.fn().mockResolvedValue(93),
    findMany: jest.fn().mockResolvedValue([]),
    findFirst: jest.fn().mockResolvedValue(null),
    createMany: jest.fn().mockResolvedValue({ count: 0 }),
    update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'c', ...data })),
  };
  const prisma: any = { soaControl: model };
  return { service: new SoaService(prisma), model };
}

describe('SoaService — input handling', () => {
  describe('update', () => {
    it('is scoped to the organisation; a foreign control is a 404', async () => {
      const { service, model } = make();
      await expect(service.update('A.5.1', ORG, { status: 'IMPLEMENTED' })).rejects.toBeInstanceOf(NotFoundException);
      expect(model.findFirst.mock.calls[0][0].where).toEqual({ controlCode: 'A.5.1', organizationId: ORG });
      expect(model.update).not.toHaveBeenCalled();
    });

    it('ignores non-editable fields (organizationId, controlCode, theme, title, id…)', async () => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'ctl-1' });
      await service.update('A.5.1', ORG, {
        status: 'PLANNED', applicable: false, justification: 'j', implementationNotes: 'n', owner: 'Ana', targetDate: '2026-12-31T00:00:00.000Z',
        organizationId: 'org-extra', controlCode: 'A.9.9', theme: 'X', title: 'h', description: 'h', id: 'other', createdAt: '2000-01-01',
      });
      const { where, data } = model.update.mock.calls[0][0];
      expect(where).toEqual({ id: 'ctl-1' });
      expect(Object.keys(data).sort()).toEqual(['applicable', 'implementationNotes', 'justification', 'owner', 'status', 'targetDate']);
      expect(data.targetDate).toEqual(new Date('2026-12-31T00:00:00.000Z'));
    });

    it('accepts what the page sends: the whole form, with an empty string for cleared text', async () => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'ctl-1' });
      await service.update('A.5.1', ORG, { status: 'NOT_STARTED', applicable: true, justification: '', implementationNotes: '', owner: '' });
      const { data } = model.update.mock.calls[0][0];
      expect(data).toMatchObject({ status: 'NOT_STARTED', applicable: true, justification: null, implementationNotes: null, owner: null });
    });

    it('rejects an invalid status, boolean or date with 400', async () => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'ctl-1' });
      await expect(service.update('A.5.1', ORG, { status: 'HACKED' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update('A.5.1', ORG, { applicable: 'maybe' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update('A.5.1', ORG, { targetDate: 'nope' })).rejects.toBeInstanceOf(BadRequestException);
      expect(model.update).not.toHaveBeenCalled();
    });
  });

  describe('bulkUpdate', () => {
    it('applies only whitelisted fields, scoped by organisation', async () => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'ctl-1' });
      await service.bulkUpdate(ORG, [{ controlCode: 'A.5.1', status: 'IMPLEMENTED', organizationId: 'org-extra', theme: 'X' } as any]);
      expect(model.findFirst.mock.calls[0][0].where).toEqual({ controlCode: 'A.5.1', organizationId: ORG });
      expect(Object.keys(model.update.mock.calls[0][0].data)).toEqual(['status']);
    });

    it('validates everything before writing, and caps the batch', async () => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'ctl-1' });
      await expect(service.bulkUpdate(ORG, [{ controlCode: 'A.5.1', status: 'IMPLEMENTED' as any }, { controlCode: 'A.5.2', status: 'NOPE' as any }])).rejects.toBeInstanceOf(BadRequestException);
      expect(model.update).not.toHaveBeenCalled();
      await expect(service.bulkUpdate(ORG, [])).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.bulkUpdate(ORG, [{ status: 'IMPLEMENTED' } as any])).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.bulkUpdate(ORG, Array.from({ length: 201 }, (_, i) => ({ controlCode: 'C' + i })))).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});

describe('SoaService — first use of the register', () => {
  /** `total` rows in the register, of which `known` have catalogue codes. */
  const run = async (total: number, known = total) => {
    const { service, model } = make();
    model.count.mockImplementation(async ({ where }: any) => (where.controlCode ? known : total));
    await service.findAll(ORG);
    return model.createMany;
  };

  it('creates the 93 controls when there are none', async () => {
    const createMany = await run(0);
    expect(createMany.mock.calls[0][0].data).toHaveLength(93);
  });

  it('completes a register that only has some catalogue controls, without touching those', async () => {
    const createMany = await run(10);
    expect(createMany.mock.calls[0][0]).toMatchObject({ skipDuplicates: true });
    expect(createMany.mock.calls[0][0].data).toHaveLength(93);
  });

  it('leaves alone a complete register and one with codes from elsewhere', async () => {
    expect(await run(93)).not.toHaveBeenCalled();
    expect(await run(12, 3)).not.toHaveBeenCalled();
  });
});
