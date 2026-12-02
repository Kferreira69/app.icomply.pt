/*
 * Public price list of automated identity verification (euros, VAT excluded), agreed on 2026-12-02. What a customer
 * actually pays is what was proposed to them and accepted. Keep in step with the website and
 * backend/src/public-catalog/catalog.data.ts.
 */
export const KYC_PRICING = {
  monthlyFee: 15,
  includedAmount: 15,
  individual: 1.2,
  business: 4.4,
  sanctions: 0.4,
  setupFee: 0,
  monthlyCap: 250,
};
