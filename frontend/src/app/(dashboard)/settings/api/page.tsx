'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, KeyRound, Loader2, Lock, Plus } from 'lucide-react';
import { api, apiKeysApi } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { cn, formatDate, formatDateTime } from '@/lib/utils';

interface ApiKey {
  id: string; name: string; prefix: string; scopes: string[]; ratePerMinute: number;
  expiresAt: string | null; revokedAt: string | null; lastUsedAt: string | null; requestCount: number; createdAt: string;
}

const inp = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none';
const label = 'block text-xs font-medium text-gray-600 mb-1.5';
const EMPTY = { name: '', scopes: [] as string[], expiresOn: '', ratePerMinute: '60' };
// next-intl reads dots as nesting, and these names have a colon
const scopeKey = (scope: string) => `scope.${scope.replace(':', '_')}`;

const state = (k: ApiKey) => (k.revokedAt ? 'revoked' : k.expiresAt && new Date(k.expiresAt) <= new Date() ? 'expired' : 'active');

function CopyButton({ text }: { text: string }) {
  const t = useTranslations('apiAccess');
  const [copied, setCopied] = useState(false);
  return (
    <Button size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })}>
      {copied ? <Check className="w-3.5 h-3.5 mr-1 text-green-600" /> : <Copy className="w-3.5 h-3.5 mr-1" />}
      {copied ? t('copied') : t('copy')}
    </Button>
  );
}

/** Explains the add-on and asks for it with one click (a support ticket). */
function AddonNotice() {
  const t = useTranslations('apiAccess');
  const [ticket, setTicket] = useState<string | null>(null);
  const request = useMutation({
    // written in Portuguese on purpose: it is read by our support team
    mutationFn: () => api.post('/support-tickets', {
      category: 'ONBOARDING', priority: 'MEDIUM',
      subject: 'Ativar o add-on API Access', // i18n-ignore
      // i18n-ignore
      description: 'Gostaríamos de ativar o add-on API Access (chaves de API, API de integração e envio de webhooks). Por favor contactem-nos com as condições.',
    }),
    onSuccess: ({ data }) => setTicket(data?.ticketNumber ?? '—'),
  });
  return (
    <div className="bg-white rounded-xl border border-amber-200 shadow-sm p-5 flex items-start gap-3">
      <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0"><Lock className="w-5 h-5" /></div>
      <div className="space-y-2">
        <p className="font-semibold text-gray-900">{t('addonTitle')}</p>
        <p className="text-sm text-gray-600">{t('addonText')}</p>
        {ticket
          ? <p className="text-sm text-green-700">{t('addonSent', { ticket })}</p>
          : <Button size="sm" disabled={request.isPending} onClick={() => request.mutate()}>{t('addonRequest')}</Button>}
      </div>
    </div>
  );
}

