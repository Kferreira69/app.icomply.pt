'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import {
  AlertCircle, BookCheck, Building2, CheckCircle, ClipboardList, Download, FileSearch, FileWarning, Gauge,
  LayoutDashboard, ListChecks, Loader2, Lock, ShieldAlert, Siren, UserCheck, X,
} from 'lucide-react';
import { locales, localeNames } from '@/i18n/config';
import { reportsApi } from '@/lib/api';
import { errorMessage } from '@/lib/download';
import { cn } from '@/lib/utils';
import { usePermissions } from '@/hooks/use-permissions';
import { HelpButton } from '@/components/help/HelpButton';
import { OverviewPanel } from '@/components/reports/OverviewPanel';
import { SchedulesPanel } from '@/components/reports/SchedulesPanel';
import { HistoryPanel } from '@/components/reports/HistoryPanel';
import { ReportBuilder } from '@/components/reports/ReportBuilder';
import { Evolution } from '@/components/reports/Evolution';
import { AdvancedAddonNotice, type Definition, type Features } from '@/components/reports/advanced';
import {
  activeFilters, ADDON_KINDS, downloadReportFile, FORMATS, FORMAT_LABEL, NO_FILTERS, periodIsValid, REPORT_KINDS,
  type ReportFilters, type ReportFormat, type ReportItem, type ReportKind, type ReportOptions, type ReportOverview,
} from '@/components/reports/shared';

const ICONS: Record<ReportKind, typeof Gauge> = {
  COMPLIANCE_SUMMARY: Gauge,
  RISK_REGISTER: ShieldAlert,
  TASK_STATUS: ClipboardList,
  EVIDENCE_GAP: FileWarning,
  FRAMEWORK_STATUS: ListChecks,
  VENDOR_RISK: Building2,
  POLICY_STATUS: BookCheck,
  GDPR_STATUS: UserCheck,
  INCIDENT_REPORT: Siren,
  EXECUTIVE_DASHBOARD: LayoutDashboard,
  AUDIT_REPORT: FileSearch,
};

const TABS = ['general', 'custom', 'evolution'] as const;

const INPUT = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none';

