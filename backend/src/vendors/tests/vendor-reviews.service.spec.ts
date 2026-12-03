import { VendorReviewsService } from '../vendor-reviews.service';

const NOW = new Date('2026-12-02T08:00:00Z');
const vendor = (id: string, organizationId: string) => ({
  id, organizationId, name: id, nextReviewAt: new Date('2026-12-01T00:00:00Z'), reviewRemindedAt: null,
  organization: { isActive: true, users: [{ id: `admin-${organizationId}`, email: null }] },
});

describe('VendorReviewsService', () => {
  it('reminds only organisations with the add-on and leaves the others to be reminded later', async () => {
    const prisma: any = {
      vendor: {
        findMany: jest.fn().mockResolvedValue([vendor('v1', 'paying'), vendor('v2', 'free'), vendor('v3', 'free')]),
        update: jest.fn().mockResolvedValue({}),
      },
      notification: { create: jest.fn().mockResolvedValue({}) },
    };
    const licensing: any = { hasActiveAddon: jest.fn(async (org: string) => org === 'paying') };
    const service = new VendorReviewsService(prisma, {} as any, licensing);

    await expect(service.remind(NOW)).resolves.toBe(1);
    expect(prisma.notification.create).toHaveBeenCalledTimes(1);
    expect(prisma.vendor.update.mock.calls.map((c: any) => c[0].where.id)).toEqual(['v1']);
    expect(licensing.hasActiveAddon).toHaveBeenCalledTimes(2); // once per organisation
  });
});
