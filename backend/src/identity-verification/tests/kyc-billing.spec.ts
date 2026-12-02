import { monthlyBill, planForMonth } from '../kyc-billing';

describe('monthly KYC bill', () => {
  const plan = { monthlyFee: 15, includedAmount: 15 };

  it('charges the fee alone while consumption is within what it includes', () => {
    expect(monthlyBill(0, plan).total).toBe(15);
    expect(monthlyBill(14.5, plan)).toMatchObject({ extra: 0, total: 15 });
  });

  it('adds only what exceeds the included amount', () => {
    // 50 people at 1,20 = 60 of consumption: 15 are included, 45 are charged on top of the fee
    expect(monthlyBill(50 * 1.2, plan)).toMatchObject({ consumption: 60, extra: 45, total: 60 });
  });

  it('is plain pay-as-you-go without a monthly plan', () => {
    expect(monthlyBill(7.5, null)).toMatchObject({ monthlyFee: 0, extra: 7.5, total: 7.5 });
  });

  it('uses the plan in force in that month, and none before the first acceptance', () => {
    const history = [
      { version: 1, monthlyFee: 15, includedAmount: 15, acceptedAt: '2026-12-10T10:00:00.000Z' },
      { version: 2, monthlyFee: 30, includedAmount: 35, acceptedAt: '2027-02-03T10:00:00.000Z' },
    ];
    expect(planForMonth(history, new Date('2026-12-01T00:00:00.000Z'))).toBeNull();
    expect(planForMonth(history, new Date('2027-01-01T00:00:00.000Z'))?.version).toBe(1);
    expect(planForMonth(history, new Date('2027-02-01T00:00:00.000Z'))?.version).toBe(1);
    expect(planForMonth(history, new Date('2027-03-01T00:00:00.000Z'))?.version).toBe(2);
  });
});