export default function ReportsPage() {
  const t = useTranslations('reports');
  const ta = useTranslations('reportsAdvanced');
  const locale = useLocale();
  const qc = useQueryClient();
  const { can } = usePermissions();
  const canWrite = can('reports', 2);

  const [tab, setTab] = useState<(typeof TABS)[number]>('general');
  // The language the files are written in: the one of the screen until another is chosen.
  const [chosenLanguage, setLanguage] = useState('');
  const language = chosenLanguage || locale;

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

  const features = useQuery<Features>({
    queryKey: ['reports', 'features'],
    queryFn: () => reportsApi.features().then((r) => r.data),
  });

  const definitions = useQuery<Definition[]>({
    queryKey: ['report-definitions'],
    queryFn: () => reportsApi.definitions().then((r) => r.data),
  });
  const addon = !!options.data?.addon;

  const history = useQuery<ReportItem[]>({
    queryKey: ['reports', 'list'],
    queryFn: () => reportsApi.list().then((r) => r.data),
    refetchInterval: (query) => (query.state.data?.some((r) => r.status === 'PENDING') ? 2000 : false),
  });

  const fail = useCallback((text: string) => setNotice({ ok: false, text }), []);

  const follow = useCallback((report: { id: string }) => {
    awaiting.current.add(report.id);
    setWaiting([...awaiting.current]);
    qc.invalidateQueries({ queryKey: ['reports', 'list'] });
  }, [qc]);

  const generate = useMutation({
    mutationFn: (request: { type: ReportKind; format: ReportFormat }) =>
      reportsApi.generate({ ...request, parameters: { ...activeFilters(filters), language } }).then((r) => r.data as ReportItem),
    onMutate: () => setNotice(null),
    onSuccess: follow,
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

  const areaNames = (areas: string[]) => areas.map((area) => t(`area.${area}`)).join(', ');

  const card = (kind: ReportKind, title: string, description: string, locked = false) => {
    const Icon = ICONS[kind];
    // a kind this person cannot ask for is shown with the reason, instead of disappearing
    const refused = locked ? undefined : options.data?.unavailable?.[kind];
    const left = locked ? undefined : options.data?.partial?.[kind];
    return (
      <article key={kind} data-testid={`report-card-${kind}`} className="flex flex-col gap-2 p-4 border border-gray-200 rounded-xl">
        <div className="flex items-center gap-2">
          {pendingType === kind ? <Loader2 className="w-5 h-5 text-primary animate-spin" /> : <Icon className="w-5 h-5 text-primary" />}
          <h4 className="text-sm font-semibold text-gray-900">{title}</h4>
        </div>
        <p className="text-xs text-gray-500 flex-1">{description}</p>
        {left && <p className="text-xs text-gray-500">{t('access.partial', { areas: areaNames(left) })}</p>}
        {locked ? (
          <p className="flex items-center gap-1.5 text-xs font-medium text-amber-800"><Lock className="w-3.5 h-3.5" /> {ta('addonOnly')}</p>
        ) : refused ? (
          <p className="flex items-start gap-1.5 text-xs font-medium text-amber-800">
            <Lock className="w-3.5 h-3.5 shrink-0" /> {t(`access.${refused.reason}`, { areas: areaNames(refused.areas) })}
          </p>
        ) : canWrite && (
          <div className="flex gap-2">
            {FORMATS.map((format) => (
              <button key={format} onClick={() => generate.mutate({ type: kind, format })} disabled={busy || !validPeriod}
                aria-label={`${title} ${FORMAT_LABEL[format]}`}
                className="flex-1 py-1.5 rounded-lg border border-gray-200 text-xs font-medium text-gray-700 hover:border-primary hover:bg-primary/5 disabled:opacity-50">
                {FORMAT_LABEL[format]}
              </button>
            ))}
          </div>
        )}
      </article>
    );
  };

  const kinds = options.data ? REPORT_KINDS : [];
  const noSummary = !!options.data?.unavailable?.COMPLIANCE_SUMMARY;
  const historyPanel = (
    <HistoryPanel reports={history.data ?? []} options={options.data} loading={history.isLoading} failed={history.isError} canWrite={canWrite} onError={fail} />
  );
  const loading = <p className="py-8 text-center text-gray-400"><Loader2 className="w-5 h-5 animate-spin inline" /></p>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-gray-200">
        <div role="tablist" className="flex flex-wrap gap-1">
          {TABS.map((key) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => { setTab(key); setNotice(null); }}
              className={cn('px-4 py-2 text-sm font-medium border-b-2 -mb-px', tab === key ? 'border-primary text-primary' : 'border-transparent text-gray-500 hover:text-gray-700')}>
              {ta(`tab_${key}`)}
            </button>
          ))}
        </div>
        {tab !== 'evolution' && canWrite && (
          <label className="flex items-center gap-2 pb-2 text-xs text-gray-500">
            {t('documentLanguage')}
            <select className="border border-gray-200 rounded-lg px-2 py-1.5 text-sm bg-white text-gray-700" value={language}
              onChange={(e) => setLanguage(e.target.value)}>
              {locales.map((l) => <option key={l} value={l}>{localeNames[l]}</option>)}
            </select>
          </label>
        )}
      </div>

      {notice && (
        <div role={notice.ok ? 'status' : 'alert'} className={cn('flex items-start gap-2 rounded-lg border p-3 text-sm',
          notice.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-800')}>
          {notice.ok ? <CheckCircle className="w-4 h-4 mt-0.5 shrink-0" /> : <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />}
          <p className="flex-1">{notice.text}</p>
          <button onClick={() => setNotice(null)} aria-label={t('close')}><X className="w-4 h-4" /></button>
        </div>
      )}

      {tab === 'general' && (
        <>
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
                {canWrite && !noSummary && (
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
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {kinds.map((kind) => card(kind, t(`type.${kind}`), t(`typeDescription.${kind}`)))}
              {options.data && ADDON_KINDS.map((kind) => card(
                kind,
                kind === 'AUDIT_REPORT' ? t('consolidatedAudits') : t(`type.${kind}`),
                t(`typeDescription.${kind}`),
                !addon,
              ))}
            </div>
            {waiting.length > 0 && <p role="status" className="mt-3 text-sm text-gray-600">{t('preparing')}</p>}
            <p className="mt-3 text-xs text-gray-400">{t('auditReportHint')}</p>
            {options.data && !addon && <div className="mt-4"><AdvancedAddonNotice /></div>}
          </section>

          <SchedulesPanel options={options.data} definitions={definitions.data ?? []} language={language} canWrite={canWrite} />

          {historyPanel}
        </>
      )}

      {tab === 'custom' && (features.data ? (
        <>
          <ReportBuilder features={features.data} language={language} canWrite={canWrite} onGenerated={follow} />
          {waiting.length > 0 && <p role="status" className="text-sm text-gray-600">{t('preparing')}</p>}
          {historyPanel}
        </>
      ) : loading)}

      {tab === 'evolution' && (features.data ? <Evolution features={features.data} /> : loading)}

      <HelpButton page="reports" />
    </div>
  );
}
