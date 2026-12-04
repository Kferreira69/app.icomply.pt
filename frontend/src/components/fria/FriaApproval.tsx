'use client';

// Approval, kept versions, notification to the authority and the next revision.
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Check, Download, FileText } from 'lucide-react';
import { friaApi } from '@/lib/api';
import { saveBlobResponse } from '@/lib/download';
import { dayText, errorText, help, input, label, primary, secondary } from './shared';

export function FriaApproval({ record, editable, dirty, onApprove, onChanged, onRemoved, busy }: {
  record: any;
  editable: boolean;
  dirty: boolean;
  onApprove: () => void;
  onChanged: () => Promise<void>;
  onRemoved: () => void;
  busy: boolean;
}) {
  const t = useTranslations('fria');
  const locale = useLocale();
  const [reason, setReason] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const approved = record.status === 'APPROVED';
  const missing: string[] = record.missing;

  async function run(action: () => Promise<unknown>) {
    setWorking(true);
    setError(null);
    try { await action(); }
    catch (e: any) { setError(errorText(e, t('actionError'))); }
    finally { setWorking(false); }
  }

  const pdf = (version: number, draft: boolean) => run(async () => {
    saveBlobResponse(await friaApi.report(record.id, version), `${record.ref}-v${version}${draft ? '-rascunho' : ''}.pdf`);
  });

  return (
    <div className="space-y-6">
      {approved ? (
        <p role="status" className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
          {t('approvedBy', { date: dayText(record.approvedAt, locale), name: record.approvedByName ?? '—' })}
        </p>
      ) : (
        <div className="space-y-3">
          {dirty ? <p className="text-sm text-amber-700">{t('saveFirst')}</p> : missing.length ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <p className="font-semibold">{t('missingTitle')}</p>
              <ul className="list-disc pl-5">{missing.map((m) => <li key={m}>{t(`element_${m}`)}</li>)}</ul>
            </div>
          ) : (
            <p role="status" className="text-sm text-green-700 flex items-center gap-1.5"><Check className="w-4 h-4" /> {t('ready')}</p>
          )}
          <div className="flex flex-wrap gap-2">
            {editable && (
              <button type="button" disabled={busy || dirty || missing.length > 0} className={primary}
                onClick={() => { if (window.confirm(t('approveConfirm'))) onApprove(); }}>
                {t('approve')}
              </button>
            )}
            <button type="button" disabled={working || dirty} onClick={() => pdf(record.version, true)} className={`${secondary} inline-flex items-center gap-1.5`}>
              <FileText className="w-4 h-4" /> {t('pdfDraft')}
            </button>
          </div>
        </div>
      )}

      {record.versions.length > 0 && (
        <section>
          <h3 className="text-sm font-semibold text-gray-900 mb-2">{t('versions')}</h3>
          <ul className="divide-y border rounded-xl">
            {record.versions.map((v: any) => (
              <li key={v.version} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                <span>
                  {t('versionLine', { version: v.version, date: dayText(v.approvedAt, locale), name: v.approvedByName })}
                  {(v.notifiedAt || v.exempt) && (
                    <span className="block text-xs text-gray-500">
                      {v.notifiedAt ? t('versionNotified', { date: dayText(v.notifiedAt, locale), authority: v.authorityName ?? '—' }) : t('versionExempt')}
                    </span>
                  )}
                </span>
                <button type="button" disabled={working} onClick={() => pdf(v.version, false)} className="inline-flex items-center gap-1 text-blue-700 hover:underline">
                  <Download className="w-4 h-4" /> {t('pdf')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {record.notification && (
        <Notification key={record.notification.version} record={record} editable={editable} onChanged={onChanged} />
      )}

      {approved && editable && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-gray-900">{t('revise')}</h3>
          <label htmlFor="f-revise" className={label}>{t('reviseReason')}</label>
          <textarea id="f-revise" rows={2} maxLength={2000} className={input} value={reason} onChange={(e) => setReason(e.target.value)} />
          <p className={help}>{t('reviseHelp')}</p>
          <button type="button" disabled={working || !reason.trim()} className={secondary}
            onClick={() => run(async () => { await friaApi.revise(record.id, reason.trim()); await onChanged(); })}>
            {t('revise')}
          </button>
        </section>
      )}

      {record.removable && editable && (
        <button type="button" disabled={working} className="text-sm text-red-600 hover:underline"
          onClick={() => { if (window.confirm(t('deleteConfirm'))) run(async () => { await friaApi.remove(record.id); onRemoved(); }); }}>
          {t('delete')}
        </button>
      )}

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </div>
  );
}

function Notification({ record, editable, onChanged }: { record: any; editable: boolean; onChanged: () => Promise<void> }) {
  const t = useTranslations('fria');
  const n = record.notification;
  const [form, setForm] = useState({
    authorityName: n.authorityName ?? '',
    notifiedAt: n.notifiedAt ? String(n.notifiedAt).slice(0, 10) : '',
    reference: n.reference ?? '',
    exempt: n.exempt ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => { setDone(false); setForm({ ...form, [key]: e.target.value }); };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await friaApi.notification(record.id, form);
      setDone(true);
      await onChanged();
    } catch (err: any) {
      setError(errorText(err, t('actionError')));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-3">
      <h3 className="text-sm font-semibold text-gray-900">{t('notification')}</h3>
      <p className="text-xs text-gray-500">{t('notificationHelp')}</p>
      {record.toNotify && <p className="text-sm text-amber-700">{t('notificationPending')}</p>}
      <p className="text-sm text-gray-700">{t('notificationFor', { version: n.version })}</p>
      <div className="grid sm:grid-cols-3 gap-3">
        {([['authorityName', 'authority', 'text'], ['notifiedAt', 'notifiedAt', 'date'], ['reference', 'notificationReference', 'text']] as const).map(([key, name, type]) => (
          <div key={key}>
            <label htmlFor={`f-n-${key}`} className="block text-xs font-medium text-gray-600 mb-1">{t(name)}</label>
            <input id={`f-n-${key}`} type={type} maxLength={300} disabled={!editable} className={input} value={form[key]} onChange={set(key)} />
          </div>
        ))}
      </div>
      <div>
        <label htmlFor="f-n-exempt" className="block text-xs font-medium text-gray-600 mb-1">{t('exempt')}</label>
        <input id="f-n-exempt" maxLength={2000} disabled={!editable} className={input} value={form.exempt} onChange={set('exempt')} />
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {done && <p role="status" className="text-sm text-green-700">{t('saved')}</p>}
      {editable && <button type="submit" disabled={busy} className={secondary}>{t('saveNotification')}</button>}
    </form>
  );
}
