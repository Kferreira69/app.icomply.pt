import { LicensingService, PLANS } from './licensing.service';
import { PLAN_INCLUDED_USERS, effectiveUserLimit } from './user-limit';

const org = (plan: string, maxUsers: number, extra: Record<string, unknown> = {}) => ({
  name: 'Cliente, Lda', isDemoMode: false, license: { plan, maxUsers }, ...extra,
});

describe('How many users an organisation may have', () => {
  it('covers every plan that is sold', () => {
    expect(Object.keys(PLAN_INCLUDED_USERS).sort()).toEqual(Object.keys(PLANS).sort());
  });

  it.each([
    ['FREE', 5], ['STARTER', 5], ['PROFESSIONAL', 20], ['ENTERPRISE', null], ['CUSTOM', null],
  ])('%s with the number a licence is born with: %s', (plan, limit) => {
    expect(effectiveUserLimit(org(plan, 5))).toBe(limit);
  });

  it.each(['FREE', 'STARTER', 'PROFESSIONAL', 'ENTERPRISE', 'CUSTOM'])('%s: a number agreed with the customer prevails', (plan) => {
    expect(effectiveUserLimit(org(plan, 35))).toBe(35);
    expect(effectiveUserLimit(org(plan, 3))).toBe(3);
  });

  it('never limits the platform, a demonstration, an organisation without licence or an unknown plan', () => {
    expect(effectiveUserLimit(org('FREE', 5, { name: 'Contemporary Constellation, Lda' }))).toBeNull();
    expect(effectiveUserLimit(org('FREE', 5, { isDemoMode: true }))).toBeNull();
    expect(effectiveUserLimit({ name: 'x', license: null })).toBeNull();
    expect(effectiveUserLimit(null)).toBeNull();
    expect(effectiveUserLimit(org('LEGACY', 5))).toBeNull();
  });

  it('ignores a number that makes no sense', () => {
    expect(effectiveUserLimit(org('PROFESSIONAL', 0))).toBe(20);
    expect(effectiveUserLimit(org('ENTERPRISE', -1))).toBeNull();
  });
});

describe('Invitation from the backoffice', () => {
  const invite = async (used: number) => {
    const prisma: any = {
      organization: { findUnique: jest.fn().mockResolvedValue(org('STARTER', 5)) },
      user: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn(async ({ data }: any) => ({ id: 'n', ...data })),
        count: jest.fn().mockResolvedValue(used),
      },
    };
    const service = new LicensingService(prisma, { get: jest.fn() } as any, { sendInvite: jest.fn() } as any);
    return service.inviteUserToOrg('org-1', { email: 'a@b.pt', role: 'VIEWER' });
  };

  it('is never refused, and says when the organisation goes over its limit', async () => {
    await expect(invite(5)).resolves.toMatchObject({ email: 'a@b.pt', overLimit: false, seats: { used: 5, limit: 5 } });
    await expect(invite(6)).resolves.toMatchObject({ overLimit: true, seats: { used: 6, limit: 5 } });
  });
});
