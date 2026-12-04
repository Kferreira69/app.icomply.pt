import { ForbiddenException } from '@nestjs/common';

export const PLATFORM_ORG = 'contemporary constellation';

/**
 * Only a SUPER_ADMIN of the organisation that runs the platform. For what every customer shares:
 * a customer's own administrator must not be able to change it.
 */
export async function assertPlatformAdmin(prisma: any, userId?: string): Promise<{ id: string; organizationId: string }> {
  const user = userId
    ? await prisma.user.findUnique({ where: { id: userId }, include: { organization: { select: { name: true } } } })
    : null;
  if (!user || user.role !== 'SUPER_ADMIN' || !user.organization?.name.toLowerCase().includes(PLATFORM_ORG)) {
    throw new ForbiddenException('Acesso restrito ao backoffice da Contemporary Constellation');
  }
  return { id: user.id, organizationId: user.organizationId };
}
