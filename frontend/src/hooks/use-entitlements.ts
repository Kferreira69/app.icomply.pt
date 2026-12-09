'use client';

import { useQuery } from '@tanstack/react-query';
import { featureFlagsApi, licensingApi } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { isLocked as lockedBy, type Entitlements } from '@/lib/entitlements';

/**
 * The plan rule for the browser: what the organisation may use, as the server answers it, with the plan stored at
 * sign-in as the stand-in until the answer arrives or if it cannot be read.
 */
export function useEntitlements() {
  const { user } = useAuthStore();
  const organization = user?.organization as { plan?: string; isDemoMode?: boolean } | undefined;
  const sessionPlan = organization?.isDemoMode ? 'ENTERPRISE' : (organization?.plan ?? 'FREE');

  const { data: flags = {}, isPending: flagsPending } = useQuery<Record<string, string>>({
    queryKey: ['feature-flags-public'],
    queryFn: () => featureFlagsApi.getPublic().then(r => r.data),
    staleTime: 5 * 60 * 1000,
  });
  const { data: entitlements, isPending: entitlementsPending } = useQuery<Entitlements>({
    queryKey: ['entitlements'],
    queryFn: () => licensingApi.myEntitlements().then(r => r.data),
    enabled: !!user && user.role !== 'SUPPORT',
    staleTime: 60 * 1000,
  });

  const plan = organization?.isDemoMode ? 'ENTERPRISE' : (entitlements?.plan ?? sessionPlan);
  return {
    flags, flagsPending, entitlements, entitlementsPending, plan,
    /** Whether the page of a feature is closed to this organisation (same rule as the API). */
    locked: (feature: string | undefined, flagKey?: string) => lockedBy(feature, entitlements, { plan, flags, flagKey }),
  };
}
