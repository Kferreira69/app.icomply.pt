const HOUR = 3_600_000;

/**
 * NIS2, article 23(4)(d): the final report is due one month after the incident notification. It is counted from
 * the day that notification was sent or, while it has not been, from its own deadline (72 hours after detection).
 */
export function finalReportDue(detectedAt: Date, notifiedAt?: Date | null): Date {
  const from = new Date(notifiedAt ?? new Date(detectedAt.getTime() + 72 * HOUR));
  const due = new Date(from);
  due.setUTCMonth(due.getUTCMonth() + 1);
  // one month after 31 January is the last day of February
  if (due.getUTCDate() !== from.getUTCDate()) due.setUTCDate(0);
  return due;
}
