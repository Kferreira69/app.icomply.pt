import { UserRole } from '../generated/prisma/client';
import { ROLES_KEY } from '../common/decorators/roles.decorator';
import { LicensingController } from './licensing.controller';

const LICENCE = {
  id: 'lic', organizationId: 'org', plan: 'PROFESSIONAL', status: 'ACTIVE', billingCycle: 'MONTHLY',
  negotiatedMonthlyPrice: 150, maxUsers: 5, trialEndsAt: null, endDate: null,
  notes: 'internal', contactEmail: 'billing@example.test', stripeCustomerId: 'cus_x', moloniClientId: '9',
  modules: [{ id: 'm', module: 'aml', enabled: true, monthlyPrice: 20 }],
  addons: [{ id: 'a', addonKey: 'ai_copilot', enabled: true, expiresAt: null, price: 99 }],
  invoices: [{ id: 'inv', totalAmount: 123 }],
  events: [
    { id: 'e1', type: 'CREATED', fromPlan: null, toPlan: 'PROFESSIONAL', createdAt: 'd', metadata: { by: 'x' }, createdById: 'u' },
    { id: 'e2', type: 'MOLONI_ERROR', createdAt: 'd', metadata: { message: 'raw' } },
  ],
};

const controller = new LicensingController(
  {
    getByOrg: async () => structuredClone(LICENCE),
    listAddons: async () => structuredClone(LICENCE.addons),
    getEvents: async () => structuredClone(LICENCE.events),
  } as any,
  {} as any,
  {} as any,
  {} as any,
  {} as any,
);

const OTHERS = Object.values(UserRole).filter((r) => r !== 'ADMIN' && r !== 'SUPER_ADMIN');

describe('what the customer gets of its licence', () => {
  it.each(OTHERS)('%s only gets what says which features are on', async (role) => {
    expect(await controller.getMyLicense('org', role)).toEqual({
      plan: 'PROFESSIONAL', status: 'ACTIVE', trialEndsAt: null, endDate: null,
      modules: [{ module: 'aml', enabled: true }],
      addons: [{ addonKey: 'ai_copilot', enabled: true, expiresAt: null }],
    });
    expect(await controller.getMyAddons('org', role)).toEqual([{ addonKey: 'ai_copilot', enabled: true, expiresAt: null }]);
  });

  it.each(['ADMIN', 'SUPER_ADMIN'])('%s keeps prices and invoices, without what is internal to the platform', async (role) => {
    const mine: any = await controller.getMyLicense('org', role);
    expect(mine).toMatchObject({ negotiatedMonthlyPrice: 150, maxUsers: 5, contactEmail: 'billing@example.test' });
    expect(mine.invoices).toHaveLength(1);
    expect(mine.addons[0].price).toBe(99);
    expect(mine).not.toHaveProperty('notes');
    expect(mine).not.toHaveProperty('stripeCustomerId');
    expect(mine).not.toHaveProperty('moloniClientId');
    expect(mine.events).toEqual([{ id: 'e1', type: 'CREATED', fromPlan: null, toPlan: 'PROFESSIONAL', createdAt: 'd' }]);
  });

  it('gives the history without the invoicing failures and their messages', async () => {
    expect(await controller.getMyEvents('org')).toEqual([{ id: 'e1', type: 'CREATED', fromPlan: null, toPlan: 'PROFESSIONAL', createdAt: 'd' }]);
  });

  it('answers as before when the organisation has no licence', async () => {
    const none = new LicensingController({ getByOrg: async () => null } as any, {} as any, {} as any, {} as any, {} as any);
    expect(await none.getMyLicense('org', 'VIEWER')).toBeNull();
  });

  it.each(['getMyEvents', 'getMyBillingPreview', 'getMyPaymentOptions'])('%s is for the administrator', (route) => {
    expect(Reflect.getMetadata(ROLES_KEY, (LicensingController.prototype as any)[route])).toEqual([UserRole.ADMIN]);
  });
});
