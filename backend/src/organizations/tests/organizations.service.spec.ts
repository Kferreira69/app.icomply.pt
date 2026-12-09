import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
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

  describe('values written to the profile', () => {
    it('trims, limits and checks them: the website must be an http(s) address, the name cannot be blank', async () => {
      const { service, prisma } = make();
      await service.update('org-1', { name: '  Nova  ', website: 'www.nova.pt', country: '', address: ' Rua 1 ' } as any);
      expect(prisma.organization.update.mock.calls[0][0].data).toEqual({ name: 'Nova', website: 'https://www.nova.pt', country: 'PT', address: 'Rua 1' });
      for (const website of ['javascript:alert(1)', 'data:text/html,x', 'ftp://x.pt']) {
        await expect(service.update('org-1', { website } as any)).rejects.toBeInstanceOf(BadRequestException);
      }
      await expect(service.update('org-1', { name: '   ' } as any)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update('org-1', { name: 'x'.repeat(201) } as any)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.organization.update).toHaveBeenCalledTimes(1);
    });
  });

  describe('create (edge cases)', () => {
    it('refuses a name that gives an empty address, and turns a lost race into a conflict', async () => {
      const { service, prisma } = make();
      prisma.organization.findUnique.mockResolvedValue(null);
      await expect(service.create({ name: '!!!' } as any)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.organization.create).not.toHaveBeenCalled();
      prisma.organization.create.mockRejectedValue(Object.assign(new Error('dup'), { code: 'P2002' }));
      await expect(service.create({ name: 'Empresa' } as any)).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('findAll', () => {
    it('keeps page and limit inside sane bounds', async () => {
      const { service, prisma } = make();
      prisma.organization.findMany = jest.fn().mockResolvedValue([]);
      prisma.organization.count = jest.fn().mockResolvedValue(0);
      await service.findAll(-3, 999_999);
      expect(prisma.organization.findMany.mock.calls[0][0]).toMatchObject({ skip: 0, take: 200 });
      await service.findAll(2, 0);
      expect(prisma.organization.findMany.mock.calls[1][0]).toMatchObject({ skip: 20, take: 20 });
    });
  });
});
