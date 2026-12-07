'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { CheckCircle, Clock, Download, Loader2, Trash2, XCircle } from 'lucide-react';
import { reportsApi } from '@/lib/api';
import { errorMessage } from '@/lib/download';
import { formatDate, formatDateTime } from '@/lib/utils';
import { ADDON_KINDS, downloadReportFile, FORMAT_LABEL, REPORT_KINDS, type ReportItem, type ReportOptions } from './shared';

const PAGE = 10;
const SELECT = 'border border-gray-200 rounded-lg px-2 py-1.5 text-sm bg-white text-gray-700';

function StatusIcon({ status, label }: { status: ReportItem['status']; label: string }) {
  const Icon = status === 'READY' ? CheckCircle : status === 'FAILED' ? XCircle : Clock;
  const color = status === 'READY' ? 'text-green-600' : status === 'FAILED' ? 'text-red-600' : 'text-amber-500 animate-pulse';
  return <span role="img" aria-label={label} title={label} className="shrink-0"><Icon className={`w-4 h-4 ${color}`} /></span>;
}

export function HistoryPanel({ reports, options, loading, failed, canWrite, onError }: {
  reports: ReportItem[];
  options?: ReportOptions;
  loading: boolean;
  failed: boolean;
  canWrite: boolean;
  onError: (message: string) => void;
}) {
  const t = useTranslations('reports');
  const qc = useQueryClient();
  const [type, setType] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const remove = useMutation({
    mutationFn: (id: string) => reportsApi.remove(id),
    onSuccess: () => { setConfirmDelete(null); qc.invalidateQueries({ queryKey: ['reports', 'list'] }); },
    onError: async (e) => onError((await errorMessage(e)) ?? t('actionFailed')),
  });

  const download = async (report: ReportItem) => {
    setDownloading(report.id);
    try {
      await downloadReportFile(report);
    } catch (e) {
      onError(`${t('downloadFailed')} ${(await errorMessage(e)) ?? t('tryAgain')}`);
    } finally {
      setDownloading(null);
    }
  };

  const filtered = type ? reports.filter((r) => r.type === type) : reports;
  // Saved reports are told apart by their name; the others by their kind and by what the file holds.
  const title = (r: ReportItem) => {
    // The stored name is the file name: date first, words joined by "_".
    if (r.type === 'CUSTOM_REPORT') return r.name.replace(/^\d{8}_/, '').replace(/_/g, ' ');
    if (r.type === 'AUDIT_REPORT' && !r.parameters?.auditId && r.content === 'AUDIT_REPORT') return t('consolidatedAudits');
    return r.content && r.content !== r.type
      ? `${t(`type.${r.type}`)} (${t(`type.${r.content}`)})`
      : t(`type.${r.type}`);
  };
  // Built from the parameters, not from the labels written in the file, which are in Portuguese only.
  const describe = (r: ReportItem) => {
    const p = r.parameters ?? {};
    // The report of an audit is told apart by the title of the audit.
    if (p.auditId) return r.filters[0]?.value ?? '';
    const period = p.from && p.to ? `${formatDate(p.from)} – ${formatDate(p.to)}`
      : p.from ? `${t('from')} ${formatDate(p.from)}`
      : p.to ? `${t('to')} ${formatDate(p.to)}` : '';
    return [
      options?.projects.find((x) => x.id === p.projectId)?.name,
      options?.frameworks.find((x) => x.id === p.frameworkId)?.name,
      period,
    ].filter(Boolean).join(' · ');
  };

  return (
    <section className="bg-white rounded-xl border border-gray-100 shadow-sm p-6" data-testid="report-history">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h3 className="font-semibold text-gray-900">{t('history')}</h3>
        {reports.length > 0 && (
          <select aria-label={t('reportType')} className={SELECT} value={type} onChange={(e) => { setType(e.target.value); setLimit(PAGE); }}>
            <option value="">{t('allTypes')}</option>
            {[...REPORT_KINDS, ...ADDON_KINDS, 'CUSTOM_REPORT'].map((k) => <option key={k} value={k}>{t(`type.${k}`)}</option>)}
          </select>
        )}
      </div>
      {options?.limited && <p className="-mt-2 mb-3 text-xs text-gray-500">{t('historyLimited')}</p>}

      {loading ? (
        <p className="text-sm text-gray-400 text-center py-8"><Loader2 className="w-4 h-4 animate-spin inline" /></p>
      ) : failed ? (
        <p className="text-sm text-red-700 text-center py-8">{t('loadFailed')}</p>
      ) : filtered.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-8">{reports.length ? t('noReportsOfType') : t('noReports')}</p>
      ) : (
        <ul className="divide-y divide-gray-50">
          {filtered.slice(0, limit).map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
              <div className="flex items-center gap-3 min-w-0">
                <StatusIcon status={r.status} label={t(`status.${r.status}`)} />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900 truncate">{title(r)} · {FORMAT_LABEL[r.format] ?? r.format}</p>
                  <p className="text-xs text-gray-500 truncate">{formatDateTime(r.createdAt)}{describe(r) && ` · ${describe(r)}`}</p>
                  {r.status === 'FAILED' && <p className="text-xs text-red-700">{t('generationFailed')}</p>}
                  {r.status === 'PENDING' && <p className="text-xs text-amber-700">{t('status.PENDING')}</p>}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {r.status === 'READY' && (
                  <button onClick={() => download(r)} disabled={downloading === r.id}
                    className="inline-flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                    {downloading === r.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                    {t('download')}
                  </button>
                )}
                {canWrite && (confirmDelete === r.id ? (
                  <>
                    <button onClick={() => remove.mutate(r.id)} disabled={remove.isPending}
                      className="text-xs px-2 py-1.5 rounded-lg bg-red-600 text-white">{t('confirmDelete')}</button>
                    <button onClick={() => setConfirmDelete(null)} className="text-xs px-2 py-1.5 text-gray-500">{t('cancel')}</button>
                  </>
                ) : (
                  <button onClick={() => setConfirmDelete(r.id)} aria-label={t('delete')} title={t('delete')}
                    className="p-1.5 rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}

      {filtered.length > limit && (
        <button onClick={() => setLimit((l) => l + PAGE)} className="mt-3 w-full text-sm text-primary hover:underline">
          {t('showMore', { count: filtered.length - limit })}
        </button>
      )}
    </section>
  );
}
