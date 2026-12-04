'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { intlLocale } from '@/i18n/format';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { UserCheck, Building2, ShieldAlert, CheckCircle2, XCircle, Clock, Cpu, Hand, Euro, Info, Link2, Copy, RefreshCw, Mail, AlertTriangle, Lock } from 'lucide-react';
import { api, identityVerificationApi } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { usePermissions } from '@/hooks/use-permissions';
import { ModuleGuard } from '@/components/module-guard';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { KYC_PRICING } from '@/lib/content/kyc-pricing';

// Labels come from the messages: identityVerification.status.<code>, .kind.<key>, .purpose.<code>, .feature.<key>
const STATUS: Record<string, { cls: string }> = {
  PENDING:  { cls: 'bg-blue-100 text-blue-700' },
  REVIEW:   { cls: 'bg-amber-100 text-amber-700' },
  APPROVED: { cls: 'bg-green-100 text-green-700' },
  REJECTED: { cls: 'bg-red-100 text-red-600' },
  ERROR:    { cls: 'bg-gray-100 text-gray-600' },
};
const KINDS = [
  { key: 'individual', icon: UserCheck },
  { key: 'business',   icon: Building2 },
  { key: 'sanctions',  icon: ShieldAlert },
] as const;
type Kind = (typeof KINDS)[number]['key'];

function useErrMsg() {
  const t = useTranslations('identityVerification');
  return (e: any) => {
    const m = e?.response?.data?.message;
    return Array.isArray(m) ? m.join(', ') : m || e?.message || t('unexpectedError');
  };
}
function useMoney() {
  const locale = intlLocale(useLocale());
  return (n: number | string | null | undefined, cur = 'EUR') =>
    n == null ? '—' : new Intl.NumberFormat(locale, { style: 'currency', currency: cur }).format(Number(n));
}

/** Why the person is verified. The privacy notice they receive takes its legal basis and retention from this. */
const PURPOSES: Record<string, { reference?: boolean; required?: boolean }> = {
  AML:        {},
  CONTRACT:   { reference: true },
  STANDARD:   { reference: true, required: true },
  LEGAL:      { reference: true, required: true },
  LEGITIMATE: { reference: true, required: true },
};

const FEATURES = ['individual', 'business', 'sanctions'];
function useFeatureLabel() {
  const t = useTranslations('identityVerification');
  return (key: string) => (FEATURES.includes(key) ? t(`feature.${key}`) : key);
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>{children}</div>;
}
const input = 'w-full border rounded-lg px-3 py-2 text-sm';

/** Public price list of the automated checks, and what each one includes. */
function KycPriceList() {
  const t = useTranslations('identityVerification');
  const money = useMoney();
  const rows = [
    { label: t('prices.individual'), in: KYC_PRICING.individual, out: KYC_PRICING.outside.individual },
    { label: t('prices.business'), in: KYC_PRICING.business, out: KYC_PRICING.outside.business },
    { label: t('prices.sanctions'), in: KYC_PRICING.sanctions, out: KYC_PRICING.outside.sanctions },
  ];
  return (
    <div className="text-sm text-gray-700 space-y-1">
      <p className="font-medium text-gray-900">{t('prices.headline', { fee: money(KYC_PRICING.monthlyFee), included: money(KYC_PRICING.includedAmount) })}</p>
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs text-gray-500 border-b"><th className="py-1 pr-3">{t('prices.whatIsDone')}</th><th className="pr-3 text-right">{t('prices.inPack')}</th><th className="text-right">{t('prices.outsidePack')}</th></tr></thead>
        <tbody>
          {rows.map(r => <tr key={r.label} className="border-b last:border-b-0"><td className="py-1 pr-3">{r.label}</td><td className="pr-3 text-right whitespace-nowrap">{money(r.in)}</td><td className="text-right whitespace-nowrap">{money(r.out)}</td></tr>)}
        </tbody>
      </table>
      <p>{t('prices.example', { people: Math.floor(KYC_PRICING.includedAmount / KYC_PRICING.individual), companies: Math.floor(KYC_PRICING.includedAmount / KYC_PRICING.business), screenings: Math.floor(KYC_PRICING.includedAmount / KYC_PRICING.sanctions) })}</p>
      <p className="text-xs text-gray-500">{t('prices.footnote', { setupFee: money(KYC_PRICING.setupFee), cap: money(KYC_PRICING.monthlyCap) })}</p>
    </div>
  );
}

