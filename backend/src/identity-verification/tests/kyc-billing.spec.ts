import { monthlyBill, planForMonth, priceFor, type BilledCheck } from '../kyc-billing';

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
