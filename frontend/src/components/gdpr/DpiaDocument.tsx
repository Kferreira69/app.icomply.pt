'use client';

// The whole assessment on a page: read-only view, and the document to print (or save as PDF) and sign.
import { useLocale, useTranslations } from 'next-intl';
import { DpiaMatrix } from './DpiaMatrix';
import { reference } from './dsar-shared';
import { LEVEL_STYLES, Risk, after, levelOf, missingItems, screeningVerdict } from './dpia-shared';

const heading = 'text-sm font-bold text-gray-900 border-b pb-1 mb-2';
const free = 'whitespace-pre-wrap break-words';

export function DpiaDocument({ dpia, signatures }: { dpia: any; signatures: boolean }) {
  const t = useTranslations('dpia');
  const tg = useTranslations('gdpr');
  const locale = useLocale();
  // dates chosen as a day (no time) are shown as that day wherever the reader is
  const day = (v?: string | null) => (v ? new Date(v).toLocaleDateString(locale, { timeZone: 'UTC' }) : '—');
  const person = (p: any) => (p ? `${p.firstName} ${p.lastName}` : '—');
  const risks: Risk[] = dpia.risks ?? [];
  const activity = dpia.activity;
  const missing = missingItems(dpia);

  const facts: Array<[string, string]> = [
    [t('organization'), dpia.organization?.name ?? '—'],
    [tg('statusLabel'), tg(`dpiaStatus.${dpia.status}`)],
    [tg('colOwner'), person(dpia.owner)],
    [t('createdAt'), day(dpia.createdAt)],
    [t('concludedAt'), dpia.status === 'COMPLETED' ? day(dpia.reviewedAt) : '—'],
  ];

  const activityFacts: Array<[string, string]> = activity ? [
    [t('activity'), activity.name],
    [tg('purposeLabel'), activity.purpose],
    [tg('legalBasisLabel'), tg(`legalBasisValues.${activity.legalBasis}`)],
    [t('dataCategories'), activity.dataCategories?.join(', ') || '—'],
    [t('dataSubjects'), activity.dataSubjects?.join(', ') || '—'],
    [t('recipients'), activity.recipients?.join(', ') || '—'],
    [tg('retentionPeriodLabel'), activity.retentionPeriod || '—'],
    [tg('internationalTransfersLabel'), activity.internationalTransfers ? activity.transferCountries?.join(', ') || t('yes') : t('no')],
  ] : [];

  const list = (rows: Array<[string, string]>) => (
    <dl className="grid grid-cols-[12rem_1fr] gap-x-4 gap-y-1">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-gray-500">{k}</dt>
          <dd className="break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
  const text = (title: string, value?: string | null) => (
    <div>
      <h4 className="font-medium text-gray-700">{title}</h4>
      <p className={value ? free : 'text-gray-400'}>{value || t('notFilled')}</p>
    </div>
  );
  const pair = (l: number, s: number) => (
    <span className={`inline-block rounded px-1.5 py-0.5 whitespace-nowrap ${LEVEL_STYLES[levelOf(l, s)]}`}>
      {t(`level_${levelOf(l, s)}`)} ({l}×{s})
    </span>
  );

  return (
    <article className="p-6 space-y-5 text-sm text-gray-800">
      {/* not a <header>: the global print rules hide those */}
      <div>
        <p className="text-xs uppercase tracking-wider text-gray-500">{t('documentKind')} · {reference(dpia.id)}</p>
        <h2 className="text-xl font-bold text-gray-900 break-words">{dpia.title}</h2>
        {dpia.status !== 'COMPLETED' && <p className="mt-1 font-bold text-amber-700">{t('draftMark')}</p>}
      </div>

      {list(facts)}

      {missing.length > 0 && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-3">
          {t('missingTitle')} {missing.map((m) => t(`missing_${m}`)).join('; ')}.
        </p>
      )}

      <section className="space-y-2">
        <h3 className={heading}>1. {t('step_screening')}</h3>
        {dpia.screening ? (
          <>
            {dpia.screening.criteria.length > 0 && (
              <ul className="list-disc pl-5 space-y-0.5">
                {dpia.screening.criteria.map((c: string) => <li key={c}>{t(`criterion_${c}`)}</li>)}
              </ul>
            )}
            <p className="font-medium">{t(`verdict_${screeningVerdict(dpia.screening.criteria)}`)}</p>
            {dpia.screening.rationale && <p className={free}>{dpia.screening.rationale}</p>}
          </>
        ) : <p className="text-gray-400">{t('notFilled')}</p>}
      </section>

      <section className="space-y-3">
        <h3 className={heading}>2. {t('step_processing')}</h3>
        {text(tg('dpiaDescription2'), dpia.description)}
        {activity && list(activityFacts)}
        {text(tg('necessityTest'), dpia.necessityTest)}
        {text(tg('proportionalityTest'), dpia.proportionalityTest)}
        {text(t('subjectsViews'), dpia.subjectsViews)}
      </section>

      <section className="space-y-3">
        <h3 className={heading}>3. {t('step_risks')}</h3>
        {risks.length > 0 ? (
          <>
            <table className="w-full border text-left align-top">
              <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                <tr>
                  {[t('risk'), t('before'), t('measures'), t('after')].map((h) => <th key={h} className="border p-2 font-medium">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {risks.map((r) => (
                  <tr key={r.id} className="align-top">
                    <td className={`border p-2 ${free}`}>{r.description}</td>
                    <td className="border p-2">{pair(r.likelihood, r.severity)}</td>
                    <td className={`border p-2 ${free}`}>{r.measures || '—'}</td>
                    <td className="border p-2">{r.residualLikelihood && r.residualSeverity ? pair(...after(r)) : t('notRated')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex flex-wrap gap-8">
              <DpiaMatrix title={t('matrixBefore')} pairs={risks.map((r) => [r.likelihood, r.severity])} />
              <DpiaMatrix title={t('matrixAfter')} pairs={risks.map(after)} />
            </div>
          </>
        ) : <p className="text-gray-400">{t('noRisks')}</p>}
        {dpia.riskAssessment && text(tg('riskAssessment'), dpia.riskAssessment)}
        {dpia.mitigationMeasures && text(tg('mitigationMeasures'), dpia.mitigationMeasures)}
      </section>

      <section className="space-y-2">
        <h3 className={heading}>4. {t('dpoTitle')}</h3>
        {list([
          [t('dpoName'), dpia.dpoName || '—'],
          [t('dpoAdvice'), dpia.dpoAdvice ? t(`advice_${dpia.dpoAdvice}`) : '—'],
          [t('dpoOpinionAt'), day(dpia.dpoOpinionAt)],
        ])}
        {dpia.dpoConsultation && <p className={free}>{dpia.dpoConsultation}</p>}
      </section>

      <section className="space-y-2 break-inside-avoid">
        <h3 className={heading}>5. {t('conclusion')}</h3>
        <p className="font-semibold">{dpia.outcome ? t(`outcome_${dpia.outcome}`) : t('notFilled')}</p>
        <p>{t('authorityConsulted')}: {dpia.supervisoryAuthorityConsulted ? t('yes') : t('no')}</p>
        {dpia.outcome === 'HIGH_RISK_CONSULT_DPA' && <p>{t('art36')}</p>}
      </section>

      {signatures && (
        <section className="grid sm:grid-cols-2 gap-8 pt-4 break-inside-avoid">
          {[
            { role: t('signController'), name: '' },
            ...(dpia.dpoAdvice === 'NO_DPO' ? [] : [{ role: t('signDpo'), name: dpia.dpoName ?? '' }]),
          ].map((s) => (
            <div key={s.role} className="space-y-6">
              <p className="font-semibold">{s.role}</p>
              <p className="border-b border-gray-400">{t('signName')}: {s.name}</p>
              <p className="border-b border-gray-400">{t('signSignature')}:</p>
              <p className="border-b border-gray-400">{t('signDate')}:</p>
            </div>
          ))}
        </section>
      )}
    </article>
  );
}
