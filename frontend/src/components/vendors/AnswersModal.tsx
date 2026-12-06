'use client';

// The vendor's answers, with what scored well, what deserves attention and the evidence attached.
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { intlLocale } from '@/i18n/format';
import { AlertTriangle, CheckCircle2, CircleDashed, CircleDot, Info, Paperclip, Printer, X } from 'lucide-react';
import { vendorQuestionnaireApi } from '@/lib/api';
import type { Questionnaire } from './QuestionnaireSection';
import { usePermissions } from '@/hooks/use-permissions';

const MARK = {
  ok: { icon: CheckCircle2, color: 'text-green-600' },
  partial: { icon: CircleDot, color: 'text-amber-500' },
  attention: { icon: AlertTriangle, color: 'text-red-600' },
  unanswered: { icon: CircleDashed, color: 'text-gray-400' },
  info: { icon: Info, color: 'text-gray-400' },
};

export function AnswersModal({ questionnaire: q, vendor, onClose }: { questionnaire: Questionnaire; vendor: any; onClose: () => void }) {
  const t = useTranslations('vendors.q');
  const tv = useTranslations('vendors');
  const locale = intlLocale(useLocale());
  const qc = useQueryClient();
  const canWrite = usePermissions().can('vendors', 2);
  const [onlyAttention, setOnlyAttention] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const evaluation = q.evaluation!;
  const differs = q.score !== null && q.score !== vendor.riskScore;

  const apply = useMutation({
    mutationFn: async () => { await vendorQuestionnaireApi.applyScore(q.id); },
    onSuccess: () => {
      ['vendors', 'vendors-dashboard'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      qc.invalidateQueries({ queryKey: ['vendor', vendor.id] });
    },
    onError: (e: any) => setError(e?.response?.data?.message ?? t('actionError')),
  });

  const download = async (id: string, fileName: string) => {
    setError(null);
    try {
      const { data } = await vendorQuestionnaireApi.download(q.id, id);
      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError(t('actionError'));
    }
  };

  const sections = evaluation.sections
    .map((s) => ({ ...s, questions: onlyAttention ? s.questions.filter((x) => x.status === 'attention' || x.status === 'unanswered') : s.questions }))
    .filter((s) => s.questions.length > 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 print:static print:bg-white print:p-0">
      <div role="dialog" aria-modal="true" aria-label={q.title}
        className="vendor-answers bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto print:max-h-none print:shadow-none">
        <div className="flex items-start justify-between gap-4 p-6 border-b sticky top-0 bg-white print:static">
          <div>
            <h2 className="text-lg font-bold text-gray-900">{q.title}</h2>
            <p className="text-sm text-gray-500">
              {t('answeredBy', {
                who: [q.vendorName, q.vendorContact].filter(Boolean).join(' · ') || vendor.name,
                date: q.completedAt ? new Date(q.completedAt).toLocaleDateString(locale) : '—',
              })}
            </p>
          </div>
          <div className="flex items-center gap-1 print:hidden">
            <button type="button" onClick={() => window.print()} aria-label={t('print')} title={t('print')} className="p-2 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100">
              <Printer className="w-4 h-4" />
            </button>
            <button type="button" onClick={onClose} aria-label={t('close')} className="p-2 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-6">
          <div className="flex flex-wrap items-center gap-6 bg-gray-50 rounded-xl p-4">
            <div>
              <p className="text-xs text-gray-500">{t('score')}</p>
              <p className="text-3xl font-bold text-gray-900">{q.score === null ? '—' : `${q.score}/100`}</p>
              {evaluation.riskLevel && <p className="text-xs text-gray-600">{tv(`riskLevels.${evaluation.riskLevel}`)}</p>}
            </div>
            <div className="text-sm text-gray-600">
              <p>{t('answeredCount', { answered: evaluation.answered, total: evaluation.total })}</p>
              <p>{t('attentionCount', { count: evaluation.attention })}</p>
            </div>
            <label className="ml-auto flex items-center gap-2 text-sm text-gray-700 print:hidden">
              <input type="checkbox" checked={onlyAttention} onChange={(e) => setOnlyAttention(e.target.checked)} />
              {t('onlyAttention')}
            </label>
          </div>

          {differs && (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-amber-50 border border-amber-100 rounded-xl p-4 text-sm text-amber-800 print:hidden">
              <span>{q.legacyScoring ? t('legacyScore') : t('differentScore', { score: vendor.riskScore ?? '—' })}</span>
              {canWrite && (
                <button type="button" onClick={() => apply.mutate()} disabled={apply.isPending}
                  className="px-3 py-1.5 bg-amber-600 text-white rounded-lg text-sm font-medium hover:bg-amber-700 disabled:opacity-50">
                  {t('applyScore')}
                </button>
              )}
            </div>
          )}

          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

          {sections.length === 0 && <p className="text-sm text-gray-500">{t('nothingToFlag')}</p>}

          {sections.map((s) => (
            <section key={s.key}>
              <div className="flex items-center justify-between border-b pb-1 mb-2">
                <h3 className="text-sm font-bold text-gray-900">{s.label}</h3>
                {s.score !== null && <span className="text-xs font-medium text-gray-500">{s.score}/100</span>}
              </div>
              <ul className="space-y-2">
                {s.questions.map((x) => {
                  const { icon: Icon, color } = MARK[x.status];
                  return (
                    <li key={x.key} className="flex items-start gap-2 text-sm break-inside-avoid">
                      <Icon className={`w-4 h-4 mt-0.5 flex-shrink-0 ${color}`} aria-label={t(`mark.${x.status}`)} />
                      <div className="min-w-0">
                        <p className="text-gray-600">{x.label}</p>
                        <p className={x.answer ? 'text-gray-900 font-medium whitespace-pre-wrap break-words' : 'text-gray-400 italic'}>
                          {!x.answer ? t('mark.unanswered') : x.type === 'multiselect' ? x.answer.split(',').join(', ') : x.answer}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}

          <section>
            <h3 className="text-sm font-bold text-gray-900 border-b pb-1 mb-2">{t('evidence')}</h3>
            {q.attachments.length === 0 ? (
              <p className="text-sm text-gray-400">{t('noEvidence')}</p>
            ) : (
              <ul className="space-y-1">
                {q.attachments.map((f) => (
                  <li key={f.id}>
                    <button type="button" onClick={() => download(f.id, f.fileName)} className="inline-flex items-center gap-2 text-sm text-blue-600 hover:underline">
                      <Paperclip className="w-3.5 h-3.5" /> {f.fileName}
                      {/* i18n-ignore */}
                      <span className="text-xs text-gray-400">{Math.max(1, Math.round(f.size / 1024))} KB</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
      <style>{`@media print {
        body * { visibility: hidden; }
        .vendor-answers, .vendor-answers * { visibility: visible; }
        .vendor-answers { position: absolute; left: 0; top: 0; width: 100%; max-width: none; overflow: visible; }
      }`}</style>
    </div>
  );
}
