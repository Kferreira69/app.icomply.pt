'use client';

import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { intlLocale } from '@/i18n/format';
import {
  boardReportsApi, risksApi, auditsApi,
  capaApi, policiesApi, reportsApi,
} from '@/lib/api';
import {
  FileText, Plus, CheckCircle, Clock, Users, Download,
  Send, Loader2, Shield, X, Edit2, PenLine,
  AlertTriangle, BarChart3, Target, ChevronRight,
  Printer, Flag, ArrowUpRight, FileDown, Mail,
} from 'lucide-react';
import {
  BarChart, Bar, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine,
  ResponsiveContainer,
} from 'recharts';
import { cn, formatDate } from '@/lib/utils';
import { errorMessage, saveBlobResponse } from '@/lib/download';
import { usePermissions } from '@/hooks/use-permissions';
import { useAuthStore } from '@/store/auth-store';
import type { ReportOverview } from '@/components/reports/shared';
import Link from 'next/link';
import { format } from 'date-fns';
import { RecordGovernanceButton } from '@/components/governance/record-governance';

// ─────────────────────────────────────────────────────────────────────────────
// Constants / helpers
// ─────────────────────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<string, { color: string }> = {
  DRAFT:            { color: 'bg-gray-100 text-gray-600'     },
  PENDING_APPROVAL: { color: 'bg-yellow-100 text-yellow-700' },
  APPROVED:         { color: 'bg-green-100 text-green-700'   },
  PUBLISHED:        { color: 'bg-blue-100 text-blue-700'     },
};

const SECTIONS = [
  'compliance_overview', 'risk_summary', 'incident_overview', 'audit_results', 'vendor_risk',
  'policy_status', 'nis2_compliance', 'dora_compliance', 'gdpr_summary', 'management_actions',
];

const inp = 'w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none';

function scoreColor(score: number) {
  if (score >= 80) return { text: 'text-green-600', stroke: '#16a34a', bg: 'bg-green-50', border: 'border-green-200' };
  if (score >= 60) return { text: 'text-amber-600', stroke: '#ca8a04',  bg: 'bg-amber-50', border: 'border-amber-200' };
  return             { text: 'text-red-600',   stroke: '#dc2626',  bg: 'bg-red-50',   border: 'border-red-200'   };
}

function heatColor(level: string) {
  if (level === 'CRITICAL') return 'bg-red-100 text-red-700 border-red-300';
  if (level === 'HIGH')     return 'bg-orange-100 text-orange-700 border-orange-300';
  return                          'bg-amber-100 text-amber-700 border-amber-300';
}

