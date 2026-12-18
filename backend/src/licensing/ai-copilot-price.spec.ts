import { AI_COPILOT, syncAiCopilotPrice } from './ai-copilot-price';
import { ADDON_CATALOGUE, LicensingService } from './licensing.service';

function db(opts: { price?: number; listed?: number; ownKey?: boolean }) {
  const addon = { price: opts.price ?? 99 };
  return {
    addon,
    license: { findUnique: async () => ({ id: 'lic-1' }) },
    addonCatalogueItem: {
      findUnique: async () => (opts.listed === undefined ? null : { monthlyPrice: opts.listed }),
      findMany: async () => [],
    },
    licenseAddon: {
      findUnique: jest.fn().mockResolvedValue(null),
      updateMany: async ({ where, data }: any) => {
        if (where.price === addon.price) addon.price = data.price;
      },
      upsert: jest.fn(async ({ create }: any) => create),
    },
    orgAiCredential: { findUnique: async () => (opts.ownKey ? { provider: 'OPENAI' } : null) },
    subscriptionEvent: { create: async () => ({}) },
  } as any;
}

describe('AI Copilot price', () => {
  it('is 99 €, or 49 € with the organisation’s own AI key', () => {
    const item = ADDON_CATALOGUE.find(a => a.key === AI_COPILOT.key)!;
    expect(item.monthlyPrice).toBe(99);
    expect(item).toMatchObject({ ownKeyMonthlyPrice: 49, ownKeyAnnualPrice: 490 });
  });

  it('follows the key when it is saved and removed', async () => {
    const prisma = db({ price: 99 });
    await syncAiCopilotPrice(prisma, 'org-1', true);
    expect(prisma.addon.price).toBe(49);
    await syncAiCopilotPrice(prisma, 'org-1', false);
    expect(prisma.addon.price).toBe(99);
  });

  it('leaves a price agreed with the customer alone', async () => {
    const prisma = db({ price: 75 });
    await syncAiCopilotPrice(prisma, 'org-1', true);
    await syncAiCopilotPrice(prisma, 'org-1', false);
    expect(prisma.addon.price).toBe(75);
  });

  it.each([[false, 99], [true, 49]])('is activated at the right price (own key: %s)', async (ownKey, price) => {
    const prisma = db({ ownKey });
    const service = new LicensingService(prisma, { get: () => undefined } as any, {} as any);
    await service.toggleAddon('org-1', AI_COPILOT.key, true);
    expect(prisma.licenseAddon.upsert.mock.calls[0][0].create.price).toBe(price);
  });

  it('is listed with both prices', async () => {
    const service = new LicensingService(db({}), { get: () => undefined } as any, {} as any);
    const { addons } = await service.getCatalogue();
    expect(addons.find((a: any) => a.key === AI_COPILOT.key)).toMatchObject({ monthlyPrice: 99, ownKeyMonthlyPrice: 49 });
  });
});
