'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Toaster, showError } from '@/components/ui/toaster';
import { useAuthStore } from '@/store/auth-store';

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: {
      // A mutation with its own onError replaces this one.
      mutations: { onError: showError },
      queries: {
        staleTime: 60 * 1000,
        retry: (failureCount, error: any) => {
          if (error?.response?.status === 401 || error?.response?.status === 403) return false;
          return failureCount < 2;
        },
      },
    },
  }));

  // The cache belongs to one session: start empty when the session ends or its user changes.
  useEffect(() => useAuthStore.subscribe((state, previous) => {
    if (state.user?.id !== previous.user?.id || state.user?.organizationId !== previous.user?.organizationId) {
      queryClient.clear();
    }
  }), [queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <Toaster />
    </QueryClientProvider>
  );
}