function resolveOwner(risk: any): string | null {
  // risk.owner can be a plain string or a User object {id, firstName, lastName}
  if (risk.assignee?.firstName) {
    return `${risk.assignee.firstName} ${risk.assignee.lastName ?? ''}`.trim();
  }
  if (!risk.owner) return null;
  if (typeof risk.owner === 'string') return risk.owner || null;
  if (typeof risk.owner === 'object') {
    const { firstName, lastName, name } = risk.owner as any;
    return `${firstName ?? name ?? ''} ${lastName ?? ''}`.trim() || null;
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Sub-components
// ─────────────────────────────────────────────────────────────────────────────

/** Circular gauge for overall compliance score */
function ScoreGauge({ score, label }: { score: number; label: string }) {
  const r = 56;
  const circ = 2 * Math.PI * r;
  const offset = circ - (Math.min(score, 100) / 100) * circ;
  const { stroke, text } = scoreColor(score);
  return (
    <svg width="140" height="140" viewBox="0 0 140 140">
      <circle cx="70" cy="70" r={r} stroke="#e5e7eb" strokeWidth="10" fill="none" />
      <circle
        cx="70" cy="70" r={r}
        stroke={stroke} strokeWidth="10" fill="none"
        strokeDasharray={circ}
        strokeDashoffset={offset}
        strokeLinecap="round"
        transform="rotate(-90 70 70)"
        style={{ transition: 'stroke-dashoffset 1.2s ease-in-out' }}
      />
      <text x="70" y="70" textAnchor="middle" dominantBaseline="middle">
        <tspan x="70" dy="-8" fontSize="28" fontWeight="bold" fill={stroke}>{score}%</tspan>
        <tspan x="70" dy="22" fontSize="10" fill="#6b7280">{label}</tspan>
      </text>
    </svg>
  );
}

/** What the server did with the emails of an approval request. */
interface Delivery { emailConfigured: boolean; notified: string[]; withoutAccount: string[]; failed: string[] }

/** Tab bar */
type Tab = 'sumario' | 'riscos' | 'frameworks' | 'acoes' | 'relatorios';

/** How far along the projects of a standard are. It is progress of the work, not a statement of conformity. */
const stage = (score: number) => (score >= 80 ? 'advanced' : score >= 50 ? 'ongoing' : 'initial');

// ─────────────────────────────────────────────────────────────────────────────
// Main page
// ─────────────────────────────────────────────────────────────────────────────

export default function BoardReportsPage() {
  const t = useTranslations('boardReports');
  const tc = useTranslations('common');
  const tr = useTranslations('reports');
  const locale = useLocale();
  const qc = useQueryClient();
  const { can, isLoading: permissionsLoading } = usePermissions();
  const canWrite = can('reports', 2);
  // The numbers come from other modules; a profile without one is not asked for it (the server would refuse),
  // and the page says which numbers are missing and why.
  const tn = useTranslations('nav');
  const DATA_MODULES = ['reports', 'risks', 'capa', 'audits', 'policies'] as const;
  const missing = permissionsLoading ? [] : DATA_MODULES.filter((m) => !can(m));
  const myEmail = useAuthStore((state) => state.user?.email?.toLowerCase());

  const TABS: { key: Tab; label: string }[] = [
    { key: 'sumario',    label: t('tabs.summary')    },
    { key: 'riscos',     label: t('tabs.risks')      },
    { key: 'frameworks', label: t('tabs.frameworks') },
    { key: 'acoes',      label: t('tabs.actions')    },
    { key: 'relatorios', label: t('tabs.packs')      },
  ];

  // Tab state
  const [activeTab, setActiveTab] = useState<Tab>('sumario');

  // Board packs modal state
  const [showNew,     setShowNew]     = useState(false);
  const [selectedId,  setSelectedId]  = useState<string | null>(null);
  const [newForm,     setNewForm]     = useState({ title: '', period: '', sections: SECTIONS });
  const [signerForm,  setSignerForm]  = useState([{ name: '', email: '', role: '' }]);
  const [showEdit,    setShowEdit]    = useState(false);
  const [editForm,    setEditForm]    = useState({ title: '', period: '', sections: [] as string[] });
  // Result of the last action on a board pack; it belongs to that pack only.
  const [notice,      setNotice]      = useState<{ id: string; ok: boolean; lines: string[] } | null>(null);

  const [confirmWithdraw, setConfirmWithdraw] = useState(false);

  // The link in the approval email opens the board pack it is about.
  useEffect(() => {
    const pack = new URLSearchParams(window.location.search).get('pack');
    if (pack) { setSelectedId(pack); setActiveTab('relatorios'); }
  }, []);

  // ── Data queries ──────────────────────────────────────────────
  const { data: reports = [] } = useQuery({
    queryKey: ['board-reports'],
    queryFn: () => boardReportsApi.list().then(r => r.data),
  });

  // Always the pack as the server has it now, so a signature or a change shows at once.
  const selected: any = (reports as any[]).find((r) => r.id === selectedId) ?? null;

  const { data: packData } = useQuery({
    queryKey: ['board-pack', selected?.id],
    queryFn: () => selected ? boardReportsApi.packData(selected.id).then(r => r.data) : null,
    enabled: !!selected?.id,
  });

  // The same numbers as the Reports page and its files.
  const { data: summary } = useQuery<ReportOverview>({
    queryKey: ['reports', 'summary', {}],
    queryFn: () => reportsApi.summary().then(r => r.data),
    enabled: can('reports'),
  });

  const { data: risksData } = useQuery({
    queryKey: ['risks', 'board'],
    queryFn: () => risksApi.list({ limit: 200 }).then(r => r.data),
    enabled: can('risks'),
  });

  const { data: capaData } = useQuery({
    queryKey: ['capa', 'board'],
    queryFn: () => capaApi.list({ limit: 50 }).then(r => r.data),
    enabled: can('capa'),
  });

  const { data: auditsData } = useQuery({
    queryKey: ['audits', 'board'],
    queryFn: () => auditsApi.list({ limit: 50 }).then(r => r.data),
    enabled: can('audits'),
  });

  const { data: policyData } = useQuery({
    queryKey: ['policies', 'board'],
    queryFn: () => policiesApi.stats().then(r => r.data),
    enabled: can('policies'),
  });

  // ── Derived data ──────────────────────────────────────────────
  const risksList: any[]   = risksData?.data ?? [];
  const capaList:  any[]   = capaData?.data  ?? capaData ?? [];
  const auditsList: any[]  = auditsData?.data ?? auditsData ?? [];

  const overallScore      = Math.round(summary?.complianceScore ?? 0);

  const openRisks         = risksList.filter((r: any) => !['CLOSED', 'ACCEPTED'].includes(r.status));
  const criticalRisks     = openRisks.filter((r: any) => r.riskLevel === 'CRITICAL');
  const highRisks         = openRisks.filter((r: any) => r.riskLevel === 'HIGH');
  const criticalCount     = summary?.risks.CRITICAL ?? 0;
  const highCount         = summary?.risks.HIGH ?? 0;
  const topRisks          = [...criticalRisks, ...highRisks].slice(0, 5);
  const hasPlan           = (r: any) => Boolean(r.treatmentPlan || r.mitigationPlan);

  const now               = new Date();
  const today             = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const overdueCapas      = capaList.filter((c: any) => c.dueDate && new Date(c.dueDate) < today && !['CLOSED', 'CANCELLED'].includes(c.status));

  const quarterStart      = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1);
  const nextQuarter       = new Date(quarterStart.getFullYear(), quarterStart.getMonth() + 3, 1);
  const thisQtrAudits     = auditsList.filter((a: any) => {
    const d = a.startDate ? new Date(a.startDate) : null;
    return a.status !== 'CANCELLED' && d && d >= quarterStart && d < nextQuarter;
  });

  // Average progress of the projects of each standard.
  const byStandard = new Map<string, number[]>();
  for (const p of summary?.projects.list ?? []) {
    if (p.framework) byStandard.set(p.framework, [...(byStandard.get(p.framework) ?? []), p.complianceScore]);
  }
  const frameworkScores = [...byStandard].map(([name, scores]) => ({
    name,
    score: Math.round(scores.reduce((a, b) => a + b, 0) / scores.length),
  }));
  const advancedStandards = frameworkScores.filter((f) => f.score >= 80).length;

  // Action items for board
  const actionItems: Array<{ priority: 'critical' | 'high' | 'medium'; description: string; owner?: string; deadline?: string; href: string }> = [
    ...overdueCapas.slice(0, 3).map((c: any) => ({
      priority: 'critical' as const,
      description: t('action.overdueCapa', { title: c.title ?? c.description ?? c.id }),
      owner: c.assignee?.firstName ? `${c.assignee.firstName} ${c.assignee.lastName ?? ''}` : undefined,
      deadline: c.dueDate,
      href: '/capa',
    })),
    ...[...criticalRisks, ...highRisks].filter((r: any) => !hasPlan(r)).slice(0, 3).map((r: any) => ({
      priority: r.riskLevel === 'CRITICAL' ? 'critical' as const : 'high' as const,
      description: t(r.riskLevel === 'CRITICAL' ? 'action.unplannedCritical' : 'action.unplannedHigh', { title: r.title }),
      owner: resolveOwner(r) ?? undefined,
      deadline: undefined,
      href: '/risks',
    })),
    ...criticalRisks.filter((r: any) => !resolveOwner(r)).slice(0, 2).map((r: any) => ({
      priority: 'high' as const,
      description: t('action.unownedRisk', { title: r.title }),
      deadline: undefined,
      href: '/risks',
    })),
    ...thisQtrAudits.filter((a: any) => a.status !== 'COMPLETED').slice(0, 2).map((a: any) => ({
      priority: 'medium' as const,
      description: t('action.pendingAudit', { title: a.title }),
      owner: a.leadAuditor ?? undefined,
      deadline: a.endDate ?? undefined,
      href: '/audits',
    })),
  ];

  const PRIORITY_BADGE: Record<string, string> = {
    critical: 'bg-red-100 text-red-700 border border-red-300',
    high:     'bg-orange-100 text-orange-700 border border-orange-300',
    medium:   'bg-amber-100 text-amber-700 border border-amber-300',
  };

  const packStats = packData?.stats
    ? [
        { label: t('stats.highRisks'), value: (packData.stats.riskCounts?.critical ?? 0) + (packData.stats.riskCounts?.high ?? 0), color: 'text-red-600', bg: 'bg-red-50' },
        { label: t('stats.openCapas'), value: packData.stats.openCapas ?? 0, color: 'text-orange-600', bg: 'bg-orange-50' },
        { label: t('stats.expiringEvidence'), value: packData.stats.evidenceExpiring ?? 0, color: 'text-amber-600', bg: 'bg-amber-50' },
        { label: t('stats.completedAudits'), value: packData.stats.completedAudits ?? 0, color: 'text-green-600', bg: 'bg-green-50' },
      ]
    : [];

  // ── Mutations ──────────────────────────────────────────────────
  const createMutation = useMutation({
    mutationFn: (d: any) => boardReportsApi.create(d),
    onSuccess:  (res: any) => {
      qc.invalidateQueries({ queryKey: ['board-reports'] });
      setShowNew(false);
      setNewForm({ title: '', period: '', sections: SECTIONS });
      setSelectedId(res.data?.id ?? null);
      setActiveTab('relatorios');
    },
  });
  const updateMutation = useMutation({
    mutationFn: (d: any) => boardReportsApi.update(selected!.id, d),
    onSuccess:  () => { qc.invalidateQueries({ queryKey: ['board-reports'] }); setShowEdit(false); },
  });
  const fail = async (id: string, error: unknown) => {
    setNotice({ id, ok: false, lines: [(await errorMessage(error)) ?? t('actionFailed')] });
  };
  const delivered = (id: string, d: Delivery) => {
    const lines = [
      !d.emailConfigured && t('emailNotConfigured'),
      d.notified.length > 0 && t('notified', { emails: d.notified.join(', ') }),
      d.withoutAccount.length > 0 && t('withoutAccount', { emails: d.withoutAccount.join(', ') }),
      d.failed.length > 0 && t('notSent', { emails: d.failed.join(', ') }),
    ].filter(Boolean) as string[];
    setNotice({ id, ok: d.emailConfigured && !d.withoutAccount.length && !d.failed.length, lines });
    qc.invalidateQueries({ queryKey: ['board-reports'] });
  };
  const requestSignoffMutation = useMutation({
    mutationFn: ({ id, signers }: any) => boardReportsApi.requestSignoff(id, signers).then((r) => r.data as Delivery),
    onMutate:   () => setNotice(null),
    onSuccess:  (d, { id }) => { delivered(id, d); setSignerForm([{ name: '', email: '', role: '' }]); },
    onError:    (error, { id }) => fail(id, error),
  });
  const resendMutation = useMutation({
    mutationFn: (id: string) => boardReportsApi.resend(id).then((r) => r.data as Delivery),
    onMutate:   () => setNotice(null),
    onSuccess:  (d, id) => delivered(id, d),
    onError:    (error, id) => fail(id, error),
  });
  const pdfMutation = useMutation({
    mutationFn: (id: string) => boardReportsApi.pdf(id),
    onMutate:   () => setNotice(null),
    onSuccess:  (res) => saveBlobResponse(res, 'board-pack.pdf'),
    onError:    (error, id) => fail(id, error),
  });
  const withdrawMutation = useMutation({
    mutationFn: (id: string) => boardReportsApi.withdraw(id).then((r) => r.data as { signers: { name: string; email: string; role: string }[] }),
    onMutate:   () => setNotice(null),
    onSuccess:  (d) => {
      // The same people are put back in the form, ready to be corrected.
      if (d.signers.length) setSignerForm(d.signers);
      setConfirmWithdraw(false);
      qc.invalidateQueries({ queryKey: ['board-reports'] });
    },
    onError:    (error, id) => fail(id, error),
  });
  const signMutation = useMutation({
    mutationFn: (id: string) => boardReportsApi.sign(id),
    onMutate:   () => setNotice(null),
    onSuccess:  () => qc.invalidateQueries({ queryKey: ['board-reports'] }),
    onError:    (error, id) => fail(id, error),
  });

  // A row with something written in it must be complete: nobody is left out of a request without notice.
  const filledSigners = signerForm.filter((s) => s.name.trim() || s.email.trim() || s.role.trim());
  const signersReady = filledSigners.length > 0
    && filledSigners.every((s) => s.name.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.email.trim()));

  // ─────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────
  return (
    <div className="space-y-6 print:space-y-4">

      {/* ── Page header ───────────────────────────────────────── */}
      <div className="bg-gradient-to-br from-indigo-700 to-purple-800 rounded-2xl p-6 text-white print:bg-indigo-700 print:rounded-none">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Shield className="w-5 h-5 text-indigo-300" />
              <span className="text-indigo-200 text-xs font-medium uppercase tracking-widest">
                NIS2 Art. 20 · DORA Art. 5
              </span>
            </div>
            <h1 className="text-2xl font-bold">{t('title')}</h1>
            <p className="text-indigo-200 text-sm mt-1">
              {t('header.subtitle')}
            </p>
          </div>
          <div className="hidden md:flex items-center gap-2 print:hidden">
            <button
              onClick={() => window.print()}
              className="flex items-center gap-2 bg-white/10 hover:bg-white/20 text-white px-3 py-2 rounded-xl text-sm font-medium border border-white/20"
            >
              <Printer className="w-4 h-4" /> {t('header.print')}
            </button>
            {canWrite && (
              <button
                onClick={() => setShowNew(true)}
                className="flex items-center gap-2 bg-white text-indigo-700 px-4 py-2 rounded-xl text-sm font-bold hover:bg-indigo-50"
              >
                <Plus className="w-4 h-4" /> {t('header.newReport')}
              </button>
            )}
          </div>
        </div>
      </div>

      {missing.length > 0 && (
        <div role="status" data-access="board-missing" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 print:hidden">
          <p className="font-semibold">{t('missing.title')}</p>
          <p className="mt-0.5 text-xs text-amber-800">{t('missing.body', { modules: missing.map((m) => tn(m)).join(', ') })}</p>
        </div>
      )}

      {/* ── Tab navigation ────────────────────────────────────── */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm print:hidden">
        <div className="flex overflow-x-auto whitespace-nowrap scrollbar-none">
          {TABS.map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                'px-5 py-3.5 text-sm font-medium whitespace-nowrap border-b-2 transition-colors',
                activeTab === tab.key
                  ? 'border-indigo-600 text-indigo-700 bg-indigo-50/60'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* ════════════════════════════════════════════════════════
          TAB: Sumário Executivo
      ════════════════════════════════════════════════════════ */}
      {(activeTab === 'sumario') && (
        <div className="space-y-5 print:block">
          {/* Print title */}
          <div className="hidden print:block text-center mb-6">
            <h2 className="text-xl font-bold text-gray-900">{t('printTitle')}</h2>
            <p className="text-sm text-gray-500 mt-1">
              {t('generatedOn', { date: now.toLocaleDateString(intlLocale(locale), { day: '2-digit', month: 'long', year: 'numeric' }) })}
            </p>
          </div>

          {/* Score hero */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 flex flex-col md:flex-row items-center gap-8">
            <div className="flex flex-col items-center gap-2">
              <ScoreGauge score={overallScore} label={t('kpi.overallScore')} />
            </div>

            {/* Top-line KPIs */}
            <div className="flex-1 grid grid-cols-2 md:grid-cols-2 gap-4 w-full">
              {[
                {
                  label: t('kpi.activeFrameworks'),
                  value: frameworkScores.length,
                  sub: t('advancedCount', { count: advancedStandards }),
                  icon: Shield,
                  color: 'bg-indigo-50 text-indigo-600',
                },
                {
                  label: t('kpi.criticalRisks'),
                  value: criticalCount,
                  sub: t('highCount', { count: highCount }),
                  icon: AlertTriangle,
                  color: 'bg-red-50 text-red-600',
                },
                {
                  label: t('kpi.overdueCapas'),
                  value: summary?.overdueCapas ?? 0,
                  sub: t('totalCount', { count: summary?.totalCapas ?? 0 }),
                  icon: Clock,
                  color: 'bg-orange-50 text-orange-600',
                },
                {
                  label: t('kpi.quarterlyAudits'),
                  value: thisQtrAudits.length,
                  sub: t('completedCount', { count: thisQtrAudits.filter((a: any) => a.status === 'COMPLETED').length }),
                  icon: Target,
                  color: 'bg-green-50 text-green-600',
                },
              ].map(kpi => {
                const Icon = kpi.icon;
                return (
                  <div key={kpi.label} className="bg-gray-50 rounded-xl p-4 flex items-start gap-3">
                    <div className={cn('p-2 rounded-lg flex-shrink-0', kpi.color)}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-2xl font-black text-gray-900">{kpi.value}</p>
                      <p className="text-xs font-medium text-gray-700 mt-0.5">{kpi.label}</p>
                      <p className="text-xs text-gray-400">{kpi.sub}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Policy stats */}
          {policyData && (
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
              <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-500" /> {t('policyStatus')}
              </h3>
              <div className="flex flex-wrap gap-3">
                {[
                  { label: t('policies.approved'),   value: policyData.byStatus?.APPROVED ?? 0,   color: 'text-green-600',  bg: 'bg-green-50'  },
                  { label: t('policies.inReview'),  value: policyData.byStatus?.IN_REVIEW ?? 0,  color: 'text-amber-600',  bg: 'bg-amber-50'  },
                  { label: t('policies.draft'),    value: policyData.byStatus?.DRAFT ?? 0,       color: 'text-gray-600',   bg: 'bg-gray-50'   },
                  { label: t('policies.archived'),  value: policyData.byStatus?.ARCHIVED ?? 0,    color: 'text-red-600',    bg: 'bg-red-50'    },
                ].map(s => (
                  <div key={s.label} className={cn('rounded-xl px-4 py-3 flex items-center gap-2', s.bg)}>
                    <span className={cn('text-xl font-black', s.color)}>{s.value}</span>
                    <span className="text-xs text-gray-500">{s.label}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ════════════════════════════════════════════════════════
          TAB: Top Riscos
      ════════════════════════════════════════════════════════ */}
      {(activeTab === 'riscos') && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b bg-gray-50 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-gray-900 flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-red-500" /> {t('topRisksTitle')}
                </h3>
                {(criticalCount + highCount) > 0 && (
                  <p className="text-xs text-gray-500 mt-0.5">
                    {t('topRisksSubtitle', { count: criticalCount + highCount })}
                  </p>
                )}
              </div>
              <Link href="/risks" className="text-xs text-indigo-600 hover:underline flex items-center gap-1">
                {t('viewAll')} <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {topRisks.length === 0 ? (
              <div className="p-12 text-center">
                <CheckCircle className="w-10 h-10 text-green-300 mx-auto mb-3" />
                <p className="text-gray-400 text-sm">{t('noRisks')}</p>
              </div>
            ) : (
              <div className="divide-y divide-gray-50">
                {/* Table header */}
                <div className="grid grid-cols-12 gap-3 px-6 py-2.5 bg-gray-50 text-xs font-semibold text-gray-500 uppercase tracking-wide">
                  <div className="col-span-1">{t('riskLevel.nível')}</div>
                  <div className="col-span-4 md:col-span-4">{t('riskLevel.risco')}</div>
                  <div className="col-span-1 text-center hidden md:block">{t('riskLevel.prob')}</div>
                  <div className="col-span-1 text-center hidden md:block">{t('riskLevel.impacto')}</div>
                  <div className="col-span-4 md:col-span-3">{t('riskLevel.responsável')}</div>
                  <div className="col-span-2">{t('riskLevel.estado')}</div>
                </div>
                {topRisks.map((risk: any, i: number) => {
                  const level = risk.riskLevel ?? 'HIGH';
                  return (
                    <div key={risk.id ?? i} className="grid grid-cols-12 gap-3 px-6 py-4 items-center hover:bg-gray-50 transition-colors">
                      <div className="col-span-1">
                        <span className={cn('inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold border', heatColor(level))}>
                          {t(`level.${level}`)}
                        </span>
                      </div>
                      <div className="col-span-4">
                        <p className="text-sm font-semibold text-gray-900 line-clamp-1">{risk.title ?? risk.name}</p>
                        {risk.category && <p className="text-xs text-gray-400 mt-0.5">{risk.category}</p>}
                      </div>
                      <div className="col-span-1 text-center hidden md:block">
                        <span className="text-sm font-bold text-gray-700">{risk.likelihood ? tr(`likelihood.${risk.likelihood}`) : '—'}</span>
                      </div>
                      <div className="col-span-1 text-center hidden md:block">
                        <span className="text-sm font-bold text-gray-700">{risk.impact ? tr(`impact.${risk.impact}`) : '—'}</span>
                      </div>
                      <div className="col-span-4 md:col-span-3">
                        <span className="text-xs text-gray-600">
                          {resolveOwner(risk) ?? <span className="text-red-500 font-medium">{t('noOwner')}</span>}
                        </span>
                      </div>
                      <div className="col-span-2">
                        <span className={cn(
                          'text-xs px-2 py-0.5 rounded-full font-medium',
                          risk.status === 'MITIGATED' ? 'bg-green-100 text-green-700'
                            : hasPlan(risk) ? 'bg-blue-100 text-blue-700'
                            : 'bg-red-100 text-red-700',
                        )}>
                          {t(`riskStatus.${risk.status}`)}
                          {risk.status !== 'MITIGATED' && !hasPlan(risk) && ` · ${t('noPlan')}`}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════
          TAB: Conformidade por Framework
      ════════════════════════════════════════════════════════ */}
      {(activeTab === 'frameworks') && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
            <h3 className="text-base font-bold text-gray-900 mb-6 flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-indigo-500" /> {t('conformFramework')}
            </h3>
            <p className="-mt-4 mb-4 text-xs text-gray-500">{t('progressHint')}</p>
            {frameworkScores.length === 0 && (
              <p className="py-10 text-center text-sm text-gray-400">{t('noStandards')}</p>
            )}
            <div className={cn('min-w-0', frameworkScores.length === 0 && 'hidden')}>
            <ResponsiveContainer width="100%" height={240} className="md:!h-[240px] !h-[192px]">
              <BarChart
                data={frameworkScores}
                layout="vertical"
                margin={{ top: 0, right: 60, left: 10, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" horizontal={false} />
                <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: '#6b7280' }} tickLine={false} axisLine={false} tickFormatter={v => `${v}%`} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 12, fill: '#374151' }} tickLine={false} axisLine={false} width={80} />
                <Tooltip
                  contentStyle={{ borderRadius: '8px', border: '1px solid #e5e7eb', fontSize: '12px' }}
                  formatter={(v: number) => [`${v}%`, t('progress')]}
                />
                <ReferenceLine x={80} stroke="#9ca3af" strokeDasharray="4 2" strokeWidth={1.5} />
                <Bar dataKey="score" radius={[0, 4, 4, 0]} maxBarSize={28}>
                  {frameworkScores.map((fw: any, i: number) => (
                    <Cell
                      key={i}
                      fill={scoreColor(fw.score).stroke}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            </div>

            {/* Framework detail cards */}
            <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
              {frameworkScores.map((fw: any) => {
                const { text, bg, border, stroke } = scoreColor(fw.score);
                return (
                  <div key={fw.name} className={cn('rounded-xl p-4 border flex items-center gap-4', bg, border)}>
                    <div className={cn('text-3xl font-black', text)}>{fw.score}%</div>
                    <div className="flex-1">
                      <p className="font-semibold text-gray-900">{fw.name}</p>
                      <div className="flex items-center gap-2 mt-1">
                        <div className="flex-1 h-1.5 bg-white/60 rounded-full overflow-hidden">
                          <div className="h-full rounded-full" style={{ width: `${fw.score}%`, backgroundColor: stroke }} />
                        </div>
                        <span className={cn('text-xs font-bold', text)}>
                          {t(`stage.${stage(fw.score)}`)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════
          TAB: Itens de Ação para o Conselho
      ════════════════════════════════════════════════════════ */}
      {(activeTab === 'acoes') && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b bg-gray-50">
              <h3 className="font-bold text-gray-900 flex items-center gap-2">
                <Flag className="w-5 h-5 text-orange-500" /> {t('decisionItems')}
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                {t('itemsRequire', { count: actionItems.length })}
              </p>
            </div>

            {actionItems.length === 0 ? (
              <div className="p-12 text-center">
                <CheckCircle className="w-10 h-10 text-green-300 mx-auto mb-3" />
                <p className="text-gray-400 text-sm">{t('noDecisionItems')}</p>
              </div>
            ) : (
              <div className="divide-y divide-gray-50">
                {actionItems.map((item, i) => (
                  <div key={i} className="px-6 py-4 flex items-start gap-4 hover:bg-gray-50 transition-colors">
                    <span className={cn('text-xs px-2.5 py-1 rounded-full font-semibold mt-0.5 shrink-0', PRIORITY_BADGE[item.priority])}>
                      {t(`priority.${item.priority}`)}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900">{item.description}</p>
                      <div className="flex items-center gap-3 mt-1 flex-wrap">
                        {item.owner && (
                          <span className="text-xs text-gray-500">
                            <Users className="w-3 h-3 inline mr-0.5" />
                            {item.owner}
                          </span>
                        )}
                        {item.deadline && (
                          <span className={cn(
                            'text-xs font-medium',
                            new Date(item.deadline) < now ? 'text-red-500' : 'text-gray-500',
                          )}>
                            <Clock className="w-3 h-3 inline mr-0.5" />
                            {format(new Date(item.deadline), 'dd/MM/yyyy')}
                            {new Date(item.deadline) < now && ` ${t('overdueMark')}`}
                          </span>
                        )}
                      </div>
                    </div>
                    <Link
                      href={item.href}
                      className="flex items-center gap-1 text-xs text-indigo-600 hover:text-indigo-800 font-medium shrink-0 px-3 py-1.5 rounded-lg hover:bg-indigo-50 transition-colors"
                    >
                      {t('delegate')} <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Generate board pack CTA */}
          <div className="bg-gradient-to-r from-indigo-50 to-purple-50 border border-indigo-100 rounded-2xl p-6 flex items-center justify-between gap-4 flex-wrap">
            <div>
              <h4 className="font-bold text-indigo-900 flex items-center gap-2">
                <Download className="w-5 h-5" /> {t('generateReport')}
              </h4>
              <p className="text-sm text-indigo-700/80 mt-0.5">
                {t('packCta')}
              </p>
            </div>
            {canWrite && (
              <button
                onClick={() => { setActiveTab('relatorios'); setShowNew(true); }}
                className="flex items-center gap-2 bg-indigo-600 text-white px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-indigo-700 shrink-0"
              >
                <Plus className="w-4 h-4" /> {t('newBoardPack')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════
          TAB: Board Packs / Relatórios
      ════════════════════════════════════════════════════════ */}
      {(activeTab === 'relatorios') && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* List */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide px-1">{t('tabs.packs')}</p>
            {(reports as any[]).length === 0 ? (
              <div className="bg-white rounded-2xl border p-8 text-center">
                <FileText className="w-10 h-10 text-gray-200 mx-auto mb-3" />
                <p className="text-gray-400 text-sm">{t('noReports')}</p>
              </div>
            ) : (reports as any[]).map((r: any) => (
              <button
                key={r.id}
                onClick={() => { setSelectedId(r.id); setConfirmWithdraw(false); }}
                className={cn(
                  'w-full text-left bg-white rounded-2xl border shadow-sm p-4 transition-all hover:shadow-md',
                  selected?.id === r.id ? 'border-indigo-400 ring-2 ring-indigo-200' : 'border-gray-100',
                )}
              >
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-sm font-semibold text-gray-900">{r.title}</p>
                    <p className="text-xs text-gray-400 mt-0.5">{r.period}</p>
                  </div>
                  <span className={cn('text-xs px-2 py-0.5 rounded-full font-medium', STATUS_CONFIG[r.status]?.color || '')}>
                    {STATUS_CONFIG[r.status] ? t(`status.${r.status}`) : null}
                  </span>
                </div>
                {r.signoffs?.length > 0 && (
                  <div className="flex items-center gap-1 mt-2">
                    <Users className="w-3.5 h-3.5 text-gray-400" />
                    <span className="text-xs text-gray-500">
                      {t('signaturesCount', { signed: r.signoffs.filter((s: any) => s.signedAt).length, total: r.signoffs.length })}
                    </span>
                  </div>
                )}
              </button>
            ))}
          </div>

          {/* Detail */}
          {selected ? (
            <div className="lg:col-span-2 bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="bg-gray-50 border-b px-5 py-4 flex items-start justify-between">
                <div>
                  <h3 className="font-bold text-gray-900">{selected.title}</h3>
                  <p className="text-xs text-gray-500 mt-0.5">{selected.period}</p>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <span className={cn('text-xs px-2.5 py-1 rounded-full font-semibold', STATUS_CONFIG[selected.status]?.color || '')}>
                    {STATUS_CONFIG[selected.status] ? t(`status.${selected.status}`) : null}
                  </span>
                  <RecordGovernanceButton entityId={selected.id} entityName={selected.title} approvalType="BOARD_REPORT" raciType="BOARD_REPORT" />
                  {canWrite && selected.status === 'DRAFT' && (
                    <button
                      onClick={() => { setEditForm({ title: selected.title, period: selected.period, sections: selected.sections ?? [] }); setShowEdit(true); }}
                      className="flex items-center gap-1.5 text-xs text-indigo-600 hover:bg-indigo-50 px-3 py-1.5 rounded-xl font-medium"
                    >
                      <Edit2 className="w-3.5 h-3.5" /> {tc('edit')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => pdfMutation.mutate(selected.id)}
                    disabled={pdfMutation.isPending}
                    className="flex items-center gap-1.5 text-xs text-indigo-600 hover:bg-indigo-50 px-3 py-1.5 rounded-xl font-medium disabled:opacity-50"
                  >
                    {pdfMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5" />}
                    {t('downloadPdf')}
                  </button>
                </div>
              </div>

              <div className="p-5 space-y-5">
                {notice?.id === selected.id && (
                  <div
                    role={notice!.ok ? 'status' : 'alert'}
                    className={cn('rounded-xl border p-3 text-sm space-y-1',
                      notice!.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-amber-200 bg-amber-50 text-amber-900')}
                  >
                    {notice!.lines.map((line) => <p key={line}>{line}</p>)}
                  </div>
                )}
                {selected.frozen && <p className="text-xs text-gray-500">{t('frozenNote')}</p>}

                {/* Pack data stats */}
                {packStats.length > 0 && selected.frozen && <p className="text-xs text-gray-500 -mb-3">{t('liveFigures')}</p>}
                {packStats.length > 0 && (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {packStats.map(s => (
                      <div key={s.label} className={cn('rounded-xl p-3 text-center', s.bg)}>
                        <p className={cn('text-2xl font-black', s.color)}>{s.value}</p>
                        <p className="text-xs text-gray-500 mt-0.5">{s.label}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Signoffs */}
                {selected.signoffs?.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">{t('signatures')}</p>
                    <div className="space-y-2">
                      {selected.signoffs.map((s: any) => (
                        <div
                          key={s.id}
                          className={cn(
                            'flex items-center gap-3 p-3 rounded-xl',
                            s.signedAt ? 'bg-green-50 border border-green-100' : 'bg-gray-50 border border-gray-200',
                          )}
                        >
                          <div className={cn(
                            'w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0',
                            s.signedAt ? 'bg-green-500 text-white' : 'bg-gray-300 text-gray-600',
                          )}>
                            {s.signedAt ? '✓' : s.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-gray-900">{s.name}</p>
                            <p className="text-xs text-gray-500">{s.role} · {s.email}</p>
                          </div>
                          {s.signedAt ? (
                            <span className="text-xs text-green-600 font-medium">{formatDate(s.signedAt)}</span>
                          ) : s.email?.toLowerCase() === myEmail ? (
                            <button
                              onClick={() => signMutation.mutate(selected.id)}
                              disabled={signMutation.isPending}
                              className="flex items-center gap-1.5 bg-indigo-600 text-white px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50"
                            >
                              {signMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PenLine className="w-3.5 h-3.5" />}
                              {t('sign')}
                            </button>
                          ) : (
                            <span className="text-xs text-gray-400">{t('pending')}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {selected.signoffs?.length > 0 && <p className="text-xs text-gray-500">{t('signatureNature')}</p>}

                {canWrite && selected.status === 'PENDING_APPROVAL' && selected.signoffs?.some((s: any) => !s.signedAt) && (
                  <button
                    type="button"
                    onClick={() => resendMutation.mutate(selected.id)}
                    disabled={resendMutation.isPending}
                    className="flex items-center gap-1.5 border border-indigo-200 text-indigo-700 hover:bg-indigo-50 px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50"
                  >
                    {resendMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
                    {t('resend')}
                  </button>
                )}

                {canWrite && selected.status === 'PENDING_APPROVAL' && (
                  confirmWithdraw ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 space-y-2">
                      <p>{t('withdrawHint')}</p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => withdrawMutation.mutate(selected.id)}
                          disabled={withdrawMutation.isPending}
                          className="flex items-center gap-1.5 bg-amber-600 text-white px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50"
                        >
                          {withdrawMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          {t('withdrawConfirm')}
                        </button>
                        <button type="button" onClick={() => setConfirmWithdraw(false)} className="px-3 py-1.5 text-xs text-gray-600">
                          {tc('cancel')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button type="button" onClick={() => setConfirmWithdraw(true)} className="block text-xs text-gray-600 underline">
                      {t('withdraw')}
                    </button>
                  )
                )}

                {/* Request signoff */}
                {canWrite && selected.status === 'DRAFT' && (
                  <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-4 space-y-3">
                    <p className="text-sm font-semibold text-indigo-900">{t('requestSignoffTitle')}</p>
                    <p className="text-xs text-indigo-800/80">{t('signerEmailHint')}</p>
                    {signerForm.map((signer, i) => (
                      <div key={i} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input className={inp} value={signer.name}  onChange={e => setSignerForm(p => p.map((s, j) => j === i ? { ...s, name: e.target.value }  : s))} placeholder={t('signerName')}  />
                        <input className={inp} value={signer.email} onChange={e => setSignerForm(p => p.map((s, j) => j === i ? { ...s, email: e.target.value } : s))} placeholder={t('signerEmail')} />
                        <input className={inp} value={signer.role}  onChange={e => setSignerForm(p => p.map((s, j) => j === i ? { ...s, role: e.target.value }  : s))} placeholder={t('signerRole')} />
                      </div>
                    ))}
                    <div className="flex gap-2">
                      <button
                        onClick={() => setSignerForm(p => [...p, { name: '', email: '', role: '' }])}
                        className="text-xs text-indigo-600 hover:underline"
                      >
                        {t('addSigner')}
                      </button>
                      <button
                        onClick={() => requestSignoffMutation.mutate({ id: selected.id, signers: filledSigners })}
                        disabled={requestSignoffMutation.isPending || !signersReady}
                        className="ml-auto flex items-center gap-1.5 bg-indigo-600 text-white px-4 py-2 rounded-xl text-xs font-semibold"
                      >
                        {requestSignoffMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                        {t('sendForApproval')}
                      </button>
                    </div>
                    {filledSigners.length > 0 && !signersReady && <p className="text-xs text-amber-800">{t('incompleteSigner')}</p>}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="lg:col-span-2 bg-white rounded-2xl border border-gray-100 shadow-sm flex items-center justify-center py-20">
              <div className="text-center">
                <FileText className="w-10 h-10 text-gray-200 mx-auto mb-3" />
                <p className="text-gray-400 text-sm">{t('selectReport')}</p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ════════════════════════════════════════════════════════
          PRINT-ONLY: full summary (score + risks + frameworks)
      ════════════════════════════════════════════════════════ */}
      <div className="hidden print:block space-y-8 mt-8">
        <div className="page-break-inside-avoid">
          <h2 className="text-lg font-bold text-gray-900 border-b pb-2 mb-4">{t('tabs.risks')}</h2>
          {topRisks.length === 0 ? (
            <p className="text-sm text-gray-400">{t('noCriticalRisks')}</p>
          ) : (
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b bg-gray-50">
                  <th className="text-left py-2 px-3 font-semibold text-gray-600">{t('riskLevel.nível')}</th>
                  <th className="text-left py-2 px-3 font-semibold text-gray-600">{t('riskLevel.risco')}</th>
                  <th className="text-center py-2 px-3 font-semibold text-gray-600">{t('riskLevel.prob')}</th>
                  <th className="text-center py-2 px-3 font-semibold text-gray-600">{t('riskLevel.impacto')}</th>
                  <th className="text-left py-2 px-3 font-semibold text-gray-600">{t('riskLevel.responsável')}</th>
                </tr>
              </thead>
              <tbody>
                {topRisks.map((risk: any, i: number) => (
                  <tr key={i} className="border-b">
                    <td className="py-2 px-3">{t(`level.${risk.riskLevel}`)}</td>
                    <td className="py-2 px-3 font-medium">{risk.title ?? risk.name}</td>
                    <td className="py-2 px-3 text-center">{risk.likelihood ? tr(`likelihood.${risk.likelihood}`) : '—'}</td>
                    <td className="py-2 px-3 text-center">{risk.impact ? tr(`impact.${risk.impact}`) : '—'}</td>
                    <td className="py-2 px-3 text-gray-500">{resolveOwner(risk) ?? t('noOwner')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="page-break-inside-avoid">
          <h2 className="text-lg font-bold text-gray-900 border-b pb-2 mb-4">{t('conformFramework')}</h2>
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b bg-gray-50">
                <th className="text-left py-2 px-3 font-semibold text-gray-600">{t('framework')}</th>
                <th className="text-right py-2 px-3 font-semibold text-gray-600">{t('progress')}</th>
                <th className="text-right py-2 px-3 font-semibold text-gray-600">{t('phase')}</th>
              </tr>
            </thead>
            <tbody>
              {frameworkScores.map((fw: any) => (
                <tr key={fw.name} className="border-b">
                  <td className="py-2 px-3 font-medium">{fw.name}</td>
                  <td className="py-2 px-3 text-right">{fw.score}%</td>
                  <td className="py-2 px-3 text-right">
                    {t(`stage.${stage(fw.score)}`)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="page-break-inside-avoid">
          <h2 className="text-lg font-bold text-gray-900 border-b pb-2 mb-4">{t('tabs.actions')}</h2>
          {actionItems.length === 0 ? (
            <p className="text-sm text-gray-400">{t('noActions')}</p>
          ) : (
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b bg-gray-50">
                  <th className="text-left py-2 px-3 font-semibold text-gray-600">{t('col.priority')}</th>
                  <th className="text-left py-2 px-3 font-semibold text-gray-600">{t('col.description')}</th>
                  <th className="text-left py-2 px-3 font-semibold text-gray-600">{t('riskLevel.responsável')}</th>
                  <th className="text-left py-2 px-3 font-semibold text-gray-600">{t('col.due')}</th>
                </tr>
              </thead>
              <tbody>
                {actionItems.map((item, i) => (
                  <tr key={i} className="border-b">
                    <td className="py-2 px-3">{t(`priority.${item.priority}`)}</td>
                    <td className="py-2 px-3">{item.description}</td>
                    <td className="py-2 px-3 text-gray-500">{item.owner ?? '—'}</td>
                    <td className="py-2 px-3 text-gray-500">
                      {item.deadline ? format(new Date(item.deadline), 'dd/MM/yyyy') : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <p className="text-xs text-gray-400 text-center pt-4 border-t">
          {t('footer', { date: format(now, 'dd/MM/yyyy'), time: format(now, 'HH:mm') })}
        </p>
      </div>

      {/* ════════════════════════════════════════════════════════
          MODALS
      ════════════════════════════════════════════════════════ */}

      {/* Edit modal */}
      {showEdit && selected && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="border-b px-6 py-4 flex items-center justify-between">
              <h2 className="text-lg font-bold">{t('editReport')}</h2>
              <button onClick={() => setShowEdit(false)} className="p-2 hover:bg-gray-100 rounded-xl"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">{t('fieldTitle')}</label>
                <input className={inp} value={editForm.title} onChange={e => setEditForm(p => ({ ...p, title: e.target.value }))} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">{t('period')}</label>
                <input className={inp} value={editForm.period} onChange={e => setEditForm(p => ({ ...p, period: e.target.value }))} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-2">{t('sectionsToInclude')}</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {SECTIONS.map(key => (
                    <label
                      key={key}
                      className={cn(
                        'flex items-center gap-2 px-3 py-2 rounded-xl border cursor-pointer text-xs transition-colors',
                        editForm.sections.includes(key)
                          ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                          : 'bg-gray-50 border-gray-200 text-gray-600',
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={editForm.sections.includes(key)}
                        onChange={e => setEditForm(p => ({
                          ...p,
                          sections: e.target.checked ? [...p.sections, key] : p.sections.filter((x: string) => x !== key),
                        }))}
                        className="w-3.5 h-3.5"
                      />
                      {t(`sections.${key}`)}
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex gap-3">
                <button onClick={() => setShowEdit(false)} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm text-gray-600">{tc('cancel')}</button>
                <button
                  onClick={() => updateMutation.mutate(editForm)}
                  disabled={!editForm.title || !editForm.sections.length || updateMutation.isPending}
                  className="flex-1 flex items-center justify-center gap-2 bg-indigo-600 text-white py-2.5 rounded-xl text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
                >
                  {updateMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                  {t('saveChanges')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* New report modal */}
      {showNew && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="border-b px-6 py-4 flex items-center justify-between">
              <h2 className="text-lg font-bold">{t('newBoardPack')}</h2>
              <button onClick={() => setShowNew(false)} className="p-2 hover:bg-gray-100 rounded-xl"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">{t('fieldTitle')}</label>
                <input className={inp} value={newForm.title} onChange={e => setNewForm(p => ({ ...p, title: e.target.value }))} placeholder={t('titlePlaceholder')} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">{t('period')}</label>
                <input className={inp} value={newForm.period} onChange={e => setNewForm(p => ({ ...p, period: e.target.value }))} placeholder={t('periodPlaceholder')} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-2">{t('sectionsToInclude')}</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {SECTIONS.map(key => (
                    <label
                      key={key}
                      className={cn(
                        'flex items-center gap-2 px-3 py-2 rounded-xl border cursor-pointer text-xs transition-colors',
                        newForm.sections.includes(key)
                          ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                          : 'bg-gray-50 border-gray-200 text-gray-600',
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={newForm.sections.includes(key)}
                        onChange={e => setNewForm(p => ({
                          ...p,
                          sections: e.target.checked ? [...p.sections, key] : p.sections.filter(x => x !== key),
                        }))}
                        className="w-3.5 h-3.5"
                      />
                      {t(`sections.${key}`)}
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex gap-3">
                <button onClick={() => setShowNew(false)} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm text-gray-600">{tc('cancel')}</button>
                <button
                  onClick={() => createMutation.mutate({ ...newForm })}
                  disabled={!newForm.title || !newForm.sections.length || createMutation.isPending}
                  className="flex-1 flex items-center justify-center gap-2 bg-indigo-600 text-white py-2.5 rounded-xl text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
                >
                  {createMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
                  {t('createReport')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
