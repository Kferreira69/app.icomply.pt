import { BadRequestException, NotFoundException } from '@nestjs/common';
import { DoraRegisterService } from '../dora-register.service';

const ORG = 'org-1';

function make() {
  const model: any = {
    findMany: jest.fn().mockResolvedValue([]),
    findFirst: jest.fn().mockResolvedValue(null),
    create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'e1', ...data })),
    update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'e1', ...data })),
    delete: jest.fn().mockResolvedValue({}),
    deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
  };
  const prisma: any = { doraRegisterEntry: model };
  return { service: new DoraRegisterService(prisma), model };
}

const valid = (over: any = {}) => ({ providerName: 'Acme Cloud', serviceType: 'CLOUD', ...over });

describe('DoraRegisterService — input handling', () => {
  describe('create', () => {
    it('forces the caller organisation and ignores id / organizationId / timestamps in the body', async () => {
      const { service, model } = make();
      await service.create(ORG, valid({ organizationId: 'org-extra', id: 'z', createdAt: '2000-01-01', updatedAt: '2000-01-01', unknown: 1 }));
      const { data } = model.create.mock.calls[0][0];
      expect(data.organizationId).toBe(ORG);
      for (const k of ['id', 'createdAt', 'updatedAt', 'unknown']) expect(data).not.toHaveProperty(k);
    });

    it('accepts the whole form the page sends', async () => {
      const { service, model } = make();
      await service.create(ORG, {
        providerName: 'Microsoft', providerLei: '', providerCountry: 'ie', serviceType: 'SAAS', serviceDescription: '', contractRef: 'CTR-1',
        contractStart: '2026-01-01', contractEnd: '', isCritical: true, substitutability: 'MODERATE', concentrationRisk: false,
        dataTypes: [], dataLocations: ['IE'], exitStrategy: '', notes: '',
      });
      const { data } = model.create.mock.calls[0][0];
      expect(data).toMatchObject({
        providerName: 'Microsoft', providerLei: null, providerCountry: 'IE', serviceType: 'SAAS', isCritical: true,
        contractEnd: null, substitutability: 'MODERATE', concentrationRisk: false, dataTypes: [], dataLocations: ['IE'],
      });
      expect(data.contractStart).toEqual(new Date('2026-01-01'));
    });

    it('rejects missing name/serviceType, invalid enums, dates, booleans and lists with 400', async () => {
      const { service, model } = make();
      await expect(service.create(ORG, { serviceType: 'CLOUD' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, { providerName: 'x' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, valid({ serviceType: 'HACKED' }))).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, valid({ substitutability: 'HACKED' }))).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, valid({ status: 'HACKED' }))).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, valid({ contractEnd: 'nope' }))).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, valid({ isCritical: 'maybe' }))).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, valid({ dataTypes: 'pii' }))).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, valid({ subContractors: 'x' }))).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, valid({ subContractors: Array.from({ length: 51 }, () => ({})) }))).rejects.toBeInstanceOf(BadRequestException);
      expect(model.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('is scoped to the organisation; a foreign entry is a 404', async () => {
      const { service, model } = make();
      await expect(service.update('e1', ORG, { notes: 'x' })).rejects.toBeInstanceOf(NotFoundException);
      expect(model.findFirst.mock.calls[0][0].where).toEqual({ id: 'e1', organizationId: ORG });
      expect(model.update).not.toHaveBeenCalled();
    });

    it('does not let the body move the entry to another organisation or change protected columns', async () => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'e1' });
      // The page PUTs back the entire row it received.
      await service.update('e1', ORG, {
        id: 'other', organizationId: 'org-extra', createdAt: '2000-01-01', updatedAt: '2000-01-01',
        providerName: 'New name', lastAssessedAt: null, subContractors: null, status: 'ACTIVE',
      });
      const { where, data } = model.update.mock.calls[0][0];
      expect(where).toEqual({ id: 'e1' });
      expect(Object.keys(data).sort()).toEqual(['lastAssessedAt', 'providerName', 'status', 'subContractors']);
    });

    it('rejects invalid values with 400 and leaves untouched fields alone', async () => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'e1' });
      await expect(service.update('e1', ORG, { serviceType: 'HACKED' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update('e1', ORG, { providerName: '' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update('e1', ORG, { concentrationRisk: 1 })).rejects.toBeInstanceOf(BadRequestException);
      expect(model.update).not.toHaveBeenCalled();
      await service.update('e1', ORG, { notes: 'only this' });
      expect(Object.keys(model.update.mock.calls[0][0].data)).toEqual(['notes']);
    });
  });

  describe('remove / list', () => {
    it('remove is org-scoped (one write that also checks the organisation)', async () => {
      const { service, model } = make();
      await expect(service.remove('e1', ORG)).rejects.toBeInstanceOf(NotFoundException);
      expect(model.deleteMany.mock.calls[0][0].where).toEqual({ id: 'e1', organizationId: ORG });
      model.deleteMany.mockResolvedValue({ count: 1 });
      await expect(service.remove('e1', ORG)).resolves.toEqual({ deleted: true });
    });

    it('list: only plain, known values become a filter (an object is a 400, not an operator)', async () => {
      const { service, model } = make();
      await expect(service.list(ORG, { status: { contains: 'x' } })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.list(ORG, { status: 'WHATEVER' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.list(ORG, { isCritical: 'maybe' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.list(ORG, { isCritical: ['true', 'false'] })).rejects.toBeInstanceOf(BadRequestException);
      expect(model.findMany).not.toHaveBeenCalled();
      await service.list(ORG, { status: 'ACTIVE', isCritical: 'true' });
      expect(model.findMany.mock.calls[0][0].where).toEqual({ organizationId: ORG, status: 'ACTIVE', isCritical: true });
      await service.list(ORG, { isCritical: 'false' });
      expect(model.findMany.mock.calls[1][0].where).toEqual({ organizationId: ORG, isCritical: false });
    });
  });

  describe('contract period', () => {
    it('refuses a contract that ends before it starts (create and update, comparing with the stored date)', async () => {
      const { service, model } = make();
      await expect(service.create(ORG, valid({ contractStart: '2026-05-01', contractEnd: '2026-04-30' }))).rejects.toBeInstanceOf(BadRequestException);
      expect(model.create).not.toHaveBeenCalled();
      await service.create(ORG, valid({ contractStart: '2026-05-01', contractEnd: '2026-05-01' }));
      expect(model.create).toHaveBeenCalledTimes(1);

      model.findFirst.mockResolvedValue({ id: 'e1', contractStart: new Date('2026-05-01'), contractEnd: new Date('2026-12-31') });
      await expect(service.update('e1', ORG, { contractEnd: '2026-01-01' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update('e1', ORG, { contractStart: '2027-01-01' })).rejects.toBeInstanceOf(BadRequestException);
      expect(model.update).not.toHaveBeenCalled();
      await service.update('e1', ORG, { notes: 'x' }); // an older entry with bad dates can still be edited
      expect(model.update).toHaveBeenCalledTimes(1);
    });
  });

  describe('dashboard / export', () => {
    it('a terminated contract is not "about to expire"', async () => {
      const { service, model } = make();
      const soon = new Date(Date.now() + 10 * 86400000);
      model.findMany.mockResolvedValue([
        { status: 'ACTIVE', contractEnd: soon, providerCountry: 'PT' },
        { status: 'TERMINATED', contractEnd: soon, providerCountry: 'PT' },
      ]);
      expect((await service.getDashboard(ORG)).expiring).toBe(1);
    });

    it('the CSV does not let text typed by a person run as a formula in Excel', async () => {
      const { service, model } = make();
      model.findMany.mockResolvedValue([{
        providerName: '=cmd|x', providerLei: '', providerCountry: 'PT', serviceType: 'CLOUD', serviceDescription: '+SUM(A1)',
        contractRef: '-1', exitStrategy: '@x', status: 'ACTIVE', dataTypes: [], dataLocations: [], subContractors: null,
      }]);
      const csv = await service.exportCsv(ORG);
      expect(csv).toContain(`"'=cmd|x"`);
      expect(csv).toContain(`"'+SUM(A1)"`);
      expect(csv).toContain(`"'-1"`);
      expect(csv).toContain(`"'@x"`);
    });
  });
});
