'use client';

import Link from 'next/link';
import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { cn } from '@/lib/utils';

export type AiBalanceState = 'OK' | 'LOW' | 'CRITICAL' | 'EMPTY';

export interface AiCreditRow {
  id: string;
  kind: 'PACK' | 'MANUAL' | 'COURTESY';
  amount: number;
  remaining: number;
  expiresAt: string;
  cancelledAt: string | null;
  createdAt: string;
}

/** What GET /ai-usage/balance answers. The amounts, packs and credits only come for administrators. */
export interface AiBalance {
  enabled: boolean;
  ownKey?: boolean;
  state?: AiBalanceState;
  percentUsed?: number;
  availableEur?: number;
  nextExpiry?: string | null;
  packs?: number[];
  validityMonths?: number;
  canBuyOnline?: boolean;
  credits?: AiCreditRow[];
}

const KEY = ['ai-balance'];

export function useAiBalance() {
  return useQuery<AiBalance>({
    queryKey: KEY,
    queryFn: () => api.get('/ai-usage/balance').then((r) => r.data),
    staleTime: 60_000,
    retry: false,
  });
}

/** To call after a request to the AI, answered or refused: the balance may have changed. */
export function useRefreshAiBalance() {
  const client = useQueryClient();
  return useCallback(() => { void client.invalidateQueries({ queryKey: KEY }); }, [client]);
}

/** Shown where the AI is used, only when the prepaid balance is close to the end or at the end. */
export function AiBalanceNotice({ className }: { className?: string }) {
  const t = useTranslations('aiBalance.notice');
  const isAdmin = useAuthStore((s) => s.user?.role === 'ADMIN');
  const { data } = useAiBalance();
  if (!data?.enabled || data.ownKey || !data.state || data.state === 'OK') return null;

  const empty = data.state === 'EMPTY';
  return (
    <div
      role="status"
      className={cn(
        'flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm',
        empty ? 'border-red-200 bg-red-50 text-red-800' : 'border-amber-200 bg-amber-50 text-amber-900',
        className,
      )}
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
      <p>
        {empty
          ? t(isAdmin ? 'emptyAdmin' : 'emptyUser')
          : t(isAdmin ? 'lowAdmin' : 'lowUser', { percent: data.percentUsed ?? 0 })}
        {isAdmin && (
          <> <Link href="/settings/ai-usage" className="font-semibold underline">{t('buy')}</Link></>
        )}
      </p>
    </div>
  );
}
