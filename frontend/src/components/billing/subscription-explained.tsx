'use client';

import { useLocale, useTranslations } from 'next-intl';
import { intlLocale } from '@/i18n/format';
import { CalendarDays, RefreshCw, ShoppingCart, XCircle } from 'lucide-react';

export interface SubscriptionSummary {
  enabled: boolean;
  subscribed?: boolean;
  cycle?: 'MONTHLY' | 'ANNUAL';
  rate?: number;
  renewsOn?: string | null;
  licenceEndsOn?: string | null;
  renewalTotal?: number;
  renewalNet?: number;
  items?: { kind: 'plan' | 'module' | 'addon'; key: string; name: string; price: number; endsOn: string | null }[];
  firstPayment?: {
    from: string; to: string; renewsOn: string; days: number; of: number; total: number;
    lines: { reference: string; name: string; unitPrice: number }[];
  } | null;
}

/** Dates and amounts as this screen writes them. Days come as YYYY-MM-DD and are not moved by the time zone. */
export function useBillingText() {
  const locale = intlLocale(useLocale());
  return {
    day: (value: string) => new Date(`${value.slice(0, 10)}T12:00:00Z`).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }),
    money: (n: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' }).format(n),
  };
}

/** What is paid at the moment of paying: today, and then at each renewal. */
export function FirstPayment({ summary }: { summary: SubscriptionSummary }) {
  const t = useTranslations('billing.renewal');
  const { day, money } = useBillingText();
  const first = summary.firstPayment;
  if (!summary.enabled || !first) return null;
  const whole = first.days === first.of;
  const values = { from: day(first.from), to: day(first.to), days: first.days, of: first.of, renews: day(first.renewsOn), renewal: money(summary.renewalTotal ?? 0) };
  return (
    <div className="mt-3 rounded-lg bg-blue-50 border border-blue-100 p-4">
      <p className="text-sm font-semibold text-blue-900">{t('payToday', { amount: money(first.total) })}</p>
      <p className="text-sm text-blue-800 mt-1">{t(whole ? 'payTodayWhole' : 'payTodayPart', values)}</p>
      <ul className="mt-2 space-y-1">
        {first.lines.map((line) => (
          <li key={line.reference} className="flex justify-between gap-3 text-xs text-blue-800">
            <span>{line.name}</span>
            <span className="whitespace-nowrap">{t('plusVat', { amount: money(line.unitPrice) })}</span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-blue-800 mt-2">{t('cancelShort')}</p>
    </div>
  );
}

/** Each thing paid for, what happens to it next, and how buying, renewing and cancelling work. */
export function SubscriptionExplained({ summary }: { summary: SubscriptionSummary }) {
  const t = useTranslations('billing.renewal');
  const { day, money } = useBillingText();
  if (!summary.enabled) return null;
  const items = summary.items ?? [];
  const annual = summary.cycle === 'ANNUAL';
  const renewsOn = summary.renewsOn;
  const how = [
    { icon: ShoppingCart, title: t('buyTitle'), text: t(annual ? 'buyAnnual' : 'buyMonthly') },
    { icon: RefreshCw, title: t('renewTitle'), text: t(annual ? 'renewAnnual' : 'renewMonthly') },
    { icon: XCircle, title: t('cancelTitle'), text: t('cancelText') },
  ];
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
      <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
        <CalendarDays className="w-4 h-4 text-primary" />{t('title')}
      </h2>

      {summary.subscribed && renewsOn && items.length > 0 && (
        <div className="mt-4">
          <ul className="divide-y divide-gray-100">
            {items.map((item) => (
              <li key={`${item.kind}-${item.key}`} className="py-2.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <span className="text-sm text-gray-800">{item.name}</span>
                {item.endsOn
                  ? <span className="text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-lg px-2 py-1">{t('itemEnds', { date: day(item.endsOn) })}</span>
                  : <span className="text-xs text-gray-600">{t('itemRenews', { date: day(renewsOn), price: money(item.price) })}</span>}
              </li>
            ))}
          </ul>
          <p className="text-sm font-medium text-gray-900 mt-3">
            {summary.licenceEndsOn
              ? t('noMoreCharges', { date: day(summary.licenceEndsOn) })
              : t('nextTotal', { date: day(renewsOn), amount: money(summary.renewalTotal ?? 0) })}
          </p>
        </div>
      )}

      <div className="mt-5 grid gap-3">
        {how.map(({ icon: Icon, title, text }) => (
          <div key={title} className="flex gap-3 rounded-lg bg-gray-50 p-3">
            <Icon className="w-4 h-4 text-gray-500 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-gray-900">{title}</p>
              <p className="text-sm text-gray-600 mt-0.5">{text}</p>
            </div>
          </div>
        ))}
      </div>
      <p className="text-xs text-gray-500 mt-3">{t('onInvoices')}</p>
    </div>
  );
}
