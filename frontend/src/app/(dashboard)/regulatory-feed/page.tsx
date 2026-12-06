'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { regulatoryFeedApi } from '@/lib/api';
import {
  Rss, CheckCheck, ExternalLink, AlertTriangle, Info, Zap,
  Loader2, Search, ChevronDown, ChevronUp, Archive, BookOpen,
  Shield, Calendar, Bell, TrendingUp, RefreshCw, SlidersHorizontal, ListPlus, FileText, CheckCircle2,
} from 'lucide-react';
import { cn, formatDate } from '@/lib/utils';
import { useTranslations } from 'next-intl';
import { usePermissions } from '@/hooks/use-permissions';
import { Features, RegulatoryAddonNotice, errorText, input, useSourceName } from '@/components/regulatory/shared';
import { FollowPanel } from '@/components/regulatory/FollowPanel';
import { TaskDialog } from '@/components/regulatory/TaskDialog';
import { HelpButton } from '@/components/help/HelpButton';

// ── Constants ──────────────────────────────────────────────────────────────────

const SOURCE_COLORS: Record<string, string> = {
  EU_OJ:  'bg-blue-100 text-blue-700 border border-blue-200',
  ENISA:  'bg-violet-100 text-violet-700 border border-violet-200',
  EBA:    'bg-green-100 text-green-700 border border-green-200',
  CNCS:   'bg-red-100 text-red-700 border border-red-200',
  CNPD:   'bg-red-100 text-red-700 border border-red-200',
  OTHER:  'bg-gray-100 text-gray-600 border border-gray-200',
};

const PRIORITY_CONFIG: Record<string, { badge: string; border: string; dot: string }> = {
  CRITICAL: { badge: 'bg-red-100 text-red-700 border border-red-200',       border: 'border-l-red-500',    dot: 'bg-red-500' },
  HIGH:     { badge: 'bg-orange-100 text-orange-700 border border-orange-200', border: 'border-l-orange-500', dot: 'bg-orange-500' },
  MEDIUM:   { badge: 'bg-amber-100 text-amber-700 border border-amber-200',   border: 'border-l-amber-400',  dot: 'bg-amber-400' },
  LOW:      { badge: 'bg-gray-100 text-gray-500 border border-gray-200',      border: 'border-l-gray-300',   dot: 'bg-gray-400' },
};

// only the frameworks the monitoring can recognise in a publication: the others would never match anything
const FRAMEWORK_OPTIONS = ['GDPR', 'NIS2', 'DORA', 'EU_AI_ACT'];
const FRAMEWORK_DISPLAY: Record<string, string> = {
  GDPR: 'GDPR', NIS2: 'NIS2', DORA: 'DORA', 'ISO 27001': 'ISO 27001',
  SOC2: 'SOC 2', EU_AI_ACT: 'AI Act', EBA: 'EBA', EIOPA: 'EIOPA', ESMA: 'ESMA',
};

const DATE_RANGE_OPTIONS = ['week', 'month', 'all'] as const;

type DateRange = 'week' | 'month' | 'all';
type StatusFilter = 'ALL' | 'UNREAD' | 'READ' | 'ARCHIVED';

// ── Helpers ───────────────────────────────────────────────────────────────────

