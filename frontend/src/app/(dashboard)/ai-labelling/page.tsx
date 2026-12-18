'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { Download, Plus, X } from 'lucide-react';
import { aiLabellingApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { errorMessage, saveBlobResponse } from '@/lib/download';
import { ModuleGuard } from '@/components/module-guard';
import { HelpButton } from '@/components/help/HelpButton';
import { usePermissions } from '@/hooks/use-permissions';
import {
  Badge, FORMATS, LabellingAddonNotice, Options, STATUS_STYLES, dayText, input, label, primary, secondary,
} from '@/components/ai-labelling/shared';
import { ContentModal } from '@/components/ai-labelling/ContentModal';
import { PolicyPanel } from '@/components/ai-labelling/PolicyPanel';
import { GuidePanel } from '@/components/ai-labelling/GuidePanel';

const TABS = [['register', 'tabRegister'], ['policy', 'tabPolicy'], ['guide', 'tabGuide']] as const;
type Tab = (typeof TABS)[number][0];

export default function AiLabellingPage() {
  return (
    <ModuleGuard moduleKey="aiGovernance">
      <Labelling />
    </ModuleGuard>
  );
}

function Labelling() {
  const t = useTranslations('aiLabelling');
  const { can } = usePermissions();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('register');
  // once opened, the policy stays mounted so that unsaved text survives a change of tab
  const [policyOpened, setPolicyOpened] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const features = useQuery({ queryKey: ['ai-labelling', 'features'], queryFn: () => aiLabellingApi.features().then((r) => r.data) });
  const list = useQuery({ queryKey: ['ai-labelling', 'list'], queryFn: () => aiLabellingApi.list().then((r) => r.data) });
  const addon: boolean | undefined = features.data?.addon;
  const editable = !!addon && can('aiGovernance', 2);
  const options = useQuery({
    queryKey: ['ai-labelling', 'options'],
    queryFn: () => aiLabellingApi.options().then((r) => r.data as Options),
  });
  const changed = () => { qc.invalidateQueries({ queryKey: ['ai-labelling', 'list'] }); };

  async function exportMatrix() {
    setError(null);
    try {
      saveBlobResponse(await aiLabellingApi.export(), 'rotulagem-ia.xlsx');
    } catch (e) {
      setError((await errorMessage(e)) ?? t('actionError'));
    }
  }

  return (
    <>
    <div className="p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t('title')}</h1>
          <p className="text-sm text-gray-500 max-w-2xl">{t('subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {addon && (
            <button type="button" onClick={exportMatrix} className={cn(secondary, 'inline-flex items-center gap-1.5')}>
              <Download className="w-4 h-4" /> {t('export')}
            </button>
          )}
          {editable && (
            <button type="button" onClick={() => setCreating(true)} className={cn(primary, 'inline-flex items-center gap-1.5')}>
              <Plus className="w-4 h-4" /> {t('add')}
            </button>
          )}
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      <p className="rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900">{t('appliesNotice')}</p>
      {addon === false && <LabellingAddonNotice />}

      <nav className="flex gap-x-1 border-b" aria-label={t('title')}>
        {TABS.map(([key, name]) => (
          <button key={key} type="button" onClick={() => { setTab(key); if (key === 'policy') setPolicyOpened(true); }} aria-current={tab === key ? 'page' : undefined}
            className={cn('px-3 py-2.5 text-sm border-b-2 -mb-px', tab === key ? 'border-blue-600 text-blue-700 font-semibold' : 'border-transparent text-gray-500 hover:text-gray-800')}>
            {t(name)}
          </button>
        ))}
      </nav>

      {tab === 'register' && <Register list={list} onOpen={setOpen} />}
      {policyOpened && <div hidden={tab !== 'policy'}><PolicyPanel editable={editable} /></div>}
      {tab === 'guide' && <GuidePanel />}
    </div>

      {/* outside the spaced column, whose margins would push the overlays down */}
      {creating && (
        <NewContent onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); changed(); setOpen(id); }} />
      )}
      {open && <ContentModal id={open} options={options.data} editable={editable} onClose={() => setOpen(null)} onChanged={changed} />}
      <HelpButton page="ai-labelling" />
    </>
  );
}

