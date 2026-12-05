// NIS2 Art. 23 notifications, in the order they are made; hours count from detection.
export const NIS2_STAGES = [
  { key: 'EARLY_WARNING', field: 'earlyWarningAt', hours: 24 },
  { key: 'INITIAL_REPORT', field: 'initialReportAt', hours: 72 },
  { key: 'FINAL_REPORT', field: 'finalReportAt', hours: 30 * 24 },
] as const;

export interface Nis2Notified {
  detectionDate: string;
  earlyWarningAt?: string | null;
  initialReportAt?: string | null;
  finalReportAt?: string | null;
}

const pending = (incident: Nis2Notified) =>
  NIS2_STAGES.filter(s => !incident[s.field])
    .map(s => ({ ...s, deadline: new Date(incident.detectionDate).getTime() + s.hours * 3600000 }));

/** A stage can be recorded once, and only after all the stages before it. */
export const canRegister = (incident: Nis2Notified, key: string) => pending(incident)[0]?.key === key;

/** Late only if a notification that is still missing has passed its deadline. */
export const isOverdue = (incident: Nis2Notified, now: number) => pending(incident).some(s => now > s.deadline);

export const nextDeadline = (incident: Nis2Notified): number | null => pending(incident)[0]?.deadline ?? null;
