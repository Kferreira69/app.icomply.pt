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
    it('remove is org-scoped', async () => {
      const { service, model } = make();
      await expect(service.remove('e1', ORG)).rejects.toBeInstanceOf(NotFoundException);
      expect(model.findFirst.mock.calls[0][0].where).toEqual({ id: 'e1', organizationId: ORG });
      expect(model.delete).not.toHaveBeenCalled();
    });

    it('list only turns plain strings into a status filter', async () => {
      const { service, model } = make();
      await service.list(ORG, { status: { contains: 'x' } });
      expect(model.findMany.mock.calls[0][0].where).toEqual({ organizationId: ORG });
      await service.list(ORG, { status: 'ACTIVE', isCritical: 'true' });
      expect(model.findMany.mock.calls[1][0].where).toEqual({ organizationId: ORG, status: 'ACTIVE', isCritical: true });
    });
  });
});
