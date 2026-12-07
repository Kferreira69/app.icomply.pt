'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { differenceInDays, isAfter } from 'date-fns';
import { FolderOpen, Pencil, Plus, UserCheck } from 'lucide-react';
import { gdprApi } from '@/lib/api';
import { usePermissions } from '@/hooks/use-permissions';
import { Button } from '@/components/ui/button';
import { PublicFormCard, useDsarFeatures } from './DsarAddon';
import { DsarManageModal } from './DsarManageModal';
import { CLOSED, DSAR_STATUSES, DSAR_TYPES, STATUS_STYLES, TYPE_STYLES, reference } from './dsar-shared';

const input = 'w-full border rounded-lg px-3 py-2 text-sm';
const label = 'block text-sm font-medium text-gray-700 mb-1';
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
/** The same rule as the API: 30 days from the reception of the request. */
const defaultDue = (received: string) => isoDay(new Date(new Date(received).getTime() + 30 * 24 * 60 * 60 * 1000));

// ── Create / edit ─────────────────────────────────────────────
function DsarModal({ onClose, onSave, initial, error }: { onClose: () => void; onSave: (d: any) => void; initial?: any; error?: string | null }) {
  const t = useTranslations('dsar');
  const today = isoDay(new Date());
  const [missing, setMissing] = useState(false);
  const [form, setForm] = useState({
    requestType: initial?.requestType ?? 'ACCESS',
    subjectName: initial?.subjectName ?? '',
    subjectEmail: initial?.subjectEmail ?? '',
    description: initial?.description ?? '',
    receivedAt: initial?.receivedAt ? initial.receivedAt.slice(0, 10) : today,
    dueAt: initial?.dueAt ? initial.dueAt.slice(0, 10) : defaultDue(today),
    status: initial?.status ?? 'RECEIVED',
    responseNotes: initial?.responseNotes ?? '',
  });
  const set = (k: string, v: string) => setForm((p) => ({ ...p, [k]: v }));
  // The deadline follows the date of reception until someone chooses another one.
  const [dueFollows, setDueFollows] = useState(
    () => !initial || (!initial.extendedAt && !!initial.receivedAt && initial.dueAt?.slice(0, 10) === defaultDue(initial.receivedAt.slice(0, 10))),
  );
  const setReceived = (v: string) => setForm((p) => ({ ...p, receivedAt: v, dueAt: dueFollows && v ? defaultDue(v) : p.dueAt }));
  const setDue = (v: string) => { setDueFollows(false); set('dueAt', v); };

  function save() {
    if (!form.subjectName.trim() || !form.subjectEmail.trim()) { setMissing(true); return; }
    onSave({
      requestType: form.requestType,
      subjectName: form.subjectName,
      subjectEmail: form.subjectEmail,
      // when editing, an emptied text is sent as empty so that the server clears it; leaving it out would keep the old one
      description: initial ? form.description : form.description || undefined,
      receivedAt: form.receivedAt || undefined,
      // a deadline that was cleared goes back to the legal one, counted from the date of reception;
      // an extended request keeps its extended deadline (left out, the server does not change it)
      dueAt: form.dueAt
        ? new Date(form.dueAt).toISOString()
        : form.receivedAt && !initial?.extendedAt ? new Date(defaultDue(form.receivedAt)).toISOString() : undefined,
      ...(initial && { status: form.status, responseNotes: form.responseNotes }),
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div role="dialog" aria-modal="true" aria-label={initial ? t('edit') : t('newTitle')}
        className="bg-white rounded-xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="p-6 border-b flex items-center justify-between">
          <h2 className="text-lg font-semibold">{initial ? t('edit') : t('newTitle')}</h2>
          <button type="button" onClick={onClose} aria-label={t('close')} className="text-gray-400 hover:text-gray-600 text-2xl">&times;</button>
        </div>
        <div className="p-6 space-y-4">
          <div>
            <label className={label} htmlFor="dsar-type">{t('requestType')} *</label>
            <select id="dsar-type" className={input} value={form.requestType} onChange={(e) => set('requestType', e.target.value)}>
              {DSAR_TYPES.map((k) => <option key={k} value={k}>{t(`type_${k}`)}</option>)}
            </select>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className={label} htmlFor="dsar-name">{t('subjectName')} *</label>
              <input id="dsar-name" className={input} value={form.subjectName} onChange={(e) => set('subjectName', e.target.value)} placeholder={t('fullName')} />
            </div>
            <div>
              <label className={label} htmlFor="dsar-email">{t('subjectEmail')} *</label>
              <input id="dsar-email" type="email" className={input} value={form.subjectEmail} onChange={(e) => set('subjectEmail', e.target.value)} />
            </div>
          </div>
          <div>
            <label className={label} htmlFor="dsar-description">{t('description')}</label>
            <textarea id="dsar-description" className={input} rows={3} value={form.description} onChange={(e) => set('description', e.target.value)} placeholder={t('describe')} />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className={label} htmlFor="dsar-received">{t('receivedDate')}</label>
              <input id="dsar-received" type="date" className={input} max={today} value={form.receivedAt} onChange={(e) => setReceived(e.target.value)} />
            </div>
            <div>
              <label className={label} htmlFor="dsar-due">{t('dueAt')}</label>
              <input id="dsar-due" type="date" className={input} value={form.dueAt} onChange={(e) => setDue(e.target.value)} />
            </div>
          </div>
          {initial && (
            <>
              <div>
                <label className={label} htmlFor="dsar-status">{t('status')}</label>
                <select id="dsar-status" className={input} value={form.status} onChange={(e) => set('status', e.target.value)}>
                  {DSAR_STATUSES.map((k) => <option key={k} value={k}>{t(`status_${k}`)}</option>)}
                </select>
              </div>
              <div>
                <label className={label} htmlFor="dsar-notes">{t('responseNotes')}</label>
                <textarea id="dsar-notes" className={input} rows={2} value={form.responseNotes} onChange={(e) => set('responseNotes', e.target.value)} />
              </div>
            </>
          )}
          {missing && <p role="alert" className="text-sm text-red-600">{t('required')}</p>}
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        </div>
        <div className="p-6 border-t flex justify-end gap-3">
          <Button variant="outline" onClick={onClose}>{t('cancel')}</Button>
          <Button onClick={save}>{initial ? t('save') : t('register')}</Button>
        </div>
      </div>
    </div>
  );
}

// ── Tab ───────────────────────────────────────────────────────
/** `canRegister`: registering a request by hand needs the GDPR in the plan; answering a received one does not. */
export function DsarTab({ canRegister = true }: { canRegister?: boolean }) {
  const t = useTranslations('dsar');
  const locale = useLocale();
  const qc = useQueryClient();
  const features = useDsarFeatures();
  const canWrite = usePermissions().can('gdpr', 2);
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [managing, setManaging] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: dsarList = [], isLoading } = useQuery({
    queryKey: ['gdpr-dsar'],
    queryFn: () => gdprApi.dsar.list().then((r) => r.data),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['gdpr-dsar'] });
    qc.invalidateQueries({ queryKey: ['gdpr-dsar-stats'] });
    qc.invalidateQueries({ queryKey: ['gdpr', 'dashboard'] });
  };
  const failed = (e: any) => setError(e?.response?.data?.message?.toString() ?? t('actionError'));

  const createMutation = useMutation({
    mutationFn: (data: any) => gdprApi.dsar.create(data),
    onSuccess: () => { invalidate(); setShowCreate(false); setError(null); },
    onError: failed,
  });
  const updateMutation = useMutation({
    mutationFn: ({ id, data }: any) => gdprApi.dsar.update(id, data),
    onSuccess: () => { invalidate(); setEditing(null); setError(null); },
    onError: failed,
  });

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const open = dsarList.filter((d: any) => !CLOSED.includes(d.status));
  const overdueCount = open.filter((d: any) => d.dueAt && new Date(d.dueAt) < now).length;
  const urgent = open.filter((d: any) => {
    if (!d.dueAt) return false;
    const left = differenceInDays(new Date(d.dueAt), now);
    return left >= 0 && left <= 5;
  }).length;
  const done = dsarList.filter((d: any) => d.status === 'COMPLETED' && d.respondedAt && isAfter(new Date(d.respondedAt), monthStart)).length;
  const day = (v: string) => new Date(v).toLocaleDateString(locale);

  const kpis = [
    { title: t('kpiPending'), value: open.length, note: t('kpiOverdueNote', { count: overdueCount }), color: 'blue' },
    { title: t('kpiUrgent'), value: urgent, note: t('kpiUrgentNote'), color: 'orange' },
    { title: t('kpiDone'), value: done, note: t('kpiDoneNote'), color: 'green' },
  ];
  const KPI_COLORS: Record<string, [string, string, string]> = {
    blue: ['bg-blue-50', 'text-blue-600', 'text-blue-700'],
    orange: ['bg-orange-50', 'text-orange-600', 'text-orange-700'],
    green: ['bg-green-50', 'text-green-600', 'text-green-700'],
  };

  return (
    <>
    {/* the windows stay outside the spaced column, so that they cover the whole screen */}
    <div className="space-y-4">
      <div className="grid sm:grid-cols-3 gap-4">
        {kpis.map((k) => (
          <div key={k.title} className={`${KPI_COLORS[k.color][0]} rounded-xl p-4`}>
            <div className={`text-xs font-medium ${KPI_COLORS[k.color][1]} uppercase tracking-wide mb-2`}>{k.title}</div>
            <div className={`text-3xl font-bold ${KPI_COLORS[k.color][2]}`}>{k.value}</div>
            <div className={`text-sm ${KPI_COLORS[k.color][1]} mt-1`}>{k.note}</div>
          </div>
        ))}
      </div>

      {features?.publicFormPath && <PublicFormCard path={features.publicFormPath} />}

      <div className="flex justify-between items-center gap-3">
        <p className="text-sm text-gray-500">{t('intro')}</p>
        {canWrite && canRegister && (
          <Button onClick={() => { setError(null); setShowCreate(true); }} className="gap-2" size="sm">
            <Plus className="w-4 h-4" /> {t('newRequest')}
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="text-center py-8 text-gray-400">{t('loading')}</div>
      ) : dsarList.length === 0 ? (
        <div className="text-center py-12">
          <UserCheck className="w-12 h-12 text-gray-200 mx-auto mb-3" />
          <p className="text-gray-500 font-medium">{t('empty')}</p>
          <p className="text-gray-400 text-sm mt-1">{t('emptyDesc')}</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-gray-50 text-gray-600 text-xs uppercase tracking-wider">
                {[t('colRef'), t('subjectName'), t('requestType'), t('status'), t('receivedAt'), t('dueAt'), t('colHandler')].map((h) => (
                  <th key={h} className="text-left px-4 py-3 font-medium">{h}</th>
                ))}
                <th className="px-4 py-3 text-right font-medium">{t('colActions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {dsarList.map((d: any) => {
                const closed = CLOSED.includes(d.status);
                const left = d.dueAt ? differenceInDays(new Date(d.dueAt), now) : null;
                const late = !closed && d.dueAt && new Date(d.dueAt) < now;
                const soon = !closed && !late && left !== null && left <= 5;
                return (
                  <tr key={d.id} className={`hover:bg-gray-50 transition-colors ${late ? 'bg-red-50/30' : soon ? 'bg-orange-50/20' : ''}`}>
                    <td className="px-4 py-3 text-gray-400 text-xs font-mono">{reference(d.id)}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-gray-900">{d.subjectName}</p>
                      <p className="text-xs text-gray-500">{d.subjectEmail}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs px-2 py-1 rounded-full font-medium ${TYPE_STYLES[d.requestType]}`}>{t(`type_${d.requestType}`)}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs px-2 py-1 rounded-full font-medium ${STATUS_STYLES[d.status]}`}>{t(`status_${d.status}`)}</span>
                    </td>
                    <td className="px-4 py-3 text-gray-500 text-xs">{day(d.receivedAt ?? d.createdAt)}</td>
                    <td className="px-4 py-3">
                      {d.dueAt ? (
                        <span className={late ? 'text-red-600 font-semibold' : soon ? 'text-orange-600 font-medium' : 'text-gray-500'}>
                          {day(d.dueAt)}
                          {d.extendedAt && <span className="ml-1 text-xs text-purple-600">({t('extendedTag')})</span>}
                          {!closed && left !== null && (
                            <span className="block text-xs">{late ? t('daysLate', { count: Math.max(1, Math.abs(left)) }) : t('daysLeft', { count: left })}</span>
                          )}
                        </span>
                      ) : '—'}
                    </td>
                    <td className="px-4 py-3 text-gray-500 text-xs">{d.handler ? `${d.handler.firstName} ${d.handler.lastName}` : '—'}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-right">
                      <button type="button" onClick={() => setManaging(d.id)} aria-label={t('manage')} title={t('manage')}
                        className="p-1.5 hover:bg-gray-100 rounded text-gray-400 hover:text-blue-600"><FolderOpen className="w-4 h-4" /></button>
                      {canWrite && (
                        <button type="button" onClick={() => { setError(null); setEditing(d); }} aria-label={t('edit')} title={t('edit')}
                          className="p-1.5 hover:bg-gray-100 rounded text-gray-400 hover:text-gray-700"><Pencil className="w-4 h-4" /></button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>

      {showCreate && <DsarModal error={error} onClose={() => setShowCreate(false)} onSave={(data) => createMutation.mutate(data)} />}
      {editing && <DsarModal error={error} initial={editing} onClose={() => setEditing(null)} onSave={(data) => updateMutation.mutate({ id: editing.id, data })} />}
      {managing && <DsarManageModal id={managing} features={features} onClose={() => setManaging(null)} onChanged={invalidate} />}
    </>
  );
}
