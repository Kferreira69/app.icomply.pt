'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowLeft, Loader2, ShieldOff } from 'lucide-react';
import { useAuthStore } from '@/store/auth-store';
import { usePermissions } from '@/hooks/use-permissions';
import { PAGE_NEEDS, mayOpen, type NavNeed } from './nav-access';
import { activeHref } from './nav-areas';
import { useNavModel } from './use-nav-model';

const ROLE_KEYS: Record<string, string> = {
  ADMIN: 'roleAdmin', SUPER_ADMIN: 'roleAdmin', CISO: 'roleCiso', COMPLIANCE_MANAGER: 'roleComplianceManager',
  CONSULTANT: 'roleConsultant', INTERNAL_AUDITOR: 'roleInternalAuditor', EXTERNAL_AUDITOR: 'roleExternalAuditor',
  LEGAL: 'roleLegal', HEAD_RH: 'roleHeadRh', TECNICO_IT: 'roleTecnicoIt', VIEWER: 'roleViewer', SUPPORT: 'roleSupport',
};

const isAdmin = (role?: string) => role === 'ADMIN' || role === 'SUPER_ADMIN';

/**
 * The page the profile cannot open, said in full: what it is, why the profile cannot, and who can change that.
 * The same card for an address typed by hand (RoleGate) and for a page that guards itself (ModuleGuard).
 */
export function AccessDenied({ need, page }: { need: NavNeed; page?: string }) {
  const t = useTranslations('access.denied');
  const tr = useTranslations('usersPage');
  const router = useRouter();
  const role = useAuthStore((s) => s.user?.role);
  const { permissions } = usePermissions();

  const roleName = role && ROLE_KEYS[role] ? tr(ROLE_KEYS[role]) : (role ?? '');
  const values = { role: roleName, page: page ?? t('thisPage') };

  // Why: administrators only, a profile that may read but not change, or a profile without the module.
  let why: 'adminsOnly' | 'readOnly' | 'noModule';
  if ('roles' in need) why = 'adminsOnly';
  else if (need.level === 2 && permissions && need.modules.some((m) => (permissions[m] ?? 0) >= 1)) why = 'readOnly';
  else why = 'noModule';

  return (
    <div role="alert" data-access="denied" data-why={why} className="mx-auto mt-10 max-w-md rounded-2xl border border-gray-100 bg-white p-8 text-center shadow-sm sm:mt-16">
      <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50">
        <ShieldOff className="h-7 w-7 text-amber-500" />
      </div>
      <h1 className="text-lg font-bold text-gray-900">{page ? t('title', { page }) : t('titleGeneric')}</h1>
      <p className="mt-2 text-sm text-gray-600">{t(why, values)}</p>
      <p className="mt-3 text-sm text-gray-500">{isAdmin(role) ? t('askAdminIsAdmin') : t('askAdmin')}</p>
      <div className="mt-6 flex flex-col items-stretch justify-center gap-2 sm:flex-row sm:items-center">
        <Link href="/dashboard" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:opacity-90">
          {t('toDashboard')}
        </Link>
        <button type="button" onClick={() => router.back()}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">
          <ArrowLeft className="h-4 w-4" /> {t('back')}
        </button>
      </div>
      {isAdmin(role) && (
        <Link href="/settings/roles" className="mt-4 inline-block text-sm text-blue-600 hover:underline">{t('openRoles')}</Link>
      )}
    </div>
  );
}

/**
 * The menu hides what the profile cannot open (nav-access.ts); this applies the same rule to the page itself, so that
 * an address typed or bookmarked says why instead of opening a page whose requests are all refused.
 */
export function RoleGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const role = useAuthStore((s) => s.user?.role);
  const { allPages } = useNavModel();
  const { permissions, isLoading } = usePermissions();

  const rule = activeHref(pathname, Object.keys(PAGE_NEEDS));
  if (!rule) return <>{children}</>;
  const need = PAGE_NEEDS[rule];

  // Without the answer of /permissions/me the page stays closed for a moment instead of opening and being refused.
  if ('modules' in need && isLoading) {
    return <div className="flex justify-center py-24"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>;
  }
  if (mayOpen(rule, { role, permissions })) return <>{children}</>;

  const page = allPages.find((i) => i.href === rule)?.label;
  return <AccessDenied need={need} page={page} />;
}
