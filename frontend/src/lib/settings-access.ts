/**
 * Which settings pages a role can open. Used by the menus, so that they only offer those, and by the
 * settings layout, which sends everyone else to the dashboard.
 */
// Security holds the person's own password and 2FA.
const OPEN_TO_ALL_USERS = ['/settings/profile', '/settings/security', '/settings/notifications'];

export function canOpenSettings(role: string | undefined, path: string): boolean {
  // Support staff only have their own profile (see the dashboard layout).
  if (role === 'SUPPORT') return path.includes('/settings/profile');
  if (role === 'ADMIN' || role === 'SUPER_ADMIN') return true;
  return OPEN_TO_ALL_USERS.some(route => path.includes(route));
}
