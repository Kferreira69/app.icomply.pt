import { PrismaService } from '../prisma/prisma.service';

// People a piece of work can be given to. Names only: whoever may change that work needs them, and the
// user directory itself is restricted to those who manage users.
export const activePeople = (prisma: PrismaService, organizationId: string) =>
  prisma.user.findMany({
    where: { organizationId, status: 'ACTIVE', role: { not: 'SUPPORT' } },
    select: { id: true, firstName: true, lastName: true },
    orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
  });
