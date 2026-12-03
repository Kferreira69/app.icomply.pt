'use client';

// One assessment, step by step. Everything is kept in one form: moving between steps loses nothing.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { X } from 'lucide-react';
import { friaApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { usePermissions } from '@/hooks/use-permissions';
import { Badge, FriaOptions, STATUS_STYLES, errorText, primary, secondary } from './shared';
import { ConclusionStep, Form, OversightStep, PeopleStep, RisksStep, ScopeStep, UseStep } from './FriaSteps';
import { FriaApproval } from './FriaApproval';

const STEPS = ['scope', 'use', 'people', 'risks', 'oversight', 'conclusion', 'approval'] as const;
type Step = (typeof STEPS)[number];

const formOf = (record: any): Form => ({
  ...record.content,
  title: record.title,
  aiSystemId: record.aiSystemId ?? '',
  dpiaId: record.dpiaId ?? '',
  ownerId: record.owner?.id ?? '',
  nextReviewAt: record.nextReviewAt ? String(record.nextReviewAt).slice(0, 10) : '',
});

export function FriaModal({ id, options, editable, onClose, onChanged }: {
  id: string;
  options: FriaOptions | undefined;
  editable: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const t = useTranslations('fria');
  const qc = useQueryClient();
  const [step, setStep] = useState<Step>('scope');
  const [dirty, setDirty] = useState(false);
  const { data: record, isError } = useQuery({
    queryKey: ['fria', 'one', id],
    queryFn: () => friaApi.get(id).then((r) => r.data),
  });

  const close = () => { if (!dirty || window.confirm(t('unsaved'))) onClose(); };
  const reload = async () => {
    await qc.invalidateQueries({ queryKey: ['fria', 'one', id] });
    onChanged();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div role="dialog" aria-modal="true" aria-label={record?.title ?? t('title')}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl h-[90vh] flex flex-col">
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
            // a saved change reloads the record: the form starts again from what is stored
            key={record.updatedAt}
            record={record} options={options} editable={editable} step={step} setStep={setStep}
            dirty={dirty} setDirty={setDirty} reload={reload}
            onRemoved={() => { setDirty(false); onChanged(); onClose(); }}
          />
        )}
      </div>
    </div>
  );
}

function Editor({ record, options, editable, step, setStep, dirty, setDirty, reload, onRemoved }: {
  record: any;
  options: FriaOptions | undefined;
  editable: boolean;
  step: Step;
  setStep: (s: Step) => void;
  dirty: boolean;
  setDirty: (d: boolean) => void;
  reload: () => Promise<void>;
  onRemoved: () => void;
}) {
  const t = useTranslations('fria');
  const { can } = usePermissions();
  const [form, setForm] = useState<Form>(() => formOf(record));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const approved = record.status === 'APPROVED';
  const locked = approved || !editable;
  const canDpia = can('gdpr', 1);
  const set = (key: string, value: unknown) => { setForm((f) => ({ ...f, [key]: value })); setDirty(true); };

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      setDirty(false);
      await reload();
    } catch (e: any) {
      setError(errorText(e, t('actionError')));
    } finally {
      setBusy(false);
    }
  }

  const save = () => run(async () => {
    const { title, aiSystemId, dpiaId, ownerId, nextReviewAt, ...content } = form;
    // an approved assessment only changes who follows it and when it is reviewed
    if (approved) return friaApi.update(record.id, { ownerId, nextReviewAt });
    return friaApi.update(record.id, {
      title, aiSystemId, ownerId, nextReviewAt, content,
      ...(canDpia && dpiaId !== (record.dpiaId ?? '') ? { dpiaId } : {}),
    });
  });

  const props = { form, set, locked };
  const index = STEPS.indexOf(step);

  return (
    <>
      <nav className="flex flex-wrap gap-x-1 px-4 border-b" aria-label={t('steps')}>
        {STEPS.map((s, i) => (
          <button key={s} type="button" onClick={() => setStep(s)} aria-current={step === s ? 'step' : undefined}
            className={cn('px-2.5 py-2.5 text-sm whitespace-nowrap border-b-2 -mb-px', step === s ? 'border-blue-600 text-blue-700 font-semibold' : 'border-transparent text-gray-500 hover:text-gray-800')}>
            {i + 1}. {t(`step_${s}`)}
          </button>
        ))}
      </nav>

      <div className="flex-1 overflow-y-auto p-5">
        {approved && step !== 'approval' && <p className="mb-4 text-sm text-gray-500">{t('lockedHelp')}</p>}
        {step === 'scope' && <ScopeStep {...props} options={options} record={record} canOwn={editable} />}
        {step === 'use' && <UseStep {...props} />}
        {step === 'people' && <PeopleStep {...props} />}
        {step === 'risks' && <RisksStep {...props} />}
        {step === 'oversight' && <OversightStep {...props} />}
        {step === 'conclusion' && (
          <ConclusionStep {...props} options={options} record={record} canDpia={canDpia} canReview={editable} />
        )}
        {step === 'approval' && (
          <FriaApproval record={record} editable={editable} dirty={dirty} busy={busy} onChanged={reload} onRemoved={onRemoved}
            onApprove={() => run(() => friaApi.approve(record.id))} />
        )}
      </div>

      <div className="border-t p-4 space-y-2">
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-2">
            <button type="button" disabled={index === 0} onClick={() => setStep(STEPS[index - 1])} className={secondary}>{t('previous')}</button>
            <button type="button" disabled={index === STEPS.length - 1} onClick={() => setStep(STEPS[index + 1])} className={secondary}>{t('next')}</button>
          </div>
          {editable && (
            <div className="flex items-center gap-3">
              {dirty && <span className="text-xs text-amber-700">{t('notSaved')}</span>}
              <button type="button" disabled={busy || !dirty} onClick={save} className={primary}>{busy ? t('loading') : t('save')}</button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
