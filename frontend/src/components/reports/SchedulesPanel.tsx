'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { locales, localeNames } from '@/i18n/config';
import { AlertTriangle, CalendarClock, Edit2, Loader2, Mail, Plus, Send, Trash2, X } from 'lucide-react';
import { reportsApi } from '@/lib/api';
import { errorMessage } from '@/lib/download';
import { cn, formatDate, formatDateTime } from '@/lib/utils';
import type { Definition } from './advanced';
import { ADDON_KINDS, FORMATS, FORMAT_LABEL, FREQUENCIES, REPORT_KINDS, type ReportOptions } from './shared';

interface Schedule {
  id: string;
  name: string;
  type: string;
  format: string;
  frequency: string;
  recipients: string[];
  isActive: boolean;
  lastRunAt: string | null;
  nextRunAt: string | null;
  parameters: { projectId?: string; frameworkId?: string; language?: string } | null;
  definitionId: string | null;
  attachFile: boolean;
}

/** `type` is a ready-made kind, or "def:<id>" for a saved report. */
const EMPTY = { name: '', type: 'COMPLIANCE_SUMMARY', format: 'PDF', frequency: 'MONTHLY', recipients: '', projectId: '', frameworkId: '', language: '', attachFile: false };
type Form = typeof EMPTY;

const INPUT = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none';

const toRequest = (f: Form, addon: boolean, language: string) => {
  const definitionId = f.type.startsWith('def:') ? f.type.slice(4) : null;
  return {
    name: f.name,
    ...(definitionId ? { definitionId } : { type: f.type, definitionId: null }),
    format: f.format,
    frequency: f.frequency,
    recipients: f.recipients.split(/[,;\s]+/).filter(Boolean),
    parameters: { projectId: f.projectId || undefined, frameworkId: f.frameworkId || undefined, language: f.language || language },
    ...(addon ? { attachFile: f.attachFile } : {}),
  };
};

