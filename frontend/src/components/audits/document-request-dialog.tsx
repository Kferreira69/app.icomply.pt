'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { AlertTriangle, CheckCircle, Loader2, X } from 'lucide-react';
import { auditsApi } from '@/lib/api';
import { errorMessage } from '@/lib/download';

interface Props {
  auditId: string;
  title: string;
  initialDocs?: string;
  onClose: () => void;
}

type Draft = { recipient: string; docs: string; deadline: string };
type Outcome = { status: 'SENT' | 'NOT_SENT' | 'FAILED'; recipientEmail: string };

const FIELD = 'w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none';
const LABEL = 'block text-xs font-semibold text-gray-600 mb-1.5';

/**
 * Asks someone for documents: the application sends the email and keeps the request on the audit.
 * The answer is shown whatever it is (sent, not sent because this environment has no mail service,
 * or refused by the provider), so nobody reads "sent" about an email that did not leave.
 */
export function DocumentRequestDialog({ auditId, title, initialDocs, onClose }: Props) {
  const t = useTranslations('audits');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Draft>({ recipient: '', docs: initialDocs ?? '', deadline: '' });
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [rejection, setRejection] = useState<string | null>(null);

  const send = useMutation({
    mutationFn: (values: Draft) =>
      auditsApi.requestDocuments(auditId, {
        recipient: values.recipient, documents: values.docs, language: locale, ...(values.deadline && { deadline: values.deadline }),
      }).then(r => r.data as Outcome),
    onSuccess: (data) => {
      setOutcome(data);
      qc.invalidateQueries({ queryKey: ['audit-document-requests', auditId] });
    },
    // The request was not recorded (invalid data, no access, no connection): said here, the form stays.
    onError: async (e) => setRejection((await errorMessage(e)) ?? t('requestRejected')),
  });

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name) ?? '').trim();
    const values = { recipient: field('recipient'), docs: field('docs'), deadline: field('deadline') };
    if (!values.docs) return;
    setDraft(values);
    setRejection(null);
    send.mutate(values);
  };

  const result = outcome && {
    SENT: { icon: <CheckCircle className="w-6 h-6 text-green-600" />, tone: 'bg-green-100', title: t('requestSentTitle'), text: t('requestSentText', { email: outcome.recipientEmail }) },
    NOT_SENT: { icon: <AlertTriangle className="w-6 h-6 text-amber-600" />, tone: 'bg-amber-100', title: t('requestNotSentTitle'), text: t('requestNotSentText', { email: outcome.recipientEmail }) },
    FAILED: { icon: <AlertTriangle className="w-6 h-6 text-red-600" />, tone: 'bg-red-100', title: t('requestFailedTitle'), text: t('requestFailedText', { email: outcome.recipientEmail }) },
  }[outcome.status];

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div role="dialog" aria-label={title} className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-base font-bold text-gray-900">{title}</h3>
          <button type="button" onClick={onClose} aria-label={tCommon('close')} className="p-1 hover:bg-gray-100 rounded-lg">
            <X className="w-4 h-4 text-gray-500" />
          </button>
        </div>

        {result ? (
          <div role="status" className="text-center py-2">
            <div className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-3 ${result.tone}`}>{result.icon}</div>
            <p className="text-sm font-semibold text-gray-900 mb-1">{result.title}</p>
            <p className="text-sm text-gray-500 mb-5">{result.text}</p>
            <div className="flex gap-3">
              {outcome?.status === 'FAILED' && (
                <button type="button" onClick={() => setOutcome(null)} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50">
                  {t('tryAgain')}
                </button>
              )}
              <button type="button" onClick={onClose} className="flex-1 bg-blue-600 text-white py-2.5 rounded-xl text-sm font-semibold hover:bg-blue-700">
                {tCommon('close')}
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="text-xs text-gray-500 mb-4">{t('requestSendHint')}</p>
            <form onSubmit={submit} className="space-y-3">
              <label className="block">
                <span className={LABEL}>{t('recipient')} *</span>
                <input name="recipient" type="email" required defaultValue={draft.recipient} className={FIELD} placeholder={t('recipientPlaceholder')} />
              </label>
              <label className="block">
                <span className={LABEL}>{t('requestedDocs')} *</span>
                <textarea name="docs" required rows={4} maxLength={2000} defaultValue={draft.docs} className={`${FIELD} resize-none`} placeholder={t('docsPlaceholder')} />
              </label>
              <label className="block">
                <span className={LABEL}>{t('deadline')}</span>
                <input name="deadline" type="date" defaultValue={draft.deadline} className={FIELD} />
              </label>
              {rejection && <p role="alert" className="text-sm text-red-600">{rejection}</p>}
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={onClose} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50">{tCommon('cancel')}</button>
                <button
                  type="submit"
                  disabled={send.isPending}
                  className="flex-1 flex items-center justify-center gap-2 bg-blue-600 text-white py-2.5 rounded-xl text-sm font-semibold hover:bg-blue-700 disabled:opacity-60"
                >
                  {send.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                  {t('sendRequest')}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
