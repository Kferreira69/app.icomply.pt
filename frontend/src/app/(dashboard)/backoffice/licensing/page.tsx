'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { licensingApi } from '@/lib/api';
import { useLocale, useTranslations } from 'next-intl';
import { intlLocale } from '@/i18n/format';
import {
  Building2, Users, Euro, TrendingUp, Shield, CheckCircle, XCircle,
  Clock, Edit, ChevronRight, BarChart2, Loader2, AlertCircle,
  Brain, Briefcase, Globe, FileText, Settings, Zap, Plus,
  ArrowUpRight, CreditCard, Package, Activity,
} from 'lucide-react';
import { cn, formatDateTime, formatDate } from '@/lib/utils';
import { SubscriptionPanel } from '@/components/backoffice/subscription-panel';
import { useAuthStore } from '@/store/auth-store';
import { FeatureGrants } from '@/components/backoffice/feature-grants';
import { KYC_COSTS_USD, KYC_PRICING, USD_PER_EUR } from '@/lib/content/kyc-pricing';

// ── Helpers ───────────────────────────────────────────────────

const STATUS_COLORS: Record<string, string> = {
  ACTIVE:    'bg-green-100 text-green-700',
  TRIAL:     'bg-yellow-100 text-yellow-700',
  SUSPENDED: 'bg-red-100 text-red-700',
  CANCELLED: 'bg-gray-100 text-gray-500',
  PAST_DUE:  'bg-orange-100 text-orange-700',
  EXPIRED:   'bg-gray-100 text-gray-400',
  FREE:      'bg-blue-50 text-blue-600',
  PENDING:   'bg-gray-100 text-gray-500',
};

const PLAN_COLORS: Record<string, string> = {
  FREE:         'bg-gray-100 text-gray-600',
  STARTER:      'bg-blue-100 text-blue-700',
  PROFESSIONAL: 'bg-indigo-100 text-indigo-700',
  ENTERPRISE:   'bg-purple-100 text-purple-700',
  CUSTOM:       'bg-amber-100 text-amber-700',
};

const INVOICE_STATUS: Record<string, string> = {
  DRAFT:     'bg-gray-100 text-gray-500',
  SENT:      'bg-blue-100 text-blue-600',
  PAID:      'bg-green-100 text-green-700',
  OVERDUE:   'bg-red-100 text-red-600',
  CANCELLED: 'bg-gray-50 text-gray-400',
};

function Badge({ text, className }: { text: string; className?: string }) {
  return <span className={cn('px-2 py-0.5 rounded-full text-xs font-medium', className)}>{text}</span>;
}

