'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { UserCheck, AlertCircle, PlugZap, Download, CheckCircle2, XCircle, HelpCircle } from 'lucide-react';
import { identityVerificationApi, licensingApi } from '@/lib/api';
import { KYC_PACKS, KYC_PRICING } from '@/lib/content/kyc-pricing';
import { Button } from '@/components/ui/button';
import { useLocale, useTranslations } from 'next-intl';
import { intlLocale } from '@/i18n/format';

const errMsg = (e: any, fallback: string) => {
  const m = e?.response?.data?.message;
  return Array.isArray(m) ? m.join(', ') : m || e?.message || fallback;
};
const input = 'w-full border rounded-lg px-3 py-2 text-sm';
const formatMoney = (locale: string, n: number, cur = 'EUR') => new Intl.NumberFormat(intlLocale(locale), { style: 'currency', currency: cur }).format(n);
const formatDay = (locale: string, d: string) => new Date(d).toLocaleDateString(intlLocale(locale), { day: '2-digit', month: '2-digit', year: 'numeric' });
const FEATURE_KEYS = ['individual', 'business', 'sanctions'];
/** Label of a feature code; unknown codes are shown as they come from the API. */
const featureLabel = (t: (key: string) => string, code: string) => (FEATURE_KEYS.includes(code) ? t(`feature.${code}`) : code);

/** Backoffice: propose the commercial terms (set-up fee + PAYG per feature) of automated KYC for one customer. */
const FEATURES = ['default', 'individual', 'business', 'sanctions'] as const;

