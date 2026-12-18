'use client';

// The labelling policy of the organisation: who answers, how it is done and the approved wording.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { Download } from 'lucide-react';
import { aiLabellingApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { errorMessage, saveBlobResponse } from '@/lib/download';
import { LANGUAGES, LANGUAGE_NAMES, Language, Policy, PolicyView, Wording, dayText, help, input, label, primary, secondary } from './shared';

export function PolicyPanel({ editable }: { editable: boolean }) {
  const t = useTranslations('aiLabelling');
  const view = useQuery({ queryKey: ['ai-labelling', 'policy'], queryFn: () => aiLabellingApi.policy().then((r) => r.data as PolicyView) });
  if (view.isError) return <p role="alert" className="text-sm text-red-600">{t('actionError')}</p>;
  if (!view.data) return <p className="text-sm text-gray-400">{t('loading')}</p>;
  return <PolicyForm view={view.data} editable={editable} />;
}

function PolicyForm({ view, editable }: { view: PolicyView; editable: boolean }) {
  const t = useTranslations('aiLabelling');
  const locale = useLocale();
  const qc = useQueryClient();
  const [form, setForm] = useState<Policy>(view.policy);
  const [language, setLanguage] = useState<Language>('pt');
  const [dirty, setDirty] = useState(false);
  // a newer stored policy only replaces the form while nothing is waiting to be saved
  const [seen, setSeen] = useState(view.updatedAt);
  if (view.updatedAt !== seen && !dirty) {
    setSeen(view.updatedAt);
    setForm(view.policy);
  }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof Policy>(key: K, value: Policy[K]) => { setForm((f) => ({ ...f, [key]: value })); setDirty(true); };
  const setWording = (key: keyof Wording, value: string) =>
    set('wording', { ...form.wording, [language]: { ...form.wording[language], [key]: value } });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await aiLabellingApi.savePolicy(form);
      setDirty(false);
      await qc.invalidateQueries({ queryKey: ['ai-labelling', 'policy'] });
    } catch (err) {
      setError((await errorMessage(err)) ?? t('actionError'));
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    setError(null);
    try {
      saveBlobResponse(await aiLabellingApi.policyReport(), 'politica-rotulagem-ia.pdf');
    } catch (err) {
      setError((await errorMessage(err)) ?? t('actionError'));
    }
  }

  const line = (key: 'responsibleName' | 'responsibleRole' | 'responsibleContact' | 'publicUrl' | 'reportingChannel', name: string, hint?: string) => (
    <div>
      <label htmlFor={`ai-p-${key}`} className={label}>{name}</label>
      <input id={`ai-p-${key}`} className={input} maxLength={key === 'publicUrl' ? 2000 : 300} disabled={!editable}
        value={form[key] ?? ''} onChange={(e) => set(key, e.target.value)} />
      {hint && <p className={help}>{hint}</p>}
    </div>
  );
  const area = (key: 'process' | 'examples' | 'resources' | 'training', name: string, hint: string) => (
    <div>
      <label htmlFor={`ai-p-${key}`} className={label}>{name}</label>
      <textarea id={`ai-p-${key}`} rows={4} maxLength={8000} className={input} disabled={!editable}
        value={form[key] ?? ''} onChange={(e) => set(key, e.target.value)} />
      <p className={help}>{hint}</p>
    </div>
  );

  return (
    <form onSubmit={save} className="space-y-5 max-w-4xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-sm text-gray-600 max-w-2xl">{t('policyIntro')}</p>
        <button type="button" onClick={download} className={cn(secondary, 'inline-flex items-center gap-1.5')}>
          <Download className="w-4 h-4" /> {t('policyPdf')}
        </button>
      </div>
      {view.updatedAt && <p className={help}>{t('policyUpdated', { name: view.updatedByName ?? '—', date: dayText(view.updatedAt, locale) })}</p>}

      <section className="rounded-xl border bg-white p-5 space-y-4">
        <h2 className="font-semibold text-gray-900">{t('pResponsibility')}</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          {line('responsibleName', t('pResponsibleName'))}
          {line('responsibleRole', t('pResponsibleRole'))}
          {line('responsibleContact', t('pContact'))}
          {line('publicUrl', t('pPublicUrl'), t('pPublicUrlHint'))}
        </div>
      </section>

      <section className="rounded-xl border bg-white p-5 space-y-4">
        <h2 className="font-semibold text-gray-900">{t('pProcedure')}</h2>
        {area('process', t('pProcess'), t('pProcessHint'))}
        {area('examples', t('pExamples'), t('pExamplesHint'))}
        {area('resources', t('pResources'), t('pResourcesHint'))}
        {area('training', t('pTraining'), t('pTrainingHint'))}
      </section>

      <section className="rounded-xl border bg-white p-5 space-y-4">
        <h2 className="font-semibold text-gray-900">{t('pControl')}</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="ai-p-every" className={label}>{t('pEvery')}</label>
            <input id="ai-p-every" type="number" min={1} max={36} className={cn(input, 'max-w-[8rem]')} disabled={!editable}
              value={form.checkEveryMonths} onChange={(e) => set('checkEveryMonths', Number(e.target.value))} />
          </div>
          {line('reportingChannel', t('pReporting'), t('pReportingHint'))}
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={form.secondPerson} disabled={!editable} onChange={(e) => set('secondPerson', e.target.checked)} />
          <span>{t('pSecond')}</span>
        </label>
      </section>

      <section className="rounded-xl border bg-white p-5 space-y-4">
        <h2 className="font-semibold text-gray-900">{t('pWording')}</h2>
        <p className={help}>{t('pWordingHint')}</p>
        <div className="flex gap-1" role="group" aria-label={t('language')}>
          {LANGUAGES.map((l) => (
            <button key={l} type="button" onClick={() => setLanguage(l)} aria-pressed={language === l}
              className={cn('px-3 py-1.5 text-sm rounded-lg border', language === l ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-700')}>
              {LANGUAGE_NAMES[l]}
            </button>
          ))}
        </div>
        {(['generated', 'modified', 'audio', 'text'] as const).map((key) => (
          <div key={key}>
            <label htmlFor={`ai-p-w-${key}`} className={label}>{t(`wording_${key}`)}</label>
            <input id={`ai-p-w-${key}`} lang={language} maxLength={500} className={input} disabled={!editable}
              value={form.wording[language][key]} onChange={(e) => setWording(key, e.target.value)} />
          </div>
        ))}
      </section>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {editable && <button type="submit" disabled={busy || !dirty} className={primary}>{t('save')}</button>}
    </form>
  );
}
