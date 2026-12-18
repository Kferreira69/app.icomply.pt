'use client';

// Approval, publication, withdrawal, new version and the documents of the kept versions.
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Download } from 'lucide-react';
import { aiLabellingApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { errorMessage, saveBlobResponse } from '@/lib/download';
import { dayText, help, input, label, primary, secondary } from './shared';

const todayValue = () => new Date().toLocaleDateString('sv-SE');

export function ApprovalStep({ record, seen, editable, dirty, busy, run, onRemoved, secondPerson }: {
  record: any;
  seen: number;
  editable: boolean;
  dirty: boolean;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
  onRemoved: () => void;
  secondPerson: boolean;
}) {
  const t = useTranslations('aiLabelling');
  const locale = useLocale();
  const [publishedAt, setPublishedAt] = useState(todayValue());
  const [publishedUrl, setPublishedUrl] = useState('');
  const [nextCheckEdit, setNextCheckAt] = useState<string | null>(null);
  const nextCheckAt = nextCheckEdit ?? (record.nextCheckAt ? String(record.nextCheckAt).slice(0, 10) : '');
  const live = record.live as { version: number; publishedAt: string; publishedUrl: string | null } | null;
  const [error, setError] = useState<string | null>(null);

  async function download(version: number) {
    setError(null);
    try {
      saveBlobResponse(await aiLabellingApi.report(record.id, version), `${record.ref}-v${version}.pdf`);
    } catch (e) {
      setError((await errorMessage(e)) ?? t('actionError'));
    }
  }

  const remove = () => {
    if (!window.confirm(t('confirmDelete', { ref: record.ref }))) return;
    run(async () => { await aiLabellingApi.remove(record.id); onRemoved(); });
  };

  return (
    <div className="space-y-5">
      {record.status === 'DRAFT' && (
        <section className="space-y-3">
          {dirty ? (
            <p className="text-sm text-amber-700">{t('saveFirst')}</p>
          ) : record.problems.length ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <p className="font-semibold">{t('problemsTitle')}</p>
              <ul className="mt-1 list-disc pl-5">{record.problems.map((p: string) => <li key={p}>{t(`problem_${p}`)}</li>)}</ul>
            </div>
          ) : (
            <p className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-900">{t('ready')}</p>
          )}
          <p className={help}>{t('approveHint')}{secondPerson && ` ${t('secondPersonNote')}`}</p>
          {editable && (
            <button type="button" className={primary} disabled={busy || dirty || record.problems.length > 0}
              onClick={() => run(() => aiLabellingApi.approve(record.id, seen))}>
              {t('approve')}
            </button>
          )}
        </section>
      )}

      {record.approvedAt && (
        <p className="text-sm text-gray-700">{t('approvedBy', { name: record.approvedByName, date: dayText(record.approvedAt, locale) })}</p>
      )}

      {record.status === 'APPROVED' && editable && (
        <section className="space-y-3 rounded-xl border p-4">
          <h3 className="font-semibold text-gray-900">{t('publishTitle')}</h3>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ai-a-date" className={label}>{t('publishedAtField')}</label>
              <input id="ai-a-date" type="date" max={todayValue()} className={input} value={publishedAt} onChange={(e) => setPublishedAt(e.target.value)} />
            </div>
            <div>
              <label htmlFor="ai-a-url" className={label}>{t('publishedUrl')}</label>
              <input id="ai-a-url" className={input} maxLength={2000} value={publishedUrl} onChange={(e) => setPublishedUrl(e.target.value)} />
            </div>
          </div>
          <p className={help}>{t('publishHint')}</p>
          <button type="button" className={primary} disabled={busy || !publishedAt}
            onClick={() => run(() => aiLabellingApi.publish(record.id, { publishedAt, publishedUrl }))}>
            {t('publish')}
          </button>
        </section>
      )}

      {live && (
        <section className="space-y-3 rounded-xl border p-4">
          <p className="text-sm text-gray-800">
            {record.status === 'PUBLISHED'
              ? t('publishedOn', { date: dayText(live.publishedAt, locale) })
              : t('stillLive', { version: live.version, date: dayText(live.publishedAt, locale) })}
            {live.publishedUrl && (
              <> · <a href={live.publishedUrl} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline break-all">{live.publishedUrl}</a></>
            )}
          </p>
          {editable && (
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label htmlFor="ai-a-next" className={label}>{t('nextCheck')}</label>
                <input id="ai-a-next" type="date" className={input} value={nextCheckAt} onChange={(e) => setNextCheckAt(e.target.value)} />
              </div>
              <button type="button" className={secondary} disabled={busy} onClick={() => run(() => aiLabellingApi.update(record.id, { nextCheckAt }))}>
                {t('saveDate')}
              </button>
              <button type="button" className={cn(secondary, 'text-red-700')} disabled={busy}
                onClick={() => { if (window.confirm(t('confirmWithdraw'))) run(() => aiLabellingApi.withdraw(record.id)); }}>
                {t('withdraw')}
              </button>
            </div>
          )}
        </section>
      )}

      {record.status !== 'DRAFT' && editable && (
        <div>
          <button type="button" className={secondary} disabled={busy}
            onClick={() => { if (window.confirm(t('confirmRevise'))) run(() => aiLabellingApi.revise(record.id)); }}>
            {t('revise')}
          </button>
          <p className={help}>{t('reviseHint')}</p>
        </div>
      )}

      <section className="space-y-2">
        <h3 className="font-semibold text-gray-900">{t('documents')}</h3>
        <ul className="space-y-1.5">
          {record.status === 'DRAFT' && (
            <li>
              <button type="button" onClick={() => download(record.version)} className={cn(secondary, 'inline-flex items-center gap-1.5')}>
                <Download className="w-4 h-4" /> {t('draftPdf')}
              </button>
            </li>
          )}
          {record.versions.map((v: any) => (
            <li key={v.version} className="flex flex-wrap items-center gap-3 text-sm">
              <button type="button" onClick={() => download(v.version)} className={cn(secondary, 'inline-flex items-center gap-1.5')}>
                <Download className="w-4 h-4" /> {t('versionPdf', { version: v.version })}
              </button>
              <span className="text-gray-500">
                {t('approvedBy', { name: v.approvedByName, date: dayText(v.approvedAt, locale) })}
                {v.publishedAt && ` ${t('publishedOn', { date: dayText(v.publishedAt, locale) })}`}
                {v.withdrawnAt && ` · ${t('withdrawnOn', { date: dayText(v.withdrawnAt, locale) })}`}
              </span>
            </li>
          ))}
        </ul>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      </section>

      {record.removable && editable && (
        <button type="button" onClick={remove} disabled={busy} className="text-sm text-red-600 hover:underline">{t('delete')}</button>
      )}
    </div>
  );
}
