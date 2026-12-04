'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { Plus, X } from 'lucide-react';
import { friaApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { ModuleGuard } from '@/components/module-guard';
import { HelpButton } from '@/components/help/HelpButton';
import { usePermissions } from '@/hooks/use-permissions';
import {
  Badge, FriaAddonNotice, FriaOptions, STATUS_STYLES, dayText, errorText, input, label, primary, secondary,
} from '@/components/fria/shared';
import { FriaModal } from '@/components/fria/FriaModal';

export default function FriaPage() {
  return (
    <ModuleGuard moduleKey="aiGovernance">
      <Assessments />
    </ModuleGuard>
  );
}

function Assessments() {
  const t = useTranslations('fria');
  const locale = useLocale();
  const qc = useQueryClient();
  const { can } = usePermissions();
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const features = useQuery({ queryKey: ['fria', 'features'], queryFn: () => friaApi.features().then((r) => r.data) });
  const list = useQuery({ queryKey: ['fria', 'list'], queryFn: () => friaApi.list().then((r) => r.data) });
  const addon: boolean | undefined = features.data?.addon;
  const editable = !!addon && can('aiGovernance', 2);
  const options = useQuery({
    queryKey: ['fria', 'options'],
    queryFn: () => friaApi.options().then((r) => r.data as FriaOptions),
    enabled: editable,
  });

  const changed = () => { qc.invalidateQueries({ queryKey: ['fria', 'list'] }); };
  const rows: any[] = list.data?.data ?? [];
  const s = list.data?.summary;

  const card = (name: string, value: number, tone: string) => (
    <div className="rounded-xl p-4 border bg-white">
      <span className="block text-xs font-medium text-gray-500 uppercase tracking-wide">{name}</span>
      <span className={cn('block text-3xl font-bold mt-1', tone)}>{value}</span>
    </div>
  );

  return (
    <>
    <div className="p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t('title')}</h1>
          <p className="text-sm text-gray-500 max-w-2xl">{t('subtitle')}</p>
        </div>
        {editable && (
          <button type="button" onClick={() => setCreating(true)} className={cn(primary, 'inline-flex items-center gap-1.5')}>
            <Plus className="w-4 h-4" /> {t('add')}
          </button>
        )}
      </div>

      <p className="rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900">{t('appliesNotice')}</p>
      {addon === false && <FriaAddonNotice />}

      {s && s.total > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {card(t('cardDrafts'), s.drafts, 'text-gray-900')}
          {card(t('cardApproved'), s.approved, 'text-green-700')}
          {card(t('cardToNotify'), s.toNotify, s.toNotify ? 'text-amber-600' : 'text-gray-900')}
          {card(t('cardReview'), s.reviewOverdue, s.reviewOverdue ? 'text-red-600' : 'text-gray-900')}
        </div>
      )}

      <div className="bg-white rounded-xl border overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-500">
            <tr>
              {['ref', 'titleField', 'aiSystem', 'applicability', 'status', 'nextReview', 'owner'].map((k) => (
                <th key={k} className="text-left px-4 py-3 font-medium whitespace-nowrap">{t(k)}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((f) => (
              <tr key={f.id} className="hover:bg-gray-50 cursor-pointer" onClick={() => setOpen(f.id)}>
                <td className="px-4 py-3 font-mono text-xs whitespace-nowrap">{f.ref}</td>
                <td className="px-4 py-3 max-w-md">
                  <button type="button" className="text-left font-medium text-gray-900 hover:underline break-words">{f.title}</button>
                  {f.toNotify && <span className="block text-xs text-amber-700">{t('toNotify')}</span>}
                </td>
                <td className="px-4 py-3">{f.aiSystem?.name ?? '—'}</td>
                <td className="px-4 py-3">{t(`applicability_${f.applicability}`)}</td>
                <td className="px-4 py-3">
                  <Badge className={STATUS_STYLES[f.status]}>{t(`status_${f.status}`)}</Badge>
                  <span className="ml-1.5 text-xs text-gray-400">v{f.version}</span>
                </td>
                <td className={cn('px-4 py-3 whitespace-nowrap', f.reviewOverdue && 'text-red-600 font-semibold')}>
                  {dayText(f.nextReviewAt, locale)}
                  {f.reviewOverdue && <span className="block text-xs font-normal">{t('reviewOverdue')}</span>}
                </td>
                <td className="px-4 py-3">{f.owner?.name ?? '—'}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-gray-400">
                  {list.isLoading ? t('loading') : list.isError ? t('actionError') : t('empty')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>

      {/* outside the spaced column, whose margins would push the overlays down */}
      {creating && (
        <NewAssessment options={options.data} onClose={() => setCreating(false)}
          onCreated={(id) => { setCreating(false); changed(); setOpen(id); }} />
      )}
      {open && <FriaModal id={open} options={options.data} editable={editable} onClose={() => setOpen(null)} onChanged={changed} />}
      <HelpButton page="fria" />
    </>
  );
}

function NewAssessment({ options, onClose, onCreated }: {
  options: FriaOptions | undefined;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const t = useTranslations('fria');
  const [title, setTitle] = useState('');
  const [aiSystemId, setSystem] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { data } = await friaApi.create({ title: title.trim(), aiSystemId });
      onCreated(data.id);
    } catch (err: any) {
      setError(errorText(err, t('actionError')));
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-label={t('add')} className="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-gray-900">{t('add')}</h2>
          <button type="button" onClick={onClose} aria-label={t('close')} className="p-2 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div>
          <label htmlFor="f-new-title" className={label}>{t('titleField')}</label>
          <input id="f-new-title" required maxLength={300} className={input} value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div>
          <label htmlFor="f-new-system" className={label}>{t('aiSystem')}</label>
          <select id="f-new-system" className={input} value={aiSystemId} onChange={(e) => setSystem(e.target.value)}>
            <option value="">{t('none')}</option>
            {(options?.systems ?? []).filter((s) => !s.retiredAt).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <p className="text-xs text-gray-500 mt-1">{t('inventoryHint')}</p>
        </div>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondary}>{t('cancel')}</button>
          <button type="submit" disabled={busy || !title.trim()} className={primary}>{t('create')}</button>
        </div>
      </form>
    </div>
  );
}
