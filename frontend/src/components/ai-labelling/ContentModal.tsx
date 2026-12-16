'use client';

// One piece of content, step by step: what it is, what art. 50 asks, what is done, approval and checks.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { X } from 'lucide-react';
import { aiLabellingApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Assessment, Badge, Options, PolicyView, STATUS_STYLES, Treatment, errorText, primary, secondary } from './shared';
import { ContentFields, ContentForm } from './ContentFields';
import { QuestionsStep } from './QuestionsStep';
import { TreatmentStep } from './TreatmentStep';
import { ApprovalStep } from './ApprovalStep';
import { ChecksStep } from './ChecksStep';

const STEPS = ['content', 'questions', 'treatment', 'approval', 'checks'] as const;
type Step = (typeof STEPS)[number];
const STEP_KEY: Record<Step, string> = {
  content: 'stepContent', questions: 'stepQuestions', treatment: 'stepTreatment', approval: 'stepApproval', checks: 'stepChecks',
};

export interface Form { content: ContentForm; assessment: Assessment; treatment: Treatment }

const day = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : '');

const formOf = (record: any): Form => ({
  content: {
    title: record.title,
    formats: record.formats,
    channel: record.channel ?? '',
    businessUnit: record.businessUnit ?? '',
    audience: record.audience ?? '',
    contentVersion: record.contentVersion ?? '',
    supplier: record.supplier ?? '',
    aiSystemId: record.aiSystemId ?? '',
    systemVersion: record.systemVersion ?? '',
    ownerId: record.ownerId ?? '',
    plannedAt: day(record.plannedAt),
  },
  assessment: record.assessment,
  treatment: record.treatment,
});

export function ContentModal({ id, options, editable, onClose, onChanged }: {
  id: string;
  options: Options | undefined;
  editable: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const t = useTranslations('aiLabelling');
  const qc = useQueryClient();
  const [step, setStep] = useState<Step>('content');
  const [dirty, setDirty] = useState(false);
  const { data: record, isError } = useQuery({
    queryKey: ['ai-labelling', 'one', id],
    queryFn: () => aiLabellingApi.get(id).then((r) => r.data),
  });

  const close = () => { if (!dirty || window.confirm(t('unsaved'))) onClose(); };
  const reload = async () => {
    await qc.invalidateQueries({ queryKey: ['ai-labelling', 'one', id] });
    onChanged();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div role="dialog" aria-modal="true" aria-label={record?.title ?? t('title')}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl h-[90vh] flex flex-col">
        <div className="flex items-start justify-between gap-4 p-5 border-b">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-gray-900 break-words">{record ? `${record.ref} · ${record.title}` : t('loading')}</h2>
            {record && (
              <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-500">
                <Badge className={STATUS_STYLES[record.status]}>{t(`status_${record.status}`)}</Badge>
                {t('versionNumber', { version: record.version })}
              </p>
            )}
          </div>
          <button type="button" onClick={close} aria-label={t('close')} className="p-2 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        {isError ? (
          <p role="alert" className="p-5 text-sm text-red-600">{t('actionError')}</p>
        ) : !record ? (
          <p className="p-5 text-sm text-gray-400">{t('loading')}</p>
        ) : (
          <Editor
            key={record.id}
            record={record} options={options} editable={editable} step={step} setStep={setStep}
            dirty={dirty} setDirty={setDirty} reload={reload}
            onRemoved={() => { setDirty(false); onChanged(); onClose(); }}
          />
        )}
      </div>
    </div>
  );
}

const withCurrent = <T extends { id: string }>(list: T[] | undefined, current: { id: string; name: string } | null): T[] =>
  !current || (list ?? []).some((o) => o.id === current.id) ? list ?? [] : [...(list ?? []), current as unknown as T];

