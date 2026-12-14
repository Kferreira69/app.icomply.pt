'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { featureFlagsApi, licensingApi } from '@/lib/api';
import { cn } from '@/lib/utils';

/**
 * Features the backoffice opens to one organisation whatever its plan: agreements made to measure, and the CUSTOM
 * licences, which open only what a module, an add-on or one of these exceptions includes.
 */
export function FeatureGrants({ orgId, plan, granted, onChange }: {
  orgId: string; plan: string; granted: { key: string; enabled: boolean; expiresAt?: string | null }[]; onChange: () => void;
}) {
  const t = useTranslations('backofficeLicensing.grants');
  const qc = useQueryClient();
  const { data: flags = [] } = useQuery<any[]>({
    queryKey: ['feature-flags-all'],
    queryFn: () => featureFlagsApi.listAll().then(r => r.data),
  });
  const open = useMutation({
    mutationFn: (v: { key: string; enabled: boolean }) => licensingApi.setClientFlag(orgId, v.key, { enabled: v.enabled }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['entitlements'] }); onChange(); },
  });
  const locale = useLocale();
  // an exception past its date no longer opens anything: it shows as expired and can be given again
  const now = Date.now();
  const past = (g: { expiresAt?: string | null }) => !!g.expiresAt && new Date(g.expiresAt).getTime() <= now;
  const on = new Set(granted.filter(g => g.enabled && !past(g)).map(g => g.key));
  const expired = new Map(granted.filter(g => g.enabled && past(g)).map(g => [g.key, new Date(g.expiresAt as string).toLocaleDateString(locale)]));
  const paid = flags.filter(f => f.requiredPlan !== 'FREE' && f.requiredPlan !== 'DISABLED' && f.isActive);

  return (
    <div className="space-y-2 pt-4">
      <h3 className="text-sm font-semibold text-gray-700">{t('title')}</h3>
      <p className="text-xs text-gray-500">{t('intro')}</p>
      {plan === 'CUSTOM' && <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2">{t('customNote')}</p>}
      {open.isError && <p className="text-xs text-red-600">{t('error')}</p>}
      {paid.map(f => {
        const active = on.has(f.key);
        return (
          <div key={f.key} className={cn('flex items-center gap-3 rounded-lg px-3 py-2', active ? 'bg-blue-50' : 'bg-gray-50')}>
            <div className="flex-1 min-w-0">
              <p className={cn('text-sm', active ? 'font-medium text-gray-900' : 'text-gray-600')}>{f.label}</p>
              <p className="text-[11px] text-gray-400">{f.key} · {t('needs', { plan: f.requiredPlan })}</p>
              {expired.has(f.key) && <p className="text-[11px] font-medium text-amber-700">{t('expired', { date: expired.get(f.key)! })}</p>}
            </div>
            <button
              onClick={() => open.mutate({ key: f.key, enabled: !active })}
              disabled={open.isPending}
              className={cn('px-3 py-1 rounded-lg text-xs font-medium', active ? 'bg-primary text-white' : 'bg-gray-200 text-gray-600 hover:bg-gray-300')}
            >
              {active ? t('remove') : t('give')}
            </button>
          </div>
        );
      })}
    </div>
  );
}
