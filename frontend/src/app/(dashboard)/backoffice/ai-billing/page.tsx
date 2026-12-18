'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Plus, Trash2, Wallet } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { intlLocale } from '@/i18n/format';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';

interface ModelPrice { model: string; input: number; output: number }
interface Config {
  enabled: boolean; multiplier: number; eurPerUsd: number; packs: number[];
  validityMonths: number; courtesyEur: number; prices: ModelPrice[];
}
interface Client {
  id: string; name: string; demo: boolean; ownKey: boolean; availableEur: number;
  requests30d: number; ownKeyRequests30d: number; costEur30d: number; chargedEur30d: number;
}
interface Overview {
  config: Config;
  stripe: { ok: true; mode: 'test' | 'live' } | { ok: false; reason: string };
  courtesyCandidates: number;
  clients: Client[];
}
interface Credit {
  id: string; kind: 'PACK' | 'MANUAL' | 'COURTESY'; amount: number; remaining: number;
  expiresAt: string; cancelledAt: string | null; createdAt: string; note: string | null;
}

const errMsg = (e: any, fallback: string) => {
  const m = e?.response?.data?.message;
  return Array.isArray(m) ? m.join(', ') : m || e?.message || fallback;
};
const input = 'w-full border rounded-lg px-3 py-2 text-sm';
/** A decimal typed with a comma or a point. */
const number = (text: string) => (text.trim() === '' ? NaN : Number(text.trim().replace(',', '.')));