function isWithinRange(dateStr: string, range: DateRange): boolean {
  if (range === 'all') return true;
  const now = Date.now();
  const ms = new Date(dateStr).getTime();
  if (range === 'week')  return now - ms <= 7  * 86_400_000;
  if (range === 'month') return now - ms <= 30 * 86_400_000;
  return true;
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function StatCard({ icon: Icon, label, value, color }: {
  icon: React.ElementType; label: string; value: number; color: string;
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 flex items-center gap-3">
      <div className={cn('p-2 rounded-lg', color)}>
        <Icon className="w-4 h-4" />
      </div>
      <div>
        <p className="text-xl font-bold text-gray-900">{value}</p>
        <p className="text-xs text-gray-500">{label}</p>
      </div>
    </div>
  );
}

function EmptyState({ hasFilters, addon }: { hasFilters: boolean; addon: boolean }) {
  const t = useTranslations('regulatoryFeed');
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm py-16 flex flex-col items-center gap-4">
      <div className="relative">
        <div className="w-20 h-20 rounded-full bg-gray-50 border-2 border-dashed border-gray-200 flex items-center justify-center">
          <Rss className="w-8 h-8 text-gray-300" />
        </div>
        <div className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-emerald-100 border-2 border-white flex items-center justify-center">
          <Shield className="w-3.5 h-3.5 text-emerald-600" />
        </div>
      </div>
      <div className="text-center">
        <p className="text-gray-700 font-semibold text-base">{t('emptyTitle')}</p>
        <p className="text-gray-400 text-sm mt-1">
          {hasFilters ? t('emptyFiltered') : addon ? t('emptyNoData') : t('emptyNoAddon')}
        </p>
      </div>
    </div>
  );
}