/** The add-on is not active for this organisation: explain and offer a one-click request instead of a form that would fail. */
function AddonNotice() {
  const t = useTranslations('identityVerification');
  const errMsg = useErrMsg();
  const [ticket, setTicket] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function request() {
    setBusy(true);
    try {
      const { data } = await api.post('/support-tickets', {
        category: 'ONBOARDING', priority: 'MEDIUM',
        subject: 'Ativar a Verificação de Identidade (KYC/KYB/sanções)', // i18n-ignore: stored in the support ticket
        description: 'Gostaríamos de ativar o add-on de Verificação de Identidade para a nossa organização. Por favor contactem-nos com as condições.', // i18n-ignore
      });
      setTicket(data?.ticketNumber ?? t('addon.sent'));
    } catch (e) { alert(errMsg(e)); } finally { setBusy(false); }
  }
  return (
    <div className="bg-white rounded-xl border border-amber-200 shadow-sm p-5 flex items-start gap-3">
      <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0"><Lock className="w-5 h-5" /></div>
      <div className="space-y-2">
        <p className="font-semibold text-gray-900">{t('addon.title')}</p>
        <p className="text-sm text-gray-600">{t('addon.body')}</p>
        <KycPriceList />
        {ticket
          ? <p className="text-sm text-green-700">{t('addon.requestSent', { ticket })}</p>
          : <Button size="sm" disabled={busy} onClick={request}>{busy ? t('sending') : t('addon.request')}</Button>}
      </div>
    </div>
  );
}

/** What a person needs in order to decide: provider alerts, name mismatch, what was typed (masked), cap notice. */
function RowDetails({ v }: { v: any }) {
  const t = useTranslations('identityVerification');
  const r = v.rawResult ?? {};
  const warnings: string[] = Array.isArray(r.warnings) ? r.warnings : [];
  const typed = r.mode === 'manual' && r.input ? [r.input.documentType, r.input.documentNumber, r.input.email, r.input.vatNumber, r.input.registrationNumber].filter(Boolean).join(' · ') : '';
  return (
    <>
      {warnings.length > 0 && (
        <p className="text-xs mt-1 flex items-center gap-1 flex-wrap text-amber-700">
          <AlertTriangle className="w-3.5 h-3.5" /> {t('providerAlerts')}
          {warnings.map(w => <span key={w} className="bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5">{w.replace(/_/g, ' ').toLowerCase()}</span>)}
        </p>
      )}
      {r.nameMismatch && <p className="text-xs text-amber-700 mt-1">{t('nameMismatch')}</p>}
      {r.nameUnavailable && <p className="text-xs text-amber-700 mt-1">{t('nameUnavailable')}</p>}
      {r.capReached && <p className="text-xs text-gray-500 mt-1">{t('capReachedRow')}</p>}
      {typed && <p className="text-xs text-gray-500 mt-1">{typed}</p>}
    </>
  );
}

/** The person must know how their data is used: before opening the link, or when their name was searched in lists. */
function InformPerson({ url, screening }: { url: string; screening?: boolean }) {
  const t = useTranslations('identityVerification');
  const [copied, setCopied] = useState(false);
  const text = screening ? t('inform.screeningText', { url }) : t('inform.verificationText', { url });
  return (
    <p className="text-xs mt-1 flex items-center gap-1.5 flex-wrap text-gray-500">
      <Info className="w-3.5 h-3.5" />
      {screening ? t('inform.screeningHint') : t('inform.linkHint')}
      <button className="text-blue-700 hover:underline" onClick={() => { navigator.clipboard?.writeText(text); setCopied(true); }}>{copied ? t('inform.copied') : t('inform.copy')}</button>
      <a className="text-blue-700 hover:underline" href={url} target="_blank" rel="noopener noreferrer">{t('inform.view')}</a>
    </p>
  );
}

