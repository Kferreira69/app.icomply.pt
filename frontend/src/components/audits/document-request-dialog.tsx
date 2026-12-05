'use client';

import { useTranslations } from 'next-intl';
import { X } from 'lucide-react';
import { formatDate } from '@/lib/utils';

interface Props {
  title: string;
  auditTitle: string;
  initialDocs?: string;
  onClose: () => void;
}

const FIELD = 'w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none';
const LABEL = 'block text-xs font-semibold text-gray-600 mb-1.5';

/**
 * Asks someone for documents. The app does not send anything: it opens the user's own
 * email program with the message ready, so it never claims to have sent it.
 */
export function DocumentRequestDialog({ title, auditTitle, initialDocs, onClose }: Props) {
  const t = useTranslations('audits');
  const tCommon = useTranslations('common');

  const prepareEmail = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name) ?? '').trim();
    const docs = field('docs');
    if (!docs) return;

    const lines = [t('mailIntro', { title: auditTitle }), '', docs];
    if (field('deadline')) lines.push('', t('mailDeadline', { date: formatDate(field('deadline')) }));

    const link = document.createElement('a');
    link.href = `mailto:${encodeURIComponent(field('recipient')).replace(/%40/g, '@')}`
      + `?subject=${encodeURIComponent(t('mailSubject', { title: auditTitle }))}`
      + `&body=${encodeURIComponent(lines.join('\r\n'))}`;
    link.click();
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div role="dialog" aria-label={title} className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-base font-bold text-gray-900">{title}</h3>
          <button type="button" onClick={onClose} aria-label={tCommon('cancel')} className="p-1 hover:bg-gray-100 rounded-lg">
            <X className="w-4 h-4 text-gray-500" />
          </button>
        </div>
        <p className="text-xs text-gray-500 mb-4">{t('requestByEmailHint')}</p>
        <form onSubmit={prepareEmail} className="space-y-3">
          <label className="block">
            <span className={LABEL}>{t('recipient')} *</span>
            <input name="recipient" type="email" required className={FIELD} placeholder={t('recipientPlaceholder')} />
          </label>
          <label className="block">
            <span className={LABEL}>{t('requestedDocs')} *</span>
            <textarea name="docs" required rows={4} defaultValue={initialDocs} className={`${FIELD} resize-none`} placeholder={t('docsPlaceholder')} />
          </label>
          <label className="block">
            <span className={LABEL}>{t('deadline')}</span>
            <input name="deadline" type="date" className={FIELD} />
          </label>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50">{tCommon('cancel')}</button>
            <button type="submit" className="flex-1 bg-blue-600 text-white py-2.5 rounded-xl text-sm font-semibold hover:bg-blue-700">{t('prepareEmail')}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