function FeedCard({
  item,
  isArchived,
  onMarkRead,
  onArchive,
  isMarkingRead,
  canRegister,
  canTask,
  onRegister,
  onTask,
  isRegistering,
}: {
  item: any;
  isArchived: boolean;
  onMarkRead: () => void;
  onArchive: () => void;
  isMarkingRead: boolean;
  canRegister: boolean;
  canTask: boolean;
  onRegister: () => void;
  onTask: () => void;
  isRegistering: boolean;
}) {
  const sourceName = useSourceName();
  const [expanded, setExpanded] = useState(false);
  const t = useTranslations('regulatoryFeed');
  const priorityCode = PRIORITY_CONFIG[item.importance] ? item.importance : 'LOW';
  const priority = PRIORITY_CONFIG[priorityCode];

  return (
    <div
      className={cn(
        'bg-white rounded-2xl border shadow-sm transition-all',
        !item.isRead && !isArchived ? cn('border-l-4', priority.border) : 'border-gray-100',
        isArchived && 'opacity-60',
        'hover:shadow-md',
      )}
    >
      <div className="p-5">
        {/* Top row: badges */}
        <div className="flex items-center gap-2 flex-wrap mb-2.5">
          {/* Priority badge */}
          <span className={cn('text-xs px-2 py-0.5 rounded-full font-semibold flex items-center gap-1', priority.badge)}>
            <span className={cn('w-1.5 h-1.5 rounded-full', priority.dot)} />
            {t(`priority_${priorityCode}`)}
          </span>
          {/* Source badge */}
          <span className={cn('text-xs px-2 py-0.5 rounded-full font-medium', SOURCE_COLORS[item.source] ?? SOURCE_COLORS.OTHER)}>
            {sourceName(item.source, item.sourceLabel ?? item.source)}
          </span>
          {item.isSample && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-medium" title={t('sampleHint')}>
              {t('sampleBadge')}
            </span>
          )}
          {item.topics?.map((topic: string) => (
            <span key={topic} className="text-xs px-2 py-0.5 rounded-full bg-gray-50 text-gray-600 border border-gray-200">
              {t(`topic_${topic}`)}
            </span>
          ))}
          {/* Framework chips */}
          {item.frameworks?.map((f: string) => (
            <span key={f} className="text-xs px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
              {f === 'GDPR' ? t('gdpr') : FRAMEWORK_DISPLAY[f] ?? f}
            </span>
          ))}
          {/* Unread pill */}
          {!item.isRead && !isArchived && (
            <span className="ml-auto text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-semibold border border-blue-200">
              {t('newBadge')}
            </span>
          )}
          {isArchived && (
            <span className="ml-auto text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-500 border border-gray-200">
              {t('archivedBadge')}
            </span>
          )}
        </div>

        {/* Title */}
        <h3 className={cn('text-sm mb-1 leading-snug', !item.isRead && !isArchived ? 'font-bold text-gray-900' : 'font-semibold text-gray-700')}>
          {item.title}
        </h3>

        {/* Summary */}
        {item.summary && (
          <p className={cn('text-sm text-gray-600 leading-relaxed', !expanded && 'line-clamp-2')}>
            {item.summary}
          </p>
        )}

        {/* Expanded: full content + source link */}
        {expanded && item.sourceUrl && (
          <a
            href={item.sourceUrl}
            target="_blank"
            rel="noreferrer"
            onClick={e => e.stopPropagation()}
            className="inline-flex items-center gap-1.5 mt-3 text-xs font-medium text-emerald-600 hover:text-emerald-700 hover:underline"
          >
            <ExternalLink className="w-3 h-3" />
            {t('viewOfficialSource')}
          </a>
        )}

        {/* Meta row */}
        <div className="flex items-center gap-3 mt-3">
          <span className="text-xs text-gray-400 flex items-center gap-1">
            <Calendar className="w-3 h-3" />
            {item.dateUnknown ? t('collectedOn', { date: formatDate(item.publishedAt) }) : formatDate(item.publishedAt)}
          </span>
          <span className="text-xs text-gray-300">·</span>
          <span className="text-xs text-gray-400">{t.has(`jurisdiction_${item.jurisdiction}`) ? t(`jurisdiction_${item.jurisdiction}`) : item.jurisdiction}</span>
          {!expanded && item.sourceUrl && (
            <a
              href={item.sourceUrl}
              target="_blank"
              rel="noreferrer"
              onClick={e => e.stopPropagation()}
              className="flex items-center gap-1 text-xs text-emerald-600 hover:underline ml-auto"
            >
              <ExternalLink className="w-3 h-3" /> {t('viewSource')}
            </a>
          )}
        </div>

        {/* Action bar */}
        <div className="flex items-center gap-2 mt-3 pt-3 border-t border-gray-50 flex-wrap whitespace-nowrap">
          {/* Expand / collapse */}
          <button
            onClick={() => setExpanded(v => !v)}
            className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700 px-2 py-1.5 rounded-lg hover:bg-gray-50 transition-colors"
          >
            {expanded ? <><ChevronUp className="w-3.5 h-3.5" /> {t('collapse')}</> : <><ChevronDown className="w-3.5 h-3.5" /> {t('viewDetails')}</>}
          </button>

          <div className="flex items-center gap-2 ml-auto flex-wrap justify-end">
            {item.changeId ? (
              <Link href="/regulatory-change" className="flex items-center gap-1 text-xs font-medium text-green-700 px-2 py-1.5 hover:underline">
                <CheckCircle2 className="w-3.5 h-3.5" /> {t('changeRegistered')}
              </Link>
            ) : canRegister && (
              <button type="button" onClick={onRegister} disabled={isRegistering} className="flex items-center gap-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 px-3 py-1.5 rounded-lg border border-gray-200 disabled:opacity-50">
                {isRegistering ? <Loader2 className="w-3 h-3 animate-spin" /> : <FileText className="w-3 h-3" />}
                {t('registerChange')}
              </button>
            )}
            {item.taskId ? (
              <Link href="/tasks" className="flex items-center gap-1 text-xs font-medium text-green-700 px-2 py-1.5 hover:underline">
                <CheckCircle2 className="w-3.5 h-3.5" /> {t('taskCreated')}
              </Link>
            ) : canTask && (
              <button type="button" onClick={onTask} className="flex items-center gap-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 px-3 py-1.5 rounded-lg border border-gray-200">
                <ListPlus className="w-3 h-3" /> {t('createTask')}
              </button>
            )}
            {/* Mark as read */}
            {!item.isRead && !isArchived && (
              <button
                onClick={onMarkRead}
                disabled={isMarkingRead}
                className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 rounded-lg transition-colors border border-emerald-200 disabled:opacity-50"
              >
                {isMarkingRead ? <Loader2 className="w-3 h-3 animate-spin" /> : <BookOpen className="w-3 h-3" />}
                {t('markRead')}
              </button>
            )}

            {/* Archive / unarchive */}
            <button
              onClick={onArchive}
              className={cn(
                'flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg transition-colors border',
                isArchived
                  ? 'text-gray-600 bg-gray-50 hover:bg-gray-100 border-gray-200'
                  : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50 border-gray-200',
              )}
            >
              <Archive className="w-3 h-3" />
              {isArchived ? t('restore') : t('archive')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

const PAGE_SIZE = 10;

export default function RegulatoryFeedPage() {
  const qc = useQueryClient();
  const t = useTranslations('regulatoryFeed');
  const sourceName = useSourceName();
  const { can } = usePermissions();

  // Filters
  const [search, setSearch]           = useState('');
  const [framework, setFramework]     = useState<string>('ALL');
  const [priority, setPriority]       = useState<string>('ALL');
  const [status, setStatus]           = useState<StatusFilter>('ALL');
  const [dateRange, setDateRange]     = useState<DateRange>('all');
  const [page, setPage]               = useState(1);
  const [topic, setTopic]             = useState('ALL');
  const [source, setSource]           = useState('ALL');
  const [following, setFollowing]     = useState(false);
  const [taskFor, setTaskFor]         = useState<any>(null);
  const [notice, setNotice]           = useState<{ text: string; error: boolean } | null>(null);

  // Data
  const { data: items = [], isLoading, isError } = useQuery({
    queryKey: ['regulatory-feed'],
    queryFn: () => regulatoryFeedApi.list({}).then(r => r.data),
  });

  const { data: features } = useQuery({
    queryKey: ['regulatory-features'],
    queryFn: () => regulatoryFeedApi.features().then(r => r.data as Features),
  });
  const addon = !!features?.addon;
  const canFollow = addon && can('regulatoryChange', 2);
  const canTask = addon && can('tasks', 2);

  const reload = () => {
    qc.invalidateQueries({ queryKey: ['regulatory-feed'] });
    qc.invalidateQueries({ queryKey: ['regulatory-feed-count'] });
    qc.invalidateQueries({ queryKey: ['regulatory-features'] });
  };

  const markReadMutation = useMutation({
    mutationFn: (id: string) => regulatoryFeedApi.markRead(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['regulatory-feed'] });
      qc.invalidateQueries({ queryKey: ['regulatory-feed-count'] });
    },
  });

  const markAllMutation = useMutation({
    mutationFn: () => regulatoryFeedApi.markAllRead(),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['regulatory-feed'] });
      qc.invalidateQueries({ queryKey: ['regulatory-feed-count'] });
    },
  });

  const failed = (e: any) => setNotice({ text: errorText(e, t('actionError')), error: true });

  // what is set aside belongs to the organisation: it is kept by the server, not by this browser
  const archiveMutation = useMutation({
    mutationFn: ({ id, archived }: { id: string; archived: boolean }) => regulatoryFeedApi.archive(id, archived),
    onSuccess: reload,
    onError: failed,
  });

  const registerMutation = useMutation({
    mutationFn: (id: string) => regulatoryFeedApi.registerChange(id),
    onSuccess: (r) => { setNotice({ text: t('changeRegisteredAs', { ref: r.data.referenceId }), error: false }); reload(); },
    onError: failed,
  });

  const refreshMutation = useMutation({
    mutationFn: () => regulatoryFeedApi.refresh(),
    onSuccess: (r) => {
      const started = r.data.started;
      setNotice({ text: started ? t('refreshStarted') : t('refreshRecent', { minutes: features?.minMinutesBetweenRuns ?? 30 }), error: false });
      // the sources are read in the background
      if (started) [15_000, 45_000].forEach((wait) => setTimeout(reload, wait));
      else reload();
    },
    onError: failed,
  });

  // Stats (computed from full list)
  const allItems = items as any[];
  const archived = useMemo(() => new Set<string>(allItems.filter(i => i.archivedAt).map(i => i.id)), [allItems]);
  const toggleArchive = (id: string) => archiveMutation.mutate({ id, archived: !archived.has(id) });
  const statsTotal    = allItems.length;
  const statsCritical = allItems.filter(i => i.importance === 'CRITICAL').length;
  const statsWeek     = allItems.filter(i => isWithinRange(i.publishedAt, 'week')).length;
  const statsUnread   = allItems.filter(i => !i.isRead && !archived.has(i.id)).length;

  // Client-side filtering
  const filtered = useMemo(() => {
    let list = allItems;

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(i =>
        i.title?.toLowerCase().includes(q) || i.summary?.toLowerCase().includes(q),
      );
    }

    if (framework !== 'ALL') {
      list = list.filter(i => i.frameworks?.includes(framework));
    }

    if (priority !== 'ALL') {
      list = list.filter(i => i.importance === priority);
    }

    if (status === 'UNREAD')    list = list.filter(i => !i.isRead && !archived.has(i.id));
    if (status === 'READ')      list = list.filter(i => i.isRead  && !archived.has(i.id));
    if (status === 'ARCHIVED')  list = list.filter(i => archived.has(i.id));
    if (status === 'ALL')       list = list.filter(i => !archived.has(i.id));

    if (topic !== 'ALL') list = list.filter(i => i.topics?.includes(topic));
    if (source !== 'ALL') list = list.filter(i => i.source === source);

    if (dateRange !== 'all') {
      list = list.filter(i => isWithinRange(i.publishedAt, dateRange));
    }

    return list;
  }, [allItems, search, framework, priority, status, dateRange, archived, topic, source]);

  const paginated  = filtered.slice(0, page * PAGE_SIZE);
  const hasMore    = filtered.length > paginated.length;
  const hasFilters = search.trim() !== '' || framework !== 'ALL' || priority !== 'ALL' || status !== 'ALL' || dateRange !== 'all' || topic !== 'ALL' || source !== 'ALL';
  const presentTopics = [...new Set<string>(allItems.flatMap(i => i.topics ?? []))];
  const presentSources = [...new Map<string, string>(allItems.map(i => [i.source, i.sourceLabel ?? i.source]))];

  // Reset page whenever filters change
  const resetPage = () => setPage(1);

  return (
    <div className="space-y-5 pb-10">

      {/* ── Header ──────────────────────────────────────────────── */}
      <div className="bg-gradient-to-br from-emerald-600 to-teal-700 rounded-2xl p-6 text-white">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Rss className="w-5 h-5 text-emerald-300" />
              <span className="text-emerald-200 text-xs font-medium uppercase tracking-widest">
                {t('badge')}
              </span>
            </div>
            <h1 className="text-2xl font-bold">{t('title')}</h1>
            <p className="text-emerald-200 text-sm mt-1">
              {t('subtitle')}
            </p>
          </div>

          <div className="flex gap-2 flex-wrap">
            {statsUnread > 0 && (
              <button
                onClick={() => markAllMutation.mutate()}
                disabled={markAllMutation.isPending}
                className="flex items-center gap-2 bg-white/20 hover:bg-white/30 px-4 py-2 rounded-xl text-sm font-medium transition-colors disabled:opacity-60"
              >
                {markAllMutation.isPending
                  ? <Loader2 className="w-4 h-4 animate-spin" />
                  : <CheckCheck className="w-4 h-4" />}
                {t('markAllRead')}
              </button>
            )}
            {canFollow && (
              <>
                <button
                  type="button"
                  onClick={() => setFollowing(v => !v)}
                  aria-expanded={following}
                  className="flex items-center gap-2 bg-white/20 hover:bg-white/30 px-4 py-2 rounded-xl text-sm font-medium transition-colors"
                >
                  <SlidersHorizontal className="w-4 h-4" /> {t('followTitle')}
                </button>
                <button
                  type="button"
                  onClick={() => refreshMutation.mutate()}
                  disabled={refreshMutation.isPending}
                  className="flex items-center gap-2 bg-white text-emerald-700 px-4 py-2 rounded-xl text-sm font-bold transition-colors disabled:opacity-60"
                >
                  <RefreshCw className={cn('w-4 h-4', refreshMutation.isPending && 'animate-spin')} /> {t('refreshNow')}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Unread pulse badge */}
        {statsUnread > 0 && (
          <div className="mt-4 inline-flex items-center gap-2 bg-white/20 px-3 py-1.5 rounded-full">
            <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
            <span className="text-sm font-medium">{t('unreadBanner', { count: statsUnread })}</span>
          </div>
        )}
      </div>

      {features && !features.addon && <RegulatoryAddonNotice />}

      {canFollow && !features!.watch.configured && !following && (
        <p className="rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900">{t('notConfigured')}</p>
      )}

      {canFollow && following && (
        <FollowPanel
          features={features!}
          onClose={() => setFollowing(false)}
          onSaved={() => { setFollowing(false); setNotice({ text: t('followSaved'), error: false }); reload(); }}
        />
      )}

      {notice && (
        <p role={notice.error ? 'alert' : 'status'} className={cn('rounded-lg border px-4 py-3 text-sm', notice.error ? 'border-red-200 bg-red-50 text-red-700' : 'border-green-200 bg-green-50 text-green-800')}>
          {notice.text}
        </p>
      )}

      {/* ── Stats row ───────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard icon={Rss}          label={t('statTotal')} value={statsTotal}    color="bg-emerald-50 text-emerald-600" />
        <StatCard icon={AlertTriangle} label={t('statCritical')} value={statsCritical} color="bg-red-50 text-red-600" />
        <StatCard icon={TrendingUp}   label={t('statWeek')} value={statsWeek}     color="bg-blue-50 text-blue-600" />
        <StatCard icon={Bell}         label={t('statUnread')} value={statsUnread}   color="bg-amber-50 text-amber-600" />
      </div>

      {/* ── Filter bar ──────────────────────────────────────────── */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-3">

        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={e => { setSearch(e.target.value); resetPage(); }}
            placeholder={t('searchPlaceholder')}
            className="w-full pl-9 pr-4 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 transition-colors"
          />
        </div>

        {(presentTopics.length > 0 || presentSources.length > 1) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select aria-label={t('topicsLabel')} className={input} value={topic} onChange={e => { setTopic(e.target.value); resetPage(); }}>
              <option value="ALL">{t('allTopics')}</option>
              {presentTopics.map(k => <option key={k} value={k}>{t(`topic_${k}`)}</option>)}
            </select>
            <select aria-label={t('sourcesLabel')} className={input} value={source} onChange={e => { setSource(e.target.value); resetPage(); }}>
              <option value="ALL">{t('allSources')}</option>
              {presentSources.map(([key, name]) => <option key={key} value={key}>{sourceName(key, name)}</option>)}
            </select>
          </div>
        )}

        {/* Filter chips row */}
        <div className="flex flex-wrap gap-3">

          {/* Framework */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs text-gray-500 font-medium">{t('frameworkLabel')}</span>
            {(['ALL', ...FRAMEWORK_OPTIONS] as const).map(f => (
              <button
                key={f}
                onClick={() => { setFramework(f === 'ALL' ? 'ALL' : f); resetPage(); }}
                className={cn(
                  'px-3 py-1.5 text-xs rounded-lg font-medium transition-colors border',
                  framework === f
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300',
                )}
              >
                {f === 'ALL' ? t('allFrameworks') : f === 'GDPR' ? t('gdpr') : (FRAMEWORK_DISPLAY[f] ?? f)}
              </button>
            ))}
          </div>

          <div className="w-px bg-gray-100 self-stretch hidden sm:block" />

          {/* Priority */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs text-gray-500 font-medium">{t('priorityLabel')}</span>
            {(['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const).map(p => (
              <button
                key={p}
                onClick={() => { setPriority(p); resetPage(); }}
                className={cn(
                  'px-3 py-1.5 text-xs rounded-lg font-medium transition-colors border',
                  priority === p
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300',
                )}
              >
                {p === 'ALL' ? t('allPriorities') : t(`priority_${p}`)}
              </button>
            ))}
          </div>

          <div className="w-px bg-gray-100 self-stretch hidden sm:block" />

          {/* Status */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs text-gray-500 font-medium">{t('statusLabel')}</span>
            {(['ALL', 'UNREAD', 'READ', 'ARCHIVED'] as const).map(val => (
              <button
                key={val}
                onClick={() => { setStatus(val); resetPage(); }}
                className={cn(
                  'px-3 py-1.5 text-xs rounded-lg font-medium transition-colors border',
                  status === val
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300',
                )}
              >
                {t(`status_${val}`)}
              </button>
            ))}
          </div>

          <div className="w-px bg-gray-100 self-stretch hidden sm:block" />

          {/* Date range */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs text-gray-500 font-medium">{t('periodLabel')}</span>
            {DATE_RANGE_OPTIONS.map(value => (
              <button
                key={value}
                onClick={() => { setDateRange(value); resetPage(); }}
                className={cn(
                  'px-3 py-1.5 text-xs rounded-lg font-medium transition-colors border',
                  dateRange === value
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300',
                )}
              >
                {t(`range_${value}`)}
              </button>
            ))}
          </div>
        </div>

        {/* Active filter summary */}
        {hasFilters && (
          <div className="flex items-center justify-between pt-1 border-t border-gray-50">
            <span className="text-xs text-gray-500">
              {t('results', { count: filtered.length })}
            </span>
            <button
              onClick={() => { setSearch(''); setFramework('ALL'); setPriority('ALL'); setStatus('ALL'); setDateRange('all'); setTopic('ALL'); setSource('ALL'); resetPage(); }}
              className="text-xs text-emerald-600 hover:underline font-medium"
            >
              {t('clearFilters')}
            </button>
          </div>
        )}
      </div>

      {/* ── Feed ────────────────────────────────────────────────── */}
      {isLoading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
        </div>
      ) : isError ? (
        <p role="alert" className="text-sm text-red-600">{t('actionError')}</p>
      ) : paginated.length === 0 ? (
        <EmptyState hasFilters={hasFilters} addon={addon} />
      ) : (
        <>
          <div className="space-y-3">
            {paginated.map((item: any) => (
              <FeedCard
                key={item.id}
                item={item}
                isArchived={archived.has(item.id)}
                onMarkRead={() => markReadMutation.mutate(item.id)}
                onArchive={() => toggleArchive(item.id)}
                isMarkingRead={markReadMutation.isPending && (markReadMutation.variables as string) === item.id}
                canRegister={canFollow && !item.isSample}
                canTask={canTask && !item.isSample}
                onRegister={() => { setNotice(null); registerMutation.mutate(item.id); }}
                onTask={() => { setNotice(null); setTaskFor(item); }}
                isRegistering={registerMutation.isPending && (registerMutation.variables as string) === item.id}
              />
            ))}
          </div>

          {/* Load more */}
          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                onClick={() => setPage(p => p + 1)}
                className="flex items-center gap-2 px-6 py-2.5 bg-white border border-gray-200 hover:border-gray-300 text-sm font-medium text-gray-700 rounded-xl shadow-sm hover:shadow transition-all"
              >
                <ChevronDown className="w-4 h-4" />
                {t('loadMore', { count: filtered.length - paginated.length })}
              </button>
            </div>
          )}
        </>
      )}

      {taskFor && (
        <TaskDialog
          item={taskFor}
          onClose={() => setTaskFor(null)}
          onCreated={() => { setTaskFor(null); setNotice({ text: t('taskCreatedNotice'), error: false }); reload(); }}
        />
      )}
      <HelpButton page="regulatory-feed" />
    </div>
  );
}
