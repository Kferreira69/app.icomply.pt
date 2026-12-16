'use client';

// What is done: the decision to label, the notice, where it appears and the machine-readable marking.
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import {
  ICONS, LANGUAGES, LANGUAGE_NAMES, Language, MARKINGS, Outcome, Policy, Treatment, help, input, label, placementsFor,
  recommendedPlacements, secondary, standardText,
} from './shared';
import { Result } from './QuestionsStep';

export function TreatmentStep({ formats, aiUse, outcome, treatment: tr, policy, set, disabled }: {
  formats: string[];
  aiUse: string | null;
  outcome: Outcome;
  treatment: Treatment;
  policy: Policy | undefined;
  set: (key: keyof Treatment, value: unknown) => void;
  disabled: boolean;
}) {
  const t = useTranslations('aiLabelling');
  if (outcome.blocked) return <Result outcome={outcome} />;

  const labelled = tr.label ?? outcome.labelSuggested;
  const marking = outcome.duties.includes('PROVIDER_MARKING');
  const toggle = (key: 'placements' | 'markings', value: string) =>
    set(key, tr[key].includes(value) ? tr[key].filter((v) => v !== value) : [...tr[key], value]);

  const check = (key: 'firstExposure' | 'clear' | 'accessible' | 'markingTested', name: string, hint?: string) => (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" className="mt-1" checked={tr[key]} disabled={disabled} onChange={(e) => set(key, e.target.checked)} />
      <span>{name}{hint && <span className="block text-xs text-gray-500">{hint}</span>}</span>
    </label>
  );

  const decisions: [boolean | null, string][] = [
    [null, t('decisionFollow', { value: outcome.labelSuggested ? t('decisionLabel') : t('decisionNoLabel') })],
    [true, t('decisionYes')],
    [false, t('decisionNo')],
  ];

  return (
    <div className="space-y-5">
      <Result outcome={outcome} />

      <fieldset>
        <legend className="text-sm font-medium text-gray-800">{t('decisionTitle')}</legend>
        <div className="mt-1.5 space-y-1.5">
          {decisions.map(([value, name]) => (
            <label key={String(value)} className="flex items-center gap-2 text-sm">
              <input type="radio" name="ai-t-label" checked={tr.label === value} disabled={disabled} onChange={() => set('label', value)} />
              {name}
            </label>
          ))}
        </div>
      </fieldset>

      {(tr.rationale || (outcome.labelSuggested && !labelled)) && (
        <div>
          <label htmlFor="ai-t-rationale" className={label}>{t('rationale')}</label>
          <textarea id="ai-t-rationale" rows={3} maxLength={4000} className={input} disabled={disabled}
            value={tr.rationale ?? ''} onChange={(e) => set('rationale', e.target.value)} />
          <p className={help}>{t('rationaleHint')}</p>
        </div>
      )}

      {labelled && (
        <section className="space-y-4 rounded-xl border p-4">
          <h3 className="font-semibold text-gray-900">{t('noticeTitle')}</h3>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ai-t-language" className={label}>{t('language')}</label>
              <select id="ai-t-language" className={input} disabled={disabled} value={tr.language}
                onChange={(e) => set('language', e.target.value as Language)}>
                {LANGUAGES.map((l) => <option key={l} value={l}>{LANGUAGE_NAMES[l]}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="ai-t-icon" className={label}>{t('icon')}</label>
              <select id="ai-t-icon" className={input} disabled={disabled} value={tr.icon} onChange={(e) => set('icon', e.target.value)}>
                {ICONS.map((i) => <option key={i} value={i}>{t(`icon_${i}`)}</option>)}
              </select>
              <p className={help}>{t('iconHint')}</p>
            </div>
          </div>
          <div>
            <label htmlFor="ai-t-text" className={label}>{t('disclosureText')}</label>
            <textarea id="ai-t-text" rows={2} maxLength={1000} className={input} disabled={disabled} lang={tr.language}
              value={tr.disclosureText ?? ''} onChange={(e) => set('disclosureText', e.target.value)} />
            {!disabled && policy && (
              <button type="button" className={cn(secondary, 'mt-2 !py-1 !px-2.5 text-xs')}
                onClick={() => set('disclosureText', standardText(policy.wording[tr.language], formats, aiUse))}>
                {t('useStandard')}
              </button>
            )}
          </div>
          <fieldset>
            <legend className={label}>{t('placements')}</legend>
            <div className="grid sm:grid-cols-2 gap-1.5">
              {placementsFor(formats).map((p) => (
                <label key={p} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={tr.placements.includes(p)} disabled={disabled} onChange={() => toggle('placements', p)} />
                  {t(`placement_${p}`)}
                </label>
              ))}
            </div>
            {!disabled && recommendedPlacements(formats).length > 0 && (
              <button type="button" className={cn(secondary, 'mt-2 !py-1 !px-2.5 text-xs')}
                onClick={() => set('placements', [...new Set([...tr.placements, ...recommendedPlacements(formats)])])}>
                {t('useRecommended')}
              </button>
            )}
          </fieldset>
          <div className="space-y-2">
            {check('firstExposure', t('cFirst'), t('cFirstHint'))}
            {check('clear', t('cClear'), t('cClearHint'))}
            {check('accessible', t('cAccessible'), t('cAccessibleHint'))}
          </div>
        </section>
      )}

      {(marking || tr.markings.length > 0) && (
        <section className="space-y-3 rounded-xl border p-4">
          <h3 className="font-semibold text-gray-900">{t('markingTitle')}</h3>
          <p className={help}>{t('markingHint')}</p>
          <div className="grid sm:grid-cols-2 gap-1.5">
            {MARKINGS.map((m) => (
              <label key={m} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={tr.markings.includes(m)} disabled={disabled} onChange={() => toggle('markings', m)} />
                {t(`marking_${m}`)}
              </label>
            ))}
          </div>
          {check('markingTested', t('markingTested'))}
        </section>
      )}

      <div>
        <label htmlFor="ai-t-evidence" className={label}>{t('evidenceUrl')}</label>
        <input id="ai-t-evidence" className={input} disabled={disabled} maxLength={2000}
          value={tr.evidenceUrl ?? ''} onChange={(e) => set('evidenceUrl', e.target.value)} />
        <p className={help}>{t('evidenceHint')}</p>
      </div>
      <div>
        <label htmlFor="ai-t-notes" className={label}>{t('notes')}</label>
        <textarea id="ai-t-notes" rows={2} maxLength={4000} className={input} disabled={disabled}
          value={tr.notes ?? ''} onChange={(e) => set('notes', e.target.value)} />
      </div>
    </div>
  );
}
