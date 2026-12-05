import { BadRequestException, NotFoundException, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { EvidenceController } from '../evidence.controller';
import { EvidenceService } from '../evidence.service';

describe('EvidenceController: PATCH routes', () => {
  it('declares the bulk path before the one that takes an id', () => {
    const proto = EvidenceController.prototype as any;
    const paths = Object.getOwnPropertyNames(proto)
      .filter((name) => Reflect.getMetadata(METHOD_METADATA, proto[name]) === RequestMethod.PATCH)
      .map((name) => Reflect.getMetadata(PATH_METADATA, proto[name]));
    expect(paths.indexOf('bulk/status')).toBeGreaterThanOrEqual(0);
    expect(paths.indexOf('bulk/status')).toBeLessThan(paths.indexOf(':id/status'));
  });
});

describe('EvidenceService.bulkUpdateStatus', () => {
  function setup(found: number) {
    const evidence = {
      count: jest.fn().mockResolvedValue(found),
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn(),
    };
    const service = new EvidenceService({ evidence } as any, {} as any);
    return { evidence, service };
  }

  it('changes each record once, inside the organisation', async () => {
    const { evidence, service } = setup(2);
    await expect(service.bulkUpdateStatus(['a', 'b', 'a'], 'REJECTED' as any, 'org1')).resolves.toEqual({ updated: 2, status: 'REJECTED' });
    expect(evidence.updateMany.mock.calls[0][0].where).toEqual({ id: { in: ['a', 'b'] }, uploadedBy: { organizationId: 'org1' } });
  });

  it('changes nothing when one record is not of the organisation', async () => {
    const { evidence, service } = setup(1);
    await expect(service.bulkUpdateStatus(['a', 'b'], 'APPROVED' as any, 'org1')).rejects.toThrow(NotFoundException);
    expect(evidence.updateMany).not.toHaveBeenCalled();
  });

  it.each([
    ['no list', undefined, 'APPROVED'],
    ['an empty list', [], 'APPROVED'],
    ['a list with something that is not an id', [{ not: 'x' }], 'APPROVED'],
    ['a text instead of a list', 'a', 'APPROVED'],
    ['a status that does not exist', ['a'], 'NADA'],
    ['no status', ['a'], undefined],
  ])('refuses %s and reads nothing', async (_, ids, status) => {
    const { evidence, service } = setup(0);
    await expect(service.bulkUpdateStatus(ids as any, status as any, 'org1')).rejects.toThrow(BadRequestException);
    expect(evidence.count).not.toHaveBeenCalled();
    expect(evidence.updateMany).not.toHaveBeenCalled();
  });
});
