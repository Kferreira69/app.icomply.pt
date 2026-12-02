/*
 * Public price list of automated identity verification (euros, VAT excluded), set on 2026-12-02. The monthly fee
 * includes an amount of consumption counted at the pack prices; once that is used up, the outside prices apply.
 * What a customer actually pays is what was proposed to them and accepted. Keep in step with the website and
 * backend/src/public-catalog/catalog.data.ts.
 */
export const KYC_PRICING = {
  monthlyFee: 15,
  includedAmount: 15,
  individual: 1.2,
  business: 4.4,
  sanctions: 0.4,
  outside: { individual: 2.5, business: 9, sanctions: 0.75 },
  setupFee: 0,
  monthlyCap: 250,
};

/** Packs offered in negotiation (set by the operator per customer, not published). Included = the monthly fee. */
export const KYC_PACKS = [15, 30, 45];

/** Provider list prices per check (Didit, USD) and the ECB rate used when the prices were set (2026-12-01). */
export const KYC_COSTS_USD = { individual: 0.65, business: 2.4, sanctions: 0.2 };
export const USD_PER_EUR = 1.0907;
