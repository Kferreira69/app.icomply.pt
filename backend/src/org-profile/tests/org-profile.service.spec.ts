import { BadRequestException } from '@nestjs/common';
import { OrgProfileService } from '../org-profile.service';

const setup = () => {
  const prisma = {
    organization: { update: jest.fn(async ({ data }: any) => data) },
    orgAddress: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn(async ({ data }: any) => data),
      update: jest.fn(async ({ data }: any) => data),
    },
    orgContact: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn(async ({ data }: any) => data),
      update: jest.fn(async ({ data }: any) => data),
    },
  };
  return { prisma, service: new OrgProfileService(prisma as any) };
};
const written = (prisma: any) => prisma.organization.update.mock.calls[0][0].data;

describe('OrgProfileService.updateProfile', () => {
  it('reads what the screen sends: numbers arrive as text, empty fields as ""', async () => {
    const { prisma, service } = setup();
    await service.updateProfile('org1', {
      legalName: ' Acme, Lda ', employeeCount: '50', annualRevenue: '1250000.5', website: 'www.acme.pt',
      billingEmail: 'Fatura@Acme.pt', phone: '', groupName: '', country: 'PT',
    });
    expect(written(prisma)).toEqual({
      legalName: 'Acme, Lda', employeeCount: 50, annualRevenue: 1250000.5, website: 'https://www.acme.pt',
      billingEmail: 'fatura@acme.pt', phone: null, groupName: null, country: 'PT',
    });
  });

  it('lets a number be cleared', async () => {
    const { prisma, service } = setup();
    await service.updateProfile('org1', { employeeCount: '', annualRevenue: '' });
    expect(written(prisma)).toEqual({ employeeCount: null, annualRevenue: null });
  });

  it('does not touch the country when it is not sent (it used to go back to PT)', async () => {
    const { prisma, service } = setup();
    await service.updateProfile('org1', { phone: '+351 210000000' });
    expect(written(prisma)).toEqual({ phone: '+351 210000000' });
  });

  it('writes nothing the form does not own', async () => {
    const { prisma, service } = setup();
    await service.updateProfile('org1', { legalName: 'A', plan: 'ENTERPRISE', maxUsers: 9999, isActive: false, slug: 'x', parentId: 'y' });
    expect(written(prisma)).toEqual({ legalName: 'A' });
  });

  it.each([
    ['employees as a fraction', { employeeCount: '12.5' }],
    ['negative employees', { employeeCount: '-1' }],
    ['employees that are not a number', { employeeCount: 'muitos' }],
    ['revenue that is not a number', { annualRevenue: 'abc' }],
    ['an email that is not one', { billingEmail: 'a@b.pt, c@d.pt' }],
    ['a website with another scheme', { website: 'javascript:alert(1)' }],
    ['a name sent as an object', { legalName: { a: 1 } }],
  ])('refuses %s, with 400 and nothing written', async (_name, dto) => {
    const { prisma, service } = setup();
    await expect(service.updateProfile('org1', dto)).rejects.toThrow(BadRequestException);
    expect(prisma.organization.update).not.toHaveBeenCalled();
  });
});

describe('OrgProfileService addresses and contacts', () => {
  it('keeps one address per type and ignores the rest of the record sent back', async () => {
    const { prisma, service } = setup();
    prisma.orgAddress.findFirst.mockResolvedValue({ id: 'a1' });
    await service.upsertAddress('org1', { id: 'x', organizationId: 'org2', type: 'HQ', street: 'Rua A', city: 'Lisboa' });
    expect(prisma.orgAddress.update).toHaveBeenCalledWith({
      where: { id: 'a1' },
      data: { street: 'Rua A', city: 'Lisboa', postalCode: null, region: null, country: 'PT', isPrimary: false },
    });
  });

  it.each([[{ street: 'Rua' }], [{ type: 'CASA' }], [{ type: 'HQ', isPrimary: 'talvez' }]])('refuses the address %j', async (dto) => {
    const { prisma, service } = setup();
    await expect(service.upsertAddress('org1', dto)).rejects.toThrow(BadRequestException);
    expect(prisma.orgAddress.create).not.toHaveBeenCalled();
  });

  it('creates a contact with a valid email', async () => {
    const { prisma, service } = setup();
    await service.upsertContact('org1', { role: 'DPO', name: 'Rui', email: 'RUI@acme.pt', organizationId: 'org2' });
    expect(prisma.orgContact.create.mock.calls[0][0].data).toEqual({
      organizationId: 'org1', role: 'DPO', name: 'Rui', title: null, email: 'rui@acme.pt', phone: null, isPrimary: false,
    });
  });

  it.each([[{ role: 'DPO' }], [{ role: 'CEO', name: 'x' }], [{ role: 'DPO', name: 'x', email: 'nope' }]])('refuses the contact %j', async (dto) => {
    const { prisma, service } = setup();
    await expect(service.upsertContact('org1', dto)).rejects.toThrow(BadRequestException);
    expect(prisma.orgContact.create).not.toHaveBeenCalled();
  });
});