function StatCard({ icon: Icon, label, value, sub, color }: { icon: any; label: string; value: string | number; sub?: string; color: string }) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 flex items-start gap-4">
      <div className={cn('w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0', color)}>
        <Icon className="w-5 h-5" />
      </div>
      <div className="min-w-0">
        <p className="text-2xl font-bold text-gray-900 leading-tight">{value}</p>
        <p className="text-sm text-gray-500 truncate">{label}</p>
        {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

const FIXED_PLANS = ['STARTER', 'PROFESSIONAL', 'ENTERPRISE'];
const numOrNull = (v: any) => (v === '' || v === null || v === undefined ? null : Number(v));
const dateInput = (d: any) => (d ? String(d).slice(0, 10) : '');
// an add-on's end date is a day in Portugal: it is valid until that day is over
const lisbonDay = (d: any) => (d ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(new Date(d)) : '');
const addonExpired = (a: any) => !!a?.expiresAt && new Date(a.expiresAt).getTime() <= Date.now();
const formatAmount = (locale: string, n: any) =>
  `${new Intl.NumberFormat(intlLocale(locale), { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }).format(Number(n ?? 0))} €`;
const apiError = (e: any, fallback: string) => {
  const m = e?.response?.data?.message;
  return Array.isArray(m) ? m.join('; ') : m || e?.message || fallback;
};

// ── Moloni: artigos e faturação do que venceu ──────────────────

function MoloniPanel() {
  const t = useTranslations('backofficeLicensing');
  const locale = useLocale();
  const money = (n: any) => formatAmount(locale, n);
  const qc = useQueryClient();
  const [show, setShow] = useState(false);
  const [confirm, setConfirm] = useState<'articles' | 'billing' | null>(null);

  const articles = useQuery({
    queryKey: ['moloni-articles'],
    queryFn: () => licensingApi.moloniArticles().then(r => r.data),
    enabled: show,
    retry: false,
  });
  const create = useMutation({
    mutationFn: () => licensingApi.createMoloniArticles().then(r => r.data),
    onSettled: () => qc.invalidateQueries({ queryKey: ['moloni-articles'] }),
  });
  const run = useMutation({
    mutationFn: () => licensingApi.runBilling().then(r => r.data),
    onSettled: () => qc.invalidateQueries({ queryKey: ['license-clients'] }),
  });

  const rows: any[] = articles.data?.articles ?? [];
  const company = articles.data?.company;
  const missing = rows.filter(a => !a.exists);
  const button = 'flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium disabled:opacity-50';

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-gray-900">{t('moloni.title')}</h2>
          <p className="text-xs text-gray-500 mt-0.5">{t('moloni.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => { setShow(true); if (show) articles.refetch(); }} disabled={articles.isFetching}
            className={cn(button, 'bg-gray-100 text-gray-700 hover:bg-gray-200')}>
            {articles.isFetching && <Loader2 className="w-4 h-4 animate-spin" />}
            {t('moloni.viewArticles')}
          </button>
          {confirm === 'billing' ? (
            <>
              <button onClick={() => { setConfirm(null); run.mutate(); }} className={cn(button, 'bg-primary text-white')}>{t('moloni.confirmBill')}</button>
              <button onClick={() => setConfirm(null)} className={cn(button, 'text-gray-500')}>{t('cancel')}</button>
            </>
          ) : (
            <button onClick={() => setConfirm('billing')} disabled={run.isPending} className={cn(button, 'bg-gray-100 text-gray-700 hover:bg-gray-200')}>
              {run.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              {t('moloni.billDue')}
            </button>
          )}
        </div>
      </div>

      {run.isError && <p className="px-6 py-3 text-sm text-red-600">{apiError(run.error, t('error'))}</p>}
      {run.data && (
        <div className="px-6 py-3 text-sm border-b border-gray-100 space-y-1">
          <p className="text-gray-700">{t('moloni.billResult', { billed: String(run.data.billed.length), skipped: String(run.data.skipped.length) })}</p>
          {run.data.billed.map((b: any) => (
            // i18n-ignore
            <p key={b.invoiceId} className="text-xs text-gray-500">{b.organization}: {money(b.total)}{b.moloni && <span className="text-red-600"> · Moloni: {b.moloni}</span>}</p>
          ))}
          {run.data.skipped.map((s: any) => <p key={s.organization} className="text-xs text-red-600">{s.organization}: {s.reason}</p>)}
        </div>
      )}

      {show && (
        <div className="px-6 py-4 space-y-3">
          {articles.isError && <p className="text-sm text-red-600">{apiError(articles.error, t('error'))}</p>}
          {articles.isFetching && <p className="text-xs text-gray-500">{t('moloni.checking')}</p>}
          {articles.data && (
            <>
              <p className="text-xs text-gray-600 bg-blue-50 rounded-lg px-3 py-2">
                {t.rich('moloni.connected', { company: company?.name ?? '', vat: String(company?.vat ?? ''), strong: chunks => <strong>{chunks}</strong> })}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-gray-700">{t('moloni.exist', { existing: String(rows.length - missing.length), total: String(rows.length) })}</p>
                {missing.length > 0 && (confirm === 'articles' ? (
                  <div className="flex gap-2">
                    <button onClick={() => { setConfirm(null); create.mutate(); }} className={cn(button, 'bg-primary text-white')}>{t('moloni.confirmCreate', { count: String(missing.length) })}</button>
                    <button onClick={() => setConfirm(null)} className={cn(button, 'text-gray-500')}>{t('cancel')}</button>
                  </div>
                ) : (
                  <button onClick={() => setConfirm('articles')} disabled={create.isPending} className={cn(button, 'bg-primary text-white')}>
                    {create.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                    {t('moloni.createMissing', { count: String(missing.length) })}
                  </button>
                ))}
              </div>
              {create.isPending && <p className="text-xs text-gray-500">{t('moloni.creating')}</p>}
              {create.isError && <p className="text-sm text-red-600">{apiError(create.error, t('error'))}</p>}
              {create.data && (
                <div className="text-sm">
                  <p className="text-green-700">{t('moloni.createResult', { created: String(create.data.created.length), existing: String(create.data.existing) })}</p>
                  {create.data.failed.map((f: any) => <p key={f.reference} className="text-xs text-red-600 break-words">{f.reference}: {f.message}</p>)}
                </div>
              )}
              <div className="max-h-72 overflow-auto border border-gray-100 rounded-lg">
                <table className="w-full text-xs">
                  <thead className="bg-gray-50 sticky top-0">
                    <tr className="text-left text-gray-500"><th className="px-3 py-2">{t('moloni.reference')}</th><th className="px-3 py-2">{t('moloni.name')}</th><th className="px-3 py-2 text-right">{t('moloni.priceNoVat')}</th><th className="px-3 py-2">{t('moloni.inMoloni')}</th></tr>
                  </thead>
                  <tbody>
                    {rows.map((a: any) => (
                      <tr key={a.reference} className="border-t border-gray-50">
                        <td className="px-3 py-1.5 font-mono">{a.reference}</td>
                        <td className="px-3 py-1.5">{a.name}</td>
                        <td className="px-3 py-1.5 text-right">{money(a.price)}</td>
                        <td className="px-3 py-1.5">{a.exists ? <span className="text-green-700">{t('moloni.exists')}</span> : <span className="text-amber-700">{t('moloni.missing')}</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ── Add-on catalogue (superadmin cost/margin editor) ───────────

function AddonCatalogueSection() {
  const t = useTranslations('backofficeLicensing');
  const qc = useQueryClient();
  const [edits, setEdits] = useState<Record<string, { costPrice?: number; marginMultiplier?: number; monthlyPrice?: number; annualPrice?: number }>>({});

  const { data: items, isLoading } = useQuery({
    queryKey: ['addon-catalogue'],
    queryFn: () => licensingApi.listAddonCatalogue().then(r => r.data),
  });

  const saveMutation = useMutation({
    mutationFn: ({ key, data }: { key: string; data: any }) => licensingApi.updateAddonCatalogueItem(key, data),
    onSuccess: (_res, { key }) => {
      qc.invalidateQueries({ queryKey: ['addon-catalogue'] });
      qc.invalidateQueries({ queryKey: ['licence-catalogue'] });
      setEdits(p => { const { [key]: _omit, ...rest } = p; return rest; });
    },
  });

  const getValue = (item: any, field: string) => edits[item.key]?.[field as keyof typeof edits[string]] ?? Number(item[field] ?? 0);

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-gray-100">
        <h2 className="text-base font-semibold text-gray-900">{t('addonCost.title')}</h2>
        <p className="text-xs text-gray-500 mt-0.5">
          {t('addonCost.intro')}
        </p>
      </div>
      {isLoading ? (
        <div className="flex items-center justify-center h-24"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100">
                {[t('addonCost.addon'), t('addonCost.cost'), t('addonCost.multiplier'), t('addonCost.saleMonthly'), t('addonCost.saleAnnual'), t('addonCost.margin'), ''].map(h => (
                  <th key={h} className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(items || []).map((item: any) => {
                const dirty = !!edits[item.key];
                const costPrice = getValue(item, 'costPrice');
                const marginMultiplier = getValue(item, 'marginMultiplier');
                const computedMonthly = Number((costPrice * marginMultiplier).toFixed(2));
                const recalculated = (edits[item.key]?.costPrice !== undefined || edits[item.key]?.marginMultiplier !== undefined) && costPrice > 0;
                const monthlyPrice = edits[item.key]?.monthlyPrice ?? (recalculated ? computedMonthly : Number(item.monthlyPrice ?? 0));
                const annualPrice = edits[item.key]?.annualPrice ?? (monthlyPrice !== Number(item.monthlyPrice) ? Number((monthlyPrice * 10).toFixed(2)) : Number(item.annualPrice ?? 0));
                const margin = monthlyPrice - costPrice;
                return (
                  <tr key={item.key} className="border-b border-gray-50">
                    <td className="px-4 py-2.5 text-sm text-gray-900">{item.label}</td>
                    <td className="px-4 py-2.5">
                      <input type="number" step="0.01" value={costPrice}
                        onChange={e => setEdits(p => ({ ...p, [item.key]: { ...p[item.key], costPrice: Number(e.target.value) } }))}
                        className="w-24 border border-gray-200 rounded px-2 py-1 text-xs text-right" />
                    </td>
                    <td className="px-4 py-2.5">
                      <input type="number" step="0.1" value={marginMultiplier}
                        onChange={e => setEdits(p => ({ ...p, [item.key]: { ...p[item.key], marginMultiplier: Number(e.target.value) } }))}
                        className="w-16 border border-gray-200 rounded px-2 py-1 text-xs text-right" />
                      <span className="text-xs text-gray-400 ml-1">×</span>
                    </td>
                    <td className="px-4 py-2.5">
                      <input type="number" step="0.01" value={monthlyPrice}
                        onChange={e => setEdits(p => ({ ...p, [item.key]: { ...p[item.key], monthlyPrice: Number(e.target.value) } }))}
                        className="w-24 border border-gray-200 rounded px-2 py-1 text-xs text-right font-medium" />
                    </td>
                    <td className="px-4 py-2.5">
                      <input type="number" step="0.01" value={annualPrice}
                        onChange={e => setEdits(p => ({ ...p, [item.key]: { ...p[item.key], annualPrice: Number(e.target.value) } }))}
                        className="w-24 border border-gray-200 rounded px-2 py-1 text-xs text-right" />
                    </td>
                    <td className="px-4 py-2.5 text-xs whitespace-nowrap">
                      {costPrice > 0 ? <span className={margin < 0 ? 'text-red-600' : 'text-gray-900'}>{margin.toFixed(2)} € · {monthlyPrice > 0 ? Math.round((margin / monthlyPrice) * 100) : 0}%</span>
                        : <span className="text-gray-400">{item.key === 'identity_verification' ? t('addonCost.perUse') : t('addonCost.noCost')}</span>}
                    </td>
                    <td className="px-4 py-2.5">
                      <button
                        disabled={!dirty || saveMutation.isPending}
                        onClick={() => saveMutation.mutate({ key: item.key, data: edits[item.key] })}
                        className={cn('px-3 py-1 rounded-lg text-xs font-medium transition-colors',
                          dirty ? 'bg-primary text-white hover:bg-primary/90' : 'bg-gray-100 text-gray-400 cursor-not-allowed')}
                      >
                        {t('save')}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <KycMarginTable />
    </div>
  );
}

/** Identity verification is billed per use: cost at the provider, sale price and what is left. */
function KycMarginTable() {
  const t = useTranslations('backofficeLicensing');
  const locale = useLocale();
  const rows = [
    { label: t('kycMargin.individualPack'), cost: KYC_COSTS_USD.individual, price: KYC_PRICING.individual },
    { label: t('kycMargin.individualExtra'), cost: KYC_COSTS_USD.individual, price: KYC_PRICING.outside.individual },
    { label: t('kycMargin.businessPack'), cost: KYC_COSTS_USD.business, price: KYC_PRICING.business },
    { label: t('kycMargin.businessExtra'), cost: KYC_COSTS_USD.business, price: KYC_PRICING.outside.business },
    { label: t('kycMargin.sanctionsPack'), cost: KYC_COSTS_USD.sanctions, price: KYC_PRICING.sanctions },
    { label: t('kycMargin.sanctionsExtra'), cost: KYC_COSTS_USD.sanctions, price: KYC_PRICING.outside.sanctions },
  ];
  const eur = (n: number) => formatAmount(locale, n);
  return (
    <div className="border-t border-gray-100 px-6 py-4 overflow-x-auto">
      <h3 className="text-sm font-semibold text-gray-900">{t('kycMargin.title')}</h3>
      <p className="text-xs text-gray-500 mb-2">{t('kycMargin.intro', { fee: eur(KYC_PRICING.monthlyFee), included: eur(KYC_PRICING.includedAmount), rate: String(USD_PER_EUR) })}</p>
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs text-gray-500 border-b"><th className="py-1.5 pr-3">{t('kycMargin.service')}</th><th className="pr-3 text-right">{t('kycMargin.costUsd')}</th><th className="pr-3 text-right">{t('kycMargin.costEur')}</th><th className="pr-3 text-right">{t('kycMargin.price')}</th><th className="text-right">{t('kycMargin.marginOnCost')}</th></tr></thead>
        <tbody>
          {rows.map(r => {
            const cost = r.cost / USD_PER_EUR;
            return (
              <tr key={r.label} className="border-b last:border-b-0">
                <td className="py-1.5 pr-3">{r.label}</td><td className="pr-3 text-right">{r.cost.toFixed(2)}</td><td className="pr-3 text-right">{eur(cost)}</td>
                <td className="pr-3 text-right">{eur(r.price)}</td><td className="text-right">{eur(r.price - cost)} · {Math.round(((r.price - cost) / cost) * 100)}%</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ── Client drawer ─────────────────────────────────────────────

/** Module codes with a translated name (messages: backofficeLicensing.module.*); others use the catalogue label. */
const MODULE_CODES = [
  'dashboard', 'diagnostic', 'projects', 'risks', 'evidence', 'audits', 'capa', 'reports', 'policies', 'gdpr', 'nis2',
  'dora', 'soa', 'vendors', 'whistleblow', 'hr_compliance', 'ai_governance', 'aiAssistant', 'trustCenter', 'excelImport', 'translations',
];
const INVITE_ROLES = ['ADMIN', 'COMPLIANCE_MANAGER', 'CONSULTANT', 'INTERNAL_AUDITOR', 'EXTERNAL_AUDITOR', 'VIEWER'];

function ClientDrawer({ org, onClose }: { org: any; onClose: () => void }) {
  const t = useTranslations('backofficeLicensing');
  const locale = useLocale();
  const money = (n: any) => formatAmount(locale, n);
  const qc = useQueryClient();
  const { data: licence } = useQuery({
    queryKey: ['license', org.id],
    queryFn: () => licensingApi.getClient(org.id).then(r => r.data ?? null),
  });
  const { data: catalogue } = useQuery({
    queryKey: ['licence-catalogue'],
    queryFn: () => licensingApi.catalogue().then(r => r.data),
  });

  const { data: orgUsers, refetch: refetchUsers } = useQuery({
    queryKey: ['org-users', org.id],
    queryFn: () => licensingApi.listOrgUsers(org.id).then(r => r.data ?? []),
    enabled: false, // loaded lazily when tab selected
  });

  const [tab, setTab]         = useState<'license' | 'addons' | 'invoices' | 'events' | 'users'>('license');
  const [form, setForm]       = useState<any>(null);
  const [moduleMap, setModMap] = useState<Record<string, any>>({});
  const [invoiceForm, setInvoiceForm] = useState<{ description: string; dueDate: string; sendToMoloni: boolean; advance: boolean | null }>(
    { description: '', dueDate: '', sendToMoloni: true, advance: null });
  const [addonPrices, setAddonPrices] = useState<Record<string, string>>({});

  const [addonDates, setAddonDates] = useState<Record<string, string>>({});
  // só o que for alterado é gravado
  const [billingEdits, setBillingEdits] = useState<Record<string, string>>({});
  const { data: billingData } = useQuery({
    queryKey: ['billing-data', org.id],
    queryFn: () => licensingApi.billingData(org.id).then(r => r.data),
  });
  const billingValue = (field: string) => billingEdits[field] ?? billingData?.[field] ?? '';
  const [inviteForm, setInviteForm]   = useState({ email: '', firstName: '', lastName: '', role: 'ADMIN' });
  const [overLimit, setOverLimit]     = useState<{ used: number; limit: number } | null>(null);
  const [inviting, setInviting]       = useState(false);
  const [inviteError, setInviteError] = useState('');

  // Init form — works for both new orgs (no licence yet) and existing ones
  if (!form && (licence !== undefined)) {
    setForm({
      plan:         licence?.plan         || 'FREE',
      status:       licence?.status       || 'ACTIVE',
      billingCycle: ['ANNUAL', 'MULTI_YEAR'].includes(licence?.billingCycle) ? 'ANNUAL' : 'MONTHLY',
      negotiatedMonthlyPrice: licence?.negotiatedMonthlyPrice ?? '',
      negotiatedAnnualPrice:  licence?.negotiatedAnnualPrice  ?? '',
      commitmentYears: licence?.commitmentYears ?? '',
      nextBillingDate: '',
      nextDateTouched: false,
      aiProvider:   licence?.aiProvider   || 'AUTO',
      aiModel:      licence?.aiModel      || '',
      maxUsers:     licence?.maxUsers     || 5,
      maxStorageGb: licence?.maxStorageGb || 5,
      maxAiCredits: licence?.maxAiCredits || 100,
      contactEmail: licence?.contactEmail || '',
      notes:        licence?.notes        || '',
      autoRenew:    licence?.autoRenew    ?? true,
      collectionMethod: licence?.collectionMethod ?? '',
      isDemoMode:   (org as any).isDemoMode ?? false,
      moloniCustomerId:  licence?.moloniCustomerId  || '',
      stripeCustomerId:  licence?.stripeCustomerId  || '',
      stripeIdTouched:   false,
    });
    const map: Record<string, any> = {};
    for (const m of licence?.modules || []) map[m.module] = { ...m };
    setModMap(map);
  }

  const { data: preview } = useQuery({
    queryKey: ['billing-preview', org.id],
    queryFn: () => licensingApi.billingPreview(org.id).then(r => r.data),
    enabled: !!licence,
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['license', org.id] });
    qc.invalidateQueries({ queryKey: ['billing-preview', org.id] });
    qc.invalidateQueries({ queryKey: ['license-clients'] });
  };

  const saveMutation = useMutation({
    mutationFn: (d: any) => licensingApi.upsert(org.id, d),
    onSuccess:  () => {
      setForm((p: any) => ({ ...p, nextDateTouched: false, stripeIdTouched: false }));
      qc.invalidateQueries({ queryKey: ['billing-data', org.id] }).then(() => setBillingEdits({}));
      refresh();
    },
  });
  const invoiceMutation = useMutation({
    mutationFn: (d: any) => licensingApi.createInvoice(org.id, d).then(r => r.data),
    onSuccess:  () => { setInvoiceForm(p => ({ ...p, advance: null })); refresh(); },
  });
  const markPaidMutation = useMutation({
    mutationFn: (id: string) => licensingApi.markPaid(id),
    onSuccess:  refresh,
  });
  const emitMutation = useMutation({
    mutationFn: (id: string) => licensingApi.emitMoloni(id).then(r => r.data),
    onSettled:  refresh,
  });
  const cancelMutation = useMutation({
    mutationFn: (id: string) => licensingApi.cancelInvoice(id).then(r => r.data),
    onSuccess:  refresh,
  });
  const cancelInvoice = (inv: any) => {
    const warning = inv.moloniId ? `\n\n${t('draftWarning')}` : '';
    if (window.confirm(`${t('cancelInvoiceConfirm', { amount: Number(inv.totalAmount).toFixed(2) })}${warning}`)) cancelMutation.mutate(inv.id);
  };
  const addonMutation = useMutation({
    mutationFn: (v: { key: string; enabled: boolean; prices: { price?: number; annualPrice?: number | null; expiresAt?: string | null } }) =>
      licensingApi.toggleAddon(org.id, v.key, v.enabled, v.prices),
    onSuccess: (_r, v) => {
      setAddonPrices(p => { const { [v.key]: _omit, ...rest } = p; return rest; });
      setAddonDates(p => { const { [v.key]: _omit, ...rest } = p; return rest; });
      refresh();
    },
  });

  const annual = form?.billingCycle === 'ANNUAL';
  const priceField = annual ? 'annualPrice' : 'monthlyPrice';
  const fixedPlan = FIXED_PLANS.includes(form?.plan);
  const planInfo = catalogue?.plans?.[form?.plan];
  const included: string[] = fixedPlan ? planInfo?.modules ?? [] : [];
  const negotiatedField = annual ? 'negotiatedAnnualPrice' : 'negotiatedMonthlyPrice';
  const savedNextDate = dateInput(licence?.nextBillingDate);
  const nextDateValue = form?.nextDateTouched ? form.nextBillingDate : savedNextDate;
  // fatura manual: por omissão é a do próximo período quando este começa nos próximos 7 dias (ou já começou)
  const advanceNext = !!savedNextDate
    && (invoiceForm.advance ?? new Date(savedNextDate).getTime() <= Date.now() + 7 * 86_400_000);

  // mudar de plano: entram os módulos do plano novo e saem os que só existiam por causa do anterior
  const changePlan = (plan: string) => {
    const next: string[] = catalogue?.plans?.[plan]?.modules ?? [];
    const previous: string[] = catalogue?.plans?.[form.plan]?.modules ?? [];
    setModMap(map => {
      const out: Record<string, any> = { ...map };
      for (const key of Object.keys(out)) {
        if (!next.includes(key) && (form.plan === 'CUSTOM' || previous.includes(key))) out[key] = { ...out[key], enabled: false };
      }
      for (const key of next) out[key] = { ...out[key], module: key, enabled: true };
      return out;
    });
    const same = plan === licence?.plan;
    setForm((p: any) => ({
      ...p, plan,
      negotiatedMonthlyPrice: same ? licence?.negotiatedMonthlyPrice ?? '' : '',
      negotiatedAnnualPrice:  same ? licence?.negotiatedAnnualPrice  ?? '' : '',
    }));
  };

  const handleSave = () => {
    const modules = Object.entries(moduleMap).map(([module, v]: any) => {
      const list = catalogue?.modules?.find((m: any) => m.key === module);
      return {
        module,
        enabled: v.enabled ?? false,
        monthlyPrice: Number(v.monthlyPrice ?? list?.monthlyPrice ?? 0),
        annualPrice:  Number(v.annualPrice  ?? list?.annualPrice  ?? 0),
        submodules: v.submodules ?? [],
      };
    });
    const { nextBillingDate, nextDateTouched, stripeIdTouched, stripeCustomerId, ...rest } = form;
    saveMutation.mutate({
      ...rest,
      negotiatedMonthlyPrice: numOrNull(rest.negotiatedMonthlyPrice),
      negotiatedAnnualPrice:  numOrNull(rest.negotiatedAnnualPrice),
      commitmentYears: rest.billingCycle === 'ANNUAL' ? numOrNull(rest.commitmentYears) : null,
      ...(nextDateTouched && { nextBillingDate: nextBillingDate || null }),
      // set by the payment itself: only sent when edited here, so that an open form never erases it
      ...(stripeIdTouched && { stripeCustomerId }),
      ...(Object.keys(billingEdits).length > 0 && { billing: billingEdits }),
      modules,
    });
  };

  const planPrice = fixedPlan ? Number(numOrNull(form?.[negotiatedField]) ?? planInfo?.[priceField] ?? 0) : 0;
  const total = planPrice + (catalogue?.modules ?? [])
    .filter((m: any) => moduleMap[m.key]?.enabled && !included.includes(m.key))
    .reduce((s: number, m: any) => s + Number(moduleMap[m.key]?.[priceField] ?? m[priceField] ?? 0), 0);

  const tabs = [
    { key: 'license',  label: t('tab.license'),  icon: Settings },
    { key: 'addons',   label: t('tab.addons'),   icon: Package  },
    { key: 'invoices', label: t('tab.invoices'), icon: FileText },
    { key: 'users',    label: t('tab.users'),    icon: Users    },
    { key: 'events',   label: t('tab.events'),   icon: Activity },
  ] as const;

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex justify-end" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="w-full max-w-2xl bg-white shadow-2xl flex flex-col">
        {/* Header */}
        <div className="sticky top-0 bg-white border-b px-6 py-4 flex items-center justify-between z-10">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center text-blue-700 font-bold text-xs flex-shrink-0">
                {org.name.substring(0, 2).toUpperCase()}
              </div>
              <h2 className="text-lg font-bold text-gray-900">{org.name}</h2>
              {licence && <Badge text={licence.plan || 'FREE'} className={PLAN_COLORS[licence.plan] || 'bg-gray-100 text-gray-600'} />}
              {licence && <Badge text={licence.status || 'ACTIVE'} className={STATUS_COLORS[licence.status] || ''} />}
            </div>
            <p className="text-xs text-gray-500 mt-0.5 ml-10">
              {org.industry} · {org.country} · {t('usersCount', { count: org._count?.users ?? 0 })}
              {/* i18n-ignore */}
              {licence?.stripeCustomerId && <span className="ml-2 text-green-600">✓ Stripe</span>}
              {/* i18n-ignore */}
              {licence?.moloniCustomerId && <span className="ml-2 text-blue-600">✓ Moloni</span>}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={handleSave} disabled={saveMutation.isPending}
              className="flex items-center gap-1.5 bg-primary text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-primary/90 disabled:opacity-50">
              {saveMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
              {t('save')}
            </button>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-700 text-2xl leading-none px-2">×</button>
          </div>
        </div>

        {/* Tabs */}
        <div className="border-b px-6 flex gap-1">
          {tabs.map(({ key, label, icon: Icon }) => (
            <button key={key} onClick={() => { setTab(key as any); if (key === 'users') refetchUsers(); }}
              className={cn('flex items-center gap-1.5 px-3 py-3 text-sm border-b-2 -mb-px transition-colors',
                tab === key ? 'border-primary text-primary font-medium' : 'border-transparent text-gray-500 hover:text-gray-700')}>
              <Icon className="w-3.5 h-3.5" />{label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {saveMutation.isError && <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{apiError(saveMutation.error, t('error'))}</p>}

          {/* ── License tab ─────────────────────────────────── */}
          {tab === 'license' && form && (
            <>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { l: t('field.plan'),         f: 'plan',         opts: ['FREE','STARTER','PROFESSIONAL','ENTERPRISE','CUSTOM'] },
                  { l: t('field.status'),       f: 'status',       opts: ['ACTIVE','TRIAL','SUSPENDED','CANCELLED','PAST_DUE','EXPIRED'] },
                  { l: t('field.billingCycle'), f: 'billingCycle', opts: ['MONTHLY','ANNUAL'] },
                  { l: t('field.aiProvider'),   f: 'aiProvider',   opts: ['AUTO','ANTHROPIC','OPENAI'] },
                ].map(({ l, f, opts }) => (
                  <div key={f}>
                    <label className="block text-xs font-medium text-gray-500 mb-1">{l}</label>
                    <select value={form[f]}
                      onChange={e => (f === 'plan' ? changePlan(e.target.value) : setForm((p: any) => ({ ...p, [f]: e.target.value })))}
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm">
                      {opts.map(o => <option key={o} value={o}>{f === 'billingCycle' ? (o === 'ANNUAL' ? t('annual') : t('monthly')) : o}</option>)}
                    </select>
                  </div>
                ))}
                {[
                  { l: t('field.aiModel'),   f: 'aiModel',      ph: t('field.aiModelPlaceholder'), num: false },
                  { l: t('field.maxUsers'),  f: 'maxUsers',     ph: '',                            num: true  },
                  { l: t('field.storage'),   f: 'maxStorageGb', ph: '',                            num: true  },
                  { l: t('field.aiCredits'), f: 'maxAiCredits', ph: '',                            num: true  },
                ].map(({ l, f, ph, num }) => (
                  <div key={f}>
                    <label className="block text-xs font-medium text-gray-500 mb-1">{l}</label>
                    <input type={num ? 'number' : 'text'} value={form[f]} placeholder={ph}
                      onChange={e => setForm((p: any) => ({ ...p, [f]: num ? Number(e.target.value) : e.target.value }))}
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" />
                    {f === 'maxUsers' && <p className="text-xs text-gray-400 mt-1">{t('maxUsersHint')}</p>}
                  </div>
                ))}
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-gray-500 mb-1">{t('collectionMethod')}</label>
                  <select value={form.collectionMethod}
                    onChange={e => setForm((p: any) => ({ ...p, collectionMethod: e.target.value }))}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm">
                    <option value="">{t('collectionAuto')}</option>
                    <option value="STRIPE">{t('collectionStripe')}</option>
                    <option value="BANK_TRANSFER">{t('collectionTransfer')}</option>
                  </select>
                  {licence?.pastDueSince && (
                    <p className="text-xs text-red-600 mt-1">{t('pastDueSince', { date: formatDate(licence.pastDueSince) })}</p>
                  )}
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-gray-500 mb-1">{t('billingEmail')}</label>
                  <input value={form.contactEmail} onChange={e => setForm((p: any) => ({ ...p, contactEmail: e.target.value }))}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" />
                </div>
                <div>
                  {/* i18n-ignore */}
                  <label className="block text-xs font-medium text-gray-500 mb-1">Stripe Customer ID</label>
                  <input value={form.stripeCustomerId} onChange={e => setForm((p: any) => ({ ...p, stripeCustomerId: e.target.value, stripeIdTouched: true }))}
                    // i18n-ignore
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm font-mono text-xs" placeholder="cus_..." />
                </div>
                <div>
                  {/* i18n-ignore */}
                  <label className="block text-xs font-medium text-gray-500 mb-1">Moloni Customer ID</label>
                  <input value={form.moloniCustomerId} onChange={e => setForm((p: any) => ({ ...p, moloniCustomerId: e.target.value }))}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm font-mono text-xs" />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-gray-500 mb-1">{t('internalNotes')}</label>
                  <textarea value={form.notes} rows={2} onChange={e => setForm((p: any) => ({ ...p, notes: e.target.value }))}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm resize-none" />
                </div>
                {/* Demo Mode */}
                <div className="col-span-2">
                  <div className={cn(
                    'flex items-start gap-3 p-3 rounded-xl border-2 transition-colors',
                    form.isDemoMode ? 'border-amber-400 bg-amber-50' : 'border-gray-200 bg-gray-50',
                  )}>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-gray-900 flex items-center gap-1.5">
                        <Zap className={cn('w-4 h-4 flex-shrink-0', form.isDemoMode ? 'text-amber-500' : 'text-gray-400')} />
                        {t('demoMode')}
                      </p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {t('demoModeDesc')}
                      </p>
                    </div>
                    <button
                      onClick={() => setForm((p: any) => ({ ...p, isDemoMode: !p.isDemoMode }))}
                      className={cn(
                        'relative w-11 h-6 rounded-full transition-colors flex-shrink-0 mt-0.5',
                        form.isDemoMode ? 'bg-amber-500' : 'bg-gray-300',
                      )}
                    >
                      <span className={cn(
                        'absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform',
                        form.isDemoMode ? 'translate-x-5' : 'translate-x-0',
                      )} />
                    </button>
                  </div>
                </div>
                <div className="col-span-2 flex items-center gap-2">
                  <input type="checkbox" id="autoRenew" checked={form.autoRenew} onChange={e => setForm((p: any) => ({ ...p, autoRenew: e.target.checked }))} />
                  <label htmlFor="autoRenew" className="text-sm text-gray-700">{t('autoRenew')}</label>
                </div>
              </div>

              {/* Dados que vão na fatura */}
              <div className="rounded-xl border border-gray-200 p-3 space-y-3">
                <h3 className="text-sm font-semibold text-gray-700">{t('billingData')}</h3>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { f: 'legalName',    wide: true },
                    { f: 'vatNumber' },
                    { f: 'country' },
                    { f: 'street',       wide: true },
                    { f: 'postalCode' },
                    { f: 'city' },
                    { f: 'billingEmail', wide: true },
                  ].map(({ f, wide }) => (
                    <div key={f} className={wide ? 'col-span-2' : ''}>
                      <label htmlFor={`billing-${f}`} className="block text-xs font-medium text-gray-500 mb-1">{t(`billingField.${f}`)}</label>
                      <input id={`billing-${f}`} value={billingValue(f)}
                        onChange={e => setBillingEdits(p => ({ ...p, [f]: e.target.value }))}
                        className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" />
                    </div>
                  ))}
                </div>
                {(!billingValue('vatNumber') || !billingValue('street') || !billingValue('city')) && (
                  <p className="text-xs text-amber-700">{t('missingBillingData')}</p>
                )}
                {form.isDemoMode && (
                  <p className="text-xs text-gray-500">
                    {t('demoToPaying')}
                  </p>
                )}
              </div>

              {/* Preço e calendário */}
              <div className="rounded-xl border border-gray-200 p-3 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  {fixedPlan && (
                    <div>
                      <label className="block text-xs font-medium text-gray-500 mb-1">{annual ? t('planPriceAnnual') : t('planPriceMonthly')}</label>
                      <input type="number" step="0.01" min="0" value={form[negotiatedField]} placeholder={t('listPrice', { price: String(planInfo?.[priceField] ?? '') })}
                        onChange={e => setForm((p: any) => ({ ...p, [negotiatedField]: e.target.value }))}
                        className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" />
                    </div>
                  )}
                  {annual && (
                    <div>
                      <label className="block text-xs font-medium text-gray-500 mb-1">{t('commitment')}</label>
                      <input type="number" min="1" step="1" value={form.commitmentYears} placeholder={t('noCommitment')}
                        onChange={e => setForm((p: any) => ({ ...p, commitmentYears: e.target.value }))}
                        className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" />
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">{t('nextBilling')}</label>
                    <input type="date" value={nextDateValue}
                      onChange={e => setForm((p: any) => ({ ...p, nextBillingDate: e.target.value, nextDateTouched: true }))}
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" />
                  </div>
                </div>
                <p className="text-xs text-gray-500">
                  {annual ? t('prepaidAnnual') : t('prepaid')}
                  {fixedPlan && t('emptyPlanPrice')}
                </p>
              </div>

              {/* Modules */}
              <div>
                <div className="flex justify-between items-center mb-2">
                  <h3 className="text-sm font-semibold text-gray-700">{t('modules')}</h3>
                  <span className="text-xs font-bold text-primary">{fixedPlan ? t('planPlusExtras') : t('modules')}: {money(total)}{annual ? t('perYear') : t('perMonth')}</span>
                </div>
                {preview && preview.lines.length > 0 && (
                  <p className="text-xs text-gray-500 mb-2">{t('nextInvoiceSummary', { subtotal: money(preview.subtotal), total: money(preview.total) })}</p>
                )}
                <div className="space-y-1.5">
                  {catalogue?.modules?.map((mod: any) => {
                    const cur = moduleMap[mod.key] || { enabled: false, monthlyPrice: mod.monthlyPrice, annualPrice: mod.annualPrice };
                    const enabled = cur.enabled ?? false;
                    const price   = form.billingCycle === 'ANNUAL' ? cur.annualPrice ?? mod.annualPrice : cur.monthlyPrice ?? mod.monthlyPrice;
                    return (
                      <div key={mod.key} className={cn('flex items-center gap-3 py-2 px-3 rounded-lg', enabled ? 'bg-blue-50' : 'bg-gray-50')}>
                        <button onClick={() => setModMap(p => ({ ...p, [mod.key]: { ...p[mod.key], module: mod.key, enabled: !enabled } }))}
                          className={cn('w-5 h-5 rounded border-2 flex items-center justify-center transition-colors flex-shrink-0', enabled ? 'bg-primary border-primary' : 'border-gray-300')}>
                          {enabled && <CheckCircle className="w-3 h-3 text-white" />}
                        </button>
                        <span className={cn('flex-1 text-sm', enabled ? 'text-gray-900 font-medium' : 'text-gray-500')}>
                          {MODULE_CODES.includes(mod.key) ? t(`module.${mod.key}`) : mod.label}
                        </span>
                        {included.includes(mod.key) ? (
                          <span className="text-xs text-gray-400">{t('includedInPlan')}</span>
                        ) : (
                          <>
                            <span className="text-xs text-gray-400">€</span>
                            <input type="number" step="0.01" min="0" value={price}
                              onChange={e => setModMap(p => ({ ...p, [mod.key]: { ...p[mod.key], module: mod.key, enabled, [priceField]: Number(e.target.value) } }))}
                              className="w-20 border border-gray-200 rounded px-2 py-0.5 text-xs text-right" disabled={!enabled} />
                            <span className="text-xs text-gray-400">{annual ? t('perYear') : t('perMonth')}</span>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* ── Add-ons tab ─────────────────────────────────── */}
          {tab === 'addons' && catalogue && (
            <div className="space-y-2">
              <p className="text-xs text-gray-500">
                {annual ? t('addonsIntroAnnual') : t('addonsIntroMonthly')}
              </p>
              {addonMutation.isError && <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{apiError(addonMutation.error, t('error'))}</p>}
              {catalogue.addons?.map((addon: any) => {
                const active = licence?.addons?.find((a: any) => a.addonKey === addon.key);
                const enabled = active?.enabled ?? false;
                const expired = enabled && addonExpired(active);
                const typedDate = addonDates[addon.key];
                const dateValue = typedDate ?? (enabled ? lisbonDay(active?.expiresAt) : '');
                const saved = active ? (annual ? active.annualPrice : active.price) : null;
                const typed = addonPrices[addon.key];
                const value = typed ?? (saved === null || saved === undefined ? '' : String(Number(saved)));
                const monthly = Number(active?.price ?? addon.monthlyPrice);
                const fallback = !annual ? addon.monthlyPrice
                  : addon.key === 'identity_verification' ? monthly * 12
                  : monthly === addon.monthlyPrice ? addon.annualPrice : monthly * 10;
                const prices = typed === undefined ? {}
                  : annual ? { annualPrice: numOrNull(typed) }
                  : typed === '' ? {} : { price: Number(typed) };
                return (
                  <div key={addon.key} className={cn('flex flex-wrap items-center gap-3 p-3 rounded-xl border transition-colors', expired ? 'border-amber-200 bg-amber-50/60' : enabled ? 'border-primary/30 bg-blue-50/50' : 'border-gray-100 bg-gray-50/50')}>
                    <Package className={cn('w-4 h-4 flex-shrink-0', enabled ? 'text-primary' : 'text-gray-400')} />
                    <div className="flex-1 min-w-0">
                      <p className={cn('text-sm font-medium', enabled ? 'text-gray-900' : 'text-gray-500')}>{addon.label}</p>
                      <p className="text-xs text-gray-400">{t('addonListPrices', { monthly: String(addon.monthlyPrice), annual: String(addon.annualPrice) })}</p>
                      {expired && <p className="text-xs text-amber-700 mt-0.5">{t('addonExpiredOn', { date: formatDate(active.expiresAt) })}</p>}
                    </div>
                    <label className="flex items-center gap-1 text-xs text-gray-400" title={t('addonValidUntilHint')}>
                      {t('addonValidUntil')}
                      <input type="date" value={dateValue} min={lisbonDay(new Date())}
                        aria-label={t('addonValidUntilAria', { addon: addon.label })}
                        onChange={e => setAddonDates(p => ({ ...p, [addon.key]: e.target.value }))}
                        className="border border-gray-200 rounded px-2 py-1 text-xs text-gray-700" />
                    </label>
                    {enabled && typedDate !== undefined && (
                      <button onClick={() => addonMutation.mutate({ key: addon.key, enabled: true, prices: { expiresAt: typedDate || null } })} disabled={addonMutation.isPending}
                        className="px-3 py-1 rounded-lg text-xs font-medium bg-green-100 text-green-700 hover:bg-green-200">
                        {t('addonSaveValidity')}
                      </button>
                    )}
                    <div className="flex items-center gap-1">
                      <input type="number" step="0.01" min="0" value={value} placeholder={String(fallback)}
                        aria-label={t('addonPriceAria', { addon: addon.label })}
                        onChange={e => setAddonPrices(p => ({ ...p, [addon.key]: e.target.value }))}
                        className="w-24 border border-gray-200 rounded px-2 py-1 text-xs text-right" />
                      <span className="text-xs text-gray-400">€{annual ? t('perYear') : t('perMonth')}</span>
                    </div>
                    {enabled && typed !== undefined && (
                      <button onClick={() => addonMutation.mutate({ key: addon.key, enabled: true, prices })} disabled={addonMutation.isPending}
                        className="px-3 py-1 rounded-lg text-xs font-medium bg-green-100 text-green-700 hover:bg-green-200">
                        {t('savePrice')}
                      </button>
                    )}
                    <button
                      onClick={() => {
                        if (enabled) {
                          // the button reads "Expired": nobody expects a click on a state to change it
                          if (expired && !window.confirm(t('addonSwitchOffExpired', { addon: addon.label, date: formatDate(active.expiresAt) }))) return;
                          return addonMutation.mutate({ key: addon.key, enabled: false, prices: {} });
                        }
                        // the old end date has passed: a new one, or an explicit choice of none
                        if (!typedDate && addonExpired(active)) {
                          if (!window.confirm(t('addonReactivateNoEnd', { addon: addon.label, date: formatDate(active.expiresAt) }))) return;
                          return addonMutation.mutate({ key: addon.key, enabled: true, prices: { ...prices, expiresAt: null } });
                        }
                        addonMutation.mutate({ key: addon.key, enabled: true, prices: { ...prices, ...(typedDate ? { expiresAt: typedDate } : {}) } });
                      }}
                      disabled={addonMutation.isPending}
                      className={cn('px-3 py-1 rounded-lg text-xs font-medium transition-colors', expired ? 'bg-amber-100 text-amber-800' : enabled ? 'bg-primary text-white' : 'bg-gray-200 text-gray-600 hover:bg-gray-300')}
                    >
                      {expired ? t('addonExpired') : enabled ? t('addonActive') : t('addonActivate')}
                    </button>
                  </div>
                );
              })}
              {licence?.collectionMethod === 'STRIPE' && <SubscriptionPanel orgId={org.id} />}
              <FeatureGrants orgId={org.id} plan={form?.plan ?? licence?.plan ?? 'FREE'} granted={licence?.featureFlags ?? []} onChange={() => qc.invalidateQueries({ queryKey: ['license', org.id] })} />
            </div>
          )}

          {/* ── Invoices tab ────────────────────────────────── */}
          {tab === 'invoices' && (
            <>
              {/* O que a próxima fatura leva */}
              {preview && (
                <div className="rounded-xl border border-gray-200 p-4 space-y-1">
                  <h3 className="text-sm font-semibold text-gray-700">{t('invoice.next')}</h3>
                  {preview.lines.map((l: any) => (
                    <div key={l.reference} className="flex justify-between gap-3 text-xs text-gray-700">
                      <span><span className="font-mono text-gray-400 mr-2">{l.reference}</span>{l.name}</span>
                      <span className="whitespace-nowrap">{money(l.qty * l.unitPrice)}</span>
                    </div>
                  ))}
                  {preview.lines.length > 0 ? (
                    <div className="border-t border-gray-100 pt-1 text-sm text-right">
                      <p className="text-xs text-gray-500">{t('invoice.totals', { subtotal: money(preview.subtotal), rate: String(preview.taxRate), tax: money(preview.taxAmount) })}</p>
                      <p className="font-bold text-gray-900">{t('invoice.total', { total: money(preview.total) })}</p>
                    </div>
                  ) : (
                    <p className="text-xs text-gray-500">{t('invoice.nothing')}</p>
                  )}
                  {preview.vatNote && <p className="text-xs text-amber-700">{preview.vatNote}</p>}
                </div>
              )}

              {form?.isDemoMode && (
                <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2">
                  {t('invoice.demoNotice')}
                </p>
              )}

              {/* Create invoice form */}
              <div className="bg-gray-50 rounded-xl p-4 space-y-3">
                <h3 className="text-sm font-semibold text-gray-700">{t('invoice.new')}</h3>
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2">
                    <input value={invoiceForm.description} onChange={e => setInvoiceForm(p => ({ ...p, description: e.target.value }))}
                      placeholder={t('invoice.descriptionPlaceholder')}
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" />
                  </div>
                  <input type="date" value={invoiceForm.dueDate} onChange={e => setInvoiceForm(p => ({ ...p, dueDate: e.target.value }))}
                    className="border border-gray-200 rounded-lg px-3 py-2 text-sm" />
                  <div className="flex items-center gap-2">
                    <input type="checkbox" id="sendMoloni" checked={invoiceForm.sendToMoloni} onChange={e => setInvoiceForm(p => ({ ...p, sendToMoloni: e.target.checked }))} />
                    <label htmlFor="sendMoloni" className="text-xs text-gray-600">{t('invoice.sendMoloni')}</label>
                  </div>
                  {savedNextDate && (
                    <label className="col-span-2 flex items-center gap-2 text-xs text-gray-600">
                      <input type="checkbox" checked={advanceNext} onChange={e => setInvoiceForm(p => ({ ...p, advance: e.target.checked }))} />
                      {t('invoice.advance', { date: formatDate(licence.nextBillingDate) })}
                    </label>
                  )}
                </div>
                <button disabled={invoiceMutation.isPending}
                  onClick={() => invoiceMutation.mutate({
                    description: invoiceForm.description || undefined,
                    dueDate: invoiceForm.dueDate || undefined,
                    sendToMoloni: invoiceForm.sendToMoloni,
                    advanceNextBilling: advanceNext,
                  })}
                  className="flex items-center gap-1.5 bg-primary text-white px-4 py-2 rounded-lg text-sm font-medium">
                  {invoiceMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  {t('invoice.create')}
                </button>
                {invoiceMutation.isError && <p className="text-sm text-red-600">{apiError(invoiceMutation.error, t('error'))}</p>}
                {invoiceMutation.data?.moloni && (invoiceMutation.data.moloni.ok
                  ? <p className="text-sm text-green-700">{t('invoice.sentMoloni')}</p>
                  : <p className="text-sm text-red-600 break-words">{t('invoice.refusedMoloni', { message: String(invoiceMutation.data.moloni.message ?? '') })}</p>)}
              </div>

              {/* i18n-ignore */}
              {emitMutation.data && !emitMutation.data.ok && <p className="text-sm text-red-600 break-words">Moloni: {emitMutation.data.message}</p>}
              {emitMutation.isError && <p className="text-sm text-red-600">{apiError(emitMutation.error, t('error'))}</p>}
              {cancelMutation.isError && <p className="text-sm text-red-600">{apiError(cancelMutation.error, t('error'))}</p>}
              {cancelMutation.data && (
                <p className="text-sm text-gray-700">
                  {t('invoice.cancelled')}
                  {cancelMutation.data.nextBillingDate && t('invoice.nextRestored', { date: formatDate(cancelMutation.data.nextBillingDate) })}
                  {cancelMutation.data.moloniDraft && t('invoice.deleteDraft')}
                </p>
              )}

              {/* Invoice list */}
              <div className="space-y-2">
                {(licence?.invoices || []).map((inv: any) => (
                  <div key={inv.id} className="p-3 bg-gray-50 rounded-xl space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-gray-800 truncate">{inv.description || t('invoice.fallbackName', { id: inv.id.slice(-6) })}</p>
                      <p className="text-xs text-gray-400">
                        {formatDate(inv.createdAt)}
                        {inv.moloniDocNo && <span className="ml-2 text-blue-600">#{inv.moloniDocNo}</span>}
                        {inv.moloniReceiptNo && <span className="ml-2 text-green-600">{t('invoice.receipt', { number: String(inv.moloniReceiptNo) })}</span>}
                        {/* i18n-ignore */}
                        {inv.stripePaymentIntentId && <span className="ml-2 text-violet-600">✓ Stripe</span>}
                        {inv.moloniId && !inv.moloniDocNo && <span className="ml-2 text-blue-600">{t('invoice.moloniDraft')}</span>}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 flex-shrink-0">
                      <span className="text-sm font-bold text-gray-900">€{Number(inv.totalAmount).toFixed(2)}</span>
                      <Badge text={inv.status} className={INVOICE_STATUS[inv.status] || 'bg-gray-100 text-gray-500'} />
                      {!inv.moloniId && inv.status !== 'CANCELLED' && Array.isArray(inv.lines) && (
                        <button onClick={() => emitMutation.mutate(inv.id)} disabled={emitMutation.isPending}
                          className="text-xs text-blue-700 bg-blue-100 hover:bg-blue-200 px-2 py-1 rounded-lg transition-colors">
                          {t('invoice.emit')}
                        </button>
                      )}
                      {inv.status !== 'PAID' && inv.status !== 'CANCELLED' && (
                        <button onClick={() => markPaidMutation.mutate(inv.id)}
                          className="text-xs text-green-700 bg-green-100 hover:bg-green-200 px-2 py-1 rounded-lg transition-colors">
                          {t('invoice.markPaid')}
                        </button>
                      )}
                      {!['PAID', 'SENT', 'CANCELLED'].includes(inv.status) && !inv.moloniDocNo && !inv.stripeInvoiceId && (
                        <button onClick={() => cancelInvoice(inv)} disabled={cancelMutation.isPending}
                          className="text-xs text-red-700 bg-red-50 hover:bg-red-100 px-2 py-1 rounded-lg transition-colors">
                          {t('invoice.void')}
                        </button>
                      )}
                    </div>
                    </div>
                    {Array.isArray(inv.lines) && inv.lines.length > 0 && (
                      <div className="border-t border-gray-200 pt-2">
                        {inv.lines.map((l: any) => (
                          <div key={l.reference} className="flex justify-between gap-3 text-xs text-gray-500">
                            <span>{l.name}</span>
                            <span className="whitespace-nowrap">{money(l.qty * l.unitPrice)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          {/* ── Users tab ──────────────────────────────────── */}
          {tab === 'users' && (
            <div className="space-y-4">
              {/* Invite form */}
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 space-y-3">
                <p className="text-sm font-semibold text-blue-900">{t('invite.title')}</p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">{t('invite.email')}</label>
                    <input value={inviteForm.email} onChange={e => setInviteForm(p => ({ ...p, email: e.target.value }))}
                      placeholder={t('invite.emailPlaceholder')} type="email"
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">{t('invite.role')}</label>
                    <select value={inviteForm.role} onChange={e => setInviteForm(p => ({ ...p, role: e.target.value }))}
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm">
                      {INVITE_ROLES.map(role => <option key={role} value={role}>{t(`role.${role}`)}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">{t('invite.firstName')}</label>
                    <input value={inviteForm.firstName} onChange={e => setInviteForm(p => ({ ...p, firstName: e.target.value }))}
                      placeholder={t('invite.firstNamePlaceholder')} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">{t('invite.lastName')}</label>
                    <input value={inviteForm.lastName} onChange={e => setInviteForm(p => ({ ...p, lastName: e.target.value }))}
                      placeholder={t('invite.lastNamePlaceholder')} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" />
                  </div>
                </div>
                {inviteError && <p className="text-xs text-red-600">{inviteError}</p>}
                {overLimit && (
                  <p role="alert" className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                    {t('invite.overLimit', overLimit)}
                  </p>
                )}
                <button
                  disabled={!inviteForm.email || inviting}
                  onClick={async () => {
                    if (!inviteForm.email) return;
                    setInviting(true); setInviteError(''); setOverLimit(null);
                    try {
                      const { data } = await licensingApi.inviteOrgUser(org.id, inviteForm);
                      if (data?.overLimit) setOverLimit(data.seats);
                      setInviteForm({ email: '', firstName: '', lastName: '', role: 'ADMIN' });
                      refetchUsers();
                    } catch (e: any) {
                      setInviteError(e?.response?.data?.message || t('invite.failed'));
                    } finally { setInviting(false); }
                  }}
                  className="flex items-center gap-1.5 bg-primary text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-primary/90 disabled:opacity-50"
                >
                  {inviting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  {t('invite.send')}
                </button>
              </div>

              {/* User list */}
              <div className="space-y-2">
                {!orgUsers ? (
                  <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-gray-400" /></div>
                ) : orgUsers.length === 0 ? (
                  <p className="text-sm text-gray-400 text-center py-6">{t('noUsers')}</p>
                ) : orgUsers.map((u: any) => (
                  <div key={u.id} className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl">
                    <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-sm font-semibold text-primary flex-shrink-0">
                      {(u.firstName?.[0] || u.email[0]).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-800 truncate">
                        {u.firstName || u.lastName ? `${u.firstName} ${u.lastName}`.trim() : u.email}
                      </p>
                      <p className="text-xs text-gray-500 truncate">{u.email}</p>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className="text-xs font-medium text-gray-600 bg-gray-100 px-2 py-0.5 rounded">{u.role}</span>
                      <span className={cn('text-xs px-2 py-0.5 rounded font-medium',
                        u.status === 'ACTIVE'   ? 'bg-green-100 text-green-700' :
                        u.status === 'INVITED'  ? 'bg-yellow-100 text-yellow-700' :
                        'bg-gray-100 text-gray-500'
                      )}>{u.status}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── Events tab ─────────────────────────────────── */}
          {tab === 'events' && (
            <div className="space-y-2">
              {(licence?.events || []).length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-8">{t('noEvents')}</p>
              ) : (
                (licence?.events || []).map((ev: any) => (
                  <div key={ev.id} className="flex items-start gap-3 p-3 bg-gray-50 rounded-xl">
                    <div className={cn('w-2 h-2 rounded-full mt-1.5 flex-shrink-0',
                      ev.type.includes('SUCCEEDED') || ev.type === 'CREATED' || ev.type === 'UPGRADED' ? 'bg-green-500' :
                      ev.type.includes('FAILED') || ev.type === 'MOLONI_ERROR' || ev.type === 'BILLING_ERROR' || ev.type === 'SUSPENDED' || ev.type === 'CANCELLED' ? 'bg-red-500' : 'bg-blue-500'
                    )} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-800">{ev.type.replace(/_/g, ' ')}</p>
                      {ev.fromPlan && <p className="text-xs text-gray-500">{ev.fromPlan} → {ev.toPlan}</p>}
                      {['MOLONI_ERROR', 'BILLING_ERROR'].includes(ev.type) && ev.metadata?.message && <p className="text-xs text-red-600 break-words">{ev.metadata.message}</p>}
                      <p className="text-xs text-gray-400">{formatDateTime(ev.createdAt)}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

        </div>
      </div>
    </div>
  );
}

// ── Main page ──────────────────────────────────────────────────

const EMPTY_NEW_CLIENT = {
  name: '', industry: '', country: 'PT', vatNumber: '', website: '', billingEmail: '',
  plan: 'FREE', isDemoMode: false,
  adminEmail: '', adminFirstName: '', adminLastName: '',
};

export default function LicensingPage() {
  const t = useTranslations('backofficeLicensing');
  const locale = useLocale();
  const { user } = useAuthStore();
  const qc = useQueryClient();
  const [selectedOrg, setSelectedOrg]   = useState<any>(null);
  const [search, setSearch]             = useState('');
  const [planFilter, setPlanFilter]     = useState('ALL');
  const [showNewModal, setShowNewModal] = useState(false);
  const [newForm, setNewForm]           = useState({ ...EMPTY_NEW_CLIENT });

  const createClientMutation = useMutation({
    mutationFn: (data: any) => licensingApi.createClient(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['license-clients'] });
      qc.invalidateQueries({ queryKey: ['license-stats'] });
      setShowNewModal(false);
      setNewForm({ ...EMPTY_NEW_CLIENT });
    },
  });

  const { data: stats } = useQuery({
    queryKey: ['license-stats'],
    queryFn: () => licensingApi.stats().then(r => r.data),
  });

  const { data: clients, isLoading } = useQuery({
    queryKey: ['license-clients'],
    queryFn: () => licensingApi.listClients().then(r => r.data),
  });

  const isCCAdmin = user?.role === 'SUPER_ADMIN' &&
    user?.organization?.name?.toLowerCase().includes('contemporary constellation');

  if (!isCCAdmin) {
    return (
      <div className="flex flex-col items-center justify-center h-96 text-center">
        <Shield className="w-12 h-12 text-gray-300 mb-4" />
        <h2 className="text-lg font-semibold text-gray-600">{t('restrictedTitle')}</h2>
        <p className="text-sm text-gray-400 mt-1">{t('restrictedDesc')}</p>
      </div>
    );
  }

  const filtered = (clients || []).filter((c: any) => {
    const matchSearch = c.name.toLowerCase().includes(search.toLowerCase());
    const matchPlan   = planFilter === 'ALL' || c.license?.plan === planFilter;
    return matchSearch && matchPlan;
  });

  const mrr = stats?.mrr ?? 0;
  const arr = stats?.arr ?? 0;

  return (
    <div className="space-y-6">

      {/* ── KPI strip ─────────────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard icon={Building2}   label={t('kpi.totalClients')}      value={stats?.totalOrgs ?? '—'}  color="bg-blue-50 text-blue-600" />
        <StatCard icon={CheckCircle} label={t('kpi.activeLicences')}    value={stats?.activeOrgs ?? '—'} sub={t('kpi.inTrial', { count: String(stats?.trialOrgs ?? 0) })} color="bg-green-50 text-green-600" />
        <StatCard icon={TrendingUp}  label={t('kpi.mrr')}        value={`€${mrr.toLocaleString(intlLocale(locale))}`} sub={`ARR ≈ €${arr.toLocaleString(intlLocale(locale))}`} color="bg-purple-50 text-purple-600" />
        <StatCard icon={Euro}        label={t('kpi.revenue')} value={`€${Number(stats?.totalRevenue ?? 0).toFixed(0)}`} sub={t('kpi.pending', { amount: Number(stats?.pendingRevenue ?? 0).toFixed(0) })} color="bg-amber-50 text-amber-600" />
      </div>

      {/* ── Plan distribution ─────────────────────────────────── */}
      {stats?.planDistribution && stats.planDistribution.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
          <h3 className="text-sm font-semibold text-gray-700 mb-3">{t('planDistribution')}</h3>
          <div className="flex items-end gap-3 h-16">
            {stats.planDistribution.map((p: any) => {
              const maxCount = Math.max(...stats.planDistribution.map((x: any) => x._count));
              const height = Math.max(8, Math.round((p._count / maxCount) * 56));
              return (
                <div key={p.plan} className="flex flex-col items-center gap-1">
                  <span className="text-xs font-bold text-gray-700">{p._count}</span>
                  <div className={cn('rounded-t w-10 transition-all', PLAN_COLORS[p.plan] || 'bg-gray-200')} style={{ height }} />
                  <span className="text-xs text-gray-500">{p.plan}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Client table ──────────────────────────────────────── */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-gray-900">{t('clientsTitle')}</h2>
            <p className="text-xs text-gray-500 mt-0.5">{t('clientsCount', { shown: String(filtered.length), total: String((clients || []).length) })}</p>
          </div>
          <div className="flex items-center gap-2">
            <select value={planFilter} onChange={e => setPlanFilter(e.target.value)}
              className="border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-600">
              <option value="ALL">{t('allPlans')}</option>
              {['FREE','STARTER','PROFESSIONAL','ENTERPRISE','CUSTOM'].map(p => <option key={p} value={p}>{p}</option>)}
            </select>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder={t('search')}
              className="border border-gray-200 rounded-lg px-3 py-2 text-sm w-48 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none" />
            <button onClick={() => setShowNewModal(true)}
              className="flex items-center gap-1.5 bg-primary text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-primary/90 whitespace-nowrap">
              <Plus className="w-4 h-4" /> {t('newOrg.title')}
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center h-32">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100">
                  {[t('column.client'), t('field.plan'), t('field.status'), t('modules'), t('column.addons'), t('column.users'), t('column.mrr'), t('field.billingCycle'), ''].map(h => (
                    <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((org: any) => {
                  const lic = org.license;
                  const enabledModules = lic?.modules?.filter((m: any) => m.enabled) || [];
                  const enabledAddons  = lic?.addons?.filter((a: any) => a.enabled && !addonExpired(a)) || [];
                  const hasStripe = !!lic?.stripeCustomerId;
                  const hasMoloni = !!lic?.moloniCustomerId;
                  return (
                    <tr key={org.id} onClick={() => setSelectedOrg(org)}
                      className="border-b border-gray-100 hover:bg-blue-50/30 cursor-pointer transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center text-blue-700 font-bold text-xs flex-shrink-0">
                            {org.name.substring(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-gray-900 truncate">{org.name}</p>
                            <p className="text-xs text-gray-400 truncate">{org.industry}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge text={lic?.plan || 'FREE'} className={PLAN_COLORS[lic?.plan] || 'bg-gray-100 text-gray-600'} />
                      </td>
                      <td className="px-4 py-3">
                        <Badge text={lic?.status || t('noLicence')} className={STATUS_COLORS[lic?.status] || 'bg-gray-100 text-gray-500'} />
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">{enabledModules.length}</td>
                      <td className="px-4 py-3 text-sm text-gray-700">{enabledAddons.length}</td>
                      <td className="px-4 py-3">
                        {/* i18n-ignore */}
                        <span className="text-sm text-gray-700">{org.seatsUsed ?? 0} / {org.userLimit ?? '∞'}</span>
                      </td>
                      <td className="px-4 py-3 text-sm font-semibold text-gray-900">€{Number(org.mrr ?? 0).toLocaleString(intlLocale(locale))}</td>
                      <td className="px-4 py-3">
                        <div className="flex gap-1">
                          {/* i18n-ignore */}
                          {hasStripe && <span className="text-xs bg-violet-100 text-violet-700 px-1.5 py-0.5 rounded">Stripe</span>}
                          {/* i18n-ignore */}
                          {hasMoloni && <span className="text-xs bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded">Moloni</span>}
                          {!hasStripe && !hasMoloni && <span className="text-xs text-gray-400">{t('manual')}</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <ChevronRight className="w-4 h-4 text-gray-400" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <MoloniPanel />

      {/* ── Catálogo de add-ons (custo/margem) ─────────────────── */}
      <AddonCatalogueSection />

      {/* Drawer */}
      {selectedOrg && <ClientDrawer org={selectedOrg} onClose={() => setSelectedOrg(null)} />}

      {/* ── Nova Organização Modal ──────────────────────────────── */}
      {showNewModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={e => e.target === e.currentTarget && setShowNewModal(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b px-6 py-4 flex items-center justify-between rounded-t-2xl">
              <div>
                <h2 className="text-base font-bold text-gray-900">{t('newOrg.title')}</h2>
                <p className="text-xs text-gray-500 mt-0.5">{t('newOrg.subtitle')}</p>
              </div>
              <button onClick={() => setShowNewModal(false)} className="text-gray-400 hover:text-gray-700 text-2xl leading-none px-1">×</button>
            </div>
            <div className="p-6 space-y-5">
              {/* Org info */}
              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">{t('newOrg.orgData')}</p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2">
                    <label className="block text-xs font-medium text-gray-500 mb-1">{t('newOrg.companyName')}</label>
                    <input value={newForm.name} onChange={e => setNewForm(p => ({ ...p, name: e.target.value }))}
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none"
                      placeholder={t('newOrg.companyPlaceholder')} />
                  </div>
                  {[
                    { l: t('newOrg.industry'), f: 'industry', ph: 'TECHNOLOGY, FINANCE, HEALTH...' }, // i18n-ignore
                    { l: t('newOrg.country'), f: 'country', ph: 'PT' },
                    { l: t('newOrg.vat'), f: 'vatNumber', ph: '123456789' },
                    { l: t('newOrg.website'), f: 'website', ph: 'https://...' },
                  ].map(({ l, f, ph }) => (
                    <div key={f}>
                      <label className="block text-xs font-medium text-gray-500 mb-1">{l}</label>
                      <input value={(newForm as any)[f]} onChange={e => setNewForm(p => ({ ...p, [f]: e.target.value }))}
                        className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" placeholder={ph} />
                    </div>
                  ))}
                  <div className="col-span-2">
                    <label className="block text-xs font-medium text-gray-500 mb-1">{t('billingEmail')}</label>
                    <input type="email" value={newForm.billingEmail} onChange={e => setNewForm(p => ({ ...p, billingEmail: e.target.value }))}
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" placeholder={t('newOrg.billingPlaceholder')} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">{t('newOrg.initialPlan')}</label>
                    <select value={newForm.plan} onChange={e => setNewForm(p => ({ ...p, plan: e.target.value }))}
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm">
                      {['FREE','STARTER','PROFESSIONAL','ENTERPRISE'].map(p => <option key={p} value={p}>{p}</option>)}
                    </select>
                  </div>
                  <div className="flex items-center gap-3 pt-5">
                    <button onClick={() => setNewForm(p => ({ ...p, isDemoMode: !p.isDemoMode }))}
                      className={cn('relative w-10 h-5 rounded-full transition-colors', newForm.isDemoMode ? 'bg-amber-500' : 'bg-gray-300')}>
                      <span className={cn('absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform', newForm.isDemoMode ? 'translate-x-5' : 'translate-x-0.5')} />
                    </button>
                    <label className="text-sm text-gray-700">{t('demoMode')}</label>
                  </div>
                </div>
              </div>

              {/* Admin user */}
              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">{t('newOrg.firstAdmin')} <span className="text-gray-400 font-normal">{t('newOrg.optional')}</span></p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2">
                    <label className="block text-xs font-medium text-gray-500 mb-1">{t('newOrg.email')}</label>
                    <input type="email" value={newForm.adminEmail} onChange={e => setNewForm(p => ({ ...p, adminEmail: e.target.value }))}
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" placeholder={t('newOrg.adminPlaceholder')} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">{t('invite.firstName')}</label>
                    <input value={newForm.adminFirstName} onChange={e => setNewForm(p => ({ ...p, adminFirstName: e.target.value }))}
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">{t('newOrg.lastName')}</label>
                    <input value={newForm.adminLastName} onChange={e => setNewForm(p => ({ ...p, adminLastName: e.target.value }))}
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" />
                  </div>
                </div>
                {newForm.adminEmail && (
                  <p className="text-xs text-blue-600 mt-2 flex items-center gap-1">
                    <CheckCircle className="w-3.5 h-3.5" />
                    {t.rich('newOrg.inviteNotice', { email: newForm.adminEmail, strong: chunks => <strong>{chunks}</strong> })}
                  </p>
                )}
              </div>

              {createClientMutation.isError && (
                <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">
                  {(createClientMutation.error as any)?.response?.data?.message || t('newOrg.failed')}
                </p>
              )}
            </div>
            <div className="sticky bottom-0 bg-white border-t px-6 py-4 flex justify-end gap-3 rounded-b-2xl">
              <button onClick={() => setShowNewModal(false)} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900">{t('cancel')}</button>
              <button
                onClick={() => createClientMutation.mutate(newForm)}
                disabled={!newForm.name.trim() || createClientMutation.isPending}
                className="flex items-center gap-1.5 bg-primary text-white px-5 py-2 rounded-lg text-sm font-medium hover:bg-primary/90 disabled:opacity-50">
                {createClientMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                {t('newOrg.create')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
