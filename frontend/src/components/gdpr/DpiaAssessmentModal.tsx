'use client';

// DPIA Wizard add-on: the assessment step by step, and the document for signature.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ArrowLeft, FileText, Lock, Plus, Printer, Trash2, X } from 'lucide-react';
import { api, gdprApi } from '@/lib/api';
import { DpiaDocument } from './DpiaDocument';
import { DpiaMatrix } from './DpiaMatrix';
import {
  DPIA_OUTCOMES, DPIA_STATUSES, DPO_ADVICE, GUIDELINE_CRITERIA, LEVEL_STYLES, MANDATORY_CRITERIA, Risk, SCALE,
  after, hasGuidedData, levelOf, missingItems, screeningVerdict, suggestedOutcome,
} from './dpia-shared';

const input = 'w-full border rounded-lg px-3 py-2 text-sm';
const label = 'block text-sm font-medium text-gray-700 mb-1';
const primary = 'px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium disabled:opacity-50';
const secondary = 'px-4 py-2 border rounded-lg text-gray-700 hover:bg-gray-50 text-sm font-medium disabled:opacity-50';
const STEPS = ['screening', 'processing', 'risks', 'conclusion'] as const;

const newRisk = (): Risk => ({
  id: `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
  description: '', likelihood: 3, severity: 3, measures: '', residualLikelihood: null, residualSeverity: null,
});

const toForm = (d: any) => ({
  description: d.description ?? '',
  necessityTest: d.necessityTest ?? '',
  proportionalityTest: d.proportionalityTest ?? '',
  riskAssessment: d.riskAssessment ?? '',
  mitigationMeasures: d.mitigationMeasures ?? '',
  activityId: d.activityId ?? '',
  criteria: (d.screening?.criteria ?? []) as string[],
  rationale: d.screening?.rationale ?? '',
  risks: (d.risks ?? []) as Risk[],
  subjectsViews: d.subjectsViews ?? '',
  dpoName: d.dpoName ?? '',
  dpoAdvice: d.dpoAdvice ?? '',
  dpoOpinionAt: d.dpoOpinionAt ? String(d.dpoOpinionAt).slice(0, 10) : '',
  dpoConsultation: d.dpoConsultation ?? '',
  outcome: d.outcome ?? '',
  supervisoryAuthorityConsulted: !!d.supervisoryAuthorityConsulted,
  status: d.status as string,
});
type Form = ReturnType<typeof toForm>;

const toPayload = ({ criteria, rationale, ...f }: Form) => ({
  ...f,
  screening: criteria.length || rationale.trim() ? { criteria, rationale } : null,
});

/** Asks for the add-on with one click (a support ticket). */
function DpiaAddonNotice() {
  const t = useTranslations('dpia');
  const [ticket, setTicket] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  async function request() {
    setBusy(true);
    setFailed(false);
    try {
      // written in Portuguese on purpose: it is read by our support team
      const { data } = await api.post('/support-tickets', {
        category: 'ONBOARDING', priority: 'MEDIUM',
        subject: 'Ativar o add-on DPIA Wizard',
        // i18n-ignore
        description: 'Gostaríamos de ativar o add-on DPIA Wizard (questionário de obrigatoriedade, matriz de risco antes e depois, parecer do encarregado e documento para assinar). Por favor contactem-nos com as condições.',
      });
      setTicket(data?.ticketNumber ?? '—');
    } catch { setFailed(true); } finally { setBusy(false); }
  }

  return (
    <div className="bg-white rounded-xl border border-amber-200 shadow-sm p-5 flex items-start gap-3">
      <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0"><Lock className="w-5 h-5" /></div>
      <div className="space-y-2">
        <p className="font-semibold text-gray-900">{t('addonTitle')}</p>
        <p className="text-sm text-gray-600">{t('addonIncludes')}</p>
        <p className="text-sm text-gray-500">{t('addonStillOpen')}</p>
        {ticket ? (
          <p role="status" className="text-sm text-green-700">{t('addonSent', { ticket })}</p>
        ) : (
          <button type="button" onClick={request} disabled={busy} className={primary}>{t('addonRequest')}</button>
        )}
        {failed && <p role="alert" className="text-sm text-red-600">{t('actionError')}</p>}
      </div>
    </div>
  );
}

function LevelBadge({ likelihood, severity }: { likelihood: number; severity: number }) {
  const t = useTranslations('dpia');
  const level = levelOf(likelihood, severity);
  return <span className={`text-xs px-2 py-1 rounded-full font-medium whitespace-nowrap ${LEVEL_STYLES[level]}`}>{t(`level_${level}`)}</span>;
}

function ScaleSelect({ id, value, onChange, optional, text }: {
  id: string; value: number | null; onChange: (v: number | null) => void; optional?: boolean; text: string;
}) {
  const t = useTranslations('dpia');
  return (
    <div>
      <label className="block text-xs text-gray-500 mb-1" htmlFor={id}>{text}</label>
      <select id={id} className={input} value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
        {optional && <option value="">—</option>}
        {SCALE.map((n) => <option key={n} value={n}>{n} · {t(`scale_${n}`)}</option>)}
      </select>
    </div>
  );
}

// ── The four steps ────────────────────────────────────────────
function Wizard({ dpia, step, setStep, onDirty, onSaved, onDocument }: {
  dpia: any; step: number; setStep: (n: number) => void; onDirty: (dirty: boolean) => void;
  onSaved: () => Promise<void>; onDocument: () => void;
}) {
  const t = useTranslations('dpia');
  const tg = useTranslations('gdpr');
  const [form, setForm] = useState<Form>(() => toForm(dpia));
  const [saved, setSaved] = useState(() => JSON.stringify(toForm(dpia)));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const { data: activities = [] } = useQuery({
    queryKey: ['gdpr', 'activities'],
    queryFn: () => gdprApi.activities.list().then((r) => r.data),
  });

  const dirty = JSON.stringify(form) !== saved;
  const change = (next: Form) => {
    setForm(next);
    setMessage(null);
    onDirty(JSON.stringify(next) !== saved);
  };
  const set = <K extends keyof Form>(key: K, value: Form[K]) => change({ ...form, [key]: value });
  const setRisk = (id: string, part: Partial<Risk>) =>
    set('risks', form.risks.map((r) => (r.id === id ? { ...r, ...part } : r)));

  const activity = activities.find((a: any) => a.id === form.activityId);
  const verdict = screeningVerdict(form.criteria);
  const suggestion = suggestedOutcome(form.risks);
  const missing = missingItems(form);

  async function save(): Promise<boolean> {
    const incomplete = form.risks.find(
      (r) => !r.description.trim() || (r.residualLikelihood === null) !== (r.residualSeverity === null),
    );
    if (incomplete || !form.description.trim()) {
      setStep(incomplete ? 2 : 1);
      setMessage({ ok: false, text: incomplete ? t('riskIncomplete') : t('descriptionRequired') });
      return false;
    }
    setBusy(true);
    setMessage(null);
    try {
      await gdprApi.dpias.update(dpia.id, toPayload(form));
      await onSaved();
      setSaved(JSON.stringify(form));
      onDirty(false);
      setMessage({ ok: true, text: t('saved') });
      return true;
    } catch (e: any) {
      setMessage({ ok: false, text: e?.response?.data?.message?.toString() ?? t('actionError') });
      return false;
    } finally {
      setBusy(false);
    }
  }

  const area = (key: 'description' | 'necessityTest' | 'proportionalityTest' | 'riskAssessment' | 'mitigationMeasures' | 'subjectsViews' | 'dpoConsultation' | 'rationale',
    title: string, hint?: string, rows = 3) => (
    <div>
      <label className={label} htmlFor={`dpia-${key}`}>{title}</label>
      {hint && <p className="text-xs text-gray-500 mb-1">{hint}</p>}
      <textarea id={`dpia-${key}`} className={input} rows={rows} value={form[key]} onChange={(e) => set(key, e.target.value)} />
    </div>
  );

  const criteria = (title: string, keys: string[]) => (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-semibold text-gray-900 mb-1">{title}</legend>
      {keys.map((c) => (
        <label key={c} className="flex items-start gap-2 text-sm text-gray-700 cursor-pointer">
          <input type="checkbox" className="mt-1" checked={form.criteria.includes(c)}
            onChange={(e) => set('criteria', e.target.checked ? [...form.criteria, c] : form.criteria.filter((x) => x !== c))} />
          <span>{t(`criterion_${c}`)}</span>
        </label>
      ))}
    </fieldset>
  );

  return (
    <>
      <div role="tablist" aria-label={t('guided')} className="flex flex-wrap gap-1 px-5 pt-3 border-b">
        {STEPS.map((s, i) => (
          <button key={s} type="button" role="tab" aria-selected={step === i} onClick={() => setStep(i)}
            className={`px-3 py-2 text-sm font-medium border-b-2 -mb-px ${step === i ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
            {i + 1}. {t(`step_${s}`)}
          </button>
        ))}
      </div>

      <div className="p-5 space-y-4">
        {step === 0 && (
          <>
            <p className="text-sm text-gray-500">{t('screeningHelp')}</p>
            {criteria(t('criteriaMandatory'), MANDATORY_CRITERIA)}
            {criteria(t('criteriaGuidelines'), GUIDELINE_CRITERIA)}
            <p role="status" className={`rounded-lg p-3 text-sm font-medium ${verdict === 'required' || verdict === 'generally' ? 'bg-amber-50 text-amber-800' : 'bg-gray-50 text-gray-700'}`}>
              {t(`verdict_${verdict}`)}
            </p>
            {area('rationale', t('rationale'), t('rationaleHelp'))}
          </>
        )}

        {step === 1 && (
          <>
            <div>
              <label className={label} htmlFor="dpia-activity">{t('activity')}</label>
              <p className="text-xs text-gray-500 mb-1">{t('activityHelp')}</p>
              <select id="dpia-activity" className={input} value={form.activityId} onChange={(e) => set('activityId', e.target.value)}>
                <option value="">{t('noActivity')}</option>
                {activities.map((a: any) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
              {activity && (
                <p className="mt-2 text-sm text-gray-600 bg-gray-50 rounded-lg p-3">
                  {activity.purpose} · {tg(`legalBasisValues.${activity.legalBasis}`)} · {activity.retentionPeriod}
                </p>
              )}
            </div>
            {area('description', `${tg('dpiaDescription2')} *`, t('descriptionHelp'), 4)}
            {area('necessityTest', tg('necessityTest'), t('necessityHelp'))}
            {area('proportionalityTest', tg('proportionalityTest'), t('proportionalityHelp'))}
            {area('subjectsViews', t('subjectsViews'), t('subjectsViewsHelp'), 2)}
          </>
        )}

        {step === 2 && (
          <>
            <p className="text-sm text-gray-500">{t('risksHelp')}</p>
            {form.risks.map((r, i) => (
              <fieldset key={r.id} className="border rounded-xl p-4 space-y-3">
                <legend className="px-1 text-sm font-semibold text-gray-900">{t('riskNumber', { n: i + 1 })}</legend>
                <div className="flex items-start gap-2">
                  <textarea aria-label={t('riskNumber', { n: i + 1 })} className={input} rows={2} placeholder={t('riskPlaceholder')}
                    value={r.description} onChange={(e) => setRisk(r.id, { description: e.target.value })} />
                  <button type="button" onClick={() => set('risks', form.risks.filter((x) => x.id !== r.id))}
                    aria-label={t('removeRisk', { n: i + 1 })} title={t('removeRisk', { n: i + 1 })}
                    className="p-2 text-gray-400 hover:text-red-600 rounded-lg hover:bg-red-50"><Trash2 className="w-4 h-4" /></button>
                </div>
                <div className="grid grid-cols-[1fr_1fr_auto] gap-3 items-end">
                  <ScaleSelect id={`${r.id}-l`} text={t('likelihood')} value={r.likelihood} onChange={(v) => setRisk(r.id, { likelihood: v ?? 1 })} />
                  <ScaleSelect id={`${r.id}-s`} text={t('severity')} value={r.severity} onChange={(v) => setRisk(r.id, { severity: v ?? 1 })} />
                  <div className="pb-2"><LevelBadge likelihood={r.likelihood} severity={r.severity} /></div>
                </div>
                <div>
                  <label className={label} htmlFor={`${r.id}-m`}>{t('measures')}</label>
                  <textarea id={`${r.id}-m`} className={input} rows={2} value={r.measures ?? ''} onChange={(e) => setRisk(r.id, { measures: e.target.value })} />
                </div>
                <div className="grid grid-cols-[1fr_1fr_auto] gap-3 items-end">
                  <ScaleSelect optional id={`${r.id}-rl`} text={t('residualLikelihood')} value={r.residualLikelihood} onChange={(v) => setRisk(r.id, { residualLikelihood: v })} />
                  <ScaleSelect optional id={`${r.id}-rs`} text={t('residualSeverity')} value={r.residualSeverity} onChange={(v) => setRisk(r.id, { residualSeverity: v })} />
                  <div className="pb-2">
                    {r.residualLikelihood && r.residualSeverity
                      ? <LevelBadge likelihood={r.residualLikelihood} severity={r.residualSeverity} />
                      : <span className="text-xs text-gray-400">{t('notRated')}</span>}
                  </div>
                </div>
              </fieldset>
            ))}
            <button type="button" onClick={() => set('risks', [...form.risks, newRisk()])} disabled={form.risks.length >= 50}
              className={`${secondary} inline-flex items-center gap-1.5`}><Plus className="w-4 h-4" /> {t('addRisk')}</button>
            {form.risks.length > 0 && (
              <div className="flex flex-wrap gap-8">
                <DpiaMatrix title={t('matrixBefore')} pairs={form.risks.map((r) => [r.likelihood, r.severity])} />
                <DpiaMatrix title={t('matrixAfter')} pairs={form.risks.map(after)} />
              </div>
            )}
            {area('riskAssessment', tg('riskAssessment'), t('riskNotesHelp'), 2)}
            {area('mitigationMeasures', tg('mitigationMeasures'), t('measuresNotesHelp'), 2)}
          </>
        )}

        {step === 3 && (
          <>
            <h3 className="text-sm font-semibold text-gray-900">{t('dpoTitle')}</h3>
            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className={label} htmlFor="dpia-dpo-name">{t('dpoName')}</label>
                <input id="dpia-dpo-name" className={input} value={form.dpoName} onChange={(e) => set('dpoName', e.target.value)} />
              </div>
              <div>
                <label className={label} htmlFor="dpia-dpo-advice">{t('dpoAdvice')}</label>
                <select id="dpia-dpo-advice" className={input} value={form.dpoAdvice} onChange={(e) => set('dpoAdvice', e.target.value)}>
                  <option value="">—</option>
                  {DPO_ADVICE.map((a) => <option key={a} value={a}>{t(`advice_${a}`)}</option>)}
                </select>
              </div>
              <div>
                <label className={label} htmlFor="dpia-dpo-date">{t('dpoOpinionAt')}</label>
                <input id="dpia-dpo-date" type="date" className={input} value={form.dpoOpinionAt} onChange={(e) => set('dpoOpinionAt', e.target.value)} />
              </div>
            </div>
            {area('dpoConsultation', t('dpoOpinion'))}

            <div>
              <label className={label} htmlFor="dpia-outcome">{tg('colOutcome')}</label>
              <select id="dpia-outcome" className={input} value={form.outcome} onChange={(e) => set('outcome', e.target.value)}>
                <option value="">—</option>
                {DPIA_OUTCOMES.map((o) => <option key={o} value={o}>{t(`outcome_${o}`)}</option>)}
              </select>
              {suggestion && suggestion !== form.outcome && (
                <p className="mt-1 text-sm text-gray-600">
                  {t('suggestion', { outcome: t(`outcome_${suggestion}`) })}{' '}
                  <button type="button" onClick={() => set('outcome', suggestion)} className="text-blue-600 hover:underline font-medium">{t('useSuggestion')}</button>
                </p>
              )}
              {form.outcome === 'HIGH_RISK_CONSULT_DPA' && <p className="mt-2 rounded-lg bg-amber-50 text-amber-800 p-3 text-sm">{t('art36')}</p>}
            </div>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={form.supervisoryAuthorityConsulted}
                onChange={(e) => set('supervisoryAuthorityConsulted', e.target.checked)} />
              {t('authorityConsulted')}
            </label>
            <div>
              <label className={label} htmlFor="dpia-status">{tg('statusLabel')}</label>
              <select id="dpia-status" className={input} value={form.status} onChange={(e) => set('status', e.target.value)}>
                {DPIA_STATUSES.map((s) => <option key={s} value={s}>{tg(`dpiaStatus.${s}`)}</option>)}
              </select>
            </div>
            {missing.length > 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
                <p className="font-medium">{t('missingTitle')}</p>
                <ul className="list-disc pl-5">{missing.map((m) => <li key={m}>{t(`missing_${m}`)}</li>)}</ul>
              </div>
            )}
          </>
        )}
      </div>

      <div className="sticky bottom-0 bg-white border-t p-4 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setStep(step - 1)} disabled={step === 0} className={secondary}>{t('previous')}</button>
        <button type="button" onClick={() => setStep(step + 1)} disabled={step === STEPS.length - 1} className={secondary}>{t('next')}</button>
        <p role={message?.ok === false ? 'alert' : 'status'} className={`flex-1 text-sm text-right ${message?.ok ? 'text-green-700' : message ? 'text-red-600' : 'text-gray-500'}`}>
          {message?.text ?? (dirty ? t('unsaved') : '')}
        </p>
        <button type="button" onClick={async () => { if (!dirty || await save()) onDocument(); }} disabled={busy}
          className={`${secondary} inline-flex items-center gap-1.5`}><FileText className="w-4 h-4" /> {t('document')}</button>
        <button type="button" onClick={() => void save()} disabled={busy || !dirty} className={primary}>{t('save')}</button>
      </div>
    </>
  );
}

