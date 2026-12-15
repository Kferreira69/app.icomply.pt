'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { intlLocale } from '@/i18n/format';
import {
  orgApi, tasksApi, risksApi, reportsApi,
  auditLogsApi, auditsApi, capaApi,
} from '@/lib/api';
import {
  AlertTriangle, AlertCircle, Activity, ChevronRight, CheckCircle2, XCircle,
  TrendingUp, TrendingDown, BarChart3, Calendar, Shield, Target,
  ShieldCheck, FileText, Clock, CheckSquare, Zap, Lock,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import { useAuthStore } from '@/store/auth-store';
import { usePermissions } from '@/hooks/use-permissions';
import { format, formatDistanceToNow, differenceInDays, isValid, addDays } from 'date-fns';
import { pt, enGB, es, fr } from 'date-fns/locale';
import type { Locale } from 'date-fns';
import { TaskDetailPanel } from '@/components/tasks/task-detail-panel';
import { HelpButton } from '@/components/help/HelpButton';
import { useEntitlements } from '@/hooks/use-entitlements';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  BarChart, Bar, Cell,
} from 'recharts';

const DATE_LOCALES: Record<string, Locale> = { pt, en: enGB, es, fr };

// /capa and /audits answer with a plain array, /risks with { data }
const rows = (body: any): any[] => (Array.isArray(body) ? body : body?.data ?? []);
const isOpenCapa = (c: any) => c.status !== 'CLOSED' && c.status !== 'CANCELLED';
const isOpenAudit = (a: any) => a.status !== 'COMPLETED' && a.status !== 'CANCELLED';
// where each register of the incidents card lists its incidents
const INCIDENT_PAGES: Record<string, string> = { gdpr: '/gdpr?tab=breaches', nis2: '/nis2/incidents', dora: '/dora', itsm: '/itsm' };
// GET /audit-logs is limited by role, not by module (@Roles(COMPLIANCE_MANAGER) and above, see
// backend/src/audit-logs): the same roles here, so that nobody else asks for it
const AUDIT_TRAIL_ROLES = ['SUPER_ADMIN', 'ADMIN', 'CISO', 'COMPLIANCE_MANAGER', 'LEGAL'];

// 'denied': the profile has no access, so nothing is asked for. 'unknown': no answer (yet).
// Neither is the same as an empty register, and neither is shown as zero.
type Access = 'denied' | 'unknown' | 'ready';

