'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Wallet, Loader2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { intlLocale } from '@/i18n/format';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/download';
import { cn } from '@/lib/utils';
import type { AiBalance, AiCreditRow } from '@/components/ai/ai-balance';

const BAR = { OK: 'bg-violet-600', LOW: 'bg-amber-500', CRITICAL: 'bg-orange-600', EMPTY: 'bg-red-600' };

/** The organisation's prepaid AI balance: how much is left and, for administrators, the packs to buy. */
export function AiBalanceCard({ balance, returned }: { balance: AiBalance; returned: string | null }) {
  const t = useTranslations('aiBalance');
  const locale = intlLocale(useLocale());
  const [error, setError] = useState<string | null>(null);
  const money = (n: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' }).format(n);
  const day = (d: string) => new Date(d).toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' });

  const buy = useMutation({
    mutationFn: (amount: number) => api.post('/licensing/stripe/ai-pack', { amount }).then((r) => r.data as { url?: string }),
    onMutate: () => setError(null),
    onSuccess: (session) => {
      if (session.url) window.location.assign(session.url);
      else setError(t('buyError'));
    },
    onError: async (e) => setError((await errorMessage(e)) ?? t('buyError')),
  });

  const state = balance.state ?? 'OK';
  const percent = balance.percentUsed ?? 0;
  const admin = balance.availableEur !== undefined;
  const creditState = (c: AiCreditRow) =>
    c.cancelledAt ? t('creditCancelled') : new Date(c.expiresAt) <= new Date() ? t('creditExpired') : t('creditValid', { date: day(c.expiresAt) });

  return (
    <section className="bg-white rounded-xl border border-gray-100 shadow-sm p-6 space-y-5" aria-labelledby="ai-balance-title">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-violet-50 flex items-center justify-center"><Wallet className="w-5 h-5 text-violet-600" /></div>
        <div>
          <h2 id="ai-balance-title" className="text-base font-semibold text-gray-900">{t('title')}</h2>
          <p className="text-xs text-gray-500">{t('subtitle')}</p>
        </div>
      </div>

      {returned === 'success' && <p role="status" className="text-sm rounded-xl bg-green-50 text-green-800 px-3.5 py-2.5">{t('returnedSuccess')}</p>}
      {returned === 'cancelled' && <p role="status" className="text-sm rounded-xl bg-gray-100 text-gray-600 px-3.5 py-2.5">{t('returnedCancelled')}</p>}

      <div>
        {admin && (
          <p className="text-3xl font-bold text-gray-900" data-testid="ai-balance-available">{money(balance.availableEur!)}</p>
        )}
        <div
          className="mt-2 h-2 rounded-full bg-gray-100 overflow-hidden"
          role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={t('used', { percent })}
        >
          <div className={cn('h-full rounded-full', BAR[state])} style={{ width: `${percent}%` }} />
        </div>
        <div className="mt-1.5 flex flex-wrap justify-between gap-x-4 text-xs text-gray-500">
          <span>{t('used', { percent })}</span>
          {balance.nextExpiry && <span>{t('nextExpiry', { date: day(balance.nextExpiry) })}</span>}
        </div>
        {state !== 'OK' && (
          <p className={cn('mt-3 text-sm', state === 'EMPTY' ? 'text-red-700' : 'text-amber-800')}>
            {t(state === 'EMPTY' ? (admin ? 'emptyAdmin' : 'emptyUser') : (admin ? 'lowAdmin' : 'lowUser'))}
          </p>
        )}
      </div>

      {admin && (
        <div>
          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">{t('packsTitle')}</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            {(balance.packs ?? []).map((amount) => (
              <div key={amount} className="rounded-xl border border-gray-100 bg-gray-50 p-4 flex flex-col gap-3">
                <div>
                  <p className="text-xl font-bold text-gray-900">{money(amount)}</p>
                  <p className="text-xs text-gray-500 mt-0.5">{t('packTerms', { months: balance.validityMonths ?? 12 })}</p>
                </div>
                {balance.canBuyOnline && (
                  <button
                    type="button"
                    disabled={buy.isPending}
                    onClick={() => buy.mutate(amount)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-violet-600 text-white text-sm font-medium px-3 py-2 hover:bg-violet-700 disabled:opacity-60"
                  >
                    {buy.isPending && buy.variables === amount && <Loader2 className="w-4 h-4 animate-spin" />}
                    {t('buy')}
                  </button>
                )}
              </div>
            ))}
          </div>
          {!balance.canBuyOnline && <p className="mt-3 text-xs text-gray-500">{t('buyByContact')}</p>}
          {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
        </div>
      )}

      {admin && (balance.credits?.length ?? 0) > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">{t('historyTitle')}</h3>
          <ul className="divide-y divide-gray-50">
            {balance.credits!.map((c) => (
              <li key={c.id} className="py-2 flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
                <span className="text-gray-700">{t(`kind.${c.kind}`)} · {money(c.amount)} <span className="text-xs text-gray-400">{day(c.createdAt)}</span></span>
                <span className="text-xs text-gray-500">{t('creditLeft', { amount: money(c.remaining) })} · {creditState(c)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
