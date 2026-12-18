'use client';

import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Toaster, showError } from '@/components/ui/toaster';
import { useAuthStore } from '@/store/auth-store';
import { ACCESS_KINDS, classifyError, requestPath } from '@/lib/access-errors';
import { useRequestIssues } from '@/store/request-issues';

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({
    // Every refused request of a page ends up in one place, so the page can say why a block is empty
    // (RequestIssuesBanner). A query that says it itself marks `meta: { quiet: true }`.
    queryCache: new QueryCache({
      onError: (error, query) => {
        const kind = classifyError(error);
        if (!kind || !ACCESS_KINDS.includes(kind) || query.meta?.quiet || typeof window === 'undefined') return;
        useRequestIssues.getState().report(query.queryHash, { kind, pathname: window.location.pathname, request: requestPath(error) });
      },
      onSuccess: (_data, query) => useRequestIssues.getState().resolve(query.queryHash),
    }),
    defaultOptions: {
      // A mutation with its own onError replaces this one.
      mutations: { onError: showError },
      queries: {
        staleTime: 60 * 1000,
        retry: (failureCount, error: any) => {
          if ([401, 403, 404].includes(error?.response?.status)) return false;
          return failureCount < 2;
        },
      },
    },
  }));

  // The cache belongs to one session: start empty when the session ends or its user changes.
  useEffect(() => useAuthStore.subscribe((state, previous) => {
    if (state.user?.id !== previous.user?.id || state.user?.organizationId !== previous.user?.organizationId) {
      queryClient.clear();
      useRequestIssues.setState({ issues: {} });
    }
  }), [queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <Toaster />
    </QueryClientProvider>
  );
}
