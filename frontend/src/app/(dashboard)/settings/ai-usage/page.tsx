'use client';

import { useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Brain, Zap, TrendingUp, Database, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useLocale, useTranslations } from 'next-intl';
import { intlLocale } from '@/i18n/format';
import { api } from '@/lib/api';
import { OwnAiKeyCard } from './own-ai-key';
import { AiBalanceCard } from './ai-balance-card';
import { useAiBalance } from '@/components/ai/ai-balance';
import { useEntitlements } from '@/hooks/use-entitlements';

// Fetch AI usage stats from the backend
const aiUsageApi = {
  getUsage: () => api.get('/ai-usage'),
};

interface AiUsage {
  totalTokens: number;
  inputTokens: number;
  outputTokens: number;
  requestCount: number;
  /** what the requests took from the prepaid balance */
  chargedEur: number;
  byEndpoint: { endpoint: string; tokens: number; requests: number; chargedEur: number }[];
}

/** How the person came back from the payment page: "success", "cancelled" or nothing. */
const noChange = () => () => {};
const packReturn = () => new URLSearchParams(window.location.search).get('pack');

/** The features the server counts; anything else is shown as it comes. */
const FEATURES = ['chat', 'generate-policy', 'gap-analysis', 'audit-prep'];

export default function AiUsagePage() {
  const t = useTranslations('aiUsage');
  const numberLocale = intlLocale(useLocale());
  const { locked, entitlementsPending, flagsPending } = useEntitlements();
  // The key belongs to the AI assistant: a plan that does not include it has nothing to set here.
  const hasAssistant = !entitlementsPending && !flagsPending && !locked('ai_assistant');
  const { data: stats, isLoading } = useQuery<AiUsage>({
    queryKey: ['ai-usage'],
    queryFn: () => aiUsageApi.getUsage().then(r => r.data),
  });
  const { data: balance } = useAiBalance();
  const returned = useSyncExternalStore(noChange, packReturn, () => null);
  // with a prepaid balance the customer reads euros and requests, not tokens
  const prepaid = !!balance?.enabled && !balance.ownKey;
  const money = (n: number) => new Intl.NumberFormat(numberLocale, { style: 'currency', currency: 'EUR' }).format(n);

  return (
    <div className="max-w-2xl space-y-6">
      {prepaid && balance && <AiBalanceCard balance={balance} returned={returned} />}
      {hasAssistant && <OwnAiKeyCard />}

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-xl bg-violet-50 flex items-center justify-center"><Brain className="w-5 h-5 text-violet-600" /></div>
          <div>
            <h2 className="text-base font-semibold text-gray-900">{t('title')}</h2>
            <p className="text-xs text-gray-500">{t(prepaid ? 'subtitlePrepaid' : 'subtitle')}</p>
          </div>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-violet-600" /></div>
        ) : !stats ? (
          // without an answer there is nothing to show: zeros would read as "nothing was used"
          <p className="text-sm text-gray-500 py-4">{t('loadError')}</p>
        ) : (
          <div className="space-y-5">
            {/* Stats grid */}
            <div className="grid grid-cols-2 gap-4">
              {(prepaid ? [
                { label: t('requests'),    value: stats.requestCount.toLocaleString(numberLocale), icon: Zap,        color: 'bg-blue-50 text-blue-600' },
                { label: t('spent'),       value: money(stats.chargedEur),                         icon: Brain,      color: 'bg-amber-50 text-amber-600' },
              ] : [
                { label: t('totalTokens'), value: stats.totalTokens.toLocaleString(numberLocale),  icon: Database,   color: 'bg-violet-50 text-violet-600' },
                { label: t('requests'),    value: stats.requestCount.toLocaleString(numberLocale), icon: Zap,        color: 'bg-blue-50 text-blue-600' },
                { label: t('inputTokens'), value: stats.inputTokens.toLocaleString(numberLocale),  icon: TrendingUp, color: 'bg-green-50 text-green-600' },
                { label: t('outputTokens'), value: stats.outputTokens.toLocaleString(numberLocale), icon: Brain,     color: 'bg-amber-50 text-amber-600' },
              ]).map(s => (
                <div key={s.label} className="bg-gray-50 rounded-xl p-4">
                  <div className={cn('w-8 h-8 rounded-lg flex items-center justify-center mb-2', s.color)}>
                    <s.icon className="w-4 h-4" />
                  </div>
                  <p className="text-2xl font-bold text-gray-900">{s.value}</p>
                  <p className="text-xs text-gray-500 mt-0.5">{s.label}</p>
                </div>
              ))}
            </div>

            {/* By endpoint */}
            {stats.byEndpoint.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">{t('byFeature')}</p>
                <div className="space-y-2">
                  {stats.byEndpoint.map((e) => (
                    <div key={e.endpoint} className="flex items-center justify-between py-2 border-b border-gray-50">
                      <span className="text-sm text-gray-700">{FEATURES.includes(e.endpoint) ? t(`feature.${e.endpoint}`) : e.endpoint}</span>
                      <span className="text-sm font-semibold text-gray-900">{prepaid ? money(e.chargedEur) : t('tokens', { count: e.tokens.toLocaleString(numberLocale) })}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {stats.requestCount === 0 && (
              <div className="flex items-start gap-3 p-4 rounded-xl border bg-blue-50 border-blue-100">
                <Brain className="w-5 h-5 text-blue-500 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-blue-900">{t('noUsageTitle')}</p>
                  <p className="text-xs text-blue-700 mt-1">{t('noUsageText')}</p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