function ScheduleForm({ initial, options, definitions, language, saving, error, submitLabel, onSubmit, onCancel }: {
  initial: Form;
  options?: ReportOptions;
  definitions: Definition[];
  /** Used when the schedule has no language of its own yet. */
  language: string;
  saving: boolean;
  error: string | null;
  submitLabel: string;
  onSubmit: (form: Form) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('reports');
  const ta = useTranslations('reportsAdvanced');
  // A new schedule starts on a kind this person may schedule.
  const [form, setForm] = useState<Form>(() => {
    const first = initial === EMPTY && !options?.schedulable?.includes(initial.type) ? options?.schedulable?.[0] : undefined;
    return first ? { ...initial, type: first } : initial;
  });
  const set = (key: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));
  const addon = !!options?.addon;
  const saved = form.type.startsWith('def:');
  // A schedule that already sends something keeps it, even when it is not offered any more.
  const offered = options?.schedulable ?? [];
  const kinds = [...new Set<string>([
    ...REPORT_KINDS.filter((k) => offered.includes(k)),
    ...(addon ? ADDON_KINDS.filter((k) => offered.includes(k)) : []),
    ...(saved ? [] : [form.type]),
  ])];
  const kindName = (k: string) => (k === 'AUDIT_REPORT' ? t('consolidatedAudits') : t(`type.${k}`));

  return (
    <form className="bg-gray-50 rounded-xl p-4 space-y-3" onSubmit={(e) => { e.preventDefault(); onSubmit(form); }}>
      <label className="block text-xs text-gray-500">
        {t('scheduleName')}
        <input className={cn(INPUT, 'mt-1')} value={form.name} onChange={set('name')} placeholder={t('scheduleNameExample')} maxLength={200} required />
      </label>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="block text-xs text-gray-500">
          {t('reportType')}
          <select className={cn(INPUT, 'mt-1')} value={form.type} onChange={set('type')}>
            {kinds.map((k) => <option key={k} value={k}>{kindName(k)}</option>)}
            {(addon || saved) && definitions.length > 0 && (
              <optgroup label={ta('savedTitle')}>
                {definitions.map((def) => <option key={def.id} value={`def:${def.id}`}>{def.name}</option>)}
              </optgroup>
            )}
          </select>
        </label>
        <label className="block text-xs text-gray-500">
          {t('format')}
          <select className={cn(INPUT, 'mt-1')} value={form.format} onChange={set('format')}>
            {FORMATS.map((f) => <option key={f} value={f}>{FORMAT_LABEL[f]}</option>)}
          </select>
        </label>
        <label className="block text-xs text-gray-500">
          {t('frequency')}
          <select className={cn(INPUT, 'mt-1')} value={form.frequency} onChange={set('frequency')}>
            {FREQUENCIES.map((f) => <option key={f} value={f}>{t(`freq.${f}`)}</option>)}
          </select>
        </label>
        {/* A saved report carries its own filters. */}
        {!saved && (
          <>
        <label className="block text-xs text-gray-500">
          {t('project')}
          <select className={cn(INPUT, 'mt-1')} value={form.projectId} onChange={set('projectId')}>
            <option value="">{t('allProjects')}</option>
            {options?.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="block text-xs text-gray-500">
          {t('standard')}
          <select className={cn(INPUT, 'mt-1')} value={form.frameworkId} onChange={set('frameworkId')}>
            <option value="">{t('allStandards')}</option>
            {options?.frameworks.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </label>
          </>
        )}
        <label className="block text-xs text-gray-500">
          {t('documentLanguage')}
          <select className={cn(INPUT, 'mt-1')} value={form.language || language} onChange={set('language')}>
            {locales.map((l) => <option key={l} value={l}>{localeNames[l]}</option>)}
          </select>
        </label>
      </div>
      <label className="block text-xs text-gray-500">
        {t('recipients')}
        <input className={cn(INPUT, 'mt-1')} value={form.recipients} onChange={set('recipients')} placeholder={t('recipientsExample')} />
      </label>
      <label className="flex flex-wrap items-center gap-2 text-sm text-gray-700">
        <input type="checkbox" checked={form.attachFile} disabled={!addon}
          onChange={(e) => setForm((f) => ({ ...f, attachFile: e.target.checked }))} />
        {ta('attachFile')}
        {!addon && <span className="text-xs text-gray-400">({ta('addonOnly')})</span>}
      </label>
      <p className="text-xs text-gray-400">{t('schedulePeriodNote')}</p>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className="flex-1 py-2 border border-gray-200 rounded-lg text-sm text-gray-600 bg-white hover:bg-gray-100">
          {t('cancel')}
        </button>
        <button type="submit" disabled={!form.name.trim() || saving}
          className="flex-1 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90 disabled:opacity-50">
          {saving ? t('saving') : submitLabel}
        </button>
      </div>
    </form>
  );
}

export function SchedulesPanel({ options, definitions, language, canWrite }: {
  options?: ReportOptions;
  definitions: Definition[];
  language: string;
  canWrite: boolean;
}) {
  const t = useTranslations('reports');
  const ta = useTranslations('reportsAdvanced');
  const addon = !!options?.addon;
  const qc = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Schedule | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const { data: schedules = [], isError } = useQuery<Schedule[]>({
    queryKey: ['report-schedules'],
    queryFn: () => reportsApi.listSchedules().then((r) => r.data),
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ['report-schedules'] });
  const close = () => { setCreating(false); setEditing(null); setFormError(null); };
  const onFormError = async (e: unknown) => setFormError((await errorMessage(e)) ?? t('actionFailed'));
  const onActionError = async (e: unknown) => setNotice({ ok: false, text: (await errorMessage(e)) ?? t('actionFailed') });

  const save = useMutation({
    mutationFn: (form: Form) => {
      const request = toRequest(form, addon, language);
      return editing ? reportsApi.updateSchedule(editing.id, request) : reportsApi.createSchedule(request);
    },
    onSuccess: () => { refresh(); close(); },
    onError: onFormError,
  });
  const toggle = useMutation({
    mutationFn: (s: Schedule) => reportsApi.updateSchedule(s.id, { isActive: !s.isActive }),
    onSuccess: refresh,
    onError: onActionError,
  });
  const remove = useMutation({
    mutationFn: (id: string) => reportsApi.removeSchedule(id),
    onSuccess: () => { setConfirmDelete(null); refresh(); },
    onError: onActionError,
  });
  const run = useMutation({
    mutationFn: (id: string) => reportsApi.runSchedule(id).then((r) => r.data),
    onMutate: () => setNotice(null),
    onSuccess: (r: { status: string; recipients: number; sent: number; emailConfigured: boolean }) => {
      refresh();
      qc.invalidateQueries({ queryKey: ['reports', 'list'] });
      if (r.status === 'SKIPPED') setNotice({ ok: false, text: t('runSkipped') });
      else if (r.status !== 'READY') setNotice({ ok: false, text: t('runFailed') });
      else if (!r.recipients) setNotice({ ok: true, text: t('runNoRecipients') });
      else if (!r.emailConfigured) setNotice({ ok: false, text: t('runNoEmail') });
      else setNotice({ ok: r.sent === r.recipients, text: t('runSent', { sent: r.sent, total: r.recipients }) });
    },
    onError: onActionError,
  });

  const scopeOf = (s: Schedule) =>
    [
      options?.projects.find((p) => p.id === s.parameters?.projectId)?.name,
      options?.frameworks.find((f) => f.id === s.parameters?.frameworkId)?.name,
    ].filter(Boolean).join(' · ');

  const contentOf = (s: Schedule) => {
    if (s.definitionId) return definitions.find((def) => def.id === s.definitionId)?.name ?? ta('removedReport');
    return s.type === 'AUDIT_REPORT' ? t('consolidatedAudits') : t(`type.${s.type}`);
  };

  const form = (initial: Form, submitLabel: string) => (
    <ScheduleForm
      key={editing?.id ?? 'new'}
      initial={initial}
      options={options}
      definitions={definitions}
      language={language}
      saving={save.isPending}
      error={formError}
      submitLabel={submitLabel}
      onSubmit={(f) => { setFormError(null); save.mutate(f); }}
      onCancel={close}
    />
  );

  return (
    <section className="bg-white rounded-xl border border-gray-100 shadow-sm p-6 space-y-4" data-testid="report-schedules">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-semibold text-gray-900 flex items-center gap-2">
          <CalendarClock className="w-4 h-4 text-gray-500" /> {t('schedules')}
        </h3>
        {canWrite && !creating && (
          <button onClick={() => { close(); setCreating(true); }} className="flex items-center gap-1.5 text-sm text-primary hover:underline">
            <Plus className="w-4 h-4" /> {t('newSchedule')}
          </button>
        )}
      </div>

      {options && !options.emailConfigured && (
        <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> {t('emailNotConfigured')}
        </p>
      )}

      {notice && (
        <div role="status" className={cn('flex items-start gap-2 rounded-lg border p-3 text-sm',
          notice.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-amber-200 bg-amber-50 text-amber-900')}>
          <p className="flex-1">{notice.text}</p>
          <button onClick={() => setNotice(null)} aria-label={t('close')}><X className="w-4 h-4" /></button>
        </div>
      )}

      {creating && form(EMPTY, t('createSchedule'))}

      {isError ? (
        <p className="text-sm text-red-700 text-center py-4">{t('loadFailed')}</p>
      ) : schedules.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-6">{t('noSchedules')}</p>
      ) : (
        <ul className="space-y-2">
          {schedules.map((s) => editing?.id === s.id ? (
            <li key={s.id}>
              {form({
                name: s.name, type: s.definitionId ? `def:${s.definitionId}` : s.type, format: s.format, frequency: s.frequency,
                recipients: s.recipients.join(', '),
                projectId: s.parameters?.projectId ?? '', frameworkId: s.parameters?.frameworkId ?? '',
                language: s.parameters?.language ?? '', attachFile: s.attachFile,
              }, t('saveChanges'))}
            </li>
          ) : (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border border-gray-100">
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-900">{s.name}</p>
                <p className="text-xs text-gray-500">
                  {contentOf(s)} · {FORMAT_LABEL[s.format]} · {t(`freq.${s.frequency}`)}
                  {scopeOf(s) && ` · ${scopeOf(s)}`}
                  {s.attachFile && ` · ${ta('attached')}`}
                </p>
                <p className="text-xs text-gray-400">
                  {s.isActive ? t('nextRun', { date: formatDate(s.nextRunAt) }) : t('paused')}
                  {' · '}
                  {s.lastRunAt ? t('lastRun', { date: formatDateTime(s.lastRunAt) }) : t('neverRun')}
                  {' · '}
                  <span className="inline-flex items-center gap-1" title={s.recipients.join(', ')}>
                    <Mail className="w-3 h-3" /> {t('recipientCount', { count: s.recipients.length })}
                  </span>
                </p>
              </div>
              {canWrite && (
                <div className="flex items-center gap-1.5">
                  <button onClick={() => run.mutate(s.id)} disabled={run.isPending}
                    className="inline-flex items-center gap-1 text-xs px-2 py-1.5 rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                    {run.isPending && run.variables === s.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    {t('runNow')}
                  </button>
                  <button onClick={() => toggle.mutate(s)} disabled={toggle.isPending}
                    title={s.isActive ? t('pause') : t('resume')}
                    className={cn('text-xs px-2 py-1.5 rounded-lg font-medium', s.isActive ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-600')}>
                    {s.isActive ? t('active') : t('paused')}
                  </button>
                  <button onClick={() => { close(); setEditing(s); }} aria-label={t('edit')} title={t('edit')}
                    className="p-1.5 rounded-lg text-gray-400 hover:bg-blue-50 hover:text-blue-600">
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  {confirmDelete === s.id ? (
                    <>
                      <button onClick={() => remove.mutate(s.id)} disabled={remove.isPending}
                        className="text-xs px-2 py-1.5 rounded-lg bg-red-600 text-white">{t('confirmDelete')}</button>
                      <button onClick={() => setConfirmDelete(null)} className="text-xs px-2 py-1.5 text-gray-500">{t('cancel')}</button>
                    </>
                  ) : (
                    <button onClick={() => setConfirmDelete(s.id)} aria-label={t('delete')} title={t('delete')}
                      className="p-1.5 rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
