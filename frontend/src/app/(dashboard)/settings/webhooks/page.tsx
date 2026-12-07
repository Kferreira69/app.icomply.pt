'use client';

import { useState, Dispatch, SetStateAction } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { intlLocale } from '@/i18n/format';
import { webhooksApi } from '@/lib/api';
import {
  Webhook, Plus, Trash2, Edit2, CheckCircle2, XCircle, Loader2,
  Copy, Activity,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const EVENT_GROUPS: Record<string, string[]> = {
  risks:         ['risk.created', 'risk.high', 'risk.treatment_updated'],
  tasks:         ['task.overdue', 'task.completed'],
  capa:          ['capa.overdue', 'capa.completed'],
  evidence:      ['evidence.expiring', 'evidence.approved'],
  audits:        ['audit.started', 'audit.completed', 'finding.created'],
  vendors:       ['vendor.assessment_completed'],
  policies:      ['policy.approved'],
  gdpr:          ['dsar.received', 'breach.reported'],
  incidents:     ['incident.created', 'incident.resolved'],
};

/** The messages cannot have dots in their keys: risk.created is `event.risk_created`. */
const eventKey = (ev: string) => `event.${ev.replace(/\./g, '_')}`;
const KNOWN_EVENTS = Object.values(EVENT_GROUPS).flat();

const inp = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none';

function WebhookForm({
  form, setForm, onSubmit, onCancel, loading,
}: {
  form: { name: string; url: string; events: string[] };
  setForm: Dispatch<SetStateAction<{ name: string; url: string; events: string[] }>>;
  onSubmit: () => void;
  onCancel: () => void;
  loading: boolean;
}) {
  const t = useTranslations('webhooksPage');
  const toggleEvent = (ev: string) => {
    setForm(p => ({
      ...p,
      events: p.events.includes(ev) ? p.events.filter(e => e !== ev) : [...p.events, ev],
    }));
  };

  return (
    <div className="bg-gray-50 rounded-xl p-5 space-y-4 border border-gray-200">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1.5">{t('name')}</label>
          <input className={inp} value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder={t('namePlaceholder')} />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1.5">{t('url')}</label>
          {/* i18n-ignore */}
          <input className={inp} value={form.url} onChange={e => setForm(p => ({ ...p, url: e.target.value }))} placeholder="https://hooks.slack.com/..." />
        </div>
      </div>
      <div>
        <label className="block text-xs font-medium text-gray-600 mb-2">{t('events')}</label>
        <div className="space-y-3">
          {Object.entries(EVENT_GROUPS).map(([group, evs]) => (
            <div key={group}>
              <p className="text-xs font-medium text-gray-500 mb-1.5">{t(`group.${group}`)}</p>
              <div className="grid grid-cols-2 gap-1.5">
                {evs.map(ev => (
                  <label key={ev} className={cn('flex items-center gap-2 px-2 py-1.5 rounded-lg cursor-pointer text-xs border transition-colors',
                    form.events.includes(ev) ? 'bg-primary/5 border-primary/30 text-primary' : 'bg-white border-gray-200 text-gray-600 hover:border-gray-300')}>
                    <input type="checkbox" checked={form.events.includes(ev)} onChange={() => toggleEvent(ev)} className="w-3 h-3" />
                    {KNOWN_EVENTS.includes(ev) ? t(eventKey(ev)) : ev}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="flex gap-2 pt-1">
        <button onClick={onCancel} className="flex-1 py-2 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-100">{t('cancel')}</button>
        <button onClick={onSubmit} disabled={!form.name || !form.url || loading}
          className="flex-1 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90 disabled:opacity-50 flex items-center justify-center gap-2">
          {loading && <Loader2 className="w-4 h-4 animate-spin" />} {t('save')}
        </button>
      </div>
    </div>
  );
}

export default function WebhooksPage() {
  const t = useTranslations('webhooksPage');
  const dateLocale = intlLocale(useLocale());
  const dateTime = (value?: string | null) => value
    ? new Date(value).toLocaleString(dateLocale, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '—';
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', url: '', events: [] as string[] });

  const { data: webhooks = [], isLoading } = useQuery({
    queryKey: ['webhooks'],
    queryFn: () => webhooksApi.list().then(r => r.data),
  });

  const { data: features } = useQuery({
    queryKey: ['webhook-features'],
    queryFn: () => webhooksApi.features().then(r => r.data as { addon: boolean }),
  });

  const createMutation = useMutation({
    mutationFn: (d: any) => webhooksApi.create(d),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['webhooks'] }); setShowForm(false); setForm({ name: '', url: '', events: [] }); },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, ...d }: any) => webhooksApi.update(id, d),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['webhooks'] }); setEditingId(null); },
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => webhooksApi.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['webhooks'] }),
  });

  const copySecret = (secret: string) => {
    navigator.clipboard.writeText(secret);
    setCopied(secret.slice(0, 8));
    setTimeout(() => setCopied(null), 2000);
  };

  return (
    <div className="max-w-2xl space-y-5">
      {features && !features.addon && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-800">
          {t.rich('addonNotice', { strong: c => <strong>{c}</strong> })}{' '}
          <Link href="/settings/api" className="underline">{t('requestActivation')}</Link>
        </div>
      )}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-violet-50 flex items-center justify-center">
              <Webhook className="w-5 h-5 text-violet-600" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-gray-900">{t('title')}</h2>
              <p className="text-xs text-gray-500">{t('subtitle')}</p>
            </div>
          </div>
          <button onClick={() => { setShowForm(true); setEditingId(null); }}
            className="flex items-center gap-1.5 text-sm text-primary hover:underline">
            <Plus className="w-4 h-4" /> {t('newWebhook')}
          </button>
        </div>

        {showForm && !editingId && (
          <div className="mb-4">
            <WebhookForm
              form={form}
              setForm={setForm}
              onSubmit={() => createMutation.mutate(form)}
              onCancel={() => { setShowForm(false); setForm({ name: '', url: '', events: [] }); }}
              loading={createMutation.isPending}
            />
          </div>
        )}

        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
          </div>
        ) : (webhooks as any[]).length === 0 ? (
          <div className="text-center py-8 text-sm text-gray-400">
            <Webhook className="w-8 h-8 mx-auto mb-2 text-gray-300" />
            {t('empty')}
          </div>
        ) : (
          <div className="space-y-3">
            {(webhooks as any[]).map((wh: any) => (
              <div key={wh.id} className="border border-gray-100 rounded-xl overflow-hidden">
                <div className="flex items-center justify-between p-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={cn('w-2.5 h-2.5 rounded-full flex-shrink-0', wh.isActive ? 'bg-green-500' : 'bg-gray-300')} />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-gray-900">{wh.name}</p>
                      <p className="text-xs text-gray-400 truncate">{wh.url}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0 ml-3">
                    <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded">{t('eventCount', { count: wh.events?.length || 0 })}</span>
                    {wh.failureCount > 0 && (
                      <span className="text-xs bg-red-100 text-red-600 px-2 py-0.5 rounded">{t('errorCount', { count: wh.failureCount })}</span>
                    )}
                    <button onClick={() => updateMutation.mutate({ id: wh.id, isActive: !wh.isActive })}
                      className={cn('text-xs px-2 py-1 rounded-lg font-medium', wh.isActive ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500')}>
                      {wh.isActive ? t('active') : t('paused')}
                    </button>
                    {wh.secret && (
                      <button type="button" onClick={() => copySecret(wh.secret)} title={t('copySecretTitle')} aria-label={t('copySecret')}
                        className="p-1.5 hover:bg-gray-50 rounded-lg text-gray-400 hover:text-gray-700">
                        {copied === wh.secret.slice(0, 8) ? <CheckCircle2 className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    )}
                    <button onClick={() => { setEditingId(editingId === wh.id ? null : wh.id); setForm({ name: wh.name, url: wh.url, events: wh.events || [] }); setShowForm(false); }}
                      title={t('edit')} aria-label={t('edit')}
                      className="p-1.5 hover:bg-gray-50 rounded-lg text-gray-400 hover:text-gray-700">
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={() => { if (confirm(t('confirmRemove'))) removeMutation.mutate(wh.id); }}
                      title={t('remove')} aria-label={t('remove')}
                      className="p-1.5 hover:bg-red-50 rounded-lg text-gray-400 hover:text-red-500">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {editingId === wh.id && (
                  <div className="border-t border-gray-100 p-4">
                    <WebhookForm
                      form={form}
                      setForm={setForm}
                      onSubmit={() => updateMutation.mutate({ id: wh.id, ...form })}
                      onCancel={() => setEditingId(null)}
                      loading={updateMutation.isPending}
                    />
                  </div>
                )}

                {/* Recent deliveries */}
                {wh.deliveries?.length > 0 && (
                  <div className="border-t border-gray-100 px-4 py-2">
                    <p className="text-xs font-medium text-gray-500 mb-1.5 flex items-center gap-1">
                      <Activity className="w-3 h-3" /> {t('recentDeliveries')}
                    </p>
                    <div className="flex gap-2 flex-wrap">
                      {wh.deliveries.slice(0, 5).map((d: any) => (
                        <div key={d.id}
                          title={[dateTime(d.deliveredAt), d.errorMsg, d.attempts > 1 && t('attempts', { count: d.attempts }),
                            d.nextAttemptAt && !d.success && t('nextAttempt', { date: dateTime(d.nextAttemptAt) })].filter(Boolean).join(' · ')}
                          className={cn('flex items-center gap-1 text-xs px-2 py-1 rounded-full', d.success ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600')}>
                          {d.success ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                          {d.event} {d.statusCode ? `(${d.statusCode})` : d.errorMsg ? `(${d.errorMsg})` : ''}
                          {!d.success && d.nextAttemptAt && ` · ${t('willRetry')}`}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 text-xs text-blue-700 space-y-1">
        <p>{t.rich('securityNote', { strong: c => <strong>{c}</strong>, code: c => <code>{c}</code> })}</p>
        <p>{t.rich('retryNote', { strong: c => <strong>{c}</strong> })}</p>
        <p>{t.rich('responseNote', { strong: c => <strong>{c}</strong> })}</p>
        <p>{t.rich('examples', { strong: c => <strong>{c}</strong>, link: c => <Link href="/docs/api" className="underline">{c}</Link> })}</p>
      </div>
    </div>
  );
}
