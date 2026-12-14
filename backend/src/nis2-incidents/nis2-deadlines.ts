/*
 * The only place where the NIS2 notification deadlines are worked out: the screens and the reports read them from here.
 *
 * Portugal — Decreto-Lei n.º 125/2025 (regime jurídico da cibersegurança):
 *   art. 41.º/2  resolved within two hours of detection: only the end-of-impact notification is required
 *   art. 42.º/1  initial notification, 24 hours after the entity concludes the incident is significant
 *   art. 42.º/3  update of it, when necessary, up to 72 hours after that same moment
 *   art. 43.º/1  end of significant impact, 24 hours after the impact ends
 *   art. 44.º/1  final report, 30 working days from the date of the end-of-impact notification
 *   art. 44.º/3  weekly interim reports only if the authority asks (no deadline of their own to track)
 *
 * Other countries — Directive (EU) 2022/2555, article 23(4): 24 hours, 72 hours, one month.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export type Nis2Regime = 'PT' | 'EU';
export type Nis2StageKey = 'EARLY_WARNING' | 'INITIAL_REPORT' | 'IMPACT_END' | 'FINAL_REPORT';

export interface Nis2Dates {
  detectionDate: Date | string;
  significantAt?: Date | string | null;
  impactEndedAt?: Date | string | null;
  resolvedAt?: Date | string | null;
  earlyWarningAt?: Date | string | null;
  initialReportAt?: Date | string | null;
  impactEndNotifiedAt?: Date | string | null;
  finalReportAt?: Date | string | null;
}

export interface Nis2Stage {
  key: Nis2StageKey;
  sentAt: Date | null;
  /** Null while the moment it counts from has not happened yet. */
  due: Date | null;
  /** False when the law does not require it (an update, or an incident resolved within two hours). */
  required: boolean;
  canRegister: boolean;
}

/** The column that records when each notification was sent, in the order they are made. */
export const NIS2_SENT_FIELD = {
  EARLY_WARNING: 'earlyWarningAt',
  INITIAL_REPORT: 'initialReportAt',
  IMPACT_END: 'impactEndNotifiedAt',
  FINAL_REPORT: 'finalReportAt',
} as const;

/** The organisation's country decides the rule; it is free text and Portugal when left empty. */
export const regimeOf = (country?: string | null): Nis2Regime =>
  ['', 'PT', 'PRT', 'PORTUGAL'].includes((country ?? '').trim().toUpperCase()) ? 'PT' : 'EU';

const asDate = (v: Date | string | null | undefined) => (v ? new Date(v) : null);

/** Article 41(2): resolved in the two hours after detection. */
export function resolvedWithinTwoHours(i: Nis2Dates): boolean {
  const resolved = asDate(i.resolvedAt);
  return !!resolved && resolved.getTime() - new Date(i.detectionDate).getTime() <= 2 * HOUR;
}

// ── Working days in Portugal ──────────────────────────────────

const lisbonDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit' });

/** Easter Sunday (Gregorian computus), at midnight UTC. */
function easter(year: number): number {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  return Date.UTC(year, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1);
}

/** The mandatory national holidays (Código do Trabalho, art. 234.º); municipal and optional ones do not count. */
const FIXED_HOLIDAYS = ['01-01', '04-25', '05-01', '06-10', '08-15', '10-05', '11-01', '12-01', '12-08', '12-25'];

function isWorkingDay(at: number): boolean {
  const day = new Date(at);
  if (day.getUTCDay() === 0 || day.getUTCDay() === 6) return false;
  if (FIXED_HOLIDAYS.includes(day.toISOString().slice(5, 10))) return false;
  const sunday = easter(day.getUTCFullYear());
  // Good Friday and Corpus Christi move with Easter.
  return at !== sunday - 2 * DAY && at !== sunday + 60 * DAY;
}

/** The last moment of the n-th working day after the day (in Lisbon) of `from`, which itself does not count. */
export function addWorkingDays(from: Date, n: number): Date {
  let day = Date.parse(`${lisbonDay.format(from)}T00:00:00Z`);
  for (let counted = 0; counted < n; ) {
    day += DAY;
    if (isWorkingDay(day)) counted++;
  }
  const end = new Date(day + DAY - 1);
  // In summer time Lisbon is one hour ahead of UTC.
  return lisbonDay.format(end) === new Date(day).toISOString().slice(0, 10) ? end : new Date(end.getTime() - HOUR);
}

// ── Deadlines ─────────────────────────────────────────────────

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

export function nis2Stages(i: Nis2Dates, regime: Nis2Regime): Nis2Stage[] {
  const detected = new Date(i.detectionDate);
  const early = asDate(i.earlyWarningAt);
  const initial = asDate(i.initialReportAt);
  const final = asDate(i.finalReportAt);
  const stage = (key: Nis2StageKey, sentAt: Date | null, due: Date | null, required: boolean, ready: boolean): Nis2Stage =>
    ({ key, sentAt, due, required, canRegister: !sentAt && ready });

  if (regime === 'EU') {
    const after = (hours: number) => new Date(detected.getTime() + hours * HOUR);
    return [
      stage('EARLY_WARNING', early, after(24), true, true),
      stage('INITIAL_REPORT', initial, after(72), true, !!early),
      stage('FINAL_REPORT', final, finalReportDue(detected, initial), true, !!early && !!initial),
    ];
  }

  // The 24 and 72 hours count from the conclusion that the incident is significant; detection while not recorded.
  const concluded = asDate(i.significantAt) ?? detected;
  const ended = asDate(i.impactEndedAt);
  const endNotified = asDate(i.impactEndNotifiedAt);
  const exempt = resolvedWithinTwoHours(i);
  const hoursAfter = (from: Date, hours: number) => new Date(from.getTime() + hours * HOUR);
  return [
    stage('EARLY_WARNING', early, hoursAfter(concluded, 24), !exempt, true),
    stage('INITIAL_REPORT', initial, hoursAfter(concluded, 72), false, !!early),
    stage('IMPACT_END', endNotified, ended && hoursAfter(ended, 24), true, !!ended && (!!early || exempt)),
    stage('FINAL_REPORT', final, endNotified && addWorkingDays(endNotified, 30), !exempt, !!endNotified),
  ];
}