/** Body of a card that has nothing it may, or can, show. */
function Unavailable({ denied }: { denied: boolean }) {
  const t = useTranslations('dashboard');
  return (
    <div className="flex-1 flex flex-col items-center justify-center py-6 text-center">
      {denied && <Lock className="w-8 h-8 text-gray-300 mb-2" />}
      <p className="text-sm text-gray-400">{denied ? t('exec.noAccessCard') : t('exec.noData')}</p>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// SECTION 1 — KPI Strip
// ─────────────────────────────────────────────────────────────────

interface KpiCardProps {
  title: string;
  value: string | number;
  sub?: string;
  icon: React.ElementType;
  iconBg: string;
  iconColor: string;
  trend?: number;
  href?: string;
}

function KpiCard({ title, value, sub, icon: Icon, iconBg, iconColor, trend, href }: KpiCardProps) {
  const t = useTranslations('dashboard');
  const inner = (
    <div className={cn(
      'bg-white rounded-xl border border-gray-100 shadow-sm p-5 flex flex-col gap-3 transition-all',
      href && 'hover:shadow-md hover:-translate-y-0.5 cursor-pointer',
    )}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {/* two lines: the longer titles of some languages do not fit in one */}
          <p className="text-xs font-medium text-gray-500 line-clamp-2 min-h-8" title={title}>{title}</p>
          <p className="text-3xl font-bold text-gray-900 mt-1 leading-none">{value}</p>
          {sub && <p className="text-xs text-gray-400 mt-1.5 leading-tight">{sub}</p>}
        </div>
        <div className={cn('p-2.5 rounded-xl shrink-0', iconBg)}>
          <Icon className={cn('w-5 h-5', iconColor)} />
        </div>
      </div>
      {trend !== undefined && (
        <div className={cn(
          'flex items-center gap-1 text-xs font-medium',
          trend > 0 ? 'text-red-500' : trend < 0 ? 'text-green-600' : 'text-gray-400',
        )}>
          {trend > 0 ? <TrendingUp className="w-3 h-3" /> : trend < 0 ? <TrendingDown className="w-3 h-3" /> : null}
          {trend !== 0 ? t('exec.trend', { value: `${trend > 0 ? '+' : ''}${trend}` }) : t('noVariation')}
        </div>
      )}
    </div>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}

function KpiStrip({ dashData, summary, riskList, capaList, auditList, access, denied }: {
  dashData: any;
  summary: any;
  riskList: any[];
  capaList: any[];
  auditList: any[];
  access: { risks: Access; capa: Access; audits: Access };
  denied: (module: string) => boolean;
}) {
  const t = useTranslations('dashboard');
  // unknown (still loading, or no access to reports) is shown as such, never as 0 %
  const complianceScore: number | undefined = summary?.complianceScore;
  const openRisks = dashData?.risks?.open ?? riskList.filter((r: any) => r.status !== 'CLOSED').length;
  // of the open ones, as the number above it: a closed risk is not a critical one to act on
  const criticalRisks = riskList.filter((r: any) => r.riskLevel === 'CRITICAL' && r.status !== 'CLOSED').length;
  const activeAudits = auditList.filter((a: any) => a.status === 'IN_PROGRESS').length;
  const pendingCapas = dashData?.capa?.open ?? capaList.filter(isOpenCapa).length;

  const now = new Date();
  const in30 = addDays(now, 30);
  const upcoming = [
    ...riskList.filter((r: any) => r.reviewDate && isValid(new Date(r.reviewDate)) && new Date(r.reviewDate) <= in30 && new Date(r.reviewDate) >= now),
    ...capaList.filter((c: any) => isOpenCapa(c) && c.dueDate && isValid(new Date(c.dueDate)) && new Date(c.dueDate) <= in30 && new Date(c.dueDate) >= now),
    ...auditList.filter((a: any) => isOpenAudit(a) && a.startDate && isValid(new Date(a.startDate)) && new Date(a.startDate) <= in30 && new Date(a.startDate) >= now),
  ];
  const upcomingDeadlines = upcoming.length;
  const criticalIncidents: number | undefined = dashData?.incidents?.critical;
  // open the first register, among those the profile may see, that has one of the counted incidents
  const registers = Object.keys(INCIDENT_PAGES).filter(k => !denied(k));
  const incidentRegister = registers.find(k => dashData?.incidents?.bySource?.[k] > 0)
    ?? (criticalIncidents ? undefined : registers[0]);

  // The totals of /organizations/my/dashboard stay; what comes from a list the profile cannot read does not
  const openRisksValue: number | undefined = access.risks === 'ready' ? openRisks : dashData?.risks?.open;
  const capaValue: number | undefined = access.capa === 'ready' ? pendingCapas : dashData?.capa?.open;
  const deadlineSources = Object.values(access).filter(a => a !== 'denied');
  const deadlinesKnown = deadlineSources.length > 0 && deadlineSources.every(a => a === 'ready');

  const scoreColor =
    complianceScore === undefined ? { bg: 'bg-gray-100', icon: 'text-gray-500' } :
    complianceScore >= 80 ? { bg: 'bg-green-100', icon: 'text-green-600' } :
    complianceScore >= 60 ? { bg: 'bg-yellow-100', icon: 'text-yellow-600' } :
    { bg: 'bg-red-100', icon: 'text-red-600' };

  const kpis: KpiCardProps[] = [
    {
      title: t('exec.complianceScore'),
      value: complianceScore === undefined ? '—' : `${complianceScore}%`,
      sub: denied('reports') ? t('exec.noAccess') : complianceScore === undefined ? t('exec.noData') : complianceScore >= 80 ? t('exec.compliant') : complianceScore >= 60 ? t('exec.needsAttention') : t('exec.criticalLevel'),
      icon: ShieldCheck,
      iconBg: scoreColor.bg,
      iconColor: scoreColor.icon,
      href: denied('reports') ? undefined : '/reports',
    },
    {
      title: t('kpi.openRisks'),
      value: openRisksValue ?? '—',
      sub: access.risks === 'denied' ? t(openRisksValue === undefined ? 'exec.noAccess' : 'exec.noDetailAccess')
        : access.risks === 'unknown' ? t('exec.noData')
        : criticalRisks > 0 ? t('exec.criticalCount', { count: criticalRisks }) : t('exec.noneCritical'),
      icon: AlertTriangle,
      iconBg: criticalRisks > 0 ? 'bg-red-100' : 'bg-orange-100',
      iconColor: criticalRisks > 0 ? 'text-red-600' : 'text-orange-600',
      href: access.risks === 'denied' ? undefined : '/risks',
    },
    {
      title: t('exec.activeAudits'),
      value: access.audits === 'ready' ? activeAudits : '—',
      sub: access.audits === 'denied' ? t('exec.noAccess')
        : access.audits === 'unknown' ? t('exec.noData')
        : t('exec.totalCount', { count: auditList.length }),
      icon: Target,
      iconBg: 'bg-purple-100',
      iconColor: 'text-purple-600',
      href: access.audits === 'denied' ? undefined : '/audits',
    },
    {
      title: t('exec.pendingCapas'),
      value: capaValue ?? '—',
      sub: capaValue === undefined ? t(access.capa === 'denied' ? 'exec.noAccess' : 'exec.noData')
        : capaValue > 0 ? t('exec.followUp') : t('exec.allResolved'),
      icon: AlertCircle,
      iconBg: pendingCapas > 0 ? 'bg-amber-100' : 'bg-green-100',
      iconColor: pendingCapas > 0 ? 'text-amber-600' : 'text-green-600',
      href: access.capa === 'denied' ? undefined : '/capa',
    },
    {
      title: t('exec.upcoming30'),
      value: deadlinesKnown ? upcomingDeadlines : '—',
      sub: deadlineSources.length === 0 ? t('exec.noAccess')
        : !deadlinesKnown ? t('exec.noData')
        : deadlineSources.length < Object.keys(access).length ? t('exec.onlyYourAreas') : t('exec.next30Items'),
      icon: Clock,
      iconBg: upcomingDeadlines > 5 ? 'bg-orange-100' : 'bg-blue-100',
      iconColor: upcomingDeadlines > 5 ? 'text-orange-600' : 'text-blue-600',
    },
    {
      title: t('exec.criticalIncidents'),
      value: criticalIncidents ?? '—',
      sub: criticalIncidents === undefined ? t('exec.noData') : criticalIncidents > 0 ? t('exec.immediateAction') : t('exec.noneActive'),
      icon: Zap,
      iconBg: criticalIncidents ? 'bg-red-100' : 'bg-gray-100',
      iconColor: criticalIncidents ? 'text-red-600' : 'text-gray-500',
      href: incidentRegister ? INCIDENT_PAGES[incidentRegister] : undefined,
    },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-4">
      {kpis.map((kpi) => <KpiCard key={kpi.title} {...kpi} />)}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// SECTION 2 — Framework Coverage Grid
// ─────────────────────────────────────────────────────────────────

interface FrameworkItem {
  name: string;
  key: string;
  score: number;
  iconColor: string;
  iconBg: string;
}

const FRAMEWORKS: FrameworkItem[] = [
  { name: 'GDPR',         key: 'GDPR',        score: 0, iconColor: 'text-blue-600',   iconBg: 'bg-blue-50'   },
  { name: 'NIS2',         key: 'NIS2',        score: 0, iconColor: 'text-indigo-600', iconBg: 'bg-indigo-50' },
  { name: 'DORA',         key: 'DORA',        score: 0, iconColor: 'text-violet-600', iconBg: 'bg-violet-50' },
  { name: 'ISO 27001',    key: 'ISO27001',    score: 0, iconColor: 'text-green-600',  iconBg: 'bg-green-50'  },
  { name: 'SOC 2',        key: 'SOC2',        score: 0, iconColor: 'text-cyan-600',   iconBg: 'bg-cyan-50'   },
  { name: 'AML',          key: 'AML',         score: 0, iconColor: 'text-rose-600',   iconBg: 'bg-rose-50'   },
  { name: 'CIS Controls', key: 'CIS',         score: 0, iconColor: 'text-orange-600', iconBg: 'bg-orange-50' },
  { name: 'ISO 27701',    key: 'ISO27701',    score: 0, iconColor: 'text-teal-600',   iconBg: 'bg-teal-50'   },
];

function FrameworkChip({ score, measured }: { score: number; measured: boolean }) {
  const t = useTranslations('dashboard');
  if (!measured) return <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">{t('exec.noData')}</span>;
  if (score >= 80) return <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-green-100 text-green-700">{t('exec.chipCompliant')}</span>;
  if (score >= 50) return <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-700">{t('exec.chipAtRisk')}</span>;
  return <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-red-100 text-red-700">{t('exec.level.CRITICAL')}</span>;
}

function FrameworkGrid({ domainScores }: { domainScores: any[] }) {
  const t = useTranslations('dashboard');
  const enriched = FRAMEWORKS.map(fw => {
    const match = domainScores.find(d => d.domain?.replace(/\s/g, '').toUpperCase().startsWith(fw.key));
    // A zero is a result only when the API says it was measured; otherwise there is nothing recorded.
    const measured = !!match && (match.score > 0 || !!match.measured);
    return { ...fw, score: match?.score ?? 0, measured };
  });

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
          <Shield className="w-4 h-4 text-blue-600" /> {t('exec.frameworkCoverage')}
        </h2>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-3">
        {enriched.map(fw => (
          <div key={fw.key} className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <div className={cn('p-1.5 rounded-lg', fw.iconBg)}>
                <Shield className={cn('w-3.5 h-3.5', fw.iconColor)} />
              </div>
              <span className="text-xs font-semibold text-gray-800 leading-tight">{fw.name}</span>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className={cn('text-lg font-bold', !fw.measured ? 'text-gray-300' : fw.score >= 80 ? 'text-green-600' : fw.score >= 50 ? 'text-yellow-600' : 'text-red-600')}>
                  {fw.measured ? `${fw.score}%` : '—'}
                </span>
              </div>
              <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-700"
                  style={{
                    width: `${fw.score}%`,
                    backgroundColor: !fw.measured ? '#e5e7eb' : fw.score >= 80 ? '#16a34a' : fw.score >= 50 ? '#ca8a04' : '#dc2626',
                  }}
                />
              </div>
            </div>
            <FrameworkChip score={fw.score} measured={fw.measured} />
          </div>
        ))}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// SECTION 3 — Charts
// ─────────────────────────────────────────────────────────────────

type TrendPoint = { month: string; score: number };

const RISK_SEVERITY = [
  { level: 'CRITICAL', fill: '#dc2626' },
  { level: 'HIGH',     fill: '#ea580c' },
  { level: 'MEDIUM',   fill: '#ca8a04' },
  { level: 'LOW',      fill: '#16a34a' },
];

function ComplianceTrendChart({ trendData }: { trendData: TrendPoint[] }) {
  const t = useTranslations('dashboard');
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 h-full flex flex-col">
      <h3 className="text-sm font-semibold text-gray-900 mb-4 flex items-center gap-2">
        <TrendingUp className="w-4 h-4 text-blue-600" /> {t('exec.trendTitle')}
      </h3>
      {trendData.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center min-h-[220px] text-center">
          <BarChart3 className="w-8 h-8 text-gray-300 mb-2" />
          <p className="text-sm text-gray-500">{t('exec.noHistory')}</p>
          <p className="text-xs text-gray-400 mt-1 max-w-sm">{t('exec.noHistoryHint')}</p>
        </div>
      ) : (
      <div className="flex-1 min-h-0">
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={trendData} margin={{ top: 5, right: 16, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
            <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
            <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}%`} />
            <Tooltip
              formatter={(value: number) => [`${value}%`, t('exec.score')]}
              contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e5e7eb', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.05)' }}
            />
            <Line
              type="monotone"
              dataKey="score"
              stroke="#2563eb"
              strokeWidth={2.5}
              dot={{ r: 4, fill: '#2563eb', strokeWidth: 0 }}
              activeDot={{ r: 6, fill: '#1d4ed8' }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      )}
    </div>
  );
}

function RiskSeverityChart({ riskList, access }: { riskList: any[]; access: Access }) {
  const t = useTranslations('dashboard');
  const counts = RISK_SEVERITY.map(item => ({
    ...item,
    label: t(`exec.level.${item.level}`),
    count: riskList.filter((r: any) => r.riskLevel === item.level).length,
  }));

  const total = counts.reduce((s, c) => s + c.count, 0);

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 flex flex-col">
      <h3 className="text-sm font-semibold text-gray-900 mb-4 flex items-center gap-2">
        <BarChart3 className="w-4 h-4 text-orange-500" /> {t('exec.risksBySeverity')}
      </h3>
      {access !== 'ready' ? (
        <Unavailable denied={access === 'denied'} />
      ) : total === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
          <CheckCircle2 className="w-8 h-8 text-green-400 mb-2" />
          <p className="text-sm text-gray-400">{t('noRisksRegisteredShort')}</p>
        </div>
      ) : (
        <>
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={counts} margin={{ top: 0, right: 8, left: -28, bottom: 0 }} barSize={28}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6b7280' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={false} tickLine={false} allowDecimals={false} />
              <Tooltip
                formatter={(value: number) => [value, t('exec.risks')]}
                contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e5e7eb' }}
              />
              <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                {counts.map((entry, index) => (
                  <Cell key={index} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <div className="mt-3 space-y-1.5">
            {counts.map(c => (
              <div key={c.label} className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: c.fill }} />
                <span className="text-xs text-gray-600 flex-1">{c.label}</span>
                <span className="text-xs font-semibold text-gray-800">{c.count}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// SECTION 4 — Three-column activity row
// ─────────────────────────────────────────────────────────────────

function RecentActivity() {
  const t = useTranslations('dashboard');
  const locale = useLocale();
  const { user } = useAuthStore();
  const allowed = AUDIT_TRAIL_ROLES.includes(user?.role ?? '');
  const { data } = useQuery({
    queryKey: ['audit-logs', 'recent'],
    queryFn: () => auditLogsApi.list({ limit: 8 }).then(r => r.data),
    enabled: allowed,
  });
  const logs: any[] = allowed ? data?.data ?? data ?? [] : [];

  const ACTION_ICON: Record<string, React.ElementType> = {
    CREATE: CheckCircle2,
    UPDATE: Activity,
    DELETE: XCircle,
  };
  const ACTION_COLOR: Record<string, string> = {
    CREATE: 'text-green-500',
    UPDATE: 'text-blue-500',
    DELETE: 'text-red-400',
  };
  const entityLabel = (entity: string) => {
    const code = entity?.toLowerCase();
    if (code === 'breach') return t('exec.entityBreach');
    return ['task', 'risk', 'project', 'policy', 'dpia', 'audit', 'capa', 'evidence', 'user'].includes(code)
      ? t(`entity.${code}`)
      : entity;
  };
  const actionLabel = (action: string) => {
    if (action?.toLowerCase() === 'create') return t('exec.verb.create');
    if (action?.toLowerCase().startsWith('update')) return t('exec.verb.update'); // also UPDATE_DETECTED_AT
    return t('exec.verb.delete');
  };

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 flex flex-col">
      <h3 className="text-sm font-semibold text-gray-900 mb-4 flex items-center gap-2">
        <Activity className="w-4 h-4 text-purple-600" /> {t('recentActivity')}
      </h3>
      {!allowed || data === undefined ? (
        <Unavailable denied={!allowed} />
      ) : logs.length === 0 ? (
        <div className="flex-1 flex items-center justify-center py-6">
          <p className="text-sm text-gray-400">{t('noActivity')}</p>
        </div>
      ) : (
        <div className="space-y-3 flex-1">
          {logs.slice(0, 8).map((log: any, i: number) => {
            const Icon = ACTION_ICON[log.action] ?? Activity;
            const color = ACTION_COLOR[log.action] ?? 'text-gray-400';
            return (
              <div key={log.id ?? i} className="flex items-start gap-2.5">
                <Icon className={cn('w-3.5 h-3.5 mt-0.5 shrink-0', color)} />
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-gray-700 leading-snug">
                    <span className="font-medium">{log.user?.firstName ?? t('exec.system')}</span>
                    {' '}{actionLabel(log.action)}{' '}
                    <span className="font-medium">{entityLabel(log.entity)}</span>
                    {log.entityName && <span className="text-gray-500"> — {log.entityName}</span>}
                  </p>
                  <p className="text-[10px] text-gray-400 mt-0.5">
                    {log.createdAt ? formatDistanceToNow(new Date(log.createdAt), { addSuffix: true, locale: DATE_LOCALES[locale] ?? pt }) : ''}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function MyOpenTasks({ onOpenDetail }: { onOpenDetail: (id: string) => void }) {
  const t = useTranslations('dashboard');
  const { user } = useAuthStore();
  const denied = usePermissions().permissions?.tasks === 0;
  const { data } = useQuery({
    queryKey: ['tasks', 'mine-dashboard'],
    queryFn: () => tasksApi.list({ assigneeId: user?.id, limit: 10 }).then(r => r.data),
    enabled: !!user?.id && !denied,
  });
  const tasks: any[] = denied ? [] : data?.data ?? [];
  const active = tasks.filter((x: any) => x.status !== 'DONE' && x.status !== 'CANCELLED');

  const STATUS_DOT: Record<string, string> = {
    TODO:        'bg-gray-300',
    IN_PROGRESS: 'bg-blue-500',
    IN_REVIEW:   'bg-purple-500',
  };

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 flex flex-col">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-semibold text-gray-900 flex items-center gap-2">
          <CheckSquare className="w-4 h-4 text-blue-600" /> {t('exec.myTasks')}
        </h3>
        {!denied && (
          <Link href="/tasks" className="text-xs text-blue-600 hover:underline flex items-center gap-0.5">
            {t('exec.seeAll')} <ChevronRight className="w-3 h-3" />
          </Link>
        )}
      </div>
      {denied || data === undefined ? (
        <Unavailable denied={denied} />
      ) : active.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center py-6 text-center">
          <CheckCircle2 className="w-8 h-8 text-green-400 mb-2" />
          <p className="text-sm text-gray-500">{t('exec.noOpenTasks')}</p>
        </div>
      ) : (
        <div className="space-y-1 flex-1">
          {active.slice(0, 5).map((task: any) => {
            const isOverdue = task.dueDate && new Date(task.dueDate) < new Date();
            return (
              <button
                key={task.id}
                onClick={() => onOpenDetail(task.id)}
                className="w-full flex items-center gap-2.5 p-2 rounded-lg hover:bg-gray-50 transition-colors text-left group"
              >
                <span className={cn('w-2 h-2 rounded-full shrink-0', STATUS_DOT[task.status] ?? 'bg-gray-300')} />
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-gray-800 truncate group-hover:text-blue-600 transition-colors">{task.title}</p>
                  <p className="text-[10px] text-gray-400 truncate">{task.project?.name}</p>
                </div>
                {task.dueDate && (
                  <span className={cn('text-[10px] shrink-0', isOverdue ? 'text-red-500 font-semibold' : 'text-gray-400')}>
                    {format(new Date(task.dueDate), 'dd/MM')}
                    {isOverdue && ' ⚠'}
                  </span>
                )}
              </button>
            );
          })}
          {active.length > 5 && (
            <Link href="/tasks" className="block text-center text-xs text-gray-400 hover:text-blue-600 pt-1 transition-colors">
              {t('exec.moreTasks', { count: active.length - 5 })}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

function UpcomingDeadlines({ riskList, capaList, auditList, access }: {
  riskList: any[]; capaList: any[]; auditList: any[]; access: Access[];
}) {
  const t = useTranslations('dashboard');
  const locale = useLocale();
  const now = new Date();
  const in14 = addDays(now, 14);

  type DeadlineItem = { label: string; type: 'risk' | 'capa' | 'audit'; date: Date; href: string; daysLeft: number };

  const items = ([
    ...riskList
      .filter((r: any) => r.reviewDate && isValid(new Date(r.reviewDate)) && new Date(r.reviewDate) >= now && new Date(r.reviewDate) <= in14)
      .map((r: any) => ({
        label: r.title ?? t('entity.risk'),
        type: 'risk',
        date: new Date(r.reviewDate),
        href: '/risks',
        daysLeft: differenceInDays(new Date(r.reviewDate), now),
      })),
    ...capaList
      .filter((c: any) => isOpenCapa(c) && c.dueDate && isValid(new Date(c.dueDate)) && new Date(c.dueDate) >= now && new Date(c.dueDate) <= in14)
      .map((c: any) => ({
        label: c.title ?? 'CAPA', // i18n-ignore
        type: 'capa',
        date: new Date(c.dueDate),
        href: '/capa',
        daysLeft: differenceInDays(new Date(c.dueDate), now),
      })),
    ...auditList
      .filter((a: any) => isOpenAudit(a) && a.startDate && isValid(new Date(a.startDate)) && new Date(a.startDate) >= now && new Date(a.startDate) <= in14)
      .map((a: any) => ({
        label: a.name ?? a.title ?? t('entity.audit'),
        type: 'audit',
        date: new Date(a.startDate),
        href: '/audits',
        daysLeft: differenceInDays(new Date(a.startDate), now),
      })),
  ] as DeadlineItem[]).sort((a, b) => a.daysLeft - b.daysLeft);

  const sources = access.filter(a => a !== 'denied');
  const known = sources.length > 0 && sources.every(a => a === 'ready');

  const TYPE_COLOR: Record<string, string> = {
    risk:  'bg-orange-100 text-orange-700',
    capa:  'bg-amber-100 text-amber-700',
    audit: 'bg-purple-100 text-purple-700',
  };

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 flex flex-col">
      <h3 className="text-sm font-semibold text-gray-900 mb-4 flex items-center gap-2">
        <Calendar className="w-4 h-4 text-orange-500" /> {t('exec.deadlines14')}
      </h3>
      {items.length === 0 && !known ? (
        <Unavailable denied={sources.length === 0} />
      ) : items.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center py-6 text-center">
          <CheckCircle2 className="w-8 h-8 text-green-400 mb-2" />
          <p className="text-sm text-gray-500">{t('exec.noDeadlines14')}</p>
        </div>
      ) : (
        <div className="space-y-2 flex-1">
          {items.map((item, i) => (
            <Link key={i} href={item.href} className="flex items-center gap-2.5 p-2 rounded-lg hover:bg-gray-50 transition-colors group">
              <div className="flex flex-col items-center justify-center w-9 h-9 bg-gray-50 rounded-lg shrink-0 border border-gray-100">
                <span className="text-[10px] text-gray-400 leading-none">{format(item.date, 'MMM', { locale: DATE_LOCALES[locale] ?? pt })}</span>
                <span className="text-sm font-bold text-gray-700 leading-none">{format(item.date, 'dd')}</span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs text-gray-800 truncate group-hover:text-blue-600">{item.label}</p>
                <span className={cn('text-[10px] font-medium px-1.5 py-0.5 rounded-full', TYPE_COLOR[item.type] ?? 'bg-gray-100 text-gray-500')}>
                  {t(`entity.${item.type}`)}
                </span>
              </div>
              <span className={cn('text-xs font-semibold shrink-0', item.daysLeft <= 3 ? 'text-red-500' : item.daysLeft <= 7 ? 'text-orange-500' : 'text-gray-400')}>
                {item.daysLeft === 0 ? t('exec.today') : t('exec.daysShort', { count: item.daysLeft })}
              </span>
            </Link>
          ))}
        </div>
      )}
      {sources.length > 0 && sources.length < access.length && (
        <p className="text-[10px] text-gray-400 mt-3">{t('exec.onlyYourAreas')}</p>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// SECTION 5 — Quick Actions
// ─────────────────────────────────────────────────────────────────

function QuickActionsStrip() {
  const t = useTranslations('dashboard');
  const { can } = usePermissions();
  // each shortcut opens the creation form of its page, so only who may write sees it
  const actions = [
    { module: 'risks',    href: '/risks?new=1',    label: t('exec.newRisk'),     icon: AlertTriangle, color: 'bg-orange-50 text-orange-700 hover:bg-orange-100 border-orange-100' },
    { module: 'audits',   href: '/audits?new=1',   label: t('exec.newAudit'), icon: Target,        color: 'bg-purple-50 text-purple-700 hover:bg-purple-100 border-purple-100' },
    { module: 'capa',     href: '/capa?new=1',     label: t('exec.newCapa'),      icon: AlertCircle,   color: 'bg-amber-50 text-amber-700 hover:bg-amber-100 border-amber-100'    },
    { module: 'evidence', href: '/evidence?new=1', label: t('exec.newEvidence'), icon: FileText,      color: 'bg-green-50 text-green-700 hover:bg-green-100 border-green-100'   },
  ].filter((a) => can(a.module, 2));
  if (actions.length === 0) return null;
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
      <p className="text-xs font-medium text-gray-500 mb-3 uppercase tracking-wider">{t('quickActions')}</p>
      <div className="flex flex-col sm:flex-row gap-3">
        {actions.map(({ href, label, icon: Icon, color }) => (
          <Link
            key={href}
            href={href}
            className={cn(
              'flex items-center gap-2 px-5 py-3 rounded-xl border font-medium text-sm transition-colors',
              color,
            )}
          >
            <Icon className="w-4 h-4" />
            {label}
          </Link>
        ))}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// Main Dashboard
// ─────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  const t = useTranslations('dashboard');
  const locale = useLocale();
  const { user } = useAuthStore();
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null);
  // The lists of modules the plan does not include are not asked for (the API would refuse them); their cards stay empty.
  const { locked, entitlementsPending, flagsPending } = useEntitlements();
  const may = (feature: string) => !entitlementsPending && !flagsPending && !locked(feature);

  // A module the profile has no access to (the server sends 0) is not asked for. If the permissions
  // themselves cannot be read, the page asks as before: the server refuses what it must.
  const { permissions, isLoading: loadingPermissions } = usePermissions();
  const denied = (module: string) => permissions?.[module] === 0;
  const mayAsk = (module: string) => !loadingPermissions && !denied(module);

  // ── Data fetching ───────────────────────────────────────────────
  const { data: dashData, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => orgApi.dashboard().then(r => r.data),
  });

  const { data: summary } = useQuery({
    queryKey: ['reports', 'summary'],
    queryFn: () => reportsApi.summary().then(r => r.data),
    enabled: mayAsk('reports'),
  });

  const { data: riskListData } = useQuery({
    queryKey: ['risks', 'list', {}],
    queryFn: () => risksApi.list({ limit: 200 }).then(r => r.data),
    enabled: mayAsk('risks'),
  });

  const { data: capaListData } = useQuery({
    queryKey: ['capa', 'list', {}],
    queryFn: () => capaApi.list({ limit: 100 }).then(r => r.data),
    enabled: mayAsk('capa') && may('capa'),
  });

  const { data: auditListData } = useQuery({
    queryKey: ['audits', 'list', {}],
    queryFn: () => auditsApi.list({ limit: 100 }).then(r => r.data),
    enabled: mayAsk('audits') && may('audits'),
  });

  const accessTo = (module: string, data: unknown): Access =>
    denied(module) ? 'denied' : data === undefined ? 'unknown' : 'ready';
  const access = {
    risks: accessTo('risks', riskListData),
    capa: accessTo('capa', capaListData),
    audits: accessTo('audits', auditListData),
  };
  const riskList = access.risks === 'ready' ? rows(riskListData) : [];
  const capaList = access.capa === 'ready' ? rows(capaListData) : [];
  const auditList = access.audits === 'ready' ? rows(auditListData) : [];
  const domainScores: any[] = dashData?.domainScores ?? [];

  // No score history is recorded yet: without it the chart says so, it never draws example values
  const trendData: TrendPoint[] = dashData?.scoreTrend ?? [];

  // Greeting
  const greeting = () => {
    const h = new Date().getHours();
    if (h < 12) return t('greeting.morning');
    if (h < 19) return t('greeting.afternoon');
    return t('greeting.evening');
  };

  if (isLoading || loadingPermissions) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">

      {/* ── Header ─────────────────────────────────────────── */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            {greeting()}{user?.firstName ? `, ${user.firstName}` : ''}
          </h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {t('exec.header', { date: new Date().toLocaleDateString(intlLocale(locale), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) })}
          </p>
        </div>
      </div>

      {/* ── Section 1: KPI Strip ───────────────────────────── */}
      <KpiStrip
        dashData={dashData}
        summary={summary}
        riskList={riskList}
        capaList={capaList}
        auditList={auditList}
        access={access}
        denied={denied}
      />

      {/* ── Section 2: Framework Coverage Grid ────────────── */}
      <FrameworkGrid domainScores={domainScores} />

      {/* ── Section 3: Charts ─────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <ComplianceTrendChart trendData={trendData} />
        </div>
        <div className="lg:col-span-1">
          <RiskSeverityChart riskList={riskList} access={access.risks} />
        </div>
      </div>

      {/* ── Section 4: Three-column activity row ──────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <RecentActivity />
        <MyOpenTasks onOpenDetail={setDetailTaskId} />
        <UpcomingDeadlines riskList={riskList} capaList={capaList} auditList={auditList} access={Object.values(access)} />
      </div>

      {/* ── Section 5: Quick Actions ───────────────────────── */}
      <QuickActionsStrip />

      {/* Task detail panel */}
      {detailTaskId && (
        <TaskDetailPanel taskId={detailTaskId} onClose={() => setDetailTaskId(null)} />
      )}

      <HelpButton page="dashboard" />
    </div>
  );
}
