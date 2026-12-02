// ── Periodic reassessment dates ───────────────────────────────

export const REVIEW_INTERVALS = [3, 6, 12, 24, 36] as const;

export function addMonths(from: Date, months: number): Date {
  const d = new Date(from);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  // 31 January + 1 month is the last day of February, not 3 March
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

/** Fields to write on the vendor when it has just been assessed. */
export function afterAssessment(vendor: { reviewIntervalMonths?: number | null }, at = new Date()) {
  return vendor.reviewIntervalMonths
    ? { nextReviewAt: addMonths(at, vendor.reviewIntervalMonths), reviewRemindedAt: null }
    : {};
}
