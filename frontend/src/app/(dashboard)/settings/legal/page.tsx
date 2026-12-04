'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FileText } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { errorText, legalApi, LegalNotice, legalDate } from '@/lib/legal-api';

export default function LegalNoticesPage() {
  const t = useTranslations('legalNotices');
  const tg = useTranslations('legalGate');
  const locale = useLocale();
  const queryClient = useQueryClient();
  const status = useQuery({ queryKey: ['legal-status'], queryFn: legalApi.status });
  const notices = useQuery({ queryKey: ['legal-notices'], queryFn: legalApi.notices });
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['legal-notices'] });
    queryClient.invalidateQueries({ queryKey: ['legal-status'] });
  };
  const read = useMutation({ mutationFn: (id: string) => legalApi.read(id), onSuccess: refresh });
  const accepted = status.data?.dpa.accepted;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-gray-900">{t('title')}</h1>
        <p className="text-sm text-gray-500">{t('subtitle')}</p>
      </div>

      <section className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-gray-900">{t('dpaTitle')}</h2>
        <p className="mt-1 text-sm text-gray-600">
          {accepted
            ? t(accepted.method === 'IN_APP' ? 'acceptedInApp' : 'acceptedSigned', { version: accepted.version, name: accepted.signerName, role: accepted.signerRole, date: legalDate(accepted.signedAt, locale) })
            : status.data?.dpa.version ? t('notAccepted', { version: status.data.dpa.version }) : t('noDpa')}
        </p>
        {status.data?.dpa.version && (
          <button type="button" onClick={() => legalApi.openDpa()} className="mt-3 inline-flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-violet-700 hover:bg-violet-50">
            <FileText className="h-4 w-4" /> {t('openCurrent')}
          </button>
        )}
      </section>

      <section className="space-y-3">
        {notices.isError && <p role="alert" className="text-sm text-red-700">{errorText(notices.error, tg('genericError'))}</p>}
        {notices.data?.length === 0 && <p className="text-sm text-gray-500">{t('empty')}</p>}
        {notices.data?.map(n => <NoticeCard key={n.id} notice={n} onRead={() => read.mutate(n.id)} onChange={refresh} />)}
      </section>
    </div>
  );
}

function NoticeCard({ notice, onRead, onChange }: { notice: LegalNotice; onRead: () => void; onChange: () => void }) {
  const t = useTranslations('legalNotices');
  const tg = useTranslations('legalGate');
  const locale = useLocale();
  // notices are written in Portuguese and, optionally, in English: other languages get the English text when there is one
  const english = locale !== 'pt' && !!notice.titleEn && !!notice.bodyEn;
  const main = english ? { title: notice.titleEn, body: notice.bodyEn } : { title: notice.titlePt, body: notice.bodyPt };
  const other = english ? { title: notice.titlePt, body: notice.bodyPt } : notice.bodyEn ? { title: notice.titleEn, body: notice.bodyEn } : null;
  const [reason, setReason] = useState('');
  const [open, setOpen] = useState(false);
  const object = useMutation({ mutationFn: () => legalApi.object(notice.id, reason), onSuccess: () => { setOpen(false); onChange(); } });
  const canObject = !notice.objectedAt && new Date().toISOString().slice(0, 10) <= notice.effectiveAt.slice(0, 10);

  return (
    <article className={`rounded-xl border bg-white p-5 shadow-sm ${notice.readAt ? 'border-gray-100' : 'border-amber-300'}`}>
      <p className="text-xs font-semibold uppercase text-violet-600">{t(`kind.${notice.kind}`)}</p>
      <h3 className="mt-1 text-base font-semibold text-gray-900">{main.title}</h3>
      <p className="text-xs text-gray-500">{t('published', { published: legalDate(notice.publishedAt, locale), effective: legalDate(notice.effectiveAt, locale) })}</p>
      <p className="mt-3 whitespace-pre-line text-sm text-gray-700">{main.body}</p>
      {other && (
        <details className="mt-2 text-sm text-gray-600">
          <summary className="cursor-pointer text-violet-700">{english ? 'Português' : 'English'}</summary>{/* i18n-ignore: each language is named in itself */}
          <p className="mt-1 font-semibold">{other.title}</p>
          <p className="whitespace-pre-line">{other.body}</p>
        </details>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {notice.readAt
          ? <span className="inline-flex items-center gap-1 text-xs text-green-700"><CheckCircle2 className="h-4 w-4" /> {t('read', { date: legalDate(notice.readAt, locale) })}</span>
          : <button type="button" onClick={onRead} className="rounded-lg bg-violet-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-violet-500">{t('markRead')}</button>}
        {canObject && !open && <button type="button" onClick={() => setOpen(true)} className="text-sm font-medium text-red-600 hover:underline">{t('object')}</button>}
      </div>

      {notice.objectedAt && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{t('objected', { date: legalDate(notice.objectedAt, locale), reason: notice.objection ?? '' })}</p>}
      {open && (
        <form onSubmit={e => { e.preventDefault(); object.mutate(); }} className="mt-3 space-y-2">
          <label className="block text-xs font-semibold text-gray-600">
            {t('reason')}
            <textarea required maxLength={2000} rows={3} value={reason} onChange={e => setReason(e.target.value)} className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" />
          </label>
          {object.error && <p role="alert" className="text-sm text-red-700">{errorText(object.error, tg('genericError'))}</p>}
          <div className="flex gap-3">
            <button type="submit" disabled={!reason.trim() || object.isPending} className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">{t('submitObjection')}</button>
            <button type="button" onClick={() => setOpen(false)} className="text-sm text-gray-500 underline">{t('cancel')}</button>
          </div>
        </form>
      )}
    </article>
  );
}