function Requests({ id }: { id: string }) {
  const t = useTranslations('apiAccess');
  const { data, isLoading } = useQuery({ queryKey: ['api-key-requests', id], queryFn: () => apiKeysApi.requests(id).then((r) => r.data as any[]) });
  if (isLoading) return <p className="text-xs text-gray-400">{t('loading')}</p>;
  if (!data?.length) return <p className="text-xs text-gray-400">{t('noRequests')}</p>;
  return (
    <div className="max-h-56 overflow-y-auto">
      <table className="w-full text-xs">
        <tbody>
          {data.map((r) => (
            <tr key={r.id} className="border-b border-gray-50 last:border-0">
              <td className="py-1 pr-2 text-gray-500 whitespace-nowrap">{formatDateTime(r.createdAt)}</td>
              <td className="py-1 pr-2 font-mono">{r.method}</td>
              <td className="py-1 pr-2 font-mono break-all">{r.path}</td>
              <td className={cn('py-1 text-right font-medium', r.status < 400 ? 'text-green-700' : 'text-red-600')}>{r.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ApiKeysPage() {
  const t = useTranslations('apiAccess');
  const qc = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const [showForm, setShowForm] = useState(false);
  const [newKey, setNewKey] = useState<{ name: string; key: string } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const { data: features } = useQuery({
    queryKey: ['api-key-features'],
    queryFn: () => apiKeysApi.features().then((r) => r.data as { addon: boolean; scopes: string[] }),
  });
  const { data: keys = [], isLoading } = useQuery({ queryKey: ['api-keys'], queryFn: () => apiKeysApi.list().then((r) => r.data as ApiKey[]) });

  const create = useMutation({
    mutationFn: () => apiKeysApi.create({
      name: form.name,
      scopes: form.scopes,
      ratePerMinute: form.ratePerMinute,
      // valid until the end of the chosen day
      ...(form.expiresOn && { expiresAt: new Date(`${form.expiresOn}T23:59:59`).toISOString() }),
    }),
    onSuccess: ({ data }) => {
      setNewKey({ name: data.name, key: data.key });
      setForm(EMPTY);
      setShowForm(false);
      qc.invalidateQueries({ queryKey: ['api-keys'] });
    },
  });
  const revoke = useMutation({
    mutationFn: (id: string) => apiKeysApi.revoke(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['api-keys'] }),
  });

  const toggle = (scope: string) =>
    setForm((f) => ({ ...f, scopes: f.scopes.includes(scope) ? f.scopes.filter((s) => s !== scope) : [...f.scopes, scope] }));
  const example = `curl -H "X-API-Key: icp_..." ${api.defaults.baseURL ?? ''}/integration/risks`;

  return (
    <div className="max-w-3xl space-y-5">
      {features && !features.addon && <AddonNotice />}

      {newKey && (
        <div className="bg-green-50 border border-green-200 rounded-xl p-5 space-y-3">
          <p className="text-sm font-semibold text-green-900">{t('newKeyTitle', { name: newKey.name })}</p>
          <p className="text-xs text-green-800">{t('newKeyText')}</p>
          <code className="block bg-white border border-green-200 rounded-lg px-3 py-2 text-xs break-all">{newKey.key}</code>
          <div className="flex gap-2">
            <CopyButton text={newKey.key} />
            <Button size="sm" variant="ghost" onClick={() => setNewKey(null)}>{t('done')}</Button>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
        <div className="flex items-start justify-between gap-3 mb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-violet-50 flex items-center justify-center flex-shrink-0"><KeyRound className="w-5 h-5 text-violet-600" /></div>
            <div>
              <h2 className="text-base font-semibold text-gray-900">{t('title')}</h2>
              <p className="text-xs text-gray-500">{t('subtitle')}</p>
            </div>
          </div>
          {features?.addon && !showForm && (
            <Button size="sm" className="flex-shrink-0" onClick={() => setShowForm(true)}><Plus className="w-3.5 h-3.5 mr-1" />{t('newKey')}</Button>
          )}
        </div>

        {showForm && features?.addon && (
          <form className="bg-gray-50 border border-gray-200 rounded-xl p-5 space-y-4 mb-5" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
            <div>
              <label className={label} htmlFor="key-name">{t('name')}</label>
              <input id="key-name" className={inp} maxLength={100} required value={form.name} placeholder={t('namePlaceholder')}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
            </div>
            <fieldset>
              <legend className={label}>{t('permissions')}</legend>
              <div className="grid sm:grid-cols-2 gap-1.5">
                {features.scopes.map((scope) => (
                  <label key={scope} className={cn('flex items-center gap-2 px-2 py-1.5 rounded-lg cursor-pointer text-xs border',
                    form.scopes.includes(scope) ? 'bg-primary/5 border-primary/30 text-primary' : 'bg-white border-gray-200 text-gray-600')}>
                    <input type="checkbox" checked={form.scopes.includes(scope)} onChange={() => toggle(scope)} />
                    {t(scopeKey(scope))}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className={label} htmlFor="key-expiry">{t('expiresOn')}</label>
                <input id="key-expiry" type="date" className={inp} value={form.expiresOn} min={new Date().toISOString().slice(0, 10)}
                  onChange={(e) => setForm((f) => ({ ...f, expiresOn: e.target.value }))} />
              </div>
              <div>
                <label className={label} htmlFor="key-rate">{t('rate')}</label>
                <input id="key-rate" type="number" min={1} max={600} className={inp} value={form.ratePerMinute}
                  onChange={(e) => setForm((f) => ({ ...f, ratePerMinute: e.target.value }))} />
              </div>
            </div>
            <div className="flex gap-2 justify-end">
              <Button type="button" size="sm" variant="outline" onClick={() => { setShowForm(false); setForm(EMPTY); }}>{t('cancel')}</Button>
              <Button type="submit" size="sm" disabled={!form.name.trim() || !form.scopes.length || create.isPending}>
                {create.isPending && <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />}{t('create')}
              </Button>
            </div>
          </form>
        )}

        {isLoading ? (
          <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
        ) : !keys.length ? (
          <p className="text-center py-8 text-sm text-gray-400">{t('empty')}</p>
        ) : (
          <div className="space-y-3">
            {keys.map((k) => (
              <div key={k.id} className="border border-gray-100 rounded-xl p-4 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-900 flex items-center gap-2 flex-wrap">
                      {k.name}
                      <span className={cn('text-xs px-2 py-0.5 rounded', state(k) === 'active' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500')}>{t(state(k))}</span>
                    </p>
                    <p className="text-xs text-gray-400 font-mono">{k.prefix}…</p>
                  </div>
                  <div className="flex gap-1 flex-shrink-0">
                    <Button size="sm" variant="ghost" aria-expanded={openId === k.id} onClick={() => setOpenId(openId === k.id ? null : k.id)}>{t('requests')}</Button>
                    {!k.revokedAt && (
                      <Button size="sm" variant="ghost" className="text-red-600" disabled={revoke.isPending}
                        onClick={() => { if (window.confirm(t('revokeConfirm', { name: k.name }))) revoke.mutate(k.id); }}>{t('revoke')}</Button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  {k.scopes.map((s) => <span key={s} className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded">{t(scopeKey(s))}</span>)}
                </div>
                <p className="text-xs text-gray-500">
                  {t('createdOn', { date: formatDate(k.createdAt) })}
                  {' · '}{k.expiresAt ? t('expires', { date: formatDate(k.expiresAt) }) : t('noExpiry')}
                  {' · '}{k.lastUsedAt ? t('lastUsed', { date: formatDateTime(k.lastUsedAt) }) : t('neverUsed')}
                  {' · '}{t('totalRequests', { count: k.requestCount })}
                  {' · '}{t('perMinute', { count: k.ratePerMinute })}
                </p>
                {openId === k.id && <div className="border-t border-gray-100 pt-2"><Requests id={k.id} /></div>}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 text-xs text-blue-800 space-y-2">
        <p><strong>{t('howTitle')}</strong> {t('howText')}</p>
        <code className="block bg-white border border-blue-100 rounded-lg px-3 py-2 break-all">{example}</code>
        <p>{t('howNotes')}</p>
        <p className="flex gap-4">
          <Link href="/docs/api" className="underline">{t('docs')}</Link>
          {/* i18n-ignore */}
          <Link href="/settings/webhooks" className="underline">Webhooks</Link>
        </p>
      </div>
    </div>
  );
}
