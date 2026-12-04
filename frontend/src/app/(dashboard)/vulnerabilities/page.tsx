'use client';

import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { Download, FileText, Plus, Settings2, Upload } from 'lucide-react';
import { vulnerabilitiesApi } from '@/lib/api';
import { saveBlobResponse } from '@/lib/download';
import { cn } from '@/lib/utils';
import { ModuleGuard } from '@/components/module-guard';
import { HelpButton } from '@/components/help/HelpButton';
import { usePermissions } from '@/hooks/use-permissions';
import {
  Badge, SEVERITIES, SEVERITY_STYLES, STATUSES, STATUS_STYLES, VulnerabilityAddonNotice, dayText, input, primary, secondary,
} from '@/components/vulnerabilities/shared';
import { VulnerabilityModal, VulnerabilityOptions } from '@/components/vulnerabilities/VulnerabilityModal';
import { ImportModal } from '@/components/vulnerabilities/ImportModal';
import { DeadlinesModal } from '@/components/vulnerabilities/DeadlinesModal';

const LIMIT = 50;

export default function VulnerabilitiesPage() {
  return (
    <ModuleGuard moduleKey="itsm">
      <Register />
    </ModuleGuard>
  );
}

function Register() {
  const t = useTranslations('vulnerabilities');
  const locale = useLocale();
  const qc = useQueryClient();
  const { can } = usePermissions();
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [severity, setSeverity] = useState('');
  const [status, setStatus] = useState('ACTIVE');
  const [overdue, setOverdue] = useState(false);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<{ id: string | null } | null>(null);
  const [dialog, setDialog] = useState<'import' | 'deadlines' | null>(null);
  const [downloadFailed, setDownloadFailed] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const features = useQuery({ queryKey: ['vulnerabilities', 'features'], queryFn: () => vulnerabilitiesApi.features().then((r) => r.data) });
  const summary = useQuery({ queryKey: ['vulnerabilities', 'summary'], queryFn: () => vulnerabilitiesApi.summary().then((r) => r.data) });
  const list = useQuery({
    queryKey: ['vulnerabilities', 'list', q, severity, status, overdue, page],
    queryFn: () => vulnerabilitiesApi.list({
      ...(q && { q }), ...(severity && { severity }), ...(status && { status }), ...(overdue && { overdue: 'true' }), page, limit: LIMIT,
    }).then((r) => r.data),
    placeholderData: keepPreviousData,
  });
  const addon: boolean | undefined = features.data?.addon;
  const editable = !!addon && can('itsm', 2);
  const options = useQuery({
    queryKey: ['vulnerabilities', 'options'],
    queryFn: () => vulnerabilitiesApi.options().then((r) => r.data as VulnerabilityOptions),
    enabled: editable,
  });

  const changed = () => { qc.invalidateQueries({ queryKey: ['vulnerabilities'], predicate: (query) => query.queryKey[1] !== 'one' }); };

  async function download(kind: 'csv' | 'pdf') {
    setDownloadFailed(false);
    try {
      const date = new Date().toISOString().slice(0, 10);
      if (kind === 'csv') saveBlobResponse(await vulnerabilitiesApi.exportCsv(), `vulnerabilidades-${date}.csv`);
      else saveBlobResponse(await vulnerabilitiesApi.report(), `relatorio-vulnerabilidades-${date}.pdf`);
    } catch { setDownloadFailed(true); }
  }

  const s = summary.data;
  const rows: any[] = list.data?.data ?? [];
  const total: number = list.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / LIMIT));
  const filtering = !!(q || severity || overdue || status !== 'ACTIVE');

  const card = (name: string, value: React.ReactNode, tone: string, onClick?: () => void) => (
    <button type="button" onClick={onClick} disabled={!onClick}
      className={cn('text-left rounded-xl p-4 border bg-white', onClick && 'hover:border-blue-300')}>
      <span className="block text-xs font-medium text-gray-500 uppercase tracking-wide">{name}</span>
      <span className={cn('block text-3xl font-bold mt-1', tone)}>{value}</span>
    </button>
  );
  const show = (nextStatus: string, nextOverdue: boolean) => { setStatus(nextStatus); setOverdue(nextOverdue); setSeverity(''); setPage(1); };

  return (
    <div className="p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t('title')}</h1>
          <p className="text-sm text-gray-500 max-w-2xl">{t('subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {features.data && (
            <button type="button" onClick={() => setDialog('deadlines')} className={cn(secondary, 'inline-flex items-center gap-1.5')}>
              <Settings2 className="w-4 h-4" /> {t('deadlines')}
            </button>
          )}
          {!!s?.total && (
            <button type="button" onClick={() => download('csv')} className={cn(secondary, 'inline-flex items-center gap-1.5')}>
              <Download className="w-4 h-4" /> {t('exportCsv')}
            </button>
          )}
          {addon && !!s?.total && (
            <button type="button" onClick={() => download('pdf')} className={cn(secondary, 'inline-flex items-center gap-1.5')}>
              <FileText className="w-4 h-4" /> {t('report')}
            </button>
          )}
          {editable && (
            <>
              <button type="button" onClick={() => setDialog('import')} className={cn(secondary, 'inline-flex items-center gap-1.5')}>
                <Upload className="w-4 h-4" /> {t('import')}
              </button>
              <button type="button" onClick={() => setOpen({ id: null })} className={cn(primary, 'inline-flex items-center gap-1.5')}>
                <Plus className="w-4 h-4" /> {t('add')}
              </button>
            </>
          )}
        </div>
      </div>

      {downloadFailed && <p role="alert" className="text-sm text-red-600">{t('actionError')}</p>}
      {addon === false && <VulnerabilityAddonNotice />}

      {s && s.total > 0 && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {card(t('cardActive'), s.active, 'text-gray-900', () => show('ACTIVE', false))}
            {card(t('cardOverdue'), s.overdue, s.overdue ? 'text-red-600' : 'text-green-600', () => show('ACTIVE', true))}
            {card(t('cardWithin'), s.withinDeadline === null ? '—' : `${s.withinDeadline}%`, 'text-gray-900')}
            {card(t('cardAccepted'), s.accepted, 'text-purple-700', () => show('RISK_ACCEPTED', false))}
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            {s.bySeverity.filter((r: any) => r.active > 0).map((r: any) => (
              <span key={r.severity} className="inline-flex items-center gap-2 bg-white border rounded-lg px-3 py-1.5">
                <Badge className={SEVERITY_STYLES[r.severity]}>{t(`severity_${r.severity}`)}</Badge>
                {t('severityLine', { active: r.active, overdue: r.overdue })}
              </span>
            ))}
          </div>
        </>
      )}

      <div className="flex flex-wrap gap-2">
        <input aria-label={t('search')} placeholder={t('search')} value={search} onChange={(e) => setSearch(e.target.value)} className={cn(input, 'sm:w-80')} />
        <select aria-label={t('severity')} value={severity} onChange={(e) => { setSeverity(e.target.value); setPage(1); }} className={cn(input, 'sm:w-52')}>
          <option value="">{t('allSeverities')}</option>
          {SEVERITIES.map((v) => <option key={v} value={v}>{t(`severity_${v}`)}</option>)}
        </select>
        <select aria-label={t('status')} value={status} onChange={(e) => { setStatus(e.target.value); setOverdue(false); setPage(1); }} className={cn(input, 'sm:w-48')}>
          <option value="ACTIVE">{t('statusActive')}</option>
          <option value="">{t('allStatuses')}</option>
          {STATUSES.map((v) => <option key={v} value={v}>{t(`status_${v}`)}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm text-gray-700 px-1">
          <input type="checkbox" checked={overdue} onChange={(e) => { setOverdue(e.target.checked); if (e.target.checked) setStatus('ACTIVE'); setPage(1); }} />
          {t('onlyOverdue')}
        </label>
      </div>

      <div className="bg-white rounded-xl border overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-500">
            <tr>
              {['ref', 'titleField', 'asset', 'severity', 'dueAt', 'status', 'owner'].map((k) => (
                <th key={k} className="text-left px-4 py-3 font-medium whitespace-nowrap">{t(k)}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((v) => (
              <tr key={v.id} className="hover:bg-gray-50 cursor-pointer" onClick={() => setOpen({ id: v.id })}>
                <td className="px-4 py-3 font-mono text-xs whitespace-nowrap">{v.ref}</td>
                <td className="px-4 py-3 max-w-md">
                  <button type="button" className="text-left font-medium text-gray-900 hover:underline break-words">{v.title}</button>
                  {v.cve && <span className="block text-xs text-gray-400 truncate">{v.cve}</span>}
                </td>
                <td className="px-4 py-3 break-all">{v.asset}</td>
                <td className="px-4 py-3">
                  <Badge className={SEVERITY_STYLES[v.severity]}>{t(`severity_${v.severity}`)}</Badge>
                  {v.cvssScore !== null && <span className="ml-1.5 text-xs text-gray-400">{v.cvssScore}</span>}
                </td>
                <td className={cn('px-4 py-3 whitespace-nowrap', v.overdue && 'text-red-600 font-semibold')}>
                  {dayText(v.dueAt, locale)}
                  {v.overdue && <span className="block text-xs font-normal">{t('overdue')}</span>}
                </td>
                <td className="px-4 py-3"><Badge className={STATUS_STYLES[v.status]}>{t(`status_${v.status}`)}</Badge></td>
                <td className="px-4 py-3">{v.owner?.name ?? '—'}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-gray-400">
                  {list.isLoading ? t('loading') : list.isError ? t('actionError') : filtering || s?.total ? t('emptyFiltered') : t('empty')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-end gap-3 text-sm">
          <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className={secondary}>{t('previous')}</button>
          <span>{t('pageOf', { page, pages, total })}</span>
          <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)} className={secondary}>{t('next')}</button>
        </div>
      )}

      {open && (
        <VulnerabilityModal id={open.id} options={options.data} editable={editable} onClose={() => setOpen(null)}
          onChanged={changed} onCreated={(id) => setOpen({ id })} />
      )}
      {dialog === 'import' && <ImportModal onClose={() => setDialog(null)} onChanged={changed} />}
      {dialog === 'deadlines' && features.data && (
        <DeadlinesModal policy={features.data.policy} editable={editable} onClose={() => setDialog(null)} onSaved={changed} />
      )}
      <HelpButton page="vulnerabilities" />
    </div>
  );
}
