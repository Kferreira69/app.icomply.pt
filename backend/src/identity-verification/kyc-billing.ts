/*
 * What a month costs a customer. Two prices per check:
 *  - inside the pack: the monthly fee already includes `includedAmount` of consumption (in money, not in number of
 *    checks, so one rule serves people, companies and screenings), counted at the pack prices;
 *  - outside the pack: once a check no longer fits in what is included, it is charged at the outside price.
 * What is not used does not carry over. The first month is charged in full. Without a monthly fee every check is
 * simply charged at its price.
 *
 * The pack (15, 30, 45 EUR or one made to measure) is agreed by the operator with each customer. A change of fee or
 * prices never rewrites the running period: it applies from the next monthly fee, or from the next annual renewal.
 */
export type Prices = Partial<Record<string, number>>;
export interface PackTerms { monthlyFee?: number; includedAmount?: number; prices?: Prices; overagePrices?: Prices }
export interface MonthlyPlan extends PackTerms {
  version: number; monthlyFee: number; includedAmount: number; acceptedAt: string;
  /** From when it applies; plans stored before this existed applied on acceptance. */
  effectiveFrom?: string;
  currency?: string;
  monthlyCap?: number;
}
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

const startsAt = (p: MonthlyPlan) => new Date(p.effectiveFrom ?? p.acceptedAt).getTime();
/** Among the plans that have started, the one agreed last (a later agreement supersedes a scheduled one). */
const lastAgreed = (plans: MonthlyPlan[]) => [...plans].sort((a, b) => a.acceptedAt.localeCompare(b.acceptedAt)).pop() ?? null;

/** The plan that applied in a month: the latest one accepted that had started before the month ended. */
export function planForMonth(history: MonthlyPlan[] | undefined, monthEnd: Date): MonthlyPlan | null {
  return lastAgreed((history ?? []).filter(p => startsAt(p) < monthEnd.getTime()));
}

/** The plan in force at a given moment. */
export function planInEffect(history: MonthlyPlan[] | undefined, at = new Date()): MonthlyPlan | null {
  return lastAgreed((history ?? []).filter(p => startsAt(p) <= at.getTime()));
}

/** Whether two sets of terms cost the same (a new spending ceiling or note is not a change of price). */
export function samePrice(a: PackTerms, b: PackTerms): boolean {
  const list = (p?: Prices) => ['individual', 'business', 'sanctions'].map(f => p?.[f] ?? null);
  return (a.monthlyFee ?? 0) === (b.monthlyFee ?? 0) && (a.includedAmount ?? 0) === (b.includedAmount ?? 0)
    && JSON.stringify([list(a.prices), list(a.overagePrices)]) === JSON.stringify([list(b.prices), list(b.overagePrices)]);
}

export interface Subscription { billingCycle?: string | null; nextBillingDate?: Date | string | null; startDate?: Date | string | null }

/**
 * When a price change accepted now starts to apply: the next calendar month for who pays monthly (consumption is
 * counted by calendar month), the next renewal for who pays by the year.
 */
export function nextPeriodStart(subscription: Subscription | null | undefined, now = new Date()): Date {
  const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const cycle = String(subscription?.billingCycle ?? 'MONTHLY').toUpperCase();
  if (cycle !== 'ANNUAL' && cycle !== 'MULTI_YEAR') return nextMonth;
  const known = subscription?.nextBillingDate ?? subscription?.startDate;
  if (!known) return nextMonth;
  const next = new Date(known);
  while (next <= now) next.setUTCFullYear(next.getUTCFullYear() + 1);
  return next;
}