// ── Window ────────────────────────────────────────────────────
export function DpiaAssessmentModal({ id, addon, onClose, onChanged }: {
  id: string; addon: boolean | undefined; onClose: () => void; onChanged: () => void;
}) {
  const t = useTranslations('dpia');
  const qc = useQueryClient();
  const [step, setStep] = useState(0);
  const [document, setDocument] = useState(false);
  const [dirty, setDirty] = useState(false);

  const { data: dpia, isError } = useQuery({
    queryKey: ['gdpr', 'dpia', id],
    queryFn: () => gdprApi.dpias.get(id).then((r) => r.data),
    // always start from what the server has: the form is filled once, when the window opens
    gcTime: 0,
  });

  const saved = async () => {
    await qc.refetchQueries({ queryKey: ['gdpr', 'dpia', id] });
    onChanged();
  };
  const close = () => { if (!dirty || window.confirm(t('discard'))) onClose(); };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 print:static print:bg-white print:p-0">
      <div role="dialog" aria-modal="true" aria-label={t('guided')}
        className="dpia-file bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto print:max-h-none print:shadow-none">
        <div className="flex items-start justify-between gap-4 p-5 border-b sticky top-0 bg-white z-10 print:hidden">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-gray-900 break-words">{dpia?.title ?? t('loading')}</h2>
            <p className="text-sm text-gray-500">{document ? t('documentKind') : t('guided')}</p>
          </div>
          <div className="flex items-center gap-2">
            {document && (
              <>
                <button type="button" onClick={() => setDocument(false)} className={`${secondary} inline-flex items-center gap-1.5`}><ArrowLeft className="w-4 h-4" /> {t('back')}</button>
                <button type="button" onClick={() => window.print()} className={`${primary} inline-flex items-center gap-1.5`}><Printer className="w-4 h-4" /> {t('print')}</button>
              </>
            )}
            <button type="button" onClick={close} aria-label={t('close')} className="p-2 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100"><X className="w-5 h-5" /></button>
          </div>
        </div>

        {isError ? (
          <p role="alert" className="p-5 text-sm text-red-600">{t('actionError')}</p>
        ) : !dpia || addon === undefined ? (
          <p className="p-5 text-sm text-gray-400">{t('loading')}</p>
        ) : !addon ? (
          <>
            <div className="p-5 pb-0"><DpiaAddonNotice /></div>
            {hasGuidedData(dpia) && <DpiaDocument dpia={dpia} signatures={false} />}
          </>
        ) : document ? (
          <DpiaDocument dpia={dpia} signatures />
        ) : (
          <Wizard dpia={dpia} step={step} setStep={setStep} onDirty={setDirty} onSaved={saved} onDocument={() => setDocument(true)} />
        )}
      </div>
      {document && (
        <style>{`@media print {
          body * { visibility: hidden; }
          .dpia-file, .dpia-file * { visibility: visible; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .dpia-file { position: absolute; left: 0; top: 0; width: 100%; max-width: none; overflow: visible; page-break-inside: auto; }
        }`}</style>
      )}
    </div>
  );
}
