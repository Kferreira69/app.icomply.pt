import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PermissionsService } from './permissions.service';

function setup() {
  const prisma: any = {
    user: {
      findUnique: jest.fn(async ({ where }: any) => {
        if (where.id === 'admin') return { role: 'ADMIN', organizationId: 'o1' };
        if (where.id === 'colleague') return { role: 'VIEWER', organizationId: 'o1', permissions: [], orgRoleId: null, orgRole: null };
        if (where.id === 'stranger') return { role: 'VIEWER', organizationId: 'o2' };
        return null;
      }),
    },
    userPermission: { upsert: jest.fn(async (args: any) => args) },
    $transaction: jest.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
  };
  return { prisma, service: new PermissionsService(prisma) };
}

describe('PermissionsService.setUserPermissions: the list sent by the screen', () => {
  it('saves a known module with a level from 0 to 2, in one transaction', async () => {
    const { prisma, service } = setup();
    await service.setUserPermissions('admin', 'colleague', [{ module: 'risks', level: 2 }, { module: 'audits', level: 0 }]);
    expect(prisma.userPermission.upsert).toHaveBeenCalledTimes(2);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('keeps the last level of a module that comes twice', async () => {
    const { prisma, service } = setup();
    await service.setUserPermissions('admin', 'colleague', [{ module: 'risks', level: 2 }, { module: 'risks', level: 1 }]);
    expect(prisma.userPermission.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.userPermission.upsert.mock.calls[0][0].update).toEqual({ level: 1 });
  });

  it.each([
    ['no list', undefined],
    ['an object instead of a list', { module: 'risks', level: 2 }],
    ['an empty list', []],
    ['a module that does not exist', [{ module: 'nada', level: 1 }]],
    ['a module that is a prototype key', [{ module: 'constructor', level: 1 }]],
    ['a level above 2', [{ module: 'risks', level: 99 }]],
    ['a negative level', [{ module: 'risks', level: -1 }]],
    ['a level sent as text', [{ module: 'risks', level: '2' }]],
    ['an item that is not an object', [null]],
  ])('refuses %s, and writes nothing', async (_name, body) => {
    const { prisma, service } = setup();
    await expect(service.setUserPermissions('admin', 'colleague', body as any)).rejects.toThrow(BadRequestException);
    expect(prisma.userPermission.upsert).not.toHaveBeenCalled();
  });

  it('still refuses another organisation and the own account', async () => {
    const { service } = setup();
    await expect(service.setUserPermissions('admin', 'stranger', [{ module: 'risks', level: 1 }])).rejects.toThrow(ForbiddenException);
    await expect(service.setUserPermissions('admin', 'admin', [{ module: 'risks', level: 1 }])).rejects.toThrow(ForbiddenException);
  });
});