function Editor({ record, options, editable, step, setStep, dirty, setDirty, reload, onRemoved }: {
  record: any;
  options: Options | undefined;
  editable: boolean;
  step: Step;
  setStep: (s: Step) => void;
  dirty: boolean;
  setDirty: (d: boolean) => void;
  reload: () => Promise<void>;
  onRemoved: () => void;
}) {
  const t = useTranslations('aiLabelling');
  const [form, setForm] = useState<Form>(() => formOf(record));
  // the stored content the form was started from; unsaved edits are never replaced by a newer one
  const [seen, setSeen] = useState<number>(record.revision);
  if (record.revision !== seen && !dirty) {
    setSeen(record.revision);
    setForm(formOf(record));
  }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const draft = record.status === 'DRAFT';
  const locked = !draft || !editable;
  // nothing can be typed while saving: it would be lost when the saved record comes back
  const frozen = locked || busy;
  const stale = dirty && record.revision !== seen;
  // whoever is already on the record stays selectable, even if no longer offered
  const offered: Options = {
    owners: withCurrent(options?.owners, record.owner),
    systems: withCurrent(options?.systems, record.aiSystem),
  };
  const policy = useQuery({ queryKey: ['ai-labelling', 'policy'], queryFn: () => aiLabellingApi.policy().then((r) => r.data as PolicyView) });
  const preview = useQuery({
    queryKey: ['ai-labelling', 'assess', form.content.formats, form.assessment, form.content.plannedAt, record.publishedAt],
    queryFn: () => aiLabellingApi.assess({
      formats: form.content.formats,
      assessment: form.assessment,
      plannedAt: form.content.plannedAt || null,
      publishedAt: record.publishedAt,
    }).then((r) => r.data),
    enabled: form.content.formats.length > 0,
    placeholderData: (previous) => previous,
  });
  const outcome = preview.data ?? record.outcome;

  function set<K extends keyof Form>(part: K, key: string, value: unknown) {
    setForm((f) => ({ ...f, [part]: { ...f[part], [key]: value } }));
    setDirty(true);
    setError(null);
  }

  async function run(action: () => Promise<unknown>, saves = false) {
    setBusy(true);
    setError(null);
    try {
      await action();
      // a check or a date leaves the edits of the form waiting to be saved
      if (saves) setDirty(false);
      await reload();
      return true;
    } catch (e: any) {
      // someone else changed the record: fetch it, so that the user can choose to load it
      if (e?.response?.status === 409) await reload();
      setError(errorText(e, t('actionError')));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const save = () => run(() => aiLabellingApi.update(record.id, {
    ...form.content,
    assessment: form.assessment,
    treatment: form.treatment,
    revision: seen,
  }), true);

  return (
    <>
      <nav className="flex flex-wrap gap-x-1 px-4 border-b" aria-label={t('steps')}>
        {STEPS.map((s, i) => (
          <button key={s} type="button" onClick={() => setStep(s)} aria-current={step === s ? 'step' : undefined}
            className={cn('px-2.5 py-2.5 text-sm whitespace-nowrap border-b-2 -mb-px', step === s ? 'border-blue-600 text-blue-700 font-semibold' : 'border-transparent text-gray-500 hover:text-gray-800')}>
            {i + 1}. {t(STEP_KEY[s])}
          </button>
        ))}
      </nav>

      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {!draft && ['content', 'questions', 'treatment'].includes(step) && (
          <p className="rounded-lg border border-blue-100 bg-blue-50 px-4 py-2.5 text-sm text-blue-900">{t('lockedNotice')}</p>
        )}
        {step === 'content' && (
          <ContentFields form={form.content} set={(k, v) => set('content', k, v)} options={offered} disabled={frozen} />
        )}
        {step === 'questions' && (
          <QuestionsStep formats={form.content.formats} answers={form.assessment} outcome={outcome}
            set={(k, v) => set('assessment', k, v)} disabled={frozen} />
        )}
        {step === 'treatment' && (
          <TreatmentStep formats={form.content.formats} aiUse={form.assessment.aiUse} outcome={outcome}
            treatment={form.treatment} policy={policy.data?.policy} set={(k, v) => set('treatment', k, v)} disabled={frozen} />
        )}
        {step === 'approval' && (
          <ApprovalStep record={record} seen={seen} editable={editable} dirty={dirty} busy={busy} run={run} onRemoved={onRemoved}
            secondPerson={!!policy.data?.policy.secondPerson} />
        )}
        {step === 'checks' && <ChecksStep record={record} editable={editable} busy={busy} run={run} />}
      </div>

      {stale && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 border-t bg-amber-50 text-sm text-amber-900">
          <span>{t('staleNotice')}</span>
          <button type="button" onClick={() => { setDirty(false); setError(null); }} className={secondary}>{t('loadLatest')}</button>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-end gap-3 p-4 border-t">
        {error && <p role="alert" className="mr-auto text-sm text-red-600">{error}</p>}
        {!locked && dirty && !error && <p className="mr-auto text-sm text-amber-700">{t('pendingSave')}</p>}
        {!locked && (
          <>
            {STEPS.indexOf(step) < 2 && (
              <button type="button" onClick={() => setStep(STEPS[STEPS.indexOf(step) + 1])} className={secondary}>{t('next')}</button>
            )}
            <button type="button" onClick={save} disabled={busy || !dirty || !form.content.title.trim() || !form.content.formats.length} className={primary}>
              {t('save')}
            </button>
          </>
        )}
      </div>
    </>
  );
}
