/**
 * A SUPER_ADMIN of the organisation that runs the platform. Only hides what the API refuses anyway
 * (backend/src/common/platform-admin.ts).
 */
export const isPlatformAdminUser = (user: { role?: string; organization?: { name?: string } } | null | undefined): boolean =>
  user?.role === 'SUPER_ADMIN' && !!user.organization?.name?.toLowerCase().includes('contemporary constellation');
