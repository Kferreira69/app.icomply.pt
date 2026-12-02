/*
 * The add-on catalogue is the list in the code with the operator's saved prices on top. Saving one add-on must never
 * hide the others (it used to: once one row existed in the database, only the database was listed).
 */
export interface StaticAddon { key: string; label: string; monthlyPrice: number; annualPrice: number }

/**
 * Add-ons no longer offered: not listed, even if a price was saved. Customer records are kept.
 * white_label (2026-12-02): if it comes back, the customer's brand always carries "by iComply.pt" at the foot of the screen.
 */
export const RETIRED_ADDONS = new Set(['white_label']);

export function mergeCatalogue(defaults: readonly StaticAddon[], saved: any[]): any[] {
  const byKey = new Map(saved.map(a => [a.key, a]));
  const listed = defaults.map(d => {
    const row = byKey.get(d.key);
    return row ?? { key: d.key, label: d.label, costPrice: 0, monthlyPrice: d.monthlyPrice, annualPrice: d.annualPrice, marginMultiplier: 1.5, active: true };
  });
  const known = new Set(defaults.map(d => d.key));
  return [...listed, ...saved.filter(a => !known.has(a.key))].filter(a => !RETIRED_ADDONS.has(a.key));
}

/**
 * The sell price after a change: what was typed; else cost × margin when a cost is known; else what it already was.
 * Without the last rule, saving only a margin on an add-on with no cost made it free.
 */
export function sellPrices(
  input: { monthlyPrice?: number; annualPrice?: number; costPrice?: number; marginMultiplier?: number },
  current: { costPrice: number; marginMultiplier: number; monthlyPrice: number; annualPrice: number },
) {
  const costPrice = input.costPrice ?? current.costPrice;
  const marginMultiplier = input.marginMultiplier ?? current.marginMultiplier;
  const recalculated = (input.costPrice !== undefined || input.marginMultiplier !== undefined) && costPrice > 0;
  const monthlyPrice = input.monthlyPrice ?? (recalculated ? Number((costPrice * marginMultiplier).toFixed(2)) : current.monthlyPrice);
  const annualPrice = input.annualPrice ?? (monthlyPrice !== current.monthlyPrice ? Number((monthlyPrice * 10).toFixed(2)) : current.annualPrice);
  return { costPrice, marginMultiplier, monthlyPrice, annualPrice };
}
