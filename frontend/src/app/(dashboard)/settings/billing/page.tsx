'use client';

import { useState, useSyncExternalStore } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { intlLocale } from '@/i18n/format';
import { useQuery, useMutation } from '@tanstack/react-query';
import { licensingApi, usersApi } from '@/lib/api';
import {
  Loader2, Check, Mail, FileText, CreditCard, Package,
  ExternalLink, Users, HardDrive,
  CheckCircle, ChevronDown, ChevronUp, Clock, AlertTriangle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { FirstPayment, SubscriptionExplained } from '@/components/billing/subscription-explained';

// ── Constants ─────────────────────────────────────────────────

const PLAN_GRADIENT: Record<string, string> = {
  FREE:         'from-gray-500  to-gray-600',
  STARTER:      'from-blue-500  to-blue-600',
  PROFESSIONAL: 'from-blue-600  to-indigo-700',
  ENTERPRISE:   'from-purple-600 to-purple-800',
  CUSTOM:       'from-amber-500 to-amber-600',
};

const STATUS_STYLE: Record<string, string> = {
  ACTIVE:    'text-green-700 bg-green-100',
  TRIAL:     'text-blue-700 bg-blue-100',
  SUSPENDED: 'text-orange-700 bg-orange-100',
  CANCELLED: 'text-red-700 bg-red-100',
  PAST_DUE:  'text-orange-700 bg-orange-100',
  EXPIRED:   'text-gray-600 bg-gray-100',
};

const INVOICE_STATUS: Record<string, string> = {
  DRAFT:     'text-gray-600 bg-gray-100',
  SENT:      'text-blue-600 bg-blue-100',
  PAID:      'text-green-600 bg-green-100',
  OVERDUE:   'text-red-600 bg-red-100',
  CANCELLED: 'text-gray-400 bg-gray-50',
};

// labels are in the messages (namespace `billing`); these are the codes that have one
const MODULES = [
  'dashboard', 'diagnostic', 'projects', 'risks', 'evidence', 'audits', 'capa', 'reports', 'policies', 'gdpr', 'nis2',
  'dora', 'soa', 'vendors', 'whistleblow', 'hr_compliance', 'ai_governance', 'aiAssistant', 'trustCenter', 'excelImport', 'translations',
];
const DESCRIBED_PLANS = ['FREE', 'STARTER', 'PROFESSIONAL', 'ENTERPRISE'];
const EVENT_TYPES = [
  'CREATED', 'UPGRADED', 'DOWNGRADED', 'RENEWED', 'SUSPENDED', 'REACTIVATED', 'CANCELLED', 'PAYMENT_SUCCEEDED', 'PAYMENT_FAILED',
];

// ─────────────────────────────────────────────────────────────

export default function BillingPage() {
  const t = useTranslations('billing');
  const numberLocale = intlLocale(useLocale());
  const formatDate = (value?: string | null) => value
    ? new Date(value).toLocaleDateString(numberLocale, { day: '2-digit', month: '2-digit', year: 'numeric' })
    : '—';
  const moduleName = (key: string) => (MODULES.includes(key) ? t(`module.${key}`) : key);
  const [showDisabled, setShowDisabled] = useState(false);
  // how Stripe sent the customer back, when it did
  const search = useSyncExternalStore(() => () => {}, () => window.location.search, () => '');
  const query = new URLSearchParams(search);
  const returned = query.get('success') ? 'success' : query.get('cancelled') ? 'cancelled' : null;

  const { data: license, isLoading } = useQuery({
    queryKey: ['my-license'],
    queryFn: () => licensingApi.myLicense().then(r => r.data),
  });
  const { data: addons = [] } = useQuery({
    queryKey: ['my-addons'],
    queryFn: () => licensingApi.myAddons().then(r => r.data),
  });
  const { data: events = [] } = useQuery({
    queryKey: ['my-events'],
    queryFn: () => licensingApi.myEvents().then(r => r.data),
  });
  const { data: catalogue } = useQuery({
    queryKey: ['licence-catalogue'],
    queryFn: () => licensingApi.catalogue().then(r => r.data),
  });

  const { data: preview } = useQuery({
    queryKey: ['my-billing-preview'],
    queryFn: () => licensingApi.myBillingPreview().then(r => r.data),
  });

  // What is paid today, when it renews and until when a cancelled item can be used.
  const { data: subscription } = useQuery({
    queryKey: ['my-subscription'],
    queryFn: () => licensingApi.mySubscription().then(r => r.data),
    retry: false,
  });

  // The limit that applies (the number kept in the licence is not it for every plan).
  const { data: seats } = useQuery({
    queryKey: ['user-seats'],
    queryFn: () => usersApi.seats().then(r => r.data),
    retry: false,
  });
  const { data: payment } = useQuery({
    queryKey: ['my-payment'],
    queryFn: () => licensingApi.myPayment().then(r => r.data),
  });

  const checkoutMutation = useMutation({
    mutationFn: () => licensingApi.stripeCheckout().then(r => r.data),
    onSuccess: (data) => { if (data.url) window.location.href = data.url; },
  });

  const portalMutation = useMutation({
    mutationFn: () => licensingApi.stripePortal().then(r => r.data),
    onSuccess: (data) => { if (data.url) window.open(data.url, '_blank'); },
  });

  if (isLoading) return (
    <div className="flex items-center justify-center h-48">
      <Loader2 className="w-8 h-8 animate-spin text-primary" />
    </div>
  );

  if (!license) return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-10 text-center max-w-lg mx-auto">
      <FileText className="w-10 h-10 text-gray-300 mx-auto mb-3" />
      <p className="text-gray-500 text-sm">{t('noLicenseText')}</p>
      <a href="mailto:support@icomply.pt" className="inline-flex items-center gap-1.5 mt-4 text-sm font-medium text-primary hover:underline">
        {/* i18n-ignore */}
        support@icomply.pt →
      </a>
    </div>
  );

  const isAnnual        = license.billingCycle === 'ANNUAL' || license.billingCycle === 'MULTI_YEAR';
  const enabledModules  = (license.modules || []).filter((m: any) => m.enabled);
  const disabledModules = (license.modules || []).filter((m: any) => !m.enabled);
  // as anuladas (testes, enganos) não interessam ao cliente
  const invoices        = (license.invoices || []).filter((i: any) => i.status !== 'CANCELLED');
  const activeAddons    = (addons as any[]).filter(a => a.enabled);
  const expiredAddons   = (addons as any[]).filter(a => a.expired);
  const lines           = (preview?.lines ?? []) as { reference: string; name: string; qty: number; unitPrice: number }[];
  // with a running subscription, what will be charged is what renews: a cancelled item is paid for and ends
  const running         = !!subscription?.enabled && !!subscription.subscribed;
  const subtotal        = Number((running ? subscription.renewalNet : preview?.subtotal) ?? 0);
  const money           = (n: number) => new Intl.NumberFormat(numberLocale, { style: 'currency', currency: 'EUR' }).format(Number(n));
  const cycle           = isAnnual ? 'annual' : 'monthly';
  const hasStripe       = !!payment?.portal;
  const errorOf         = (e: unknown) => (e as any)?.response?.data?.message as string | undefined;

  return (
    <div className="max-w-2xl space-y-6">

      {returned === 'success' && (
        <div className="flex items-start gap-3 bg-green-50 border border-green-100 rounded-xl p-4 text-sm text-green-800">
          <CheckCircle className="w-5 h-5 flex-shrink-0" />
          <span>{t('returnedSuccess')}</span>
        </div>
      )}
      {returned === 'cancelled' && (
        <div className="bg-gray-100 rounded-xl p-4 text-sm text-gray-600">{t('returnedCancelled')}</div>
      )}

      {/* ── Plan card ─────────────────────────────────────────── */}
      <div className={cn('rounded-xl p-6 text-white bg-gradient-to-br', PLAN_GRADIENT[license.plan] ?? 'from-primary to-primary/80')}>
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <p className="text-white/60 text-xs uppercase tracking-widest mb-1">{t('subscription')}</p>
            <p className="text-3xl font-bold tracking-tight">{license.plan}</p>
            {DESCRIBED_PLANS.includes(license.plan) && (
              <p className="text-white/70 text-sm mt-1">{t(`planDesc.${license.plan}`)}</p>
            )}
          </div>
          <span className={cn('text-xs px-2.5 py-1 rounded-full font-medium', STATUS_STYLE[license.status] ?? 'text-white/80 bg-white/20')}>
            {STATUS_STYLE[license.status] ? t(`licenseStatus.${license.status}`) : license.status}
          </span>
        </div>

        <div className="flex flex-wrap gap-x-6 gap-y-1.5 text-sm text-white/75">
          <span className="flex items-center gap-1.5"><Clock className="w-3.5 h-3.5" />{isAnnual && license.commitmentYears ? t('commitment', { cycle: t('cycleAnnual'), years: license.commitmentYears }) : t(isAnnual ? 'cycleAnnual' : 'cycleMonthly')}</span>
          {seats && (
            <span className="flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              {seats.limit === null ? t('usersUnlimited') : t('users', { count: seats.limit })}
            </span>
          )}
          {/* i18n-ignore */}
          <span className="flex items-center gap-1.5"><HardDrive className="w-3.5 h-3.5" />{license.maxStorageGb ?? 5} GB</span>
        </div>

        {license.trialEndsAt && license.status === 'TRIAL' && (
          <div className="mt-3 flex items-center gap-2 text-yellow-200 text-sm bg-yellow-900/30 rounded-lg px-3 py-2">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            {t('trialEnds', { date: formatDate(license.trialEndsAt) })}
          </div>
        )}

        {subtotal > 0 && (
          <div className="mt-4 pt-4 border-t border-white/20 flex items-end justify-between">
            <div>
              <p className="text-white/60 text-xs">{t('subscriptionTotal')}</p>
              <p className="text-xl font-semibold">
                {money(subtotal)}<span className="text-sm font-normal text-white/60">/{t(isAnnual ? 'year' : 'month')}</span>
              </p>
            </div>
            {hasStripe && (
              <button onClick={() => portalMutation.mutate()} disabled={portalMutation.isPending}
                className="flex items-center gap-1.5 bg-white/20 hover:bg-white/30 px-3 py-2 rounded-lg text-sm text-white transition-colors">
                {portalMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />}
                {t('managePayment')}
                <ExternalLink className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Pagamento online ─────────────────────────────────── */}
      {payment?.canPay && (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
          <h2 className="text-base font-semibold text-gray-900">{t('payTitle')}</h2>
          {subscription?.enabled && subscription.firstPayment ? (
            <FirstPayment summary={subscription} />
          ) : (
            <p className="text-sm text-gray-600 mt-1">
              {preview?.total ? t('payTextTotal', { cycle, total: money(preview.total) }) : t('payText', { cycle })}
            </p>
          )}
          <button onClick={() => checkoutMutation.mutate()} disabled={checkoutMutation.isPending}
            className="mt-4 inline-flex items-center gap-1.5 bg-primary text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-primary/90 disabled:opacity-50">
            {checkoutMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />}
            {t('payButton')}
          </button>
          {checkoutMutation.isError && (
            <p className="text-sm text-red-600 mt-2">{errorOf(checkoutMutation.error) || t('checkoutError')}</p>
          )}
        </div>
      )}
      {payment?.reason && !payment.canPay && !payment.hasSubscription && (
        <p className="text-sm text-gray-500 bg-gray-100 rounded-xl p-4">{payment.reason}</p>
      )}
      {portalMutation.isError && (
        <p className="text-sm text-red-600">{errorOf(portalMutation.error) || t('portalError')}</p>
      )}

      {/* ── Comprar, renovar e cancelar ──────────────────────── */}
      {subscription && <SubscriptionExplained summary={subscription} />}

      {/* ── O que é faturado ─────────────────────────────────── */}
      {lines.length > 0 && !running && (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
          <h2 className="text-base font-semibold text-gray-900 mb-1">{t('detailTitle')}</h2>
          <p className="text-xs text-gray-400 mb-3">
            {t('billedEach', { cycle })}
            {preview?.nextBillingDate ? ` · ${t('nextInvoice', { date: formatDate(preview.nextBillingDate) })}` : ''}
          </p>
          <div className="space-y-1.5">
            {lines.map(l => (
              <div key={l.reference} className="flex justify-between gap-3 text-sm text-gray-700">
                <span>{l.name}</span>
                <span className="whitespace-nowrap">{money(l.qty * l.unitPrice)}</span>
              </div>
            ))}
          </div>
          <div className="mt-3 pt-3 border-t border-gray-100 text-right">
            <p className="text-xs text-gray-500">{t('vat', { rate: preview.taxRate, amount: money(preview.taxAmount) })}</p>
            <p className="text-sm font-bold text-gray-900">{t('totalAmount', { amount: money(preview.total) })}</p>
          </div>
        </div>
      )}

      {/* ── Active modules ────────────────────────────────────── */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
        <h2 className="text-base font-semibold text-gray-900 mb-4">{t('activeModules', { count: enabledModules.length })}</h2>
        {enabledModules.length === 0 ? (
          <p className="text-sm text-gray-400">{t('noActiveModules')}</p>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {enabledModules.map((mod: any) => (
              <div key={mod.module} className="flex items-center gap-2 px-3 py-2.5 bg-green-50 rounded-lg border border-green-100">
                <Check className="w-3.5 h-3.5 text-green-600 flex-shrink-0" />
                <span className="text-sm text-gray-700 truncate flex-1">{moduleName(mod.module)}</span>
              </div>
            ))}
          </div>
        )}

        {disabledModules.length > 0 && (
          <div className="mt-3">
            <button onClick={() => setShowDisabled(p => !p)} className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600">
              {showDisabled ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              {t(showDisabled ? 'hideInactive' : 'showInactive', { count: disabledModules.length })}
            </button>
            {showDisabled && (
              <div className="grid grid-cols-2 gap-2 mt-2">
                {disabledModules.map((mod: any) => (
                  <div key={mod.module} className="flex items-center gap-2 px-3 py-2.5 bg-gray-50 rounded-lg border border-gray-100 opacity-60">
                    <span className="w-3.5 h-3.5 rounded-full border-2 border-gray-300 flex-shrink-0" />
                    <span className="text-sm text-gray-400 truncate">{moduleName(mod.module)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Add-ons ───────────────────────────────────────────── */}
      {activeAddons.length + expiredAddons.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
          <h2 className="text-base font-semibold text-gray-900 mb-4">{t('activeAddons')}</h2>
          <div className="space-y-2">
            {activeAddons.map((addon: any) => {
              const info = catalogue?.addons?.find((a: any) => a.key === addon.addonKey);
              return (
                <div key={addon.addonKey} className="flex items-center gap-3 px-3 py-2.5 bg-violet-50 rounded-lg border border-violet-100">
                  <Package className="w-4 h-4 text-violet-600 flex-shrink-0" />
                  <span className="text-sm text-gray-700 flex-1">{info?.label || addon.addonKey}</span>
                  <span className="text-xs text-violet-600 bg-violet-100 px-2 py-0.5 rounded-full">{addon.expiresAt ? t('renewal.activeUntil', { date: formatDate(addon.expiresAt) }) : t('addonActive')}</span>
                </div>
              );
            })}
            {expiredAddons.map((addon: any) => (
              <div key={addon.addonKey} className="flex items-center gap-3 px-3 py-2.5 bg-amber-50 rounded-lg border border-amber-100">
                <Package className="w-4 h-4 text-amber-600 flex-shrink-0" />
                <span className="text-sm text-gray-700 flex-1">{catalogue?.addons?.find((a: any) => a.key === addon.addonKey)?.label || addon.addonKey}</span>
                <span className="text-xs text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">{t('addonExpiredOn', { date: formatDate(addon.expiresAt) })}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Invoice history ───────────────────────────────────── */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <h2 className="text-base font-semibold text-gray-900">{t('invoicesReceipts')}</h2>
          {hasStripe && (
            <button onClick={() => portalMutation.mutate()} disabled={portalMutation.isPending}
              className="flex items-center gap-1 text-xs text-primary hover:underline">
              <ExternalLink className="w-3.5 h-3.5" /> {t('paymentPortal')}
            </button>
          )}
        </div>
        {invoices.length === 0 ? (
          <div className="px-6 py-8 text-center text-sm text-gray-400">{t('noInvoicesShort')}</div>
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100">
                {[t('invoiceDate'), t('invoiceDesc'), t('invoiceAmount'), t('reference'), t('invoiceStatus')].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv: any) => (
                <tr key={inv.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm text-gray-600 whitespace-nowrap">{formatDate(inv.createdAt)}</td>
                  <td className="px-4 py-3 text-sm text-gray-700 max-w-[160px] truncate">
                    {inv.description || (inv.periodStart ? `${formatDate(inv.periodStart)} → ${formatDate(inv.periodEnd)}` : '—')}
                  </td>
                  <td className="px-4 py-3 text-sm font-semibold text-gray-900 whitespace-nowrap">{money(inv.totalAmount)}</td>
                  <td className="px-4 py-3 text-xs text-gray-400">
                    {inv.moloniDocNo && <span className="block text-blue-600">{t('invoiceNo', { number: String(inv.moloniDocNo) })}</span>}
                    {inv.moloniReceiptNo && <span className="block text-green-600">{t('receiptNo', { number: String(inv.moloniReceiptNo) })}</span>}
                    {/* i18n-ignore */}
                    {inv.pdfUrl && <a href={inv.pdfUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline">PDF</a>}
                  </td>
                  <td className="px-4 py-3">
                    <span className={cn('text-xs px-2 py-1 rounded-full font-medium', INVOICE_STATUS[inv.status] ?? 'text-gray-500 bg-gray-100')}>
                      {INVOICE_STATUS[inv.status] ? t(`invoiceState.${inv.status}`) : inv.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>

      {/* ── Subscription events ───────────────────────────────── */}
      {(events as any[]).length > 0 && (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
          <h2 className="text-base font-semibold text-gray-900 mb-4">{t('historyTitle')}</h2>
          <div className="space-y-2">
            {(events as any[]).slice(0, 10).map((ev: any) => (
              <div key={ev.id} className="flex items-center gap-3 text-sm">
                <div className={cn('w-2 h-2 rounded-full flex-shrink-0',
                  ev.type.includes('SUCCEEDED') || ev.type === 'CREATED' || ev.type === 'UPGRADED' ? 'bg-green-500' :
                  ev.type.includes('FAILED') || ev.type === 'SUSPENDED' || ev.type === 'CANCELLED' ? 'bg-red-500' : 'bg-blue-500')} />
                <span className="text-gray-700 flex-1">{EVENT_TYPES.includes(ev.type) ? t(`event.${ev.type}`) : ev.type.replace(/_/g, ' ')}</span>
                {ev.fromPlan && <span className="text-xs text-gray-400">{ev.fromPlan} → {ev.toPlan}</span>}
                <span className="text-xs text-gray-400 whitespace-nowrap">{formatDate(ev.createdAt)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Contact ───────────────────────────────────────────── */}
      <div className="bg-blue-50 border border-blue-100 rounded-xl p-5 flex items-start gap-4">
        <Mail className="w-5 h-5 text-blue-500 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-blue-900">{t('changeTitle')}</p>
          <p className="text-sm text-blue-700 mt-1">{t('changeText')}</p>
          <a href="mailto:support@icomply.pt"
            className="inline-flex items-center gap-1 mt-3 text-sm font-medium text-blue-700 hover:text-blue-900">
            {/* i18n-ignore */}
            support@icomply.pt <span aria-hidden>→</span>
          </a>
        </div>
      </div>

    </div>
  );
}
