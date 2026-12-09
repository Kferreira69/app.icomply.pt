'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { intlLocale } from '@/i18n/format';
import { vendorQuestionnaireApi } from '@/lib/api';
import { CheckCircle, Loader2, Shield, ChevronRight, ChevronLeft, AlertCircle, Paperclip, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LinkUnavailable } from '@/components/public-links/LinkUnavailable';

// ─────────────────────────────────────────────────────────────

type Section = { key: string; label: string; questions: Question[] };
type Question = { key: string; label: string; type: string; options?: string[] };

export default function VendorAssessmentPage() {
  const t = useTranslations('vendorAssessmentPublic');
  const dateLocale = intlLocale(useLocale());
  const params = useParams<{ token: string }>();
  const [form, setForm]           = useState<any>(null);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState<string | null>(null); // the form cannot be shown
  const [submitError, setSubmitError] = useState<string | null>(null); // keeps the answers on screen
  const [unavailable, setUnavailable] = useState(false); // the link does not open
  const [step, setStep]           = useState(0); // 0 = intro, 1..N = sections, N+1 = done
  const [answers, setAnswers]     = useState<Record<string, Record<string, string>>>({});
  const [meta, setMeta]           = useState({ vendorName: '', vendorContact: '' });
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [score, setScore]         = useState<number | null>(null);
  const [files, setFiles]         = useState<{ id: string; fileName: string; size: number }[]>([]);
  const [uploading, setUploading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  useEffect(() => {
    vendorQuestionnaireApi.getPublic(params.token)
      .then((data: any) => {
        if (data?.statusCode === 404) {
          setUnavailable(true);
        } else if (data?.statusCode >= 400) {
          setError(data.message || t('notAvailable'));
        } else {
          setForm(data);
          setFiles(data.attachments ?? []);
        }
        setLoading(false);
      })
      .catch(() => { setError(t('loadFailed')); setLoading(false); });
  }, [params.token, t]);

  const setAnswer = (sectionKey: string, questionKey: string, value: string) => {
    setAnswers(p => ({ ...p, [sectionKey]: { ...(p[sectionKey] || {}), [questionKey]: value } }));
  };

  const addFiles = async (picked: File[]) => {
    if (!picked.length) return;
    setFileError(null);
    setUploading(true);
    try {
      for (const file of picked) {
        if (file.size > form.evidence.maxBytes) { setFileError(t('fileTooBig', { file: file.name })); continue; }
        const result: any = await vendorQuestionnaireApi.uploadPublic(params.token, file);
        if (result?.id) setFiles(p => [...p, result]);
        else setFileError(t('fileFailed', { file: file.name, reason: result?.message || t('couldNotAttach') }));
      }
    } catch { setFileError(t('attachFailed')); }
    finally { setUploading(false); }
  };

  const removeFile = async (id: string) => {
    setFileError(null);
    try {
      const result: any = await vendorQuestionnaireApi.removePublic(params.token, id);
      if (result?.success) setFiles(p => p.filter(f => f.id !== id));
      else setFileError(result?.message || t('removeFailed'));
    } catch { setFileError(t('removeFailed')); }
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    setSubmitError(null);
    const responses: Array<{ sectionKey: string; questionKey: string; answer: string }> = [];
    for (const [sectionKey, qs] of Object.entries(answers)) {
      for (const [questionKey, answer] of Object.entries(qs as Record<string, string>)) {
        if (answer) responses.push({ sectionKey, questionKey, answer });
      }
    }
    try {
      const result: any = await vendorQuestionnaireApi.submitPublic(params.token, {
        responses,
        vendorName: meta.vendorName,
        vendorContact: meta.vendorContact,
      });
      if (result.success) { setScore(result.score); setSubmitted(true); }
      else if (result.statusCode === 404) setUnavailable(true);
      else setSubmitError(result.message || t('submitError'));
    } catch { setSubmitError(t('submitFailed')); }
    finally { setSubmitting(false); }
  };

  if (loading) return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center">
      <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
    </div>
  );

  if (unavailable) return <LinkUnavailable />;

  if (error) return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-10 max-w-md text-center">
        <AlertCircle className="w-12 h-12 text-red-400 mx-auto mb-4" />
        <h2 className="text-lg font-bold text-gray-900 mb-2">{t('unavailableTitle')}</h2>
        <p className="text-gray-500 text-sm">{error}</p>
      </div>
    </div>
  );

  if (submitted) return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-lg p-10 max-w-md text-center">
        <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-5">
          <CheckCircle className="w-8 h-8 text-green-600" />
        </div>
        <h2 className="text-2xl font-bold text-gray-900 mb-2">{t('submittedTitle')}</h2>
        <p className="text-gray-500 text-sm mb-5">
          {t('thanks')}
        </p>
        {typeof score === 'number' && (
          <div className="bg-blue-50 border border-blue-100 rounded-xl p-4">
            <p className="text-sm text-blue-700 font-medium">{t('estimatedScore')}</p>
            <p className={cn('text-3xl font-bold mt-1', score >= 70 ? 'text-green-600' : score >= 50 ? 'text-yellow-600' : 'text-red-600')}>
              {score}%
            </p>
          </div>
        )}
        <p className="text-xs text-gray-400 mt-5">{t('footerSubmitted')}</p>
      </div>
    </div>
  );

  const sections: Section[] = form?.sections || [];
  const isReview = step === sections.length + 1; // 0 = intro, 1..N = sections, N+1 = review
  const currentSection = sections[step - 1];
  const answeredIn = (s: Section) => s.questions.filter(q => answers[s.key]?.[q.key]).length;
  const missing = sections.reduce((n, s) => n + s.questions.filter(q => q.type !== 'text' && q.type !== 'textarea' && !answers[s.key]?.[q.key]).length, 0);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-100 px-6 py-4">
        <div className="max-w-2xl mx-auto flex items-center gap-3">
          <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center">
            <Shield className="w-4 h-4 text-white" />
          </div>
          <div>
            <p className="text-xs text-gray-500">iComply Governance Operating System</p>{/* i18n-ignore (product name) */}
            <h1 className="text-sm font-semibold text-gray-900">{form?.title}</h1>
          </div>
        </div>
      </div>

      {/* Progress */}
      {step > 0 && !isReview && (
        <div className="bg-white border-b border-gray-100">
          <div className="max-w-2xl mx-auto px-6 py-3">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-xs text-gray-500">{t('sectionsProgress', { step, total: sections.length })}</span>
              <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                <div className="h-full bg-blue-500 rounded-full transition-all" style={{ width: `${(step / sections.length) * 100}%` }} />
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="max-w-2xl mx-auto px-6 py-8">

        {/* Intro */}
        {step === 0 && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
            <h2 className="text-2xl font-bold text-gray-900 mb-3">{form?.title}</h2>
            {form?.requestedBy && <p className="text-sm text-gray-700 mb-3">{t.rich('requestedBy', { name: form.requestedBy, strong: (chunks) => <strong>{chunks}</strong> })}</p>}
            {form?.instructions && <p className="text-gray-600 text-sm mb-5">{form.instructions}</p>}
            <p className="text-gray-600 text-sm mb-5">
              {t('intro')}
            </p>
            {form?.expiresAt && (
              <p className="text-xs text-amber-600 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2 mb-5">
                {t('expiresAt', { date: new Date(form.expiresAt).toLocaleDateString(dateLocale) })}
              </p>
            )}

            <div className="space-y-4 mb-6">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1.5">{t('vendorName')}</label>
                <input type="text" value={meta.vendorName} onChange={e => setMeta(p => ({ ...p, vendorName: e.target.value }))}
                  placeholder={t('vendorNamePlaceholder')} className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1.5">{t('contact')}</label>
                <input type="text" value={meta.vendorContact} onChange={e => setMeta(p => ({ ...p, vendorContact: e.target.value }))}
                  placeholder={t('contactPlaceholder')} className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none" />
              </div>
            </div>

            <button onClick={() => setStep(1)} disabled={!meta.vendorName.trim()}
              className="w-full flex items-center justify-center gap-2 bg-blue-600 text-white py-3 rounded-xl text-sm font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
              {t('start')} <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Section */}
        {step > 0 && !isReview && currentSection && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="bg-blue-600 px-6 py-5">
              <p className="text-blue-200 text-xs font-medium">{t('sectionOf', { step, total: sections.length })}</p>
              <h2 className="text-white text-lg font-bold mt-1">{currentSection.label}</h2>
            </div>
            <div className="p-6 space-y-6">
              {currentSection.questions.map((q: Question) => (
                <div key={q.key}>
                  <label className="block text-sm font-medium text-gray-800 mb-2">{q.label}</label>

                  {q.type === 'yesno' && (
                    <div className="flex gap-3">
                      {/* the stored answers stay 'Sim' / 'Não'; only what is shown changes */}
                      {['Sim', 'Não'].map(opt => ( // i18n-ignore
                        <button key={opt} type="button"
                          onClick={() => setAnswer(currentSection.key, q.key, opt)}
                          className={cn('flex-1 py-2.5 rounded-xl border-2 text-sm font-medium transition-colors',
                            answers[currentSection.key]?.[q.key] === opt
                              ? (opt === 'Sim' ? // i18n-ignore
                                'border-green-500 bg-green-50 text-green-700' : 'border-red-400 bg-red-50 text-red-600')
                              : 'border-gray-200 text-gray-600 hover:border-gray-300')}>
                          {t(opt === 'Sim' ? 'yes' : 'no')}{/* i18n-ignore */}
                        </button>
                      ))}
                    </div>
                  )}

                  {q.type === 'select' && (
                    <select value={answers[currentSection.key]?.[q.key] || ''}
                      onChange={e => setAnswer(currentSection.key, q.key, e.target.value)}
                      className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none">
                      <option value="">{t('select')}</option>
                      {q.options?.map(o => <option key={o} value={o}>{o}</option>)}
                    </select>
                  )}

                  {q.type === 'multiselect' && (
                    <div className="grid grid-cols-2 gap-2">
                      {q.options?.map(o => {
                        const current = (answers[currentSection.key]?.[q.key] || '').split(',').filter(Boolean);
                        const selected = current.includes(o);
                        return (
                          <button key={o} type="button"
                            onClick={() => {
                              const next = selected ? current.filter(x => x !== o) : [...current, o];
                              setAnswer(currentSection.key, q.key, next.join(','));
                            }}
                            className={cn('px-3 py-2 rounded-xl border-2 text-xs font-medium transition-colors text-left',
                              selected ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-gray-200 text-gray-600 hover:border-gray-300')}>
                            {selected && '✓ '}{o}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {(q.type === 'text') && (
                    <input type="text" value={answers[currentSection.key]?.[q.key] || ''}
                      onChange={e => setAnswer(currentSection.key, q.key, e.target.value)}
                      className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none" />
                  )}

                  {q.type === 'textarea' && (
                    <textarea value={answers[currentSection.key]?.[q.key] || ''}
                      onChange={e => setAnswer(currentSection.key, q.key, e.target.value)}
                      rows={3}
                      className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none resize-none" />
                  )}
                </div>
              ))}
            </div>
            <div className="px-6 pb-6 flex gap-3">
              <button onClick={() => setStep(p => p - 1)}
                className="flex items-center gap-1.5 border border-gray-200 text-gray-600 px-5 py-2.5 rounded-xl text-sm hover:bg-gray-50">
                <ChevronLeft className="w-4 h-4" /> {t('previous')}
              </button>
              <button onClick={() => setStep(p => p + 1)}
                className="flex-1 flex items-center justify-center gap-2 bg-blue-600 text-white py-2.5 rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors">
                {step < sections.length ? <><span>{t('nextSection')}</span> <ChevronRight className="w-4 h-4" /></> : <span>{t('reviewAnswers')}</span>}
              </button>
            </div>
          </div>
        )}

        {/* Review + submit */}
        {isReview && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
            <h2 className="text-xl font-bold text-gray-900 mb-2">{t('reviewTitle')}</h2>
            <p className="text-sm text-gray-500 mb-6">{t('reviewSubtitle')}</p>

            <div className="space-y-3 mb-6">
              {sections.map((s, i) => {
                const answered = answeredIn(s);
                return (
                  <div key={s.key} className="flex items-center justify-between p-3 bg-gray-50 rounded-xl">
                    <div className="flex items-center gap-3">
                      <div className={cn('w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold',
                        answered > 0 ? 'bg-green-100 text-green-700' : 'bg-gray-200 text-gray-500')}>
                        {answered > 0 ? '✓' : i + 1}
                      </div>
                      <span className="text-sm font-medium text-gray-700">{s.label}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-400">{t('answered', { answered, total: s.questions.length })}</span>
                      <button onClick={() => setStep(i + 1)} className="text-xs text-blue-600 hover:underline">{t('edit')}</button>
                    </div>
                  </div>
                );
              })}
            </div>

            {missing > 0 && (
              <div className="mb-4 p-3 bg-amber-50 border border-amber-100 rounded-xl text-sm text-amber-800">
                {t('missing', { count: missing })}
              </div>
            )}

            {form?.evidence && (
              <div className="mb-6">
                <p className="text-sm font-medium text-gray-800 mb-1">{t('attachmentsTitle')}</p>
                <p className="text-xs text-gray-500 mb-3">
                  {t('attachmentsHelp', { max: form.evidence.maxFiles, extensions: form.evidence.extensions.join(', ') })}
                </p>
                <ul className="space-y-1.5 mb-2">
                  {files.map(f => (
                    <li key={f.id} className="flex items-center justify-between gap-2 bg-gray-50 rounded-lg px-3 py-2 text-sm">
                      <span className="flex items-center gap-2 min-w-0"><Paperclip className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" /><span className="truncate">{f.fileName}</span></span>
                      <button type="button" onClick={() => removeFile(f.id)} aria-label={t('removeFile', { file: f.fileName })} className="text-gray-400 hover:text-red-600"><X className="w-4 h-4" /></button>
                    </li>
                  ))}
                </ul>
                {files.length < form.evidence.maxFiles && (
                  <label className="inline-flex items-center gap-2 border border-gray-200 rounded-xl px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 cursor-pointer">
                    {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}
                    {t(uploading ? 'attaching' : 'attach')}
                    <input type="file" multiple className="sr-only" disabled={uploading}
                      accept={form.evidence.extensions.map((e: string) => `.${e}`).join(',')}
                      onChange={e => { addFiles(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
                  </label>
                )}
                {fileError && <p role="alert" className="mt-2 text-sm text-red-600">{fileError}</p>}
              </div>
            )}

            {submitError && (
              <div role="alert" className="mb-4 p-3 bg-red-50 border border-red-100 rounded-xl text-sm text-red-600">
                {submitError}
              </div>
            )}

            <div className="flex gap-3">
              <button onClick={() => setStep(p => p - 1)}
                className="flex items-center gap-1.5 border border-gray-200 text-gray-600 px-5 py-2.5 rounded-xl text-sm hover:bg-gray-50">
                <ChevronLeft className="w-4 h-4" /> {t('previous')}
              </button>
              <button onClick={handleSubmit} disabled={submitting || uploading}
                className="flex-1 flex items-center justify-center gap-2 bg-blue-600 text-white py-2.5 rounded-xl text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors">
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                {t('submit')}
              </button>
            </div>
          </div>
        )}

      </div>
      <p className="text-center text-xs text-gray-400 py-6">{t('footer')}</p>
    </div>
  );
}
