/*
 * Rules that keep an organisation able to manage its own users.
 */
export const ADMIN_ROLES = ['ADMIN', 'SUPER_ADMIN'] as const;

export const LAST_ADMIN = 'É o único administrador ativo da organização: nomeie primeiro outro administrador.';

export const isAdminRole = (role?: string | null): boolean => ADMIN_ROLES.includes(role as any);

type CustomRole = { isActive?: boolean | null; permissions?: unknown } | null | undefined;

/** A custom role replaces what the base role allows, so it can take user management away from an administrator. */
export function managesUsers(customRole: CustomRole): boolean {
  if (!customRole?.isActive || !customRole.permissions) return true;
  return (customRole.permissions as Record<string, string>).users === 'write';
}

/** Active administrators who can manage users, other than the ones left out. */
export async function otherAdmins(db: any, organizationId: string, except: string[]): Promise<number> {
  const admins: Array<{ orgRole?: CustomRole }> = await db.user.findMany({
    where: { organizationId, status: 'ACTIVE', role: { in: [...ADMIN_ROLES] }, id: { notIn: except } },
    select: { orgRole: { select: { isActive: true, permissions: true } } },
  });
  return admins.filter((a) => managesUsers(a.orgRole)).length;
}

/**
 * Serialises, per organisation, the changes that depend on a count (places of the plan, last administrator):
 * two requests at the same moment cannot both pass. Released when the transaction ends.
 */
export async function lockUsers(tx: any, organizationId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`users:${organizationId}`}))`;
}
