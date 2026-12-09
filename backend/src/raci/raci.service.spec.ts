import { BadRequestException, NotFoundException } from '@nestjs/common';
import { RaciService } from './raci.service';

const setup = () => {
  const prisma = {
    user: { count: jest.fn().mockResolvedValue(1) },
    risk: { findMany: jest.fn().mockResolvedValue([{ id: 'r1', title: 'Risco' }]) },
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

describe('names of the records in the matrix', () => {
  const user = { id: 'u1', firstName: 'A', lastName: 'B' };

  it('names each row from the records of the organisation, and leaves the others unnamed', async () => {
    const prisma: any = {
      raciAssignment: {
        findMany: jest.fn().mockResolvedValue([
          { entityType: 'RISK', entityId: 'r1', role: 'A', user },
          { entityType: 'RISK', entityId: 'r2', role: 'R', user },
        ]),
      },
      risk: { findMany: jest.fn().mockResolvedValue([{ id: 'r1', title: 'Fuga de dados' }]) },
    };

    const { matrix } = await new RaciService(prisma).getMatrix('org1', 'RISK');

    expect(prisma.risk.findMany.mock.calls[0][0].where).toEqual({ id: { in: ['r1', 'r2'] }, organizationId: 'org1' });
    expect(matrix.map(row => [row.entityId, row.entityName])).toEqual([['r1', 'Fuga de dados'], ['r2', undefined]]);
  });

  it('does the same in the assignments of one person, across kinds of record', async () => {
    const prisma: any = {
      raciAssignment: {
        findMany: jest.fn().mockResolvedValue([
          { entityType: 'PROJECT', entityId: 'p1', role: 'A' },
          { entityType: 'CAPA', entityId: 'c1', role: 'R' },
        ]),
      },
      project: { findMany: jest.fn().mockResolvedValue([{ id: 'p1', name: 'ISO 27001' }]) },
      capa: { findMany: jest.fn().mockResolvedValue([{ id: 'c1', title: 'Corrigir acessos' }]) },
    };

    const mine = await new RaciService(prisma).getForUser('u1', 'org1');

    expect(prisma.capa.findMany.mock.calls[0][0].where).toEqual({ id: { in: ['c1'] }, createdBy: { organizationId: 'org1' } });
    expect(mine.map(a => a.entityName)).toEqual(['ISO 27001', 'Corrigir acessos']);
  });
});

describe('a record of another organisation', () => {
  it('cannot be given roles', async () => {
    const { prisma, service } = setup();
    prisma.risk.findMany.mockResolvedValue([]);
    await expect(service.bulkSet('org1', 'RISK', 'r9', [{ userId: 'u2', role: 'R' }])).rejects.toThrow('Registo não encontrado');
    expect(prisma.raciAssignment.deleteMany).not.toHaveBeenCalled();
  });
});

describe('RACI summary', () => {
  it('counts the records of every kind and those with nobody accountable', async () => {
    const prisma: any = {
      raciAssignment: {
        count: jest.fn().mockResolvedValue(3),
        groupBy: jest.fn().mockResolvedValue([]),
        findMany: jest.fn().mockImplementation(async ({ distinct }: any) => (distinct ? [{ userId: 'u1' }] : [
          { entityType: 'RISK', entityId: 'x', role: 'A' },
          { entityType: 'RISK', entityId: 'x', role: 'R' },
          { entityType: 'POLICY', entityId: 'x', role: 'R' },
        ])),
      },
    };
    await expect(new RaciService(prisma).getSummary('org1')).resolves.toMatchObject({ entitiesCovered: 2, entitiesWithoutAccountable: 1 });
  });
});

describe('RaciService: values that are not in the enums', () => {
  const setupAssign = () => {
    const prisma = {
      user: { findFirst: jest.fn().mockResolvedValue({ id: 'u2' }), count: jest.fn().mockResolvedValue(1) },
      risk: { findMany: jest.fn().mockResolvedValue([{ id: 'r1', title: 'Risco' }]) },
      raciAssignment: {
        upsert: jest.fn().mockResolvedValue({}),
        findMany: jest.fn().mockResolvedValue([]),
        deleteMany: jest.fn(),
        groupBy: jest.fn(),
      },
    };
    return { prisma, service: new RaciService(prisma as any) };
  };

  it('refuses a role that does not exist with 400, not with a database error', async () => {
    const { prisma, service } = setupAssign();
    await expect(service.assign('org1', 'RISK', 'r1', 'u2', 'X' as any)).rejects.toThrow(BadRequestException);
    expect(prisma.raciAssignment.upsert).not.toHaveBeenCalled();
  });

  it('refuses notes that are not text', async () => {
    const { prisma, service } = setupAssign();
    await expect(service.assign('org1', 'RISK', 'r1', 'u2', 'R', { a: 1 } as any)).rejects.toThrow(BadRequestException);
    expect(prisma.raciAssignment.upsert).not.toHaveBeenCalled();
  });

  it('refuses a type of record that does not exist in every route that reads or replaces by type', async () => {
    const { prisma, service } = setupAssign();
    await expect(service.getForEntity('NADA' as any, 'r1', 'org1')).rejects.toThrow(BadRequestException);
    await expect(service.getForUser('u2', 'org1', 'NADA' as any)).rejects.toThrow(BadRequestException);
    await expect(service.getMatrix('org1', 'NADA' as any)).rejects.toThrow(BadRequestException);
    await expect(service.bulkSet('org1', 'NADA' as any, 'r1', [])).rejects.toThrow(BadRequestException);
    expect(prisma.raciAssignment.findMany).not.toHaveBeenCalled();
    expect(prisma.raciAssignment.deleteMany).not.toHaveBeenCalled();
  });
});