/** Emails the hosted link to the person (a few sends per verification). */
function SendLink({ v, onDone }: { v: any; onDone: () => void }) {
  const t = useTranslations('identityVerification');
  const errMsg = useErrMsg();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState('');
  const mut = useMutation({
    mutationFn: () => identityVerificationApi.sendLink(v.id, email.trim()),
    onSuccess: r => { setMsg(t('send.done', { remaining: r.data.remaining })); setOpen(false); setEmail(''); onDone(); },
    onError: e => setMsg(errMsg(e)),
  });
  if ((v.linkSentCount ?? 0) >= 3) return <span className="text-gray-400">{t('send.limit')}</span>;
  return (
    <>
      {open ? (
        <span className="inline-flex items-center gap-1">
          <input type="email" autoFocus placeholder={t('send.placeholder')} className="border rounded px-2 py-0.5 text-xs w-44" value={email} onChange={e => setEmail(e.target.value)} />
          <button className="text-blue-700 hover:underline disabled:opacity-40" disabled={!email.includes('@') || mut.isPending} onClick={() => mut.mutate()}>{mut.isPending ? t('send.sending') : t('send.send')}</button>
          <button className="text-gray-400 hover:underline" onClick={() => setOpen(false)}>{t('send.cancel')}</button>
        </span>
      ) : (
        <button className="inline-flex items-center gap-1 text-blue-700 hover:underline" onClick={() => { setOpen(true); setMsg(''); }}><Mail className="w-3 h-3" /> {t('send.byEmail')}</button>
      )}
      {msg && <span className="text-gray-500">{msg}</span>}
    </>
  );
}

function ModeCard({ settings, canAccept, onAccept, busy }: { settings: any; canAccept: boolean; onAccept: (v: number) => void; busy: boolean }) {
  const t = useTranslations('identityVerification');
  const money = useMoney();
  const featureLabel = useFeatureLabel();
  const b = (chunks: React.ReactNode) => <b>{chunks}</b>;
  const c = settings.commercial;
  const auto = settings.mode === 'AUTOMATED';
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 space-y-3">
      <div className="flex items-start gap-3">
        <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0', auto ? 'bg-green-50 text-green-600' : 'bg-amber-50 text-amber-600')}>
          {auto ? <Cpu className="w-5 h-5" /> : <Hand className="w-5 h-5" />}
        </div>
        <div>
          <p className="font-semibold text-gray-900">{auto ? t('mode.automatedTitle') : t('mode.manualTitle')}</p>
          <p className="text-sm text-gray-600">
            {auto
              ? t('mode.automatedBody', { provider: String(settings.effective) })
              : t('mode.manualBody')}
          </p>
        </div>
      </div>

      {!auto && !c.terms && (
        <p className="text-xs text-gray-500 flex gap-1.5"><Info className="w-4 h-4 flex-shrink-0" />
          {t('mode.needsTerms')}</p>
      )}
      {!auto && c.terms && !c.providerReady && c.accepted && (
        <p className="text-xs text-gray-500 flex gap-1.5"><Info className="w-4 h-4 flex-shrink-0" />
          {t('mode.connecting')}</p>
      )}

      {c.terms && (
        <div className={cn('rounded-lg border p-4 text-sm space-y-2', c.awaitingAcceptance ? 'border-amber-200 bg-amber-50/50' : 'border-gray-200 bg-gray-50')}>
          <p className="font-medium text-gray-900 flex items-center gap-1.5"><Euro className="w-4 h-4" /> {t('terms.title', { version: String(c.terms.version) })}</p>
          <ul className="text-gray-700 space-y-0.5">
            <li>{t.rich('terms.setupFee', { amount: money(c.terms.setupFee, c.terms.currency), b })}</li>
            {c.terms.monthlyFee > 0 && (
              <li>{t.rich('terms.monthlyFee', { fee: money(c.terms.monthlyFee, c.terms.currency), included: money(c.terms.includedAmount, c.terms.currency), b })}</li>
            )}
            {Object.entries(c.terms.prices).map(([k, v]) => (
              <li key={k}>{c.terms.overagePrices?.[k] != null
                ? t.rich('terms.priceWithOverage', { feature: featureLabel(k), price: money(v as number, c.terms.currency), overage: money(c.terms.overagePrices[k], c.terms.currency), b })
                : t.rich('terms.price', { feature: featureLabel(k), price: money(v as number, c.terms.currency), b })}</li>
            ))}
          </ul>
          {c.terms.note && <p className="text-xs text-gray-500">{c.terms.note}</p>}
          <p className="text-xs text-gray-500">{t('terms.vat')}</p>
          {c.current && c.current.version !== c.terms.version && (
            <p className="text-xs text-amber-800">
              {c.scheduledFrom ? <>{t.rich('terms.scheduledFrom', { date: format(new Date(c.scheduledFrom), 'dd/MM/yyyy'), b })} </>
                : c.wouldApplyFrom ? <>{t.rich('terms.wouldApplyFrom', { date: format(new Date(c.wouldApplyFrom), 'dd/MM/yyyy'), b })} </> : null}
              {c.current.monthlyFee
                ? t('terms.keepCurrentWithFee', { version: String(c.current.version), fee: money(c.current.monthlyFee, c.current.currency) })
                : t('terms.keepCurrent', { version: String(c.current.version) })}
            </p>
          )}
          {c.accepted ? (
            <p className="text-xs text-green-700">{t('terms.acceptedOn', { date: format(new Date(c.acceptance.acceptedAt), 'dd/MM/yyyy') })}</p>
          ) : canAccept ? (
            <Button size="sm" disabled={busy} onClick={() => { if (confirm(t('terms.confirm'))) onAccept(c.terms.version); }}>
              {busy ? t('saving') : t('terms.accept')}
            </Button>
          ) : (
            <p className="text-xs text-amber-700">{t('terms.awaitingAdmin')}</p>
          )}
        </div>
      )}

      {auto && settings.routing && (
        <p className="text-xs text-gray-500">
          {t('routing')}{' '}
          {(['individual', 'business', 'sanctions'] as const).map(k => (
            <span key={k} className="mr-3">{featureLabel(k)}: <b>{settings.routing[k]?.effective && settings.routing[k].effective.toLowerCase() !== 'manual' ? settings.routing[k].effective : t('manualProvider')}</b></span>
          ))}
        </p>
      )}

      {(settings.usage?.automatedChecks > 0 || settings.usage?.cap != null) && (
        <p className="text-xs text-gray-500">
          {t('usage.month', { month: String(settings.usage.month), count: Number(settings.usage.automatedChecks), amount: money(settings.usage.amount, settings.usage.currency) })}
          {settings.usage.cap != null && <> {t('usage.ofCap', { cap: money(settings.usage.cap, settings.usage.currency) })}</>}
          {settings.usage.bill && <> · {t('usage.billSoFar', { total: money(settings.usage.bill.total, settings.usage.currency) })}</>}
        </p>
      )}
      {settings.usage?.capReached && (
        <p className="text-xs text-amber-700 flex gap-1.5"><AlertTriangle className="w-4 h-4 flex-shrink-0" /> {t('usage.capReached')}</p>
      )}
    </div>
  );
}

