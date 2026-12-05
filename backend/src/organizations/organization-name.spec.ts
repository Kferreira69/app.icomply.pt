import { OrganizationsService } from './organizations.service';

const setup = (name: string) => {
  const update = jest.fn().mockResolvedValue({});
  const prisma = { organization: { findUnique: jest.fn().mockResolvedValue({ id: 'o1', name }), update } };
  return { service: new OrganizationsService(prisma as any), update };
};

describe('The name of the platform organisation', () => {
  it('cannot be taken by another organisation', async () => {
    const { service, update } = setup('Cliente');

    await expect(service.update('o1', { name: 'Cliente — Contemporary CONSTELLATION' } as any)).rejects.toThrow('reservado');
    expect(update).not.toHaveBeenCalled();
  });

  it('stays editable by the platform organisation itself', async () => {
    const { service, update } = setup('Contemporary Constellation');

    await service.update('o1', { name: 'Contemporary Constellation, Lda' } as any);

    expect(update).toHaveBeenCalled();
  });

  it('does not get in the way of other changes', async () => {
    const { service, update } = setup('Cliente');

    await service.update('o1', { website: 'https://example.test' } as any);

    expect(update).toHaveBeenCalledWith({ where: { id: 'o1' }, data: { website: 'https://example.test' } });
  });
});