function Register({ list, onOpen }: { list: { data?: any; isLoading: boolean; isError: boolean }; onOpen: (id: string) => void }) {
  const t = useTranslations('aiLabelling');
  const locale = useLocale();
  const rows: any[] = list.data?.data ?? [];
  const s = list.data?.summary;

  const card = (name: string, value: number, tone: string) => (
    <div className="rounded-xl p-4 border bg-white">
      <span className="block text-xs font-medium text-gray-500 uppercase tracking-wide">{name}</span>
      <span className={cn('block text-3xl font-bold mt-1', tone)}>{value}</span>
    </div>
  );

  return (
    <div className="space-y-5">
      {s && s.total > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {card(t('cardDrafts'), s.drafts, 'text-gray-900')}
          {card(t('cardToPublish'), s.toPublish, 'text-blue-700')}
          {card(t('cardPublished'), s.published, 'text-green-700')}
          {card(t('cardIssues'), s.openIssues, s.openIssues ? 'text-red-600' : 'text-gray-900')}
          {card(t('cardChecks'), s.checksDue, s.checksDue ? 'text-amber-600' : 'text-gray-900')}
        </div>
      )}

      <div className="bg-white rounded-xl border overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-500">
            <tr>
              {['ref', 'titleField', 'formats', 'decision', 'status', 'published', 'nextCheck', 'owner'].map((k) => (
                <th key={k} className="text-left px-4 py-3 font-medium whitespace-nowrap">{t(k)}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((c) => (
              <tr key={c.id} className="hover:bg-gray-50 cursor-pointer" onClick={() => onOpen(c.id)}>
                <td className="px-4 py-3 font-mono text-xs whitespace-nowrap">{c.ref}</td>
                <td className="px-4 py-3 max-w-md">
                  <button type="button" className="text-left font-medium text-gray-900 hover:underline break-words">{c.title}</button>
                  {c.openIssues > 0 && <span className="block text-xs text-red-700">{t('openIssues', { count: c.openIssues })}</span>}
                </td>
                <td className="px-4 py-3">{c.formats.map((f: string) => t(`format_${f}`)).join(', ')}</td>
                <td className="px-4 py-3">
                  {c.blocked
                    ? <Badge className="bg-red-50 text-red-700">{t('blocked')}</Badge>
                    : <Badge className={c.labelled ? 'bg-blue-50 text-blue-700' : 'bg-gray-100 text-gray-600'}>{c.labelled ? t('decisionLabel') : t('decisionNoLabel')}</Badge>}
                </td>
                <td className="px-4 py-3">
                  <Badge className={STATUS_STYLES[c.status]}>{t(`status_${c.status}`)}</Badge>
                  <span className="ml-1.5 text-xs text-gray-400">v{c.version}</span>
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  {dayText(c.publishedAt ?? c.live?.publishedAt, locale)}
                  {/* the decision shown is the draft's: say which version is out */}
                  {!c.publishedAt && c.live && <span className="ml-1.5 text-xs text-gray-400">v{c.live.version}</span>}
                </td>
                <td className={cn('px-4 py-3 whitespace-nowrap', c.checkDue && 'text-red-600 font-semibold')}>
                  {dayText(c.nextCheckAt, locale)}
                  {c.checkDue && <span className="block text-xs font-normal">{t('checkDue')}</span>}
                </td>
                <td className="px-4 py-3">{c.owner?.name ?? '—'}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-gray-400">
                  {list.isLoading ? t('loading') : list.isError ? t('actionError') : t('empty')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function NewContent({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const t = useTranslations('aiLabelling');
  const [title, setTitle] = useState('');
  const [formats, setFormats] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { data } = await aiLabellingApi.create({ title: title.trim(), formats });
      onCreated(data.id);
    } catch (err) {
      setError((await errorMessage(err)) ?? t('actionError'));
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
          <label htmlFor="ai-n-title" className={label}>{t('titleField')}</label>
          <input id="ai-n-title" required maxLength={300} className={input} value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <fieldset>
          <legend className={label}>{t('formats')}</legend>
          <div className="flex flex-wrap gap-4">
            {FORMATS.map((f) => (
              <label key={f} className="inline-flex items-center gap-2 text-sm">
                <input type="checkbox" checked={formats.includes(f)}
                  onChange={() => setFormats((all) => (all.includes(f) ? all.filter((x) => x !== f) : [...all, f]))} />
                {t(`format_${f}`)}
              </label>
            ))}
          </div>
        </fieldset>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondary}>{t('cancel')}</button>
          <button type="submit" disabled={busy || !title.trim() || !formats.length} className={primary}>{t('create')}</button>
        </div>
      </form>
    </div>
  );
}