function NewVerification({ canWrite, mode, askPurpose, onDone }: { canWrite: boolean; mode: string; askPurpose: boolean; onDone: () => void }) {
  const t = useTranslations('identityVerification');
  const errMsg = useErrMsg();
  const [kind, setKind] = useState<Kind>('individual');
  const [f, setF] = useState<Record<string, string>>({ country: 'PT' });
  const set = (k: string, v: string) => setF(p => ({ ...p, [k]: v }));
  const clean = () => Object.fromEntries(Object.entries(f).filter(([, v]) => v.trim() !== ''));
  const mut = useMutation({
    mutationFn: () => {
      const d = clean();
      return kind === 'individual' ? identityVerificationApi.individual(d)
        : kind === 'business' ? identityVerificationApi.business(d) : identityVerificationApi.sanctions(d);
    },
    onSuccess: () => { setF({ country: 'PT' }); onDone(); },
    onError: e => alert(errMsg(e)),
  });
  const purpose = PURPOSES[f.purpose ?? ''];
  const filled = kind === 'individual' ? !!f.fullName?.trim() && !!f.country?.trim()
    : kind === 'business' ? !!f.legalName?.trim() && !!f.country?.trim() : !!f.name?.trim();
  const valid = filled && (!askPurpose || (!!purpose && (!purpose.required || !!f.purposeReference?.trim())));

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h2 className="font-semibold text-gray-900">{t('new.title')}</h2>
        <div className="flex gap-1 bg-gray-100 p-1 rounded-lg">
          {KINDS.map(k => (
            <button key={k.key} onClick={() => { setKind(k.key); setF({ country: 'PT' }); }}
              className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium', kind === k.key ? 'bg-white shadow-sm text-blue-700' : 'text-gray-600')}>
              <k.icon className="w-4 h-4" /> {t(`kind.${k.key}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        {kind === 'individual' && <>
          <Field label={t('new.fullName')}><input className={input} value={f.fullName ?? ''} onChange={e => set('fullName', e.target.value)} /></Field>
          <Field label={t('new.countryRequired')}><input className={input} maxLength={2} value={f.country ?? ''} onChange={e => set('country', e.target.value.toUpperCase())} /></Field>
          <Field label={t('new.documentType')}><input className={input} placeholder={t('new.documentTypePlaceholder')} value={f.documentType ?? ''} onChange={e => set('documentType', e.target.value)} /></Field>
          <Field label={t('new.documentNumber')}><input className={input} value={f.documentNumber ?? ''} onChange={e => set('documentNumber', e.target.value)} /></Field>
          <Field label={t('new.email')}><input className={input} type="email" value={f.email ?? ''} onChange={e => set('email', e.target.value)} /></Field>
        </>}
        {kind === 'business' && <>
          <Field label={t('new.legalName')}><input className={input} value={f.legalName ?? ''} onChange={e => set('legalName', e.target.value)} /></Field>
          <Field label={t('new.countryRequired')}><input className={input} maxLength={2} value={f.country ?? ''} onChange={e => set('country', e.target.value.toUpperCase())} /></Field>
          <Field label={t('new.vat')}><input className={input} value={f.vatNumber ?? ''} onChange={e => set('vatNumber', e.target.value)} /></Field>
          <Field label={t('new.registrationNumber')}><input className={input} value={f.registrationNumber ?? ''} onChange={e => set('registrationNumber', e.target.value)} /></Field>
        </>}
        {kind === 'sanctions' && <>
          <Field label={t('new.name')}><input className={input} value={f.name ?? ''} onChange={e => set('name', e.target.value)} /></Field>
          <Field label={t('new.country')}><input className={input} maxLength={2} value={f.country ?? ''} onChange={e => set('country', e.target.value.toUpperCase())} /></Field>
          <Field label={t('new.dateOfBirth')}><input className={input} type="date" value={f.dateOfBirth ?? ''} onChange={e => set('dateOfBirth', e.target.value)} /></Field>
        </>}
        {askPurpose && <>
          <Field label={t('new.purpose')}>
            <select className={input} value={f.purpose ?? ''} onChange={e => setF(p => ({ ...p, purpose: e.target.value, purposeReference: '' }))}>
              <option value="">{t('new.choose')}</option>
              {Object.keys(PURPOSES).map(k => <option key={k} value={k}>{t(`purpose.${k}`)}</option>)}
            </select>
          </Field>
          {purpose?.reference && (
            <Field label={t(`purposeReference.${f.purpose}`) + (purpose.required ? ' *' : '')}>
              <input className={input} maxLength={200} value={f.purposeReference ?? ''} onChange={e => set('purposeReference', e.target.value)} />
            </Field>
          )}
        </>}
      </div>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-xs text-gray-500">{mode === 'AUTOMATED' ? t('new.automatedHint') : t('new.manualHint')}</p>
        <Button size="sm" disabled={!canWrite || !valid || mut.isPending} onClick={() => mut.mutate()}>{mut.isPending ? t('sending') : t('new.submit')}</Button>
      </div>
      {!canWrite && <p className="text-xs text-amber-700">{t('new.readOnly')}</p>}
    </div>
  );
}

function DecisionModal({ v, onClose, onSave, busy }: { v: any; onClose: () => void; onSave: (d: any) => void; busy: boolean }) {
  const t = useTranslations('identityVerification');
  const tc = useTranslations('common');
  const [decision, setDecision] = useState<'APPROVED' | 'REJECTED'>('APPROVED');
  const [note, setNote] = useState('');
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md">
        <div className="p-5 border-b flex justify-between items-center">
          <h3 className="font-semibold">{t('decision.title', { name: String(v.subjectName) })}</h3>
          <button className="text-gray-400 text-2xl leading-none" onClick={onClose}>&times;</button>
        </div>
        <div className="p-5 space-y-3">
          <div className="flex gap-2">
            {(['APPROVED', 'REJECTED'] as const).map(d => (
              <button key={d} onClick={() => setDecision(d)}
                className={cn('flex-1 py-2 rounded-lg border text-sm font-medium', decision === d ? (d === 'APPROVED' ? 'bg-green-600 text-white border-green-600' : 'bg-red-600 text-white border-red-600') : 'bg-white text-gray-600')}>
                {d === 'APPROVED' ? t('decision.approve') : t('decision.reject')}
              </button>
            ))}
          </div>
          <Field label={t('decision.note')}>
            <textarea className={input + ' resize-none'} rows={4} value={note} onChange={e => setNote(e.target.value)} />
          </Field>
        </div>
        <div className="p-5 border-t flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>{tc('cancel')}</Button>
          <Button size="sm" disabled={busy} onClick={() => onSave({ decision, note: note.trim() || undefined })}>{busy ? t('saving') : t('decision.save')}</Button>
        </div>
      </div>
    </div>
  );
}

function IdentityInner() {
  const t = useTranslations('identityVerification');
  const errMsg = useErrMsg();
  const money = useMoney();
  const qc = useQueryClient();
  const { user } = useAuthStore();
  const [status, setStatus] = useState('');
  const [deciding, setDeciding] = useState<any>(null);
  const isAdmin = ['ADMIN', 'SUPER_ADMIN'].includes(user?.role ?? '');
  const { can } = usePermissions();
  const canWrite = can('aml', 2); // the server enforces it too: read-only roles must not be offered the buttons

  const { data: settings, error: settingsError } = useQuery({
    queryKey: ['identity-settings'], queryFn: () => identityVerificationApi.settings().then(r => r.data),
  });
  const { data: items = [], isLoading } = useQuery<any[]>({
    queryKey: ['identity-verifications', status], queryFn: () => identityVerificationApi.list(status || undefined).then(r => r.data),
  });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['identity-settings'] }); qc.invalidateQueries({ queryKey: ['identity-verifications'] }); };
  const acceptMut = useMutation({ mutationFn: (v: number) => identityVerificationApi.acceptTerms(v), onSuccess: refresh, onError: e => alert(errMsg(e)) });
  const [notice, setNotice] = useState<{ id: string; text: string } | null>(null);
  const refreshMut = useMutation({
    mutationFn: (v: any) => identityVerificationApi.refresh(v.id).then(r => ({ before: v.status, after: r.data?.status as string })),
    onSuccess: (r, v) => { refresh(); setNotice({ id: v.id, text: r.after === r.before ? t('list.noResultYet') : t('list.statusUpdated', { status: STATUS[r.after] ? t(`status.${r.after}`) : r.after }) }); },
    onError: (e, v) => setNotice({ id: v.id, text: errMsg(e) }),
  });
  const decideMut = useMutation({
    mutationFn: ({ id, d }: { id: string; d: any }) => identityVerificationApi.decide(id, d),
    onSuccess: () => { refresh(); setDeciding(null); }, onError: e => alert(errMsg(e)),
  });

  if (settingsError) {
    return <div className="p-8 text-center text-gray-600">{t('unavailable')}</div>;
  }

  return (
    <div className="space-y-5 max-w-5xl">
      <div>
        <h1 className="text-xl font-bold text-gray-900">{t('title')}</h1>
        <p className="text-sm text-gray-500">{t('subtitle')}</p>
      </div>

      {settings && settings.addonActive === false && <AddonNotice />}
      {settings && settings.addonActive !== false && <ModeCard settings={settings} canAccept={isAdmin} busy={acceptMut.isPending} onAccept={v => acceptMut.mutate(v)} />}
      {settings?.addonActive !== false && <NewVerification canWrite={canWrite} mode={settings?.mode ?? 'MANUAL'} askPurpose={!!settings?.privacyNoticeUrl} onDone={refresh} />}

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-5 py-3 border-b flex items-center justify-between flex-wrap gap-2">
          <h2 className="font-semibold text-gray-900">{t('list.title')}</h2>
          <select className="border rounded-lg px-3 py-1.5 text-sm" value={status} onChange={e => setStatus(e.target.value)}>
            <option value="">{t('list.allStatuses')}</option>
            {Object.keys(STATUS).map(k => <option key={k} value={k}>{t(`status.${k}`)}</option>)}
          </select>
        </div>
        {isLoading ? <p className="p-5 text-sm text-gray-400">{t('list.loading')}</p> : items.length === 0 ? (
          <p className="p-8 text-center text-sm text-gray-500">{t('list.empty')}</p>
        ) : items.map(v => {
          const stKey = STATUS[v.status] ? v.status : 'ERROR';
          const st = STATUS[stKey];
          return (
            <div key={v.id} className="px-5 py-3 border-b last:border-b-0 flex flex-wrap items-center gap-3">
              <div className="flex-1 min-w-[200px]">
                <p className="text-sm font-medium text-gray-900">{v.subjectName} <span className="text-xs text-gray-400">· {v.subjectType === 'BUSINESS' ? t('kind.business') : t('kind.individual')}{v.country ? ` · ${v.country}` : ''}</span></p>
                <p className="text-xs text-gray-500">
                  {format(new Date(v.createdAt), 'dd/MM/yyyy HH:mm')} · {v.automated ? t('list.automatic', { provider: String(v.provider) }) : t('list.manual')}
                  {v.automated && v.unitPrice != null ? ` · ${money(v.unitPrice, v.currency ?? 'EUR')}` : ''}
                  {v.riskScore != null ? ` · ${t('list.risk', { score: String(v.riskScore) })}` : ''}
                </p>
                {PURPOSES[v.purpose] && <p className="text-xs text-gray-500 mt-0.5">{t('list.purpose', { purpose: t(`purpose.${v.purpose}`) })}{v.purposeReference ? ` · ${v.purposeReference}` : ''}</p>}
                <RowDetails v={v} />
                {v.decisionNote && <p className="text-xs text-gray-600 mt-0.5">“{v.decisionNote}”</p>}
                {v.actionUrl && v.status === 'PENDING' && (
                  <p className="text-xs mt-1 flex items-center gap-1.5 flex-wrap">
                    <Link2 className="w-3.5 h-3.5 text-blue-600" />
                    <span className="text-gray-600">{t('list.sendThisLink')}</span>
                    <button className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                      onClick={() => { navigator.clipboard?.writeText(v.actionUrl); }}>
                      <Copy className="w-3 h-3" /> {t('list.copyLink')}
                    </button>
                    <a className="text-blue-700 hover:underline" href={v.actionUrl} target="_blank" rel="noopener noreferrer">{t('list.open')}</a>
                    {canWrite && <SendLink v={v} onDone={refresh} />}
                  </p>
                )}
                {v.actionUrl && v.status === 'PENDING' && v.provider === 'DIDIT' && settings?.privacyNoticeUrl && <InformPerson url={`${settings.privacyNoticeUrl}?v=${v.id}`} />}
                {v.feature === 'sanctions' && v.provider === 'DIDIT' && settings?.privacyNoticeUrl && <InformPerson screening url={`${settings.privacyNoticeUrl}?v=${v.id}`} />}
                {notice && notice.id === v.id && <p className="text-xs text-gray-500 mt-1">{notice.text}</p>}
              </div>
              <span className={cn('text-xs font-medium rounded-full px-2.5 py-0.5 flex items-center gap-1', st.cls)}>
                {v.status === 'APPROVED' ? <CheckCircle2 className="w-3 h-3" /> : v.status === 'REJECTED' ? <XCircle className="w-3 h-3" /> : <Clock className="w-3 h-3" />}{t(`status.${stKey}`)}
              </span>
              {canWrite && v.automated && v.status === 'PENDING' && v.providerRefId && (
                <Button size="sm" variant="outline" disabled={refreshMut.isPending} onClick={() => refreshMut.mutate(v)}>
                  <RefreshCw className={cn('w-3.5 h-3.5 mr-1', refreshMut.isPending && refreshMut.variables?.id === v.id && 'animate-spin')} /> {t('list.refresh')}
                </Button>
              )}
              {canWrite && (['REVIEW', 'ERROR'].includes(v.status) || (v.status === 'REJECTED' && !v.decidedAt)) && (
                <Button size="sm" variant="outline" onClick={() => setDeciding(v)}>{v.status === 'REJECTED' ? t('list.review') : t('list.decide')}</Button>
              )}
            </div>
          );
        })}
      </div>

      {deciding && <DecisionModal v={deciding} busy={decideMut.isPending} onClose={() => setDeciding(null)} onSave={d => decideMut.mutate({ id: deciding.id, d })} />}
    </div>
  );
}

export default function IdentityVerificationPage() {
  return (
    <ModuleGuard moduleKey="aml">
      <IdentityInner />
    </ModuleGuard>
  );
}
