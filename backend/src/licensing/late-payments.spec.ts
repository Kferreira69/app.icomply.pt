import { LicensingService } from './licensing.service';

function setup(licence: any = {}) {
  const prisma: any = {
    license: {
      findUnique: jest.fn(async () => ({ id: 'lic1', organizationId: 'org1', ...licence })),
      findMany: jest.fn(async () => [{ id: 'lic1', organizationId: 'org1' }]),
      update: jest.fn(),
      updateMany: jest.fn(async () => ({ count: 1 })),
    },
    organization: { findUnique: jest.fn(async () => ({ id: 'org1' })) },
    subscriptionEvent: { create: jest.fn() },
  };
  const access: any = { invalidate: jest.fn() };
  const service = new LicensingService(prisma, { get: () => undefined } as any, {} as any, access);
  return { service, prisma, access };
}

describe('late payments', () => {
  it('suspends from 30 days after the first failed renewal', async () => {
    const t = setup();
    await t.service.suspendOverdue(new Date('2026-12-31T00:00:00Z'));
    expect(t.prisma.license.findMany).toHaveBeenCalledWith({
      where: { status: 'PAST_DUE', pastDueSince: { lte: new Date('2026-12-01T00:00:00Z') } },
    });
    expect(t.prisma.license.updateMany.mock.calls[0][0].data.status).toBe('SUSPENDED');
    expect(t.access.invalidate).toHaveBeenCalledWith('org1');
  });

  it('a payment restores a licence late or suspended for lack of payment', async () => {
    const t = setup({ status: 'SUSPENDED', pastDueSince: new Date() });
    await t.service.restoreAfterPayment('lic1');
    expect(t.prisma.license.update).toHaveBeenCalledWith({
      where: { id: 'lic1' }, data: { status: 'ACTIVE', pastDueSince: null, suspendedAt: null },
    });
  });

  it.each([
    ['suspended by hand', { status: 'SUSPENDED', pastDueSince: null }],
    ['cancelled', { status: 'CANCELLED', pastDueSince: new Date() }],
  ])('a payment does not reopen a licence %s', async (_name, licence) => {
    const t = setup(licence);
    await t.service.restoreAfterPayment('lic1');
    expect(t.prisma.license.update).not.toHaveBeenCalled();
  });
});

describe('never two ways of charging', () => {
  it('refuses a transfer invoice for a customer who pays through Stripe', async () => {
    const t = setup();
    jest.spyOn(t.service as any, 'licenceForBilling').mockResolvedValue({ id: 'lic1', collectionMethod: 'STRIPE' });
    await expect(t.service.createInvoice('org1', {})).rejects.toMatchObject({ status: 400 });
  });

});