function useMoney() {
  const locale = intlLocale(useLocale());
  return (n: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' }).format(n);
}

function SettingsForm({ overview }: { overview: Overview }) {
  const t = useTranslations('backofficeAiBilling');
  const qc = useQueryClient();
  const c = overview.config;
  const [multiplier, setMultiplier] = useState(String(c.multiplier));
  const [eurPerUsd, setEurPerUsd] = useState(String(c.eurPerUsd));
  const [packs, setPacks] = useState(c.packs.join(', '));
  const [validity, setValidity] = useState(String(c.validityMonths));
  const [courtesy, setCourtesy] = useState(String(c.courtesyEur));
  const [prices, setPrices] = useState(c.prices.map((p) => ({ model: p.model, input: String(p.input), output: String(p.output) })));
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const save = useMutation({
    mutationFn: (patch: Partial<Config>) => api.put('/ai-billing/admin/settings', patch).then((r) => r.data as { courtesyGiven: number }),
    onMutate: () => setMessage(null),
    onSuccess: (r) => {
      setMessage({ ok: true, text: r.courtesyGiven ? t('savedWithCourtesy', { count: r.courtesyGiven }) : t('saved') });
      void qc.invalidateQueries({ queryKey: ['ai-billing-admin'] });
      void qc.invalidateQueries({ queryKey: ['ai-balance'] });
    },
    onError: (e) => setMessage({ ok: false, text: errMsg(e, t('unexpectedError')) }),
  });

  const values = (): Partial<Config> => ({
    multiplier: number(multiplier),
    eurPerUsd: number(eurPerUsd),
    packs: packs.split(/[;,\s]+/).filter(Boolean).map(Number),
    validityMonths: number(validity),
    courtesyEur: number(courtesy),
    prices: prices.map((p) => ({ model: p.model.trim(), input: number(p.input), output: number(p.output) })),
  });

  const toggle = () => {
    const question = c.enabled
      ? t('confirmOff')
      : t('confirmOn', { count: overview.courtesyCandidates, amount: c.courtesyEur });
    if (window.confirm(question)) save.mutate({ enabled: !c.enabled });
  };

  const setPrice = (i: number, field: 'model' | 'input' | 'output', value: string) =>
    setPrices((rows) => rows.map((row, at) => (at === i ? { ...row, [field]: value } : row)));

  return (
    <div className="bg-white rounded-xl border p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-gray-900">{t(c.enabled ? 'onTitle' : 'offTitle')}</h2>
          <p className="text-xs text-gray-500 mt-0.5 max-w-xl">{t(c.enabled ? 'onText' : 'offText')}</p>
        </div>
        <Button variant={c.enabled ? 'outline' : 'default'} disabled={save.isPending} onClick={toggle}>
          {t(c.enabled ? 'switchOff' : 'switchOn')}
        </Button>
      </div>

      {(!overview.stripe.ok || overview.stripe.mode === 'test') && (
        <p className="flex items-start gap-2 text-xs rounded-lg bg-amber-50 text-amber-900 px-3 py-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
          <span>{overview.stripe.ok ? t('stripeTest') : t('stripeOff', { reason: overview.stripe.reason })}</span>
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-xs text-gray-600 space-y-1">
          <span>{t('multiplier')}</span>
          <input className={input} inputMode="decimal" value={multiplier} onChange={(e) => setMultiplier(e.target.value)} />
          <span className="block text-gray-400">{t('multiplierHint')}</span>
        </label>
        <label className="text-xs text-gray-600 space-y-1">
          <span>{t('eurPerUsd')}</span>
          <input className={input} inputMode="decimal" value={eurPerUsd} onChange={(e) => setEurPerUsd(e.target.value)} />
        </label>
        <label className="text-xs text-gray-600 space-y-1">
          <span>{t('packs')}</span>
          <input className={input} value={packs} onChange={(e) => setPacks(e.target.value)} />
        </label>
        <label className="text-xs text-gray-600 space-y-1">
          <span>{t('validity')}</span>
          <input className={input} inputMode="numeric" value={validity} onChange={(e) => setValidity(e.target.value)} />
        </label>
        <label className="text-xs text-gray-600 space-y-1">
          <span>{t('courtesy')}</span>
          <input className={input} inputMode="decimal" value={courtesy} onChange={(e) => setCourtesy(e.target.value)} />
          <span className="block text-gray-400">{t('courtesyHint')}</span>
        </label>
      </div>

      <div>
        <h3 className="text-sm font-semibold text-gray-900">{t('pricesTitle')}</h3>
        <p className="text-xs text-gray-500 mt-0.5 mb-2">{t('pricesHint')}</p>
        <div className="space-y-2">
          <div className="grid grid-cols-[1fr_7rem_7rem_2rem] gap-2 text-[11px] text-gray-500">
            <span>{t('model')}</span><span>{t('inputPrice')}</span><span>{t('outputPrice')}</span><span />
          </div>
          {prices.map((p, i) => (
            <div key={i} className="grid grid-cols-[1fr_7rem_7rem_2rem] gap-2 items-center">
              <input className={input} aria-label={t('model')} value={p.model} onChange={(e) => setPrice(i, 'model', e.target.value)} />
              <input className={input} aria-label={t('inputPrice')} inputMode="decimal" value={p.input} onChange={(e) => setPrice(i, 'input', e.target.value)} />
              <input className={input} aria-label={t('outputPrice')} inputMode="decimal" value={p.output} onChange={(e) => setPrice(i, 'output', e.target.value)} />
              {p.model === '*' ? <span /> : (
                <button type="button" className="p-1.5 text-gray-400 hover:text-red-600" aria-label={t('removeModel', { model: p.model })} onClick={() => setPrices((rows) => rows.filter((_, at) => at !== i))}>
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
          <Button size="sm" variant="outline" onClick={() => setPrices((rows) => [...rows, { model: '', input: '', output: '' }])}>
            <Plus className="w-4 h-4 mr-1" /> {t('addModel')}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={save.isPending} onClick={() => save.mutate(values())}>{t('save')}</Button>
        {message && <p role={message.ok ? 'status' : 'alert'} className={`text-sm ${message.ok ? 'text-green-700' : 'text-red-700'}`}>{message.text}</p>}
      </div>
    </div>
  );
}

function ClientCredits({ client }: { client: Client }) {
  const t = useTranslations('backofficeAiBilling');
  const money = useMoney();
  const locale = intlLocale(useLocale());
  const qc = useQueryClient();
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const key = ['ai-billing-credits', client.id];
  const { data } = useQuery<Credit[]>({ queryKey: key, queryFn: () => api.get(`/ai-billing/admin/clients/${client.id}/credits`).then((r) => r.data) });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: key });
    void qc.invalidateQueries({ queryKey: ['ai-billing-admin'] });
  };
  const add = useMutation({
    mutationFn: () => api.post(`/ai-billing/admin/clients/${client.id}/credits`, { amount: number(amount), note }),
    onMutate: () => setError(null),
    onSuccess: () => { setAmount(''); setNote(''); refresh(); },
    onError: (e) => setError(errMsg(e, t('unexpectedError'))),
  });
  const cancel = useMutation({
    mutationFn: (id: string) => api.post(`/ai-billing/admin/credits/${id}/cancel`),
    onSuccess: refresh,
    onError: (e) => setError(errMsg(e, t('unexpectedError'))),
  });
  const day = (d: string) => new Date(d).toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' });

  return (
    <div className="bg-gray-50 rounded-lg p-4 space-y-3">
      <div className="grid gap-2 sm:grid-cols-[8rem_1fr_auto] items-end">
        <label className="text-xs text-gray-600 space-y-1">
          <span>{t('creditAmount')}</span>
          <input className={input} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label className="text-xs text-gray-600 space-y-1">
          <span>{t('creditNote')}</span>
          <input className={input} placeholder={t('creditNotePlaceholder')} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <Button disabled={add.isPending} onClick={() => add.mutate()}>{t('addCredit')}</Button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {data?.length ? (
        <ul className="divide-y">
          {data.map((c) => (
            <li key={c.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-700">
              <span>{day(c.createdAt)} · {t(`kind.${c.kind}`)} · {money(c.amount)} · {t('creditLeft', { amount: money(c.remaining) })} · {c.cancelledAt ? t('creditCancelled') : t('creditExpires', { date: day(c.expiresAt) })}{c.note ? ` · ${c.note}` : ''}</span>
              {!c.cancelledAt && c.remaining > 0 && (
                <Button size="sm" variant="outline" disabled={cancel.isPending} onClick={() => { if (window.confirm(t('confirmCancelCredit', { amount: money(c.remaining) }))) cancel.mutate(c.id); }}>
                  {t('cancelCredit')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : <p className="text-xs text-gray-500">{t('noCredits')}</p>}
    </div>
  );
}

function ClientsTable({ clients }: { clients: Client[] }) {
  const t = useTranslations('backofficeAiBilling');
  const money = useMoney();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const shown = clients.filter((c) => c.name.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <div className="bg-white rounded-xl border p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold text-gray-900">{t('clientsTitle')}</h2>
          <p className="text-xs text-gray-500 mt-0.5">{t('clientsHint')}</p>
        </div>
        <input className="border rounded-lg px-3 py-2 text-sm w-full sm:w-64" placeholder={t('search')} aria-label={t('search')} value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      {shown.length === 0 ? <p className="text-sm text-gray-500">{t('noClients')}</p> : (
        <div className="divide-y">
          {shown.map((c) => (
            <div key={c.id} className="py-2.5 space-y-2">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
                <p className="text-sm font-medium text-gray-900 flex-1 min-w-[180px]">
                  {c.name}
                  {c.demo && <span className="ml-2 text-[11px] rounded-full px-2 py-0.5 bg-gray-100 text-gray-500">{t('demo')}</span>}
                  {c.ownKey && <span className="ml-2 text-[11px] rounded-full px-2 py-0.5 bg-blue-50 text-blue-700">{t('ownKey')}</span>}
                </p>
                <p className="text-xs text-gray-500">{t('balance')} <span className="text-gray-900 font-medium">{money(c.availableEur)}</span></p>
                <p className="text-xs text-gray-500">{t('requests30d')} <span className="text-gray-900 font-medium">{c.requests30d + c.ownKeyRequests30d}</span></p>
                <p className="text-xs text-gray-500">{t('cost30d')} <span className="text-gray-900 font-medium">{money(c.costEur30d)}</span></p>
                <p className="text-xs text-gray-500">{t('charged30d')} <span className="text-gray-900 font-medium">{money(c.chargedEur30d)}</span></p>
                <p className="text-xs text-gray-500">{t('margin30d')} <span className={`font-medium ${c.chargedEur30d - c.costEur30d < 0 ? 'text-red-700' : 'text-green-700'}`}>{money(c.chargedEur30d - c.costEur30d)}</span></p>
                <Button size="sm" variant="outline" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>{t(open === c.id ? 'close' : 'manage')}</Button>
              </div>
              {open === c.id && <ClientCredits client={c} />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Backoffice: the prepaid AI packs. Switch, margin, prices, and each customer's balance and cost. */
export default function AiBillingPage() {
  const t = useTranslations('backofficeAiBilling');
  const { data, error, isLoading } = useQuery<Overview>({
    queryKey: ['ai-billing-admin'],
    queryFn: () => api.get('/ai-billing/admin').then((r) => r.data),
    retry: false,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2"><Wallet className="w-5 h-5 text-violet-600" /> {t('title')}</h1>
        <p className="text-sm text-gray-500 mt-1">{t('subtitle')}</p>
      </div>
      {isLoading && <p className="text-sm text-gray-400">{t('loading')}</p>}
      {error != null && <p role="alert" className="text-sm text-red-700">{errMsg(error, t('unexpectedError'))}</p>}
      {data && (
        <>
          <SettingsForm overview={data} />
          <ClientsTable clients={data.clients} />
        </>
      )}
    </div>
  );
}
