'use client';

import { usePathname } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { useAuthStore } from '@/store/auth-store';
import { featureOf } from '@/lib/entitlements';
import { useNavModel } from './use-nav-model';
import { PlanLocked } from './feature-lock';

const under = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

/**
 * The menu locks the pages that the plan, the licence modules and the add-ons do not include; this applies the same
 * rule (the one the API applies) to the page itself, so that typing the address does not open it. The page is not
 * mounted while locked.
 */
export function PlanGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const knownPlan = useAuthStore((s) => Boolean((s.user?.organization as { plan?: string } | undefined)?.plan));
  const { allNavItems, flagsPending, entitlementsPending, access } = useNavModel();

  // The most specific menu entry for this address (the menu is the single list of pages and plans).
  const item = allNavItems
    .filter((i) => under(pathname, i.href))
    .sort((a, b) => b.href.length - a.href.length)[0];
  const ruled = Boolean(item && featureOf(item));
  const waiting = knownPlan && ruled && (flagsPending || entitlementsPending);

  if (waiting) {
    return <div className="flex justify-center py-24"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>;
  }
  if (!item || !knownPlan || !access.isLocked(item)) return <>{children}</>;

  return <PlanLocked required={access.planOf(item)} />;
}
