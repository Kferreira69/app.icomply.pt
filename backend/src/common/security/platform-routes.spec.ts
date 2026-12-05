import { ForbiddenException } from '@nestjs/common';
import { FeatureFlagsController } from '../../feature-flags/feature-flags.controller';
import { OrganizationsController } from '../../organizations/organizations.controller';

const prismaFor = (organization: string) => ({
  user: { findUnique: jest.fn().mockResolvedValue({ id: 'u1', role: 'SUPER_ADMIN', organizationId: 'o1', organization: { name: organization } }) },
});

describe('what every customer shares', () => {
  const service = { listAll: jest.fn(), updateFlag: jest.fn(), bulkUpdate: jest.fn(), create: jest.fn(), findAll: jest.fn() };

  beforeEach(() => jest.clearAllMocks());

  it('is refused outside the platform organisation', async () => {
    const prisma = prismaFor('Cliente Lda') as any;
    const flags = new FeatureFlagsController(service as any, prisma);
    const orgs = new OrganizationsController(service as any, prisma);

    await expect(flags.listAll('u1')).rejects.toThrow(ForbiddenException);
    await expect(flags.update('u1', 'dora', {})).rejects.toThrow(ForbiddenException);
    await expect(flags.bulkUpdate('u1', { updates: [] })).rejects.toThrow(ForbiddenException);
    await expect(orgs.create('u1', {} as any)).rejects.toThrow(ForbiddenException);
    await expect(orgs.findAll('u1', 1, 20)).rejects.toThrow(ForbiddenException);
    for (const fn of Object.values(service)) expect(fn).not.toHaveBeenCalled();
  });

  it('is available to the platform team', async () => {
    const prisma = prismaFor('Contemporary Constellation') as any;
    await new FeatureFlagsController(service as any, prisma).listAll('u1');
    await new OrganizationsController(service as any, prisma).findAll('u1', 1, 20);
    expect(service.listAll).toHaveBeenCalled();
    expect(service.findAll).toHaveBeenCalledWith(1, 20);
  });
});
