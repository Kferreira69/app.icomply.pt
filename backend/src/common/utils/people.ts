import type { PrismaService } from '../prisma/prisma.service';

// People a piece of work can be given to. Names only: whoever may change that work needs them, and the
// user directory itself is restricted to those who manage users.
export const activePeople = (prisma: PrismaService, organizationId: string) =>
  prisma.user.findMany({
    where: { organizationId, status: 'ACTIVE', role: { not: 'SUPPORT' } },
    select: { id: true, firstName: true, lastName: true },
    orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
  });

/**
 * The people of an organisation who can be picked for a role or a decision: name and picture only, so that
 * screens used by profiles that do not manage users can offer the choice.
 */
export const organizationPeople = (prisma: PrismaService, organizationId: string) =>
  prisma.user.findMany({
    where: { organizationId, status: { in: ['ACTIVE', 'INVITED'] }, role: { not: 'SUPPORT' } },
    select: { id: true, firstName: true, lastName: true, avatarUrl: true },
    orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
  });
