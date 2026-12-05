// What a person chose on the notifications screen, applied to the alerts sent to them.
// Transactional email (password, invitation, signature request, legal notice) does not pass through here.
import { NotificationSettingsDto } from './dto/preferences.dto';

export const DEFAULT_SETTINGS: NotificationSettingsDto = {
  emailEnabled: true,
  frequency: 'immediately',
  days: ['mon'],
  time: '09:00',
};

export const DIGEST_ZONE = 'Europe/Lisbon';
/** After the morning alerts have been produced. */
export const DAILY_DIGEST_TIME = '09:30';

export function readSettings(stored: unknown): NotificationSettingsDto {
  return { ...DEFAULT_SETTINGS, ...((stored as object | null | undefined) ?? {}) };
}

/** `later`: kept for the daily or weekly summary. */
export type EmailChannel = 'now' | 'later' | 'off';

export function emailChannel(stored: unknown): EmailChannel {
  const { emailEnabled, frequency } = readSettings(stored);
  if (!emailEnabled) return 'off';
  return frequency === 'immediately' ? 'now' : 'later';
}

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** "2026-12-05 14:10:00": the time on a Lisbon clock, comparable as text. */
const wallClock = (date: Date) => date.toLocaleString('sv-SE', { timeZone: DIGEST_ZONE });

/**
 * Whether an email kept since `queuedAt` goes out at `now`: today's sending time has come
 * and the alert was already there when it did. Anything later waits for the next one.
 */
export function summaryDue(stored: unknown, queuedAt: Date, now: Date): boolean {
  const { frequency, days, time } = readSettings(stored);
  if (frequency === 'immediately') return true; // chosen again while alerts were still waiting

  const local = wallClock(now);
  const today = local.slice(0, 10);
  if (frequency === 'weekly') {
    const weekday = WEEKDAYS[new Date(`${today}T00:00:00Z`).getUTCDay()];
    const chosen: string[] = days.length ? days : DEFAULT_SETTINGS.days;
    if (!chosen.includes(weekday)) return false;
  }
  const slot = `${today} ${frequency === 'weekly' ? time : DAILY_DIGEST_TIME}:00`;
  return local >= slot && wallClock(queuedAt) < slot;
}
