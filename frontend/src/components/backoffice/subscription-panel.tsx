'use client';

import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { licensingApi } from '@/lib/api';
import { useBillingText, type SubscriptionSummary } from '@/components/billing/subscription-explained';

type Kind = 'licence' | 'module' | 'addon';

/** The day before a YYYY-MM-DD date. */
const before = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** Buying and cancelling between renewals, for one client. Every action says what will happen and asks first. */
export function SubscriptionPanel({ orgId }: { orgId: string }) {
  const t = useTranslations('backofficeLicensing.stripeSub');
  const { day, money } = useBillingText();
  const qc = useQueryClient();
  const { data: summary, isError } = useQuery<SubscriptionSummary>({
    queryKey: ['client-subscription', orgId],
    queryFn: () => licensingApi.clientSubscription(orgId).then((r) => r.data),
  });
  const ready = !!summary?.enabled && !!summary.subscribed;
  const toCharge = useQuery({
    queryKey: ['client-to-charge', orgId],
    queryFn: () => licensingApi.clientToCharge(orgId).then((r) => r.data),
    enabled: ready,
    retry: false,
  });
  const refresh = () => {
    for (const key of ['client-subscription', 'client-to-charge', 'license', 'billing-preview']) qc.invalidateQueries({ queryKey: [key, orgId] });
    qc.invalidateQueries({ queryKey: ['license-clients'] });
  };
  const charge = useMutation({ mutationFn: (total: number) => licensingApi.clientCharge(orgId, total), onSettled: refresh });
  const change = useMutation({
    mutationFn: (v: { action: 'cancel' | 'keep'; kind: Kind; key?: string }) => v.action === 'cancel'
      ? licensingApi.clientCancel(orgId, v.kind, v.key)
      : licensingApi.clientKeep(orgId, v.kind, v.key),
    onSettled: refresh,
  });

  if (isError) return <p className="text-sm text-red-600">{t('loadError')}</p>;
  if (!summary?.enabled) return null;

  const renewsOn = summary.renewsOn;
  const busy = charge.isPending || change.isPending;
  const failed = charge.error ?? change.error ?? toCharge.error;
  const lastDay = renewsOn ? day(before(renewsOn)) : '';
  const part = toCharge.data;

  return (
    <div className="border-t border-gray-100 pt-5">
      <h3 className="text-sm font-semibold text-gray-700 mb-3">{t('title')}</h3>
      {!summary.subscribed || !renewsOn ? (
        <p className="text-xs text-gray-500">{t('notYet')}</p>
      ) : (
        <div className="space-y-4">
          <ul className="divide-y divide-gray-100 rounded-lg border border-gray-100">
            {(summary.items ?? []).map((item) => (
              <li key={`${item.kind}-${item.key}`} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm text-gray-800">{item.name}</p>
                  <p className={item.endsOn ? 'text-xs text-amber-700' : 'text-xs text-gray-500'}>
                    {item.endsOn ? t('ends', { date: day(item.endsOn) }) : t('renews', { date: day(renewsOn), price: money(item.price) })}
                  </p>
                </div>
                {item.kind !== 'plan' && !summary.licenceEndsOn && (item.endsOn ? (
                  <button type="button" disabled={busy} className="text-xs font-medium text-primary hover:underline disabled:opacity-50"
                    onClick={() => window.confirm(t('keepConfirm', { name: item.name, date: day(renewsOn) })) && change.mutate({ action: 'keep', kind: item.kind as Kind, key: item.key })}>
                    {t('keep')}
                  </button>
                ) : (
                  <button type="button" disabled={busy} className="text-xs font-medium text-red-600 hover:underline disabled:opacity-50"
                    onClick={() => window.confirm(t('cancelConfirm', { name: item.name, date: lastDay })) && change.mutate({ action: 'cancel', kind: item.kind as Kind, key: item.key })}>
                    {t('cancel')}
                  </button>
                ))}
              </li>
            ))}
          </ul>

          {part?.lines?.length > 0 ? (
            <div className="rounded-lg bg-amber-50 border border-amber-100 p-3">
              <p className="text-sm font-medium text-amber-900">{t('toChargeTitle', { date: day(part.renewsOn) })}</p>
              <ul className="mt-2 space-y-1">
                {part.lines.map((line: any) => (
                  <li key={line.reference} className="flex justify-between gap-3 text-xs text-amber-900">
                    <span>{line.name}</span>
                    <span className="whitespace-nowrap">{t('plusVat', { amount: money(line.unitPrice) })}</span>
                  </li>
                ))}
              </ul>
              <button type="button" disabled={busy}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-primary text-white px-3 py-2 text-xs font-medium disabled:opacity-50"
                onClick={() => window.confirm(t('chargeConfirm', { amount: money(part.total), from: day(part.from), to: day(part.to), days: part.days, of: part.of, renews: day(part.renewsOn) })) && charge.mutate(part.total)}>
                {charge.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {t('chargeButton', { amount: money(part.total) })}
              </button>
            </div>
          ) : part ? (
            <p className="text-xs text-gray-500">{t('nothingToCharge')}</p>
          ) : null}

          {summary.licenceEndsOn ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-amber-700">{t('licenceEnds', { date: day(summary.licenceEndsOn) })}</p>
              <button type="button" disabled={busy} className="text-xs font-medium text-primary hover:underline disabled:opacity-50"
                onClick={() => window.confirm(t('keepLicenceConfirm', { date: day(renewsOn) })) && change.mutate({ action: 'keep', kind: 'licence' })}>
                {t('keepLicence')}
              </button>
            </div>
          ) : (
            <button type="button" disabled={busy} className="text-xs font-medium text-red-600 hover:underline disabled:opacity-50"
              onClick={() => window.confirm(t('cancelLicenceConfirm', { date: lastDay })) && change.mutate({ action: 'cancel', kind: 'licence' })}>
              {t('cancelLicence')}
            </button>
          )}
        </div>
      )}
      {failed && (
        <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2 mt-3">{(failed as any)?.response?.data?.message ?? t('error')}</p>
      )}
    </div>
  );
}
