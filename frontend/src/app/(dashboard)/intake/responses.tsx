'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { intakeApi, IntakeField, IntakeSubmission, IntakeSubmissionPage } from '@/lib/api';
import { intlLocale } from '@/i18n/format';

const PAGE_SIZE = 20;

// The retired file type only ever recorded what the browser puts in the input: a made-up path and the file name.
// Told by the value, so that it still shows once the question has been changed or removed.
const FAKE_PATH = /^[a-z]:\\fakepath\\/i;

function answerText(field: IntakeField | undefined, value: unknown, locale: string): string {
  if (Array.isArray(value)) return value.map(v => answerText(field, v, locale)).join(', ');
  if (value === undefined || value === null) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  const text = String(value);
  if (FAKE_PATH.test(text)) return text.replace(FAKE_PATH, '');
  if (field?.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return new Date(`${text}T00:00:00`).toLocaleDateString(intlLocale(locale));
  }
  return text;
}

function SubmissionCard({ submission, fields }: { submission: IntakeSubmission; fields: IntakeField[] }) {
  const t = useTranslations('intake.responses');
  const tc = useTranslations('common');
  const locale = useLocale();
  const answers: Record<string, unknown> =
    submission.answers && typeof submission.answers === 'object' ? submission.answers : {};
  // Answers to questions removed from the form after they were given are still shown.
  const removed = Object.keys(answers).filter(id => !fields.some(f => f.id === id));
  const rows = [
    // A retired question is only listed where it had been answered.
    ...fields.filter(f => f.type !== 'file' || answers[f.id])
      .map(f => ({ id: f.id, question: f.label || t('untitledQuestion'), field: f })),
    ...removed.map(id => ({ id, question: t('removedQuestion'), field: undefined })),
  ];

  return (
    <li className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
      <dl className="flex flex-wrap gap-x-8 gap-y-2 px-4 py-3 bg-gray-50 border-b border-gray-100">
        {[
          { label: tc('name'), value: submission.submitterName },
          { label: t('email'), value: submission.submitterEmail },
          {
            label: tc('date'),
            value: new Date(submission.createdAt).toLocaleString(intlLocale(locale), { dateStyle: 'short', timeStyle: 'short' }),
          },
        ].map(item => (
          <div key={item.label} className="min-w-0">
            <dt className="text-[10px] font-semibold text-gray-500 uppercase tracking-wide">{item.label}</dt>
            <dd className="text-sm text-gray-800 break-words">{item.value || t('notGiven')}</dd>
          </div>
        ))}
      </dl>

      <dl className="divide-y divide-gray-100">
        {rows.map(row => {
          const value = answerText(row.field, answers[row.id], locale);
          return (
            <div key={row.id} className="px-4 py-2.5 sm:grid sm:grid-cols-3 sm:gap-4">
              <dt className="text-xs font-medium text-gray-500 break-words">{row.question}</dt>
              <dd className="sm:col-span-2 text-sm text-gray-800 whitespace-pre-wrap break-words">
                {value || <span className="text-gray-400">{t('noAnswer')}</span>}
                {FAKE_PATH.test(String(answers[row.id] ?? '')) && (
                  <span className="block text-xs text-amber-700 mt-0.5">{t('fileNotSent')}</span>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </li>
  );
}

export function FormResponses({ form, onBack }: {
  form: { id: string; title: string; fields: IntakeField[] };
  onBack: () => void;
}) {
  const t = useTranslations('intake.responses');
  const tc = useTranslations('common');
  const [page, setPage] = useState(1);

  const { data, error, isPending, isPlaceholderData, refetch } = useQuery<IntakeSubmissionPage>({
    queryKey: ['intake-submissions', form.id, page],
    queryFn: () => intakeApi.getSubmissions(form.id, page, PAGE_SIZE).then(r => r.data),
    placeholderData: keepPreviousData,
  });

  const forbidden = (error as any)?.response?.status === 403;
  const totalPages = Math.max(data?.totalPages ?? 1, 1);

  return (
    <section className="space-y-4">
      <div>
        <button onClick={onBack} className="flex items-center gap-1 text-xs font-semibold text-gray-500 hover:text-gray-700 mb-2">
          <ArrowLeft className="w-3.5 h-3.5" /> {tc('back')}
        </button>
        <h2 className="text-base font-semibold text-gray-800 break-words">{t('title', { title: form.title })}</h2>
        {data && <p className="text-xs text-gray-500">{t('total', { count: data.total })}</p>}
      </div>

      {isPending ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-gray-300" /></div>
      ) : error || !data ? (
        <div className="bg-white rounded-xl border border-gray-100 p-6 text-center" role="alert">
          <p className="text-sm text-red-600">{t(forbidden ? 'forbidden' : 'error')}</p>
          {!forbidden && (
            <button onClick={() => refetch()} className="mt-3 text-sm text-primary font-semibold hover:opacity-80">
              {t('tryAgain')}
            </button>
          )}
        </div>
      ) : data.total === 0 ? (
        <p className="bg-white rounded-xl border border-gray-100 p-10 text-center text-sm text-gray-500">{t('empty')}</p>
      ) : (
        <>
          <ul className={isPlaceholderData ? 'space-y-3 opacity-50' : 'space-y-3'}>
            {data.data.map(s => <SubmissionCard key={s.id} submission={s} fields={form.fields} />)}
          </ul>

          {totalPages > 1 && (
            <div className="flex items-center justify-end gap-2 text-xs text-gray-500">
              <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1}
                aria-label={tc('previous')} title={tc('previous')}
                className="p-1.5 rounded-lg border border-gray-200 bg-white disabled:opacity-40 hover:bg-gray-50">
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span>{t('page', { page, totalPages })}</span>
              <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages || isPlaceholderData}
                aria-label={tc('next')} title={tc('next')}
                className="p-1.5 rounded-lg border border-gray-200 bg-white disabled:opacity-40 hover:bg-gray-50">
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
