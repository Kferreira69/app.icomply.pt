import { NotFoundException } from '@nestjs/common';
import { OrganizationsService } from '../organizations.service';

function make() {
  const prisma: any = {
    organization: {
      findUnique: jest.fn().mockResolvedValue({ id: 'org-1' }),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'new', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'org-1', ...data })),
    },
  };
  return { service: new OrganizationsService(prisma), prisma };
}

describe('OrganizationsService', () => {
  describe('update', () => {
    it('only writes the editable profile fields (never slug, plan, limits, flags, id…)', async () => {
      const { service, prisma } = make();
      await service.update('org-1', {
        name: 'Nova', industry: 'TECH', slug: 'hijack', plan: 'ENTERPRISE', maxUsers: 9999,
        isActive: false, isDemoMode: true, aiProvider: 'X', parentId: 'org-2', id: 'org-2',
      } as any);
      const data = prisma.organization.update.mock.calls[0][0].data;
      expect(data).toEqual({ name: 'Nova', industry: 'TECH' });
      expect(prisma.organization.update.mock.calls[0][0].where).toEqual({ id: 'org-1' });
    });

    it('lets an admin touch only their own organisation', async () => {
      const { service, prisma } = make();
      const admin = { role: 'ADMIN', organizationId: 'org-1' };
      await expect(service.update('org-2', { name: 'x' }, admin)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.organization.update).not.toHaveBeenCalled();
      await expect(service.update('org-1', { name: 'x' }, admin)).resolves.toBeDefined();
    });

    it('lets a SUPER_ADMIN address another organisation by id', async () => {
      const { service, prisma } = make();
      await service.update('org-2', { name: 'x' }, { role: 'SUPER_ADMIN', organizationId: 'org-1' });
      expect(prisma.organization.update.mock.calls[0][0].where).toEqual({ id: 'org-2' });
    });
  });

  describe('findOne', () => {
    it('hides other organisations from a tenant admin', async () => {
      const { service, prisma } = make();
      await expect(service.findOne('org-2', { role: 'ADMIN', organizationId: 'org-1' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.organization.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('create', () => {
    it('derives the slug server-side and ignores plan/limits in the body', async () => {
      const { service, prisma } = make();
      prisma.organization.findUnique.mockResolvedValue(null);
      await service.create({ name: 'Empresa Ação', country: 'PT', slug: 'extra', plan: 'ENTERPRISE', maxUsers: 1e6 } as any);
      const data = prisma.organization.create.mock.calls[0][0].data;
      expect(data.slug).toBe('empresa-acao');
      expect(data).toMatchObject({ name: 'Empresa Ação', country: 'PT' });
      expect(data).not.toHaveProperty('plan');
      expect(data).not.toHaveProperty('maxUsers');
    });
  });
});
