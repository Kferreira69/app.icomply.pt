import { BadRequestException, NotFoundException } from '@nestjs/common';
import { RaciService } from './raci.service';

const setup = () => {
  const prisma = {
    user: { count: jest.fn().mockResolvedValue(1) },
    raciAssignment: {
      deleteMany: jest.fn().mockResolvedValue({}),
      createMany: jest.fn().mockResolvedValue({}),
      findMany: jest.fn().mockResolvedValue([]),
    },
  };
  return { prisma, service: new RaciService(prisma as any) };
};

describe('RaciService.bulkSet', () => {
  it('writes user, role and notes for the entity of the request', async () => {
    const { prisma, service } = setup();
    await service.bulkSet('org1', 'RISK', 'r1', [
      // an assignment as the API returns it
      {
        id: 'another-id', organizationId: 'org2', entityType: 'POLICY', entityId: 'p9',
        userId: 'u2', role: 'R', notes: 'nota', createdAt: '2020-01-01',
      } as any,
      { userId: 'u2', role: 'A' },
    ]);

    expect(prisma.user.count.mock.calls[0][0].where).toEqual({ id: { in: ['u2'] }, organizationId: 'org1' });
    expect(prisma.raciAssignment.createMany.mock.calls[0][0].data).toStrictEqual([
      { organizationId: 'org1', entityType: 'RISK', entityId: 'r1', userId: 'u2', role: 'R', notes: 'nota' },
      { organizationId: 'org1', entityType: 'RISK', entityId: 'r1', userId: 'u2', role: 'A', notes: null },
    ]);
  });

  it('clears the entity when the list is empty', async () => {
    const { prisma, service } = setup();
    await service.bulkSet('org1', 'RISK', 'r1', []);
    expect(prisma.raciAssignment.deleteMany).toHaveBeenCalledWith({
      where: { organizationId: 'org1', entityType: 'RISK', entityId: 'r1' },
    });
    expect(prisma.raciAssignment.createMany).not.toHaveBeenCalled();
  });

  it.each([
    ['a user the organisation does not have', [{ userId: 'u9', role: 'R' }], NotFoundException],
    ['a missing user', [{ role: 'R' }], NotFoundException],
    ['an unknown role', [{ userId: 'u2', role: 'Z' }], BadRequestException],
    ['something that is not a list', undefined, BadRequestException],
  ])('keeps the current assignments when it receives %s', async (_name, assignments, error) => {
    const { prisma, service } = setup();
    prisma.user.count.mockResolvedValue(0);
    await expect(service.bulkSet('org1', 'RISK', 'r1', assignments as any)).rejects.toThrow(error);
    expect(prisma.raciAssignment.deleteMany).not.toHaveBeenCalled();
  });
});