/** Providers wired to this environment, with a harmless "can we talk to it?" test (never a billable call). */
function ProvidersPanel({ providers }: { providers: any[] }) {
  const t = useTranslations('backofficeKycTerms');
  const [results, setResults] = useState<Record<string, any>>({});
  const [busy, setBusy] = useState<string | null>(null);
  async function test(id: string) {
    setBusy(id);
    try { setResults(r => ({ ...r, [id]: (null as any) })); const res = await identityVerificationApi.adminCheck(id); setResults(r => ({ ...r, [id]: res.data })); }
    catch (e) { setResults(r => ({ ...r, [id]: { ok: false, detail: errMsg(e, t('unexpectedError')) } })); }
    finally { setBusy(null); }
  }
  return (
    <div className="bg-white rounded-xl border p-5 space-y-3">
      <h2 className="font-semibold text-gray-900 flex items-center gap-2"><PlugZap className="w-4 h-4" /> {t('providersTitle')}</h2>
      <p className="text-xs text-gray-500">{t('providersIntro')}</p>
      <div className="divide-y">
        {providers.map(p => {
          const r = results[p.id];
          return (
            <div key={p.id} className="py-2.5 flex flex-wrap items-start gap-3">
              <div className="flex-1 min-w-[220px]">
                <p className="text-sm font-medium text-gray-900">{p.displayName} <span className={`ml-1 text-[11px] rounded-full px-2 py-0.5 ${p.configured ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>{p.configured ? t('configured') : t('notConfigured')}</span></p>
                <p className="text-[11px] text-gray-400">{t('does', { features: FEATURE_KEYS.filter(k => p.capabilities?.[k]).map(k => featureLabel(t, k)).join(', ') || '—' })}</p>
                {r && (
                  <p className={`text-xs mt-1 flex items-start gap-1 ${r.ok === true ? 'text-green-700' : r.ok === false ? 'text-red-600' : 'text-gray-600'}`}>
                    {r.ok === true ? <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" /> : r.ok === false ? <XCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" /> : <HelpCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />}
                    {r.detail}
                  </p>
                )}
              </div>
              <Button size="sm" variant="outline" disabled={busy === p.id} onClick={() => test(p.id)}>{busy === p.id ? t('testing') : t('testConnection')}</Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** What to invoice: automated checks of a month per customer, and the one-off set-up fees. */
function UsagePanel() {
  const t = useTranslations('backofficeKycTerms');
  const locale = useLocale();
  const money = (n: number, cur?: string) => formatMoney(locale, n, cur);
  const qc = useQueryClient();
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const { data, isLoading } = useQuery({ queryKey: ['kyc-usage', month], queryFn: () => identityVerificationApi.adminUsage(month).then(r => r.data) });
  const invoiced = useMutation({
    mutationFn: ({ orgId, value }: { orgId: string; value: boolean }) => identityVerificationApi.setupInvoiced(orgId, value),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['kyc-usage'] }), onError: e => alert(errMsg(e, t('unexpectedError'))),
  });

  function csv() {
    if (!data) return;
    const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [[t('csv.client'), t('csv.provider'), t('csv.feature'), t('csv.checks'), t('csv.amount')].map(q).join(';'),
      ...data.rows.map((r: any) => [r.organizationName, r.provider, featureLabel(t, r.feature), r.checks, String(r.amount).replace('.', ',')].map(q).join(';')),
      [t('csv.total'), '', '', data.totals.checks, String(data.totals.amount).replace('.', ',')].map(q).join(';'),
      '', [t('csv.toInvoice'), t('csv.monthlyFee'), t('csv.consumption'), t('csv.extra'), t('csv.totalAmount')].map(q).join(';'),
      ...(data.billing ?? []).map((b: any) => [b.organizationName, ...[b.monthlyFee, b.consumption, b.extra, b.total].map((n: number) => String(n).replace('.', ','))].map(q).join(';'))];
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = t('csv.fileName', { month: data.month }); a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div className="bg-white rounded-xl border p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-gray-900">{t('usageTitle')}</h2>
        <div className="flex items-center gap-2">
          <input type="month" className="border rounded-lg px-2 py-1.5 text-sm" value={month} onChange={e => e.target.value && setMonth(e.target.value)} />
          {/* i18n-ignore */}
          <Button size="sm" variant="outline" disabled={!data?.rows?.length && !data?.billing?.length} onClick={csv}><Download className="w-4 h-4 mr-1" /> CSV</Button>
        </div>
      </div>
      {isLoading ? <p className="text-sm text-gray-400">{t('loading')}</p> : !data ? null : (
        <>
          {data.rows.length === 0 ? <p className="text-sm text-gray-500">{t('noChecks', { month: data.month })}</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs text-gray-500 border-b"><th className="py-1.5 pr-3">{t('client')}</th><th className="pr-3">{t('provider')}</th><th className="pr-3">{t('featureColumn')}</th><th className="pr-3 text-right">{t('checks')}</th><th className="text-right">{t('amount')}</th></tr></thead>
                <tbody>
                  {data.rows.map((r: any) => (
                    <tr key={`${r.organizationId}${r.provider}${r.feature}`} className="border-b last:border-b-0">
                      <td className="py-1.5 pr-3">{r.organizationName}</td><td className="pr-3">{r.provider}</td><td className="pr-3">{featureLabel(t, r.feature)}</td>
                      <td className="pr-3 text-right">{r.checks}</td><td className="text-right">{money(r.amount, r.currency)}</td>
                    </tr>
                  ))}
                  <tr className="font-semibold"><td className="py-1.5" colSpan={3}>{t('totalNoVat')}</td><td className="pr-3 text-right">{data.totals.checks}</td><td className="text-right">{money(data.totals.amount, data.totals.currency)}</td></tr>
                </tbody>
              </table>
            </div>
          )}
          {data.billing?.length > 0 && (
            <div className="overflow-x-auto">
              <h3 className="text-sm font-medium text-gray-900 mb-1">{t('toInvoiceIn', { month: data.month })}</h3>
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs text-gray-500 border-b"><th className="py-1.5 pr-3">{t('client')}</th><th className="pr-3 text-right">{t('monthlyFee')}</th><th className="pr-3 text-right">{t('consumption')}</th><th className="pr-3 text-right">{t('outsidePack')}</th><th className="text-right">{t('total')}</th></tr></thead>
                <tbody>
                  {data.billing.map((b: any) => (
                    <tr key={b.organizationId} className="border-b">
                      <td className="py-1.5 pr-3">{b.organizationName}</td><td className="pr-3 text-right">{money(b.monthlyFee)}</td><td className="pr-3 text-right">{money(b.consumption)}</td>
                      <td className="pr-3 text-right">{money(b.extra)}</td><td className="text-right">{money(b.total)}</td>
                    </tr>
                  ))}
                  <tr className="font-semibold"><td className="py-1.5" colSpan={4}>{t('totalNoVat')}</td><td className="text-right">{money(data.billingTotal)}</td></tr>
                </tbody>
              </table>
            </div>
          )}
          <div>
            <h3 className="text-sm font-medium text-gray-900 mb-1">{t('setupFeesTitle')}</h3>
            {data.setupFees.length === 0 ? <p className="text-sm text-gray-500">{t('noSetupFees')}</p> : data.setupFees.map((s: any) => (
              <div key={s.organizationId} className="flex flex-wrap items-center gap-3 py-1.5 text-sm border-b last:border-b-0">
                <span className="flex-1 min-w-[160px]">{s.organizationName} — <b>{money(s.amount, s.currency)}</b> <span className="text-xs text-gray-400">{t('acceptedOn', { date: formatDay(locale, s.acceptedAt) })}</span></span>
                {s.invoicedAt
                  ? <span className="text-xs text-green-700">{t('invoicedOn', { date: formatDay(locale, s.invoicedAt) })} <button className="underline ml-1 text-gray-500" onClick={() => invoiced.mutate({ orgId: s.organizationId, value: false })}>{t('undo')}</button></span>
                  : <Button size="sm" variant="outline" onClick={() => invoiced.mutate({ orgId: s.organizationId, value: true })}>{t('markInvoiced')}</Button>}
              </div>
            ))}
          </div>
          <p className="text-xs text-gray-500">{t('usageNote')}</p>
        </>
      )}
    </div>
  );
}

/** Which provider serves which feature — switch vendor at any time, for one customer or for all of them. */
function RoutingEditor({ orgId, settings, onSaved }: { orgId: string; settings: any; onSaved: () => void }) {
  const t = useTranslations('backofficeKycTerms');
  const configured: any[] = (settings.providers ?? []).filter((p: any) => p.configured);
  const current = (k: string) => (k === 'default' ? settings.selected : settings.routing?.[k]?.chosen) ?? '';
  const [draft, setDraft] = useState<Record<string, string>>({});
  const value = (k: string) => (k in draft ? draft[k] : current(k));
  const payload = () => Object.fromEntries(Object.entries(draft).map(([k, v]) => [k, v === '' ? null : v]));
  const one = useMutation({ mutationFn: () => identityVerificationApi.setRouting(orgId, payload()), onSuccess: () => { setDraft({}); onSaved(); }, onError: e => alert(errMsg(e, t('unexpectedError'))) });
  const all = useMutation({ mutationFn: () => identityVerificationApi.setRoutingAll(payload()), onSuccess: r => { setDraft({}); onSaved(); alert(t('updatedClients', { count: r.data.updated })); }, onError: e => alert(errMsg(e, t('unexpectedError'))) });

  return (
    <div className="bg-white rounded-xl border p-5 space-y-3">
      <h2 className="font-semibold text-gray-900">{t('routingTitle')}</h2>
      <p className="text-xs text-gray-500">
        {t('routingIntro', { providers: configured.length ? configured.map((p: any) => p.displayName).join(', ') : t('noneAllManual') })}
      </p>
      <div className="grid sm:grid-cols-2 gap-3">
        {FEATURES.map(key => (
          <div key={key}>
            <label className="block text-sm mb-1">{t(`routingFeature.${key}`)}</label>
            <select className={input} value={value(key)} onChange={e => setDraft(d => ({ ...d, [key]: e.target.value }))}>
              <option value="">{t('automaticDefault')}</option>
              {configured.filter((p: any) => key === 'default' || p.capabilities?.[key]).map((p: any) => <option key={p.id} value={p.id}>{p.displayName}</option>)}
            </select>
            {key !== 'default' && <p className="text-[11px] text-gray-400 mt-0.5">{t('today', { provider: settings.routing?.[key]?.effective ?? t('manual') })}</p>}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={!Object.keys(draft).length || one.isPending} onClick={() => one.mutate()}>{t('applyThisClient')}</Button>
        <Button size="sm" variant="outline" disabled={!Object.keys(draft).length || all.isPending}
          onClick={() => { if (confirm(t('applyAllConfirm'))) all.mutate(); }}>
          {t('applyAll')}
        </Button>
      </div>
    </div>
  );
}

const STANDARD_FORM = {
  setupFee: String(KYC_PRICING.setupFee), monthlyFee: String(KYC_PRICING.monthlyFee), includedAmount: String(KYC_PRICING.includedAmount),
  priceIndividual: String(KYC_PRICING.individual), priceBusiness: String(KYC_PRICING.business), priceSanctions: String(KYC_PRICING.sanctions),
  monthlyCap: String(KYC_PRICING.monthlyCap),
  overageIndividual: String(KYC_PRICING.outside.individual), overageBusiness: String(KYC_PRICING.outside.business), overageSanctions: String(KYC_PRICING.outside.sanctions),
};

export default function KycTermsPage() {
  const t = useTranslations('backofficeKycTerms');
  const locale = useLocale();
  const qc = useQueryClient();
  const [orgId, setOrgId] = useState('');
  const [form, setForm] = useState({ setupFee: '', priceIndividual: '', priceBusiness: '', priceSanctions: '', monthlyCap: '', monthlyFee: '', includedAmount: '', overageIndividual: '', overageBusiness: '', overageSanctions: '', note: '' });
  const set = (k: string, v: string) => setForm(p => ({ ...p, [k]: v }));

  const { data: clientsRaw, error } = useQuery({ queryKey: ['kyc-terms-clients'], queryFn: () => licensingApi.listClients().then(r => r.data) });
  const clients: any[] = Array.isArray(clientsRaw) ? clientsRaw : clientsRaw?.items ?? [];
  const { data: overview } = useQuery({ queryKey: ['kyc-usage', 'providers'], queryFn: () => identityVerificationApi.adminUsage().then(r => r.data), enabled: !error });
  const { data: settings, error: settingsError } = useQuery({
    queryKey: ['kyc-terms', orgId], enabled: !!orgId, retry: false,
    queryFn: () => identityVerificationApi.adminSettings(orgId).then(r => r.data),
  });

  const num = (s: string) => (s.trim() === '' ? undefined : Number(s.replace(',', '.')));
  const save = useMutation({
    mutationFn: () => identityVerificationApi.proposeTerms(orgId, {
      currency: 'EUR', setupFee: num(form.setupFee) ?? 0,
      priceIndividual: num(form.priceIndividual), priceBusiness: num(form.priceBusiness), priceSanctions: num(form.priceSanctions),
      monthlyCap: num(form.monthlyCap), monthlyFee: num(form.monthlyFee), includedAmount: num(form.includedAmount),
      overageIndividual: num(form.overageIndividual), overageBusiness: num(form.overageBusiness), overageSanctions: num(form.overageSanctions),
      note: form.note.trim() || undefined,
    }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['kyc-terms', orgId] }),
    onError: e => alert(errMsg(e, t('unexpectedError'))),
  });

  if (error) {
    return <div className="p-8 max-w-xl mx-auto text-center text-gray-600"><AlertCircle className="w-8 h-8 mx-auto mb-2 text-amber-500" />{t('noAccess')}</div>;
  }
  const c = settings?.commercial;

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center"><UserCheck className="w-5 h-5" /></div>
        <div>
          <h1 className="text-xl font-semibold text-gray-900">{t('title')}</h1>
          <p className="text-sm text-gray-500">{t('subtitle')}</p>
        </div>
      </div>

      {overview?.providers && <ProvidersPanel providers={overview.providers} />}
      <UsagePanel />

      <h2 className="text-sm font-semibold text-gray-700 pt-2">{t('perClient')}</h2>
      <select className={input} value={orgId} onChange={e => setOrgId(e.target.value)}>
        <option value="">{t('chooseClient')}</option>
        {clients.map((cl: any) => <option key={cl.organizationId ?? cl.id} value={cl.organizationId ?? cl.id}>{cl.organization?.name ?? cl.name ?? cl.organizationName ?? cl.id}</option>)}
      </select>

      {orgId && settingsError && <p className="text-sm text-amber-700">{t('noAddon')}</p>}
      {orgId && settings && settings.addonActive === false && <p className="text-sm text-amber-700">{t('addonInactive')}</p>}

      {settings && (
        <>
          <div className="bg-white rounded-xl border p-4 text-sm space-y-1">
            <p>{t.rich('modeLine', {
              mode: settings.mode === 'AUTOMATED' ? t('modeAutomated') : t('modeManual'),
              provider: settings.effective ?? t('noneConfigured'),
              b: chunks => <b>{chunks}</b>,
            })}</p>
            {c.terms ? (
              <p>{t('termsSetup', { version: c.terms.version, fee: String(c.terms.setupFee) })}
                {Object.entries(c.terms.prices).map(([k, v]) => `${featureLabel(t, k)} ${v} €${c.terms.overagePrices?.[k] != null ? t('termsOverage', { price: String(c.terms.overagePrices[k]) }) : ''}`).join(' · ')}{c.terms.monthlyFee ? t('termsMonthly', { fee: String(c.terms.monthlyFee), included: String(c.terms.includedAmount) }) : ''}{c.terms.monthlyCap != null ? t('termsCap', { cap: String(c.terms.monthlyCap) }) : ''} —{' '}
                {c.accepted ? <span className="text-green-700">{t('termsAccepted', { date: formatDay(locale, c.acceptance.acceptedAt) })}</span> : <span className="text-amber-700">{t('awaitingAcceptance')}</span>}</p>
            ) : <p className="text-gray-500">{t('noTerms')}</p>}
            {c.current && c.terms && c.current.version !== c.terms.version && (
              <p className="text-amber-700">
                {c.current.monthlyFee
                  ? t('currentWithFee', { version: c.current.version, fee: String(c.current.monthlyFee) })
                  : t('currentNoFee', { version: c.current.version })}{' '}
                {c.scheduledFrom ? t('scheduledFrom', { version: c.terms.version, date: formatDay(locale, c.scheduledFrom) })
                  : c.wouldApplyFrom ? t('wouldApplyFrom', { version: c.terms.version, date: formatDay(locale, c.wouldApplyFrom) })
                  : t('appliesOnAcceptance', { version: c.terms.version })}
              </p>
            )}
            <p className="text-gray-500">{t('thisMonth', { checks: String(settings.usage.automatedChecks), amount: String(settings.usage.amount) })}{settings.usage.cap != null ? t('ofCap', { cap: String(settings.usage.cap) }) : ''}{settings.usage.capReached ? t('capReached') : ''}</p>
          </div>

          <RoutingEditor orgId={orgId} settings={settings} onSaved={() => qc.invalidateQueries({ queryKey: ['kyc-terms', orgId] })} />

          <div className="bg-white rounded-xl border p-5 space-y-3">
            <h2 className="font-semibold text-gray-900">{c.terms ? t('reviseTerms') : t('proposeTerms')}</h2>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-gray-700">{t('agreedPack')}</span>
              {KYC_PACKS.map(fee => (
                <Button key={fee} size="sm" variant={form.monthlyFee === String(fee) && form.includedAmount === String(fee) ? 'default' : 'outline'}
                  onClick={() => setForm(f => ({ ...f, ...STANDARD_FORM, monthlyFee: String(fee), includedAmount: String(fee) }))}>
                  {t('perMonthPack', { fee: String(fee) })}
                </Button>
              ))}
              <Button size="sm" variant="outline" onClick={() => setForm(f => ({ ...f, ...STANDARD_FORM, monthlyFee: '', includedAmount: '' }))}>{t('custom')}</Button>
            </div>
            <p className="text-xs text-gray-500">{t('packHint')}</p>
            <div className="grid sm:grid-cols-2 gap-3">
              <div><label className="block text-sm mb-1">{t('monthlyFeeLabel')}</label><input className={input} inputMode="decimal" placeholder={t('noMonthlyFee')} value={form.monthlyFee} onChange={e => set('monthlyFee', e.target.value)} /></div>
              <div><label className="block text-sm mb-1">{t('includedLabel')}</label><input className={input} inputMode="decimal" placeholder="0" value={form.includedAmount} onChange={e => set('includedAmount', e.target.value)} /></div>
              <div><label className="block text-sm mb-1">{t('setupFeeLabel')}</label><input className={input} inputMode="decimal" value={form.setupFee} onChange={e => set('setupFee', e.target.value)} /></div>
              <div><label className="block text-sm mb-1">{t('capLabel')}</label><input className={input} inputMode="decimal" placeholder={t('noCap')} value={form.monthlyCap} onChange={e => set('monthlyCap', e.target.value)} /></div>
              <div><label className="block text-sm mb-1">{t('priceIndividual')}</label><input className={input} inputMode="decimal" value={form.priceIndividual} onChange={e => set('priceIndividual', e.target.value)} /></div>
              <div><label className="block text-sm mb-1">{t('priceBusiness')}</label><input className={input} inputMode="decimal" value={form.priceBusiness} onChange={e => set('priceBusiness', e.target.value)} /></div>
              <div><label className="block text-sm mb-1">{t('priceSanctions')}</label><input className={input} inputMode="decimal" value={form.priceSanctions} onChange={e => set('priceSanctions', e.target.value)} /></div>
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <div><label className="block text-sm mb-1">{t('overageIndividual')}</label><input className={input} inputMode="decimal" placeholder={t('sameAsPack')} value={form.overageIndividual} onChange={e => set('overageIndividual', e.target.value)} /></div>
              <div><label className="block text-sm mb-1">{t('overageBusiness')}</label><input className={input} inputMode="decimal" placeholder={t('sameAsPack')} value={form.overageBusiness} onChange={e => set('overageBusiness', e.target.value)} /></div>
              <div><label className="block text-sm mb-1">{t('overageSanctions')}</label><input className={input} inputMode="decimal" placeholder={t('sameAsPack')} value={form.overageSanctions} onChange={e => set('overageSanctions', e.target.value)} /></div>
            </div>
            <div><label className="block text-sm mb-1">{t('noteLabel')}</label><textarea className={input + ' resize-none'} rows={2} value={form.note} onChange={e => set('note', e.target.value)} /></div>
            <p className="text-xs text-gray-500">{t('termsExplanation')}</p>
            <Button size="sm" disabled={save.isPending || form.setupFee.trim() === ''} onClick={() => save.mutate()}>{save.isPending ? t('saving') : t('saveTerms')}</Button>
          </div>
        </>
      )}
    </div>
  );
}
