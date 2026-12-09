'use client';

import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useAuthStore } from '@/store/auth-store';
import { api } from '@/lib/api';
import { useEntitlements } from '@/hooks/use-entitlements';
import { featureOf, isLocked, requiredPlanOf } from '@/lib/entitlements';
import { buildNavModel, type NavLeaf, type NavT } from './nav-model';

/**
 * The entries of the menu for the signed-in user: labels, icons, plans and role rules (see nav-model.ts).
 * Used by the menu itself, the assistant, the plan gate and the feature gate, so they never drift apart.
 */
export function useNavModel() {
  const { user } = useAuthStore();
  const t = useTranslations('nav');

  const isCCAdmin = !!(user?.role === 'SUPER_ADMIN' &&
    user?.organization?.name?.toLowerCase().includes('contemporary constellation'));

  // Support desk: the platform's SUPPORT agents and super-admins answer tickets. An agent sees nothing else.
  const isSupportAgent = user?.role === 'SUPPORT';
  const isSupportStaff = isSupportAgent || isCCAdmin;
  const { data: supportStats } = useQuery<{ open: number; inProgress: number; waitingUser: number }>({
    queryKey: ['support-stats'],
    enabled: isSupportStaff,
    refetchInterval: 60_000,
    queryFn: () => api.get('/support-tickets/stats').then(r => r.data),
  });
  const supportWaiting = (supportStats?.open ?? 0) + (supportStats?.inProgress ?? 0);

  // plan flags and the access rule of the organisation: the same answer the API applies
  const { flags: flagsMap, flagsPending, entitlements, entitlementsPending, plan: userPlan } = useEntitlements();

  const model = useMemo(
    () => buildNavModel(t as unknown as NavT, { isCCAdmin, isSupportAgent, isSupportStaff, supportWaiting }, flagsMap),
    [t, isCCAdmin, isSupportAgent, isSupportStaff, supportWaiting, flagsMap],
  );

  /** What each entry asks for and whether it is closed to this organisation. */
  const access = {
    planOf: (item: NavLeaf) => requiredPlanOf(featureOf(item), entitlements, flagsMap, item.flagKey),
    isLocked: (item: NavLeaf) => isLocked(featureOf(item), entitlements, { plan: userPlan, flags: flagsMap, flagKey: item.flagKey }),
  };

  return { ...model, flagsMap, flagsPending, entitlements, entitlementsPending, userPlan, isSupportAgent, access };
}
