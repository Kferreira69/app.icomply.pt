import { BadRequestException, NotFoundException } from '@nestjs/common';
import { BusinessContinuityService } from '../business-continuity.service';

const ORG = 'org-1';
const echo = async ({ data }: any) => ({ id: 'x', ...data });

function make() {
  const prisma: any = {
    bcpPlan: {
      create: jest.fn().mockImplementation(echo),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockImplementation(echo),
    },
    bcpAsset: {
      create: jest.fn().mockImplementation(echo),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockImplementation(echo),
      delete: jest.fn().mockResolvedValue({}),
    },
    bcpTest: {
      create: jest.fn().mockImplementation(echo),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockImplementation(echo),
      delete: jest.fn().mockResolvedValue({}),
    },
    $transaction: jest.fn().mockImplementation(async (ops: any[]) => Promise.all(ops)),
  };
  return { service: new BusinessContinuityService(prisma), prisma };
}

describe('BusinessContinuityService input handling', () => {
  describe('plans', () => {
    it('create forces organisation and owner; ignores protected fields', async () => {
      const { service, prisma } = make();
      await service.createPlan(
        ORG,
        { name: ' Plan ', rtoTarget: '4', rpoTarget: 1, status: 'DRAFT', organizationId: 'org-extra', ownerId: 'u-extra', approvedBy: 'u9', approvedAt: '2020-01-01', lastTestedAt: '2020-01-01', id: 'forced' },
        'u1',
      );
      const data = prisma.bcpPlan.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ name: 'Plan', rtoTarget: 4, rpoTarget: 1, status: 'DRAFT', organizationId: ORG, ownerId: 'u1' });
      for (const k of ['approvedBy', 'approvedAt', 'lastTestedAt', 'id']) expect(data).not.toHaveProperty(k);
    });

    it('create rejects missing name, invalid status, bad numbers and dates', async () => {
      const { service } = make();
      await expect(service.createPlan(ORG, {}, 'u1')).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createPlan(ORG, { name: 'P', status: 'WHATEVER' }, 'u1')).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createPlan(ORG, { name: 'P', rtoTarget: 'abc' }, 'u1')).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createPlan(ORG, { name: 'P', rtoTarget: -1 }, 'u1')).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createPlan(ORG, { name: 'P', nextTestAt: 'xx' }, 'u1')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('update is org scoped and cannot move the plan or change approval fields', async () => {
      const { service, prisma } = make();
      await expect(service.updatePlan('p1', ORG, { name: 'x' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.bcpPlan.findFirst.mock.calls[0][0].where).toEqual({ id: 'p1', organizationId: ORG });
      prisma.bcpPlan.findFirst.mockResolvedValue({ id: 'p1' });
      await service.updatePlan('p1', ORG, { status: 'ACTIVE', rtoTarget: '', organizationId: 'org-extra', ownerId: 'u-extra', approvedBy: 'u9', id: 'other' });
      const data = prisma.bcpPlan.update.mock.calls[0][0].data;
      expect(data).toEqual({ status: 'ACTIVE', rtoTarget: null });
    });
  });

  describe('assets (children of a plan)', () => {
    const asset = { assetName: 'DB', assetType: 'SYSTEM', criticality: 'HIGH' };

    it('addAsset requires the plan to be in the organisation', async () => {
      const { service, prisma } = make();
      await expect(service.addAsset('p-foreign', ORG, asset)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.bcpPlan.findFirst.mock.calls[0][0].where).toEqual({ id: 'p-foreign', organizationId: ORG });
      expect(prisma.bcpAsset.create).not.toHaveBeenCalled();
    });

    it('addAsset forces planId and ignores id / planId in the body; validates the shape', async () => {
      const { service, prisma } = make();
      prisma.bcpPlan.findFirst.mockResolvedValue({ id: 'p1' });
      await service.addAsset('p1', ORG, { ...asset, rtoRequired: '4', dependencies: ['a', ' b '], planId: 'p-extra', id: 'forced' });
      const data = prisma.bcpAsset.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ planId: 'p1', rtoRequired: 4, dependencies: ['a', 'b'] });
      expect(data).not.toHaveProperty('id');
      await expect(service.addAsset('p1', ORG, { ...asset, assetType: 'X' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.addAsset('p1', ORG, { ...asset, criticality: 'X' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.addAsset('p1', ORG, { ...asset, rpoRequired: 'x' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.addAsset('p1', ORG, { ...asset, dependencies: 'a' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.addAsset('p1', ORG, { assetType: 'SYSTEM', criticality: 'HIGH' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('update / remove scope the asset to the verified plan and cannot re-parent it', async () => {
      const { service, prisma } = make();
      prisma.bcpPlan.findFirst.mockResolvedValue({ id: 'p1' });
      // asset belongs to a different plan -> not found through this plan
      await expect(service.updateAsset('a1', 'p1', ORG, { assetName: 'x' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.bcpAsset.findFirst.mock.calls[0][0].where).toEqual({ id: 'a1', planId: 'p1' });
      await expect(service.removeAsset('a1', 'p1', ORG)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.bcpAsset.delete).not.toHaveBeenCalled();

      prisma.bcpAsset.findFirst.mockResolvedValue({ id: 'a1' });
      await service.updateAsset('a1', 'p1', ORG, { criticality: 'LOW', planId: 'p-extra', id: 'other' });
      expect(prisma.bcpAsset.update.mock.calls[0][0]).toEqual({ where: { id: 'a1' }, data: { criticality: 'LOW' } });
      await service.removeAsset('a1', 'p1', ORG);
      expect(prisma.bcpAsset.delete).toHaveBeenCalledWith({ where: { id: 'a1' } });
    });

    it('update / remove on a foreign plan are 404 before touching the asset', async () => {
      const { service, prisma } = make();
      await expect(service.updateAsset('a1', 'p-foreign', ORG, {})).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.removeAsset('a1', 'p-foreign', ORG)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.bcpAsset.findFirst).not.toHaveBeenCalled();
    });
  });

  describe('tests (children of a plan)', () => {
    const t = { testType: 'TABLETOP', result: 'PASSED', testedAt: '2030-01-02T00:00:00.000Z' };

    it('addTest requires the plan to be in the organisation', async () => {
      const { service, prisma } = make();
      await expect(service.addTest('p-foreign', ORG, t, 'u1')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.bcpTest.create).not.toHaveBeenCalled();
    });

    it('addTest forces organisation / plan / conductedBy and ignores them in the body', async () => {
      const { service, prisma } = make();
      prisma.bcpPlan.findFirst.mockResolvedValue({ id: 'p1' });
      await service.addTest('p1', ORG, { ...t, rtoActual: '270', organizationId: 'org-extra', planId: 'p-extra', conductedBy: 'u-extra', id: 'forced' }, 'u1');
      const data = prisma.bcpTest.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ planId: 'p1', organizationId: ORG, conductedBy: 'u1', rtoActual: 270, testType: 'TABLETOP', result: 'PASSED' });
      expect(data.testedAt).toBeInstanceOf(Date);
      expect(data).not.toHaveProperty('id');
      expect(prisma.bcpPlan.update.mock.calls[0][0].where).toEqual({ id: 'p1' });
    });

    it('addTest rejects invalid type / result / date / numbers', async () => {
      const { service, prisma } = make();
      prisma.bcpPlan.findFirst.mockResolvedValue({ id: 'p1' });
      await expect(service.addTest('p1', ORG, { ...t, testType: 'X' }, 'u1')).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.addTest('p1', ORG, { ...t, result: 'X' }, 'u1')).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.addTest('p1', ORG, { ...t, testedAt: 'bad' }, 'u1')).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.addTest('p1', ORG, { ...t, rpoActual: 'x' }, 'u1')).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.bcpTest.create).not.toHaveBeenCalled();
    });

    it('update / remove scope the test to plan + organisation and cannot re-parent it', async () => {
      const { service, prisma } = make();
      prisma.bcpPlan.findFirst.mockResolvedValue({ id: 'p1' });
      await expect(service.updateTest('t1', 'p1', ORG, { result: 'FAILED' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.bcpTest.findFirst.mock.calls[0][0].where).toEqual({ id: 't1', planId: 'p1', organizationId: ORG });
      await expect(service.removeTest('t1', 'p1', ORG)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.bcpTest.delete).not.toHaveBeenCalled();

      prisma.bcpTest.findFirst.mockResolvedValue({ id: 't1' });
      await service.updateTest('t1', 'p1', ORG, { result: 'FAILED', planId: 'p-extra', organizationId: 'org-extra', conductedBy: 'x' });
      expect(prisma.bcpTest.update.mock.calls[0][0]).toEqual({ where: { id: 't1' }, data: { result: 'FAILED' } });
      await expect(service.updateTest('t1', 'p1', ORG, { result: 'MEH' })).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
