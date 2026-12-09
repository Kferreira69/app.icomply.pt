/*
 * How many users an organisation may have, and how many places are taken.
 *
 * `License.maxUsers` has a default of 5 that is also what a licence gets when nobody chose a number, whatever the
 * plan. So 5 means "what the plan includes"; any other positive number is what was agreed with the customer.
 */
import { PLATFORM_ORG } from '../common/platform-admin';

export const DEFAULT_MAX_USERS = 5;

/** Users included in each plan (icomply.pt/precos). null = no limit unless one was agreed. */
export const PLAN_INCLUDED_USERS: Record<string, number | null> = {
  FREE: 5,
  STARTER: 5,
  PROFESSIONAL: 20,
  ENTERPRISE: null,
  CUSTOM: null,
};

/** Places are taken by people who can sign in or were invited to. */
export const SEAT_STATUSES = ['ACTIVE', 'INVITED'] as const;
/** Roles of the platform's own staff: they take no place of the customer. */
export const ROLES_WITHOUT_SEAT = ['SUPPORT', 'SUPER_ADMIN'] as const;

export interface LimitFacts {
  name?: string | null;
  isDemoMode?: boolean | null;
  license?: { plan?: string | null; maxUsers?: number | null } | null;
}

/** null = no limit. An organisation with no licence, the platform's own and demonstrations are never limited. */
export function effectiveUserLimit(organization: LimitFacts | null | undefined): number | null {
  const license = organization?.license;
  if (!license || organization!.isDemoMode || organization!.name?.toLowerCase().includes(PLATFORM_ORG)) return null;
  const written = license.maxUsers;
  if (typeof written === 'number' && written > 0 && written !== DEFAULT_MAX_USERS) return written;
  return PLAN_INCLUDED_USERS[license.plan ?? 'FREE'] ?? null;
}

export const takesSeat = (role?: string | null): boolean => !ROLES_WITHOUT_SEAT.includes(role as any);

export const seatFilter = {
  status: { in: [...SEAT_STATUSES] },
  role: { notIn: [...ROLES_WITHOUT_SEAT] },
};

export interface Seats {
  used: number;
  limit: number | null;
}

/** `db` is the Prisma client or a transaction of it. */
export async function seatsOf(db: any, organizationId: string): Promise<Seats> {
  const [organization, used] = await Promise.all([
    db.organization.findUnique({
      where: { id: organizationId },
      select: { name: true, isDemoMode: true, license: { select: { plan: true, maxUsers: true } } },
    }),
    db.user.count({ where: { organizationId, ...seatFilter } }),
  ]);
  return { used, limit: effectiveUserLimit(organization) };
}
