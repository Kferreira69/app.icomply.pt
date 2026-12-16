'use client';

// The questions of art. 50, shown as the answers make them relevant, with what they lead to.
import { useTranslations } from 'next-intl';
import { Ban, CheckCircle2, Tag } from 'lucide-react';
import { cn } from '@/lib/utils';
import { AI_USES, Assessment, Outcome, ROLES, help, input, label } from './shared';

export function QuestionsStep({ formats, answers: a, outcome, set, disabled }: {
  formats: string[];
  answers: Assessment;
  outcome: Outcome;
  set: (key: string, value: unknown) => void;
  disabled: boolean;
}) {
  const t = useTranslations('aiLabelling');
  if (!formats.length) return <p className="text-sm text-amber-700">{t('needFormat')}</p>;

  const media = formats.some((f) => f !== 'TEXT');
  const text = formats.includes('TEXT');
  const changedByAi = ['TRANSLATION', 'MANIPULATED', 'GENERATED'].includes(a.aiUse);
  const deploys = a.role === 'DEPLOYER' || a.role === 'BOTH';
  const open = changedByAi && !a.lawEnforcement;
  const criteria = ['dfResembles', 'dfSubject', 'dfExisting', 'dfSeemsAuthentic'];
  const allCriteria = criteria.every((k) => a[k] === true);

  const yesNo = (key: string, question: string, hint?: string) => (
    <fieldset>
      <legend className="text-sm font-medium text-gray-800">{question}</legend>
      {hint && <p className={help}>{hint}</p>}
      <div className="mt-1.5 flex gap-4">
        {[true, false].map((value) => (
          <label key={String(value)} className="inline-flex items-center gap-1.5 text-sm">
            <input type="radio" name={`ai-q-${key}`} checked={a[key] === value} disabled={disabled} onChange={() => set(key, value)} />
            {value ? t('yes') : t('no')}
          </label>
        ))}
      </div>
    </fieldset>
  );

  const field = (key: string, name: string, hint?: string, rows?: number) => (
    <div>
      <label htmlFor={`ai-q-${key}`} className={label}>{name}</label>
      {rows
        ? <textarea id={`ai-q-${key}`} rows={rows} maxLength={key === 'legalBasis' ? 2000 : 4000} className={input} disabled={disabled} value={a[key] ?? ''} onChange={(e) => set(key, e.target.value)} />
        : <input id={`ai-q-${key}`} maxLength={300} className={input} disabled={disabled} value={a[key] ?? ''} onChange={(e) => set(key, e.target.value)} />}
      {hint && <p className={help}>{hint}</p>}
    </div>
  );

  return (
    <div className="space-y-5">
      <fieldset>
        <legend className="text-sm font-medium text-gray-800">{t('qAiUse')}</legend>
        <div className="mt-1.5 space-y-1.5">
          {AI_USES.map((v) => (
            <label key={v} className="flex items-start gap-2 text-sm">
              <input type="radio" name="ai-q-use" className="mt-1" checked={a.aiUse === v} disabled={disabled} onChange={() => set('aiUse', v)} />
              <span><span className="font-medium">{t(`aiUse_${v}`)}</span><span className="block text-xs text-gray-500">{t(`aiUseHint_${v}`)}</span></span>
            </label>
          ))}
        </div>
      </fieldset>

      {changedByAi && (
        <>
          {media && yesNo('prohibited', t('qProhibited'), t('qProhibitedHint'))}
          <fieldset>
            <legend className="text-sm font-medium text-gray-800">{t('qRole')}</legend>
            <div className="mt-1.5 space-y-1.5">
              {ROLES.map((v) => (
                <label key={v} className="flex items-start gap-2 text-sm">
                  <input type="radio" name="ai-q-role" className="mt-1" checked={a.role === v} disabled={disabled} onChange={() => set('role', v)} />
                  <span><span className="font-medium">{t(`role_${v}`)}</span><span className="block text-xs text-gray-500">{t(`roleHint_${v}`)}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor="ai-q-generatedAt" className={label}>{t('qGeneratedAt')}</label>
            <input id="ai-q-generatedAt" type="date" className={cn(input, 'max-w-xs')} disabled={disabled}
              value={a.generatedAt ?? ''} onChange={(e) => set('generatedAt', e.target.value || null)} />
            <p className={help}>{t('qGeneratedAtHint')}</p>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={!!a.lawEnforcement} disabled={disabled} onChange={(e) => set('lawEnforcement', e.target.checked)} />
            <span>{t('qLaw')}</span>
          </label>
          {a.lawEnforcement && field('legalBasis', t('qLegalBasis'), undefined, 2)}
        </>
      )}

      {open && a.role === 'THIRD_PARTY' && field('supplierDeclaration', t('qSupplierDeclaration'), t('qSupplierHint'), 3)}

      {open && deploys && media && (
        <section className="space-y-4 rounded-xl border p-4">
          <div>
            <h3 className="font-semibold text-gray-900">{t('dfTitle')}</h3>
            <p className={help}>{t('dfIntro')}</p>
          </div>
          {yesNo('dfResembles', t('qDfResembles'), t('qDfResemblesHint'))}
          {yesNo('dfSubject', t('qDfSubject'))}
          {yesNo('dfExisting', t('qDfExisting'), t('qDfExistingHint'))}
          {yesNo('dfSeemsAuthentic', t('qDfSeems'), t('qDfSeemsHint'))}
          {allCriteria && yesNo('artistic', t('qArtistic'), t('qArtisticHint'))}
          {allCriteria && a.artistic && yesNo('informative', t('qInformative'), t('qInformativeHint'))}
        </section>
      )}

      {open && deploys && text && (
        <section className="space-y-4 rounded-xl border p-4">
          <h3 className="font-semibold text-gray-900">{t('textTitle')}</h3>
          {yesNo('publicInterest', t('qPublicInterest'), t('qPublicInterestHint'))}
          {a.publicInterest && yesNo('humanReview', t('qHumanReview'), t('qHumanReviewHint'))}
          {a.publicInterest && a.humanReview && (
            <>
              <div className="grid sm:grid-cols-2 gap-4">
                {field('reviewerName', t('qReviewer'))}
                {field('editorialResponsible', t('qResponsible'))}
                {field('editorialContact', t('qResponsibleContact'), t('qResponsibleContactHint'))}
              </div>
              {field('reviewNotes', t('qReviewNotes'), t('qReviewNotesHint'), 3)}
              {yesNo('aiAfterReview', t('qAiAfter'), t('qAiAfterHint'))}
            </>
          )}
        </section>
      )}

      <Result outcome={outcome} />
    </div>
  );
}

export function Result({ outcome }: { outcome: Outcome }) {
  const t = useTranslations('aiLabelling');
  const Icon = outcome.blocked ? Ban : outcome.duties.length ? Tag : CheckCircle2;
  const tone = outcome.blocked
    ? 'border-red-200 bg-red-50 text-red-900'
    : outcome.duties.length ? 'border-blue-200 bg-blue-50 text-blue-900' : 'border-gray-200 bg-gray-50 text-gray-800';
  const undecided = !outcome.blocked && outcome.missing.length > 0;

  return (
    <section role="status" className={cn('rounded-xl border p-4 flex gap-3', tone)}>
      <Icon className="w-5 h-5 flex-shrink-0 mt-0.5" />
      <div className="space-y-1.5 text-sm">
        <h3 className="font-semibold">{t('resultTitle')}</h3>
        {outcome.blocked ? <p>{t('resultBlocked')}</p> : (
          <>
            {outcome.duties.length > 0 && (
              <ul className="list-disc pl-4 space-y-1">{outcome.duties.map((d) => <li key={d}>{t(`duty_${d}`)}</li>)}</ul>
            )}
            {!outcome.duties.length && !undecided && <p>{t('resultNothing')}</p>}
            {outcome.reasons.length > 0 && (
              <ul className="text-xs opacity-80 space-y-0.5">{outcome.reasons.map((r) => <li key={r}>{t(`reason_${r}`)}</li>)}</ul>
            )}
            {undecided && <p className="font-medium">{t('resultMissing')}</p>}
          </>
        )}
        <p className="text-xs opacity-70">{t('resultDisclaimer')}</p>
      </div>
    </section>
  );
}
