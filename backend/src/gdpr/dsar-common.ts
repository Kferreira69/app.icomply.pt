// ── DSAR: add-on, shared rules and history ───────────────────
// Open to everyone: registering and updating requests, the public form, the 30 day deadline and its alert,
// and reading whatever was already recorded.
// Only with the add-on: assignee and reminders, extension of the deadline, identity check record,
// sending the response with its proof, and the dossier. Nothing is deleted when the add-on stops.
import { ForbiddenException } from '@nestjs/common';
import type { LicensingService } from '../licensing/licensing.service';

export const DSAR_ADDON_KEY = 'dsar_workflows';

export const DSAR_TYPES = ['ACCESS', 'RECTIFICATION', 'ERASURE', 'RESTRICTION', 'PORTABILITY', 'OBJECTION', 'AUTOMATED'] as const;
export const DSAR_STATUSES = [
  'RECEIVED', 'IN_REVIEW', 'PENDING_VERIFICATION', 'IN_PROGRESS', 'COMPLETED', 'REJECTED', 'ESCALATED',
] as const;
export const CLOSED_STATUSES: string[] = ['COMPLETED', 'REJECTED'];

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const hasDsarAddon = (licensing: LicensingService, organizationId: string) =>
  licensing.hasActiveAddon(organizationId, DSAR_ADDON_KEY);

export async function assertDsarAddon(licensing: LicensingService, organizationId: string) {
  if (!(await hasDsarAddon(licensing, organizationId))) {
    throw new ForbiddenException('Disponível com o add-on DSAR Workflows.');
  }
}

export interface Actor {
  id?: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  organizationId?: string;
}

export const actorName = (user?: Actor | null): string | null =>
  [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() || user?.email || null;

/** Same day of a later month; the last day when that month is shorter (31 January + 1 month → 28 February). */
export function addMonths(from: Date, months: number): Date {
  const d = new Date(from.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

/** The deadline a request gets unless another one is given: 30 days from its reception. */
export const dsarDefaultDue = (receivedAt: Date): Date => new Date(receivedAt.getTime() + 30 * 24 * 60 * 60 * 1000);

export const endOfDay = (d: Date): Date => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59, 999));
export const startOfDay = (d: Date): Date => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/** The history must never stop the action it describes. */
export async function recordDsarEvent(
  prisma: any,
  requestId: string,
  type: string,
  user?: Actor | null,
  detail?: string | null,
): Promise<void> {
  try {
    await prisma.dsarEvent.create({
      data: { requestId, type, actorName: actorName(user), detail: detail ? String(detail).slice(0, 2000) : null },
    });
  } catch {
    /* history only */
  }
}
