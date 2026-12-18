import { BadRequestException } from '@nestjs/common';

/** An add-on gives access while it is switched on and its end date, if it has one, has not passed. */
type Dated = { enabled?: boolean | null; expiresAt?: Date | string | null };

export function addonExpired(addon: Dated | null | undefined, now = new Date()): boolean {
  return !!addon?.expiresAt && new Date(addon.expiresAt).getTime() <= now.getTime();
}

export function addonInForce(addon: Dated | null | undefined, now = new Date()): boolean {
  return !!addon?.enabled && !addonExpired(addon, now);
}

/** The same rule as a Prisma filter on LicenseAddon. */
export function inForceWhere(now = new Date()) {
  return { enabled: true, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] };
}

export const ADDON_EXPIRED_MESSAGE = 'Este add-on expirou. Indique uma nova data de validade ou remova a data.';

const lisbonDay = (at: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(at);

/**
 * The end date as the backoffice sends it: a day (YYYY-MM-DD), valid until that day is over in Portugal.
 * null or an empty value means no end date.
 */
export function addonEndDate(value: unknown, now = new Date()): Date | null {
  if (value === null || value === '') return null;
  const day = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
  const utc = day ? new Date(`${day}T23:59:59.999Z`) : null;
  if (!day || !utc || Number.isNaN(utc.getTime()) || utc.toISOString().slice(0, 10) !== day) {
    throw new BadRequestException('A data de validade do add-on não é válida.');
  }
  // Portugal is at UTC+0 in winter and UTC+1 in summer
  const end = lisbonDay(utc) === day ? utc : new Date(utc.getTime() - 3_600_000);
  if (end.getTime() <= now.getTime()) throw new BadRequestException('A data de validade do add-on não pode ser anterior a hoje.');
  return end;
}
