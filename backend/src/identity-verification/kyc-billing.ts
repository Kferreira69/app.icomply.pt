/*
 * What a month costs a customer. Two prices per check:
 *  - inside the pack: the monthly fee already includes `includedAmount` of consumption (in money, not in number of
 *    checks, so one rule serves people, companies and screenings), counted at the pack prices;
 *  - outside the pack: once a check no longer fits in what is included, it is charged at the outside price.
 * What is not used does not carry over. The first month is charged in full. Without a monthly fee every check is
 * simply charged at its price.
 */
export type Prices = Partial<Record<string, number>>;
export interface PackTerms { monthlyFee?: number; includedAmount?: number; prices?: Prices; overagePrices?: Prices }
export interface MonthlyPlan extends PackTerms { version: number; monthlyFee: number; includedAmount: number; acceptedAt: string }
export interface BilledCheck { feature: string; unitPrice: number }

const cents = (n: number) => Math.round(n * 100) / 100;

/** The checks of a month, oldest first: what the included amount covered and what is charged on top. */
export function splitConsumption(checks: BilledCheck[], plan: PackTerms | null) {
  let included = 0;
  let extra = 0;
  for (const c of checks) {
    const packPrice = plan?.monthlyFee ? plan.prices?.[c.feature] ?? c.unitPrice : undefined;
    // covered when it was priced as a pack check and still fits in what the fee includes
    if (packPrice !== undefined && c.unitPrice === packPrice && cents(included + c.unitPrice) <= (plan!.includedAmount ?? 0)) {
      included = cents(included + c.unitPrice);
    } else {
      extra = cents(extra + c.unitPrice);
    }
  }
  return { included, extra };
}

/** The price of the next automated check, given what this month already has. */
export function priceFor(feature: string, checks: BilledCheck[], terms: PackTerms): number | undefined {
  const base = terms.prices?.[feature];
  if (base === undefined || !terms.monthlyFee) return base;
  const { included } = splitConsumption(checks, terms);
  return cents(included + base) <= (terms.includedAmount ?? 0) ? base : terms.overagePrices?.[feature] ?? base;
}

export function monthlyBill(checks: BilledCheck[], plan: PackTerms | null) {
  const monthlyFee = plan?.monthlyFee ?? 0;
  const { included, extra } = splitConsumption(checks, plan);
  return { consumption: cents(included + extra), monthlyFee, includedAmount: plan?.includedAmount ?? 0, extra, total: cents(monthlyFee + extra) };
}

/** The plan that applied in a month: the latest one the customer had accepted before the month ended. */
export function planForMonth(history: MonthlyPlan[] | undefined, monthEnd: Date): MonthlyPlan | null {
  const known = (history ?? []).filter(p => new Date(p.acceptedAt) < monthEnd);
  return known.sort((a, b) => a.acceptedAt.localeCompare(b.acceptedAt)).pop() ?? null;
}
