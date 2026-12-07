'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { intlLocale } from '@/i18n/format';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { licensingApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/auth-store';
import { BILLING_PATH, seesBilling } from '@/lib/billing-access';

/** Says that a payment is missing, or that access is restricted, and until when. Nothing otherwise. */
export function LicenceBanner() {
  const t = useTranslations('licenceBanner');
  const locale = useLocale();
  const role = useAuthStore((s) => s.user?.role);
  const { data } = useQuery({
    queryKey: ['my-access'],
    queryFn: () => licensingApi.myAccess().then(r => r.data),
    staleTime: 60_000,
    retry: false,
  });

  if (!data?.reason) return null;
  // a suspension set by hand is only mentioned where it actually restricts something
  if (data.reason === 'STATUS' && !data.enforced) return null;

  const restricted = data.enforced && data.level !== 'FULL';
  const day = (value?: string | null) => value
    ? new Date(value).toLocaleDateString(intlLocale(locale), { day: '2-digit', month: '2-digit', year: 'numeric' })
    : '—';
  let message = t('paymentFailed');
  if (data.reason === 'STATUS') {
    message = t('inactive');
  } else if (data.enforced && data.level === 'BLOCKED') {
    message = t('blocked');
  } else if (data.enforced && data.level === 'READ_ONLY') {
    message = t('readOnly', { date: day(data.suspendAt) });
  } else if (data.enforced && data.readOnlyAt) {
    message = t('failedThenReadOnly', { date: day(data.readOnlyAt) });
  }

  return (
    <div role="alert" className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 px-6 py-2.5 text-sm border-b',
      restricted ? 'bg-red-50 border-red-100 text-red-800' : 'bg-amber-50 border-amber-100 text-amber-900')}>
      <AlertTriangle className="w-4 h-4 flex-shrink-0" />
      <span>{message}</span>
      {seesBilling(role)
        ? <Link href={BILLING_PATH} className="font-medium underline">{t('viewBilling')}</Link>
        : <span className="font-medium">{t('askAdmin')}</span>}
    </div>
  );
}
