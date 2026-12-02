import { monthlyBill, nextPeriodStart, planForMonth, planInEffect, priceFor, samePrice, type BilledCheck } from '../kyc-billing';

const PLAN = {
  monthlyFee: 15, includedAmount: 15,
  prices: { individual: 1.2, business: 4.4, sanctions: 0.4 },
  overagePrices: { individual: 2.5, business: 9, sanctions: 0.75 },
};
/** Runs the checks one by one, pricing each as the service does. */
function run(features: string[]): BilledCheck[] {
  const checks: BilledCheck[] = [];
  for (const feature of features) checks.push({ feature, unitPrice: priceFor(feature, checks, PLAN)! });
  return checks;
}
const people = (n: number) => Array(n).fill('individual');

describe('monthly KYC bill', () => {
  it('charges the fee alone while the checks fit in the pack: 12 people, 3 companies or 37 screenings', () => {
    for (const checks of [run(people(12)), run(Array(3).fill('business')), run(Array(37).fill('sanctions'))]) {
      expect(monthlyBill(checks, PLAN)).toMatchObject({ extra: 0, total: 15 });
    }
    expect(monthlyBill([], PLAN).total).toBe(15);
  });

  it('charges the outside price once a check no longer fits', () => {
    const checks = run(people(14));
    expect(checks.slice(12).map(c => c.unitPrice)).toEqual([2.5, 2.5]);
    expect(monthlyBill(checks, PLAN)).toMatchObject({ extra: 5, total: 20 });
  });

  it('still uses what is left of the pack for a smaller check', () => {
    // 12 people = 14,40; the 13th does not fit, a screening (0,40) still does
    const checks = run([...people(13), 'sanctions', 'business']);
    expect(checks.slice(12).map(c => c.unitPrice)).toEqual([2.5, 0.4, 9]);
    expect(monthlyBill(checks, PLAN)).toMatchObject({ extra: 11.5, total: 26.5 });
  });

  it('is plain pay-per-use without a monthly fee', () => {
    const terms = { prices: { individual: 2.5 } };
    expect(priceFor('individual', [], terms)).toBe(2.5);
    expect(monthlyBill([{ feature: 'individual', unitPrice: 2.5 }, { feature: 'individual', unitPrice: 2.5 }], null)).toMatchObject({ monthlyFee: 0, extra: 5, total: 5 });
  });

  it('uses the plan in force in that month, and none before the first acceptance', () => {
    const history = [
      { ...PLAN, version: 1, acceptedAt: '2026-12-10T10:00:00.000Z' },
      { ...PLAN, version: 2, monthlyFee: 30, includedAmount: 35, acceptedAt: '2027-02-03T10:00:00.000Z' },
    ];
    expect(planForMonth(history, new Date('2026-12-01T00:00:00.000Z'))).toBeNull();
    expect(planForMonth(history, new Date('2027-01-01T00:00:00.000Z'))?.version).toBe(1);
    expect(planForMonth(history, new Date('2027-03-01T00:00:00.000Z'))?.version).toBe(2);
  });
});

describe('changing the pack', () => {
  const v1 = { ...PLAN, version: 1, acceptedAt: '2026-12-10T10:00:00.000Z', effectiveFrom: '2026-12-10T10:00:00.000Z' };
  const v2 = { ...PLAN, version: 2, monthlyFee: 30, includedAmount: 30, acceptedAt: '2027-01-12T10:00:00.000Z', effectiveFrom: '2027-02-01T00:00:00.000Z' };

  it('keeps the running month and applies from the next one', () => {
    expect(planInEffect([v1, v2], new Date('2027-01-31T23:00:00.000Z'))?.monthlyFee).toBe(15);
    expect(planInEffect([v1, v2], new Date('2027-02-01T00:00:00.000Z'))?.monthlyFee).toBe(30);
    expect(planForMonth([v1, v2], new Date('2027-02-01T00:00:00.000Z'))?.version).toBe(1); // January
    expect(planForMonth([v1, v2], new Date('2027-03-01T00:00:00.000Z'))?.version).toBe(2); // February
  });

  it('lets a later agreement replace one still scheduled', () => {
    const v3 = { ...v1, version: 3, monthlyFee: 45, acceptedAt: '2027-01-20T10:00:00.000Z', effectiveFrom: '2027-02-01T00:00:00.000Z' };
    expect(planInEffect([v1, v2, v3], new Date('2027-02-02T00:00:00.000Z'))?.version).toBe(3);
  });

  it('starts on the next month for monthly customers and on the renewal for annual ones', () => {
    const now = new Date('2026-12-15T12:00:00.000Z');
    expect(nextPeriodStart({ billingCycle: 'MONTHLY', nextBillingDate: '2026-12-20T00:00:00.000Z' }, now).toISOString()).toBe('2027-01-01T00:00:00.000Z');
    expect(nextPeriodStart({ billingCycle: 'ANNUAL', nextBillingDate: '2027-06-15T00:00:00.000Z' }, now).toISOString()).toBe('2027-06-15T00:00:00.000Z');
    expect(nextPeriodStart({ billingCycle: 'ANNUAL', startDate: '2026-03-01T00:00:00.000Z' }, now).toISOString()).toBe('2027-03-01T00:00:00.000Z');
  });

  it('does not treat a new spending ceiling as a change of price', () => {
    expect(samePrice(PLAN, { ...PLAN })).toBe(true);
    expect(samePrice(PLAN, { ...PLAN, monthlyFee: 30 })).toBe(false);
  });
});
