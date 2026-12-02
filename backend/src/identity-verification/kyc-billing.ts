/*
 * What a month costs a customer: an optional monthly fee that already includes some consumption (in money, not in
 * number of checks, so the same rule serves people, companies and screenings), then pay-as-you-go above it. What is
 * not used does not carry over. The first month is charged in full.
 */
export interface MonthlyPlan { version: number; monthlyFee: number; includedAmount: number; acceptedAt: string }

const cents = (n: number) => Math.round(n * 100) / 100;

export function monthlyBill(consumption: number, plan: { monthlyFee?: number; includedAmount?: number } | null) {
  const monthlyFee = plan?.monthlyFee ?? 0;
  const includedAmount = plan?.includedAmount ?? 0;
  const extra = cents(Math.max(0, consumption - includedAmount));
  return { consumption: cents(consumption), monthlyFee, includedAmount, extra, total: cents(monthlyFee + extra) };
}

/** The plan that applied in a month: the latest one the customer had accepted before the month ended. */
export function planForMonth(history: MonthlyPlan[] | undefined, monthEnd: Date): MonthlyPlan | null {
  const known = (history ?? []).filter(p => new Date(p.acceptedAt) < monthEnd);
  return known.sort((a, b) => a.acceptedAt.localeCompare(b.acceptedAt)).pop() ?? null;
}
