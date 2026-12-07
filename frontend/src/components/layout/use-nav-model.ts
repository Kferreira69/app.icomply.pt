'use client';

import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useAuthStore } from '@/store/auth-store';
import { featureFlagsApi, api } from '@/lib/api';
import { buildNavModel, type NavT } from './nav-model';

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

  const isDemoMode: boolean = (user?.organization as any)?.isDemoMode ?? false;
  const userPlan: string = isDemoMode ? 'ENTERPRISE' : ((user?.organization as any)?.plan ?? 'FREE');

  // Load feature flag plan requirements from DB
  const { data: flagsMap = {}, isPending: flagsPending } = useQuery<Record<string, string>>({
    queryKey: ['feature-flags-public'],
    queryFn:  () => featureFlagsApi.getPublic().then(r => r.data),
    staleTime: 5 * 60 * 1000,
  });

  const model = useMemo(
    () => buildNavModel(t as unknown as NavT, { isCCAdmin, isSupportAgent, isSupportStaff, supportWaiting }, flagsMap),
    [t, isCCAdmin, isSupportAgent, isSupportStaff, supportWaiting, flagsMap],
  );

  return { ...model, flagsMap, flagsPending, userPlan, isSupportAgent };
}
