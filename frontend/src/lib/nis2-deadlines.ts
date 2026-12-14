// The server works out which NIS2 notifications each incident asks for and by when (it depends on the
// country of the organisation); the screens only read them.
export interface Nis2Stage {
  key: 'EARLY_WARNING' | 'INITIAL_REPORT' | 'IMPACT_END' | 'FINAL_REPORT';
  sentAt: string | null;
  /** Null while the moment it counts from has not happened yet. */
  due: string | null;
  required: boolean;
  canRegister: boolean;
}

export interface Nis2Notified {
  stages?: Nis2Stage[];
}

// Still to send, because the law requires it, and with a deadline running.
const pending = (incident: Nis2Notified) =>
  (incident.stages ?? []).filter(s => !s.sentAt && s.required && s.due).map(s => new Date(s.due!).getTime());

export const canRegister = (incident: Nis2Notified, key: string) => !!incident.stages?.find(s => s.key === key)?.canRegister;

/** Late only if a notification that is still missing has passed its deadline. */
export const isOverdue = (incident: Nis2Notified, now: number) => pending(incident).some(deadline => now > deadline);

export const nextDeadline = (incident: Nis2Notified): number | null => {
  const deadlines = pending(incident);
  return deadlines.length ? Math.min(...deadlines) : null;
};
