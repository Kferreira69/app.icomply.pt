'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { AlertCircle, CheckCircle, ClipboardList, Download, FileWarning, Gauge, Loader2, ShieldAlert, X } from 'lucide-react';
import { reportsApi } from '@/lib/api';
import { errorMessage } from '@/lib/download';
import { cn } from '@/lib/utils';
import { usePermissions } from '@/hooks/use-permissions';
import { HelpButton } from '@/components/help/HelpButton';
import { OverviewPanel } from '@/components/reports/OverviewPanel';
import { SchedulesPanel } from '@/components/reports/SchedulesPanel';
import { HistoryPanel } from '@/components/reports/HistoryPanel';
import {
  activeFilters, downloadReportFile, FORMATS, FORMAT_LABEL, NO_FILTERS, periodIsValid, REPORT_KINDS,
  type ReportFilters, type ReportFormat, type ReportItem, type ReportKind, type ReportOptions, type ReportOverview,
} from '@/components/reports/shared';

const ICONS: Record<ReportKind, typeof Gauge> = {
  COMPLIANCE_SUMMARY: Gauge,
  RISK_REGISTER: ShieldAlert,
  TASK_STATUS: ClipboardList,
  EVIDENCE_GAP: FileWarning,
};

const INPUT = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none';

export default function ReportsPage() {
  const t = useTranslations('reports');
  const qc = useQueryClient();
  const { can } = usePermissions();
  const canWrite = can('reports', 2);

  const [filters, setFilters] = useState<ReportFilters>(NO_FILTERS);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  // Reports asked for on this screen: each file is saved as soon as it is ready.
  const awaiting = useRef(new Set<string>());
  const [waiting, setWaiting] = useState<string[]>([]);

  const validPeriod = periodIsValid(filters);
  const filtered = Object.keys(activeFilters(filters)).length > 0;

  const options = useQuery<ReportOptions>({
    queryKey: ['reports', 'options'],
    queryFn: () => reportsApi.options().then((r) => r.data),
  });

  const overview = useQuery<ReportOverview>({
    queryKey: ['reports', 'summary', filters],
    queryFn: () => reportsApi.summary(activeFilters(filters)).then((r) => r.data),
    enabled: validPeriod,
    placeholderData: keepPreviousData,
  });

  const history = useQuery<ReportItem[]>({
    queryKey: ['reports', 'list'],
    queryFn: () => reportsApi.list().then((r) => r.data),
    refetchInterval: (query) => (query.state.data?.some((r) => r.status === 'PENDING') ? 2000 : false),
  });

  const fail = useCallback((text: string) => setNotice({ ok: false, text }), []);

  const generate = useMutation({
    mutationFn: (request: { type: ReportKind; format: ReportFormat }) =>
      reportsApi.generate({ ...request, parameters: activeFilters(filters) }).then((r) => r.data as ReportItem),
    onMutate: () => setNotice(null),
    onSuccess: (report) => {
      awaiting.current.add(report.id);
      setWaiting([...awaiting.current]);
      qc.invalidateQueries({ queryKey: ['reports', 'list'] });
    },
    onError: async (e) => fail(`${t('generationFailed')} ${(await errorMessage(e)) ?? t('tryAgain')}`),
  });

  useEffect(() => {
    for (const report of history.data ?? []) {
      if (!awaiting.current.has(report.id) || report.status === 'PENDING') continue;
      awaiting.current.delete(report.id);
      setWaiting([...awaiting.current]);
      if (report.status === 'FAILED') {
        fail(t('generationFailed'));
        continue;
      }
      downloadReportFile(report)
        .then(() => setNotice({ ok: true, text: t('downloaded', { name: t(`type.${report.type}`) }) }))
        .catch(async (e) => fail(`${t('downloadFailed')} ${(await errorMessage(e)) ?? t('tryAgain')}`));
    }
  }, [history.data, fail, t]);

  const busy = generate.isPending || waiting.length > 0;
  const pendingType = generate.isPending ? generate.variables?.type : history.data?.find((r) => waiting.includes(r.id))?.type;
  const set = (key: keyof ReportFilters) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setFilters((f) => ({ ...f, [key]: e.target.value }));

  return (
    <div className="space-y-6">
      <section className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <h3 className="font-semibold text-gray-900">{t('filters')}</h3>
            <p className="text-xs text-gray-500">{t('filtersHint')}</p>
          </div>
          <div className="flex items-center gap-3">
            {filtered && (
              <button onClick={() => setFilters(NO_FILTERS)} className="text-sm text-gray-500 hover:underline">{t('clearFilters')}</button>
            )}
            {canWrite && (
              <button onClick={() => generate.mutate({ type: 'COMPLIANCE_SUMMARY', format: 'PDF' })} disabled={busy || !validPeriod}
                className="inline-flex items-center gap-2 bg-primary text-white rounded-lg px-4 py-2 text-sm font-medium hover:bg-primary/90 disabled:opacity-50">
                <Download className="w-4 h-4" /> {t('exportPdf')}
              </button>
            )}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="block text-xs text-gray-500">
            {t('project')}
            <select className={cn(INPUT, 'mt-1')} value={filters.projectId} onChange={set('projectId')}>
              <option value="">{t('allProjects')}</option>
              {options.data?.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="block text-xs text-gray-500">
            {t('standard')}
            <select className={cn(INPUT, 'mt-1')} value={filters.frameworkId} onChange={set('frameworkId')}>
              <option value="">{t('allStandards')}</option>
              {options.data?.frameworks.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </label>
          <label className="block text-xs text-gray-500">
            {t('from')}
            <input type="date" className={cn(INPUT, 'mt-1')} value={filters.from} max={filters.to || undefined} onChange={set('from')} />
          </label>
          <label className="block text-xs text-gray-500">
            {t('to')}
            <input type="date" className={cn(INPUT, 'mt-1')} value={filters.to} min={filters.from || undefined} onChange={set('to')} />
          </label>
        </div>
        {!validPeriod && <p role="alert" className="mt-2 text-sm text-red-700">{t('invalidPeriod')}</p>}
      </section>

      {notice && (
        <div role={notice.ok ? 'status' : 'alert'} className={cn('flex items-start gap-2 rounded-lg border p-3 text-sm',
          notice.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-800')}>
          {notice.ok ? <CheckCircle className="w-4 h-4 mt-0.5 shrink-0" /> : <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />}
          <p className="flex-1">{notice.text}</p>
          <button onClick={() => setNotice(null)} aria-label={t('close')}><X className="w-4 h-4" /></button>
        </div>
      )}

      {overview.data ? (
        <div className={cn(overview.isPlaceholderData && 'opacity-60')}>
          <OverviewPanel data={overview.data} />
        </div>
      ) : overview.isError ? (
        <p role="alert" className="bg-white rounded-xl border border-gray-100 p-8 text-center text-sm text-red-700">{t('loadFailed')}</p>
      ) : (
        <p className="bg-white rounded-xl border border-gray-100 p-8 text-center text-gray-400"><Loader2 className="w-5 h-5 animate-spin inline" /></p>
      )}

      <section className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
        <h3 className="font-semibold text-gray-900">{t('generate')}</h3>
        <p className="text-xs text-gray-500 mb-4">{canWrite ? t('generateHint') : t('readOnly')}</p>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {REPORT_KINDS.map((kind) => {
            const Icon = ICONS[kind];
            return (
              <article key={kind} data-testid={`report-card-${kind}`} className="flex flex-col gap-2 p-4 border border-gray-200 rounded-xl">
                <div className="flex items-center gap-2">
                  {pendingType === kind ? <Loader2 className="w-5 h-5 text-primary animate-spin" /> : <Icon className="w-5 h-5 text-primary" />}
                  <h4 className="text-sm font-semibold text-gray-900">{t(`type.${kind}`)}</h4>
                </div>
                <p className="text-xs text-gray-500 flex-1">{t(`typeDescription.${kind}`)}</p>
                {canWrite && (
                  <div className="flex gap-2">
                    {FORMATS.map((format) => (
                      <button key={format} onClick={() => generate.mutate({ type: kind, format })} disabled={busy || !validPeriod}
                        aria-label={`${t(`type.${kind}`)} ${FORMAT_LABEL[format]}`}
                        className="flex-1 py-1.5 rounded-lg border border-gray-200 text-xs font-medium text-gray-700 hover:border-primary hover:bg-primary/5 disabled:opacity-50">
                        {FORMAT_LABEL[format]}
                      </button>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
        {waiting.length > 0 && <p role="status" className="mt-3 text-sm text-gray-600">{t('preparing')}</p>}
        <p className="mt-3 text-xs text-gray-400">{t('auditReportHint')}</p>
      </section>

      <SchedulesPanel options={options.data} canWrite={canWrite} />

      <HistoryPanel reports={history.data ?? []} options={options.data} loading={history.isLoading} failed={history.isError} canWrite={canWrite} onError={fail} />

      <HelpButton page="reports" />
    </div>
  );
}
