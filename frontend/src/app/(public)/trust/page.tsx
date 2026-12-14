import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TrustCenterAuthRedirect, CopyLinkButton } from './trust-center-client';
import { LoadProblem } from './load-problem';
import { RiskSummary, type RiskTotals } from './risk-summary';
import { serverTranslator } from '@/i18n/server-translator';
import { intlLocale } from '@/i18n/format';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await serverTranslator('trustCenter.public');
  return { title: t('metaTitle'), description: t('metaDescription') };
}

type Translator = Awaited<ReturnType<typeof serverTranslator>>['t'];

// ─── Types ────────────────────────────────────────────────────────────────────

interface TrustProject {
  id: string;
  name: string;
  framework: { id: string; name: string; code: string; description: string } | null;
  complianceScore: number;
  status: string;
  targetDate: string | null;
}

interface TrustData {
  organization: {
    name: string;
    slug: string;
    industry: string | null;
    country: string | null;
    website: string | null;
    logoUrl: string | null;
  };
  settings: {
    customTitle: string | null;
    customMessage: string | null;
    contactEmail: string | null;
    accentColor: string | null;
    showFrameworks: boolean;
    showEvidence: boolean;
    showAudits: boolean;
    showPolicies: boolean;
    showVendors: boolean;
    showRisks: boolean;
  };
  // null: the organisation hid that section, or (controls) records no controls at all.
  stats: {
    overallScore: number;
    controlsImplemented: number | null;
    evidence: number | null;
    audits: number | null;
    policies: number | null;
    vendors: number | null;
    risks?: number | null;
  riskSummary?: RiskTotals | null;
    lastAudit: { completedAt: string; title: string } | null;
  };
  projects: TrustProject[];
  updatedAt: string;
}

// ─── Demo / placeholder data ──────────────────────────────────────────────────

const demoData = (t: Translator): TrustData => ({
  organization: {
    name: t('demo.orgName'),
    slug: 'exemplo',
    industry: t('demo.industry'),
    country: 'Portugal', // i18n-ignore
    website: 'https://exemplo.pt',
    logoUrl: null,
  },
  settings: {
    customTitle: null,
    customMessage: t('demo.message'),
    contactEmail: 'compliance@exemplo.pt',
    accentColor: '#2563eb',
    showFrameworks: true,
    showEvidence: true,
    showAudits: true,
    showPolicies: true,
    showVendors: false,
    showRisks: false,
  },
  stats: {
    overallScore: 87,
    controlsImplemented: 142,
    evidence: 89,
    audits: 4,
    policies: 12,
    vendors: 0,
    lastAudit: {
      title: t('demo.auditTitle'),
      completedAt: '2026-03-15T10:00:00Z',
    },
  },
  projects: [
    {
      id: '1',
      name: t('demo.isoProject'),
      framework: { id: '1', name: 'ISO 27001', code: 'ISO27001', description: t('demo.isoDesc') },
      complianceScore: 92,
      status: 'ACTIVE',
      targetDate: null,
    },
    {
      id: '2',
      name: t('demo.gdprProject'),
      framework: { id: '2', name: t('demo.gdprName'), code: 'GDPR', description: t('demo.gdprDesc') },
      complianceScore: 88,
      status: 'ACTIVE',
      targetDate: null,
    },
    {
      id: '3',
      name: t('demo.nis2Project'),
      framework: { id: '3', name: 'NIS2', code: 'NIS2', description: t('demo.nis2Desc') },
      complianceScore: 71,
      status: 'ACTIVE',
      targetDate: '2026-12-31T00:00:00Z',
    },
    {
      id: '4',
      name: t('demo.doraProject'),
      framework: { id: '4', name: 'DORA', code: 'DORA', description: t('demo.doraDesc') },
      complianceScore: 45,
      status: 'ACTIVE',
      targetDate: '2027-01-17T00:00:00Z',
    },
  ],
  updatedAt: '2026-06-01T08:00:00Z',
});

const DEMO_POLICIES = [
  { key: 'policySecurity', version: '3.2', updated: '2026-05-01', status: 'PUBLISHED' },
  { key: 'policyData', version: '2.1', updated: '2026-04-15', status: 'PUBLISHED' },
  { key: 'policyContinuity', version: '1.0', updated: '2026-03-10', status: 'PUBLISHED' },
  { key: 'policyRisk', version: '1.5', updated: '2026-02-20', status: 'IN_REVIEW' },
  { key: 'policyAccess', version: '2.0', updated: '2026-01-08', status: 'PUBLISHED' },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

const FRAMEWORK_COLORS: Record<string, string> = {
  ISO27001: 'from-blue-600 to-blue-800',
  ISO9001: 'from-amber-500 to-amber-700',
  GDPR: 'from-purple-600 to-purple-800',
  NIS2: 'from-teal-600 to-teal-800',
  DORA: 'from-orange-600 to-orange-800',
  RGPC: 'from-red-600 to-red-800',
  PAY_TRANSPARENCY: 'from-green-600 to-green-800',
};

function scoreColor(score: number): string {
  if (score >= 80) return '#16a34a'; // green-600
  if (score >= 50) return '#d97706'; // amber-600
  return '#dc2626'; // red-600
}

function frameworkStatusKey(score: number): string {
  if (score >= 80) return 'compliant';
  if (score >= 50) return 'inProgress';
  return 'started';
}

function frameworkStatusClass(score: number): string {
  if (score >= 80) return 'bg-green-100 text-green-700';
  if (score >= 50) return 'bg-amber-100 text-amber-700';
  return 'bg-blue-100 text-blue-700';
}

function formatDate(iso: string, dateLocale: string): string {
  return new Date(iso).toLocaleDateString(dateLocale, { day: 'numeric', month: 'long', year: 'numeric' });
}

// ─── Sub-components (all server-side, no state) ───────────────────────────────

function ScoreGauge({ score, accent, t }: { score: number; accent: string; t: Translator }) {
  const size = 120;
  const strokeW = 10;
  const r = (size - strokeW) / 2;
  const circ = 2 * Math.PI * r;
  const dash = (score / 100) * circ;
  const color = scoreColor(score);

  return (
    <svg width={size} height={size} aria-label={t('scoreLabel', { score })}>
      <circle
        cx={size / 2} cy={size / 2} r={r}
        fill="none" stroke="#e5e7eb" strokeWidth={strokeW}
      />
      <circle
        cx={size / 2} cy={size / 2} r={r}
        fill="none" stroke={color} strokeWidth={strokeW}
        strokeDasharray={`${dash} ${circ}`}
        strokeLinecap="round"
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text
        x={size / 2} y={size / 2 - 6}
        textAnchor="middle" fontSize={26} fontWeight="700" fill="#111827"
      >
        {score}%
      </text>
      <text
        x={size / 2} y={size / 2 + 14}
        textAnchor="middle" fontSize={11} fill="#6b7280"
      >
        {t('complianceWord')}
      </text>
    </svg>
  );
}

function StatCard({ value, label, color = '#2563eb' }: { value: number | string; label: string; color?: string }) {
  return (
    <div className="bg-white border border-gray-100 rounded-2xl p-5 text-center shadow-sm">
      <p className="text-3xl font-bold text-gray-900">{value}</p>
      <p className="text-xs text-gray-500 mt-1">{label}</p>
    </div>
  );
}

function FrameworkCard({ project, accent, t, dateLocale }: { project: TrustProject; accent: string; t: Translator; dateLocale: string }) {
  const code = project.framework?.code?.replace(/[^A-Z0-9]/g, '') ?? '';
  const gradClass = FRAMEWORK_COLORS[code] ?? 'from-gray-600 to-gray-800';
  const score = project.complianceScore;

  return (
    <div className="bg-white border border-gray-100 rounded-2xl overflow-hidden shadow-sm">
      <div className={`bg-gradient-to-r ${gradClass} p-5 flex items-start justify-between`}>
        <div className="min-w-0 flex-1">
          <p className="text-white font-bold text-lg leading-tight truncate">
            {project.framework?.name ?? project.name}
          </p>
          {project.framework?.code && (
            <p className="text-white/60 text-xs mt-0.5">{project.framework.code}</p>
          )}
        </div>
        <span className="text-white text-2xl font-extrabold ml-4 flex-shrink-0">{score}%</span>
      </div>
      <div className="p-4">
        <div className="w-full bg-gray-100 rounded-full h-2 mb-3">
          <div
            className="h-2 rounded-full"
            style={{ width: `${score}%`, backgroundColor: scoreColor(score) }}
          />
        </div>
        <div className="flex items-center justify-between">
          <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${frameworkStatusClass(score)}`}>
            {t(frameworkStatusKey(score))}
          </span>
          {project.targetDate && (
            <span className="text-xs text-gray-400">
              {t('target', { date: new Date(project.targetDate).toLocaleDateString(dateLocale) })}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function PolicyRow({ policy, t, dateLocale }: { policy: typeof DEMO_POLICIES[number]; t: Translator; dateLocale: string }) {
  const published = policy.status === 'PUBLISHED';
  return (
    <tr className="border-t border-gray-50">
      <td className="py-3 pr-4 text-sm font-medium text-gray-900">{t(`demo.${policy.key}`)}</td>
      <td className="py-3 px-4 text-sm text-gray-500 whitespace-nowrap">v{policy.version}</td>
      <td className="py-3 px-4 text-sm text-gray-500 whitespace-nowrap">
        {new Date(policy.updated).toLocaleDateString(dateLocale)}
      </td>
      <td className="py-3 pl-4 whitespace-nowrap">
        <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${
          published ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
        }`}>
          {t(published ? 'published' : 'inReview')}
        </span>
      </td>
    </tr>
  );
}

// ─── Fetch helper ─────────────────────────────────────────────────────────────

// unavailable: no public Trust Center at that address. busy: too many requests right now.
// failed: we could not find out. The last two clear by trying again.
type TrustError = 'unavailable' | 'busy' | 'failed';
type TrustResult = { data: TrustData } | { error: TrustError };

async function fetchTrustData(slug: string, locale: string): Promise<TrustResult> {
  try {
    // NEXT_PUBLIC_API_URL already ends in /api/v1
    const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
    const res = await fetch(`${baseUrl}/trust-center/public/${encodeURIComponent(slug)}`, {
      headers: { 'Accept-Language': locale },
      // Never cached: Next keeps the last 200 when a later answer is 404, so a page taken off the
      // public (switched off, add-on gone) would go on showing the organisation's data.
      cache: 'no-store',
    });
    if (res.status === 404) return { error: 'unavailable' };
    if (res.status === 429) return { error: 'busy' };
    if (!res.ok) return { error: 'failed' };
    return { data: await res.json() };
  } catch {
    return { error: 'failed' };
  }
}

/** A real organisation was asked for and there is nothing to show: never the demo in its place. */
function TrustProblem({ error, t }: { error: TrustError; t: Translator }) {
  if (error !== 'unavailable') {
    return (
      <LoadProblem
        title={t(error === 'busy' ? 'busy' : 'loadError')}
        text={t(error === 'busy' ? 'busyText' : 'loadErrorText')}
        retry={t('retry')}
      />
    );
  }
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-6">
      <div className="text-center max-w-md" role="alert">
        <h1 className="text-xl font-semibold text-gray-700 mb-2">{t('unavailable')}</h1>
        <p className="text-gray-500 text-sm">{t('unavailableText')}</p>
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

interface PageProps {
  searchParams: Promise<{ org?: string }>;
}

export default async function TrustCenterPublicPage({ searchParams }: PageProps) {
  const resolvedSearchParams = await searchParams;
  const slug = resolvedSearchParams?.org ?? '';
  const { t, locale } = await serverTranslator('trustCenter.public');
  const dateLocale = intlLocale(locale);
  const { t: tSector } = await serverTranslator('orgPage.industry');
  const result = slug ? await fetchTrustData(slug, locale) : null;
  if (result && 'error' in result) return <TrustProblem error={result.error} t={t} />;

  // The demo is only for the address without ?org=
  const isDemo = !result;
  const data: TrustData = result ? result.data : demoData(t);

  const { organization: org, settings, stats, projects, updatedAt } = data;
  const accent = settings.accentColor ?? '#2563eb';
  const title = settings.customTitle ?? org.name;

  // Framework count from projects (the API sends none when the section is hidden, so the card goes too)
  const frameworkCount = projects.length;
  const controlsCount = stats.controlsImplemented;
  const showControls = typeof controlsCount === 'number';
  const policyCount = stats.policies ?? 0;

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Auth redirect — client component, runs on client only */}
      <Suspense fallback={null}>
        <TrustCenterAuthRedirect />
      </Suspense>

      {/* ── Demo banner ── */}
      {isDemo && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 text-center">
          <p className="text-sm text-amber-800">
            {t.rich('demoMode', {
              strong: (chunks) => <span className="font-semibold">{chunks}</span>,
              code: (chunks) => <code className="bg-amber-100 px-1 rounded text-xs font-mono">{chunks}</code>,
            })}
          </p>
        </div>
      )}

      {/* ── Hero ── */}
      <div
        className="py-14 px-6"
        style={{ background: `linear-gradient(135deg, ${accent}f0 0%, ${accent} 100%)` }}
      >
        <div className="max-w-5xl mx-auto">

          {/* iComply branding + org logo */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6 mb-10">
            <div className="flex items-center gap-4">
              {org.logoUrl ? (
                <img
                  src={org.logoUrl}
                  alt={org.name}
                  className="h-14 w-14 rounded-xl object-contain bg-white/20 p-1.5"
                />
              ) : (
                <div
                  className="h-14 w-14 rounded-xl flex items-center justify-center text-2xl font-extrabold text-white"
                  style={{ background: 'rgba(255,255,255,0.2)' }}
                >
                  {org.name.charAt(0)}
                </div>
              )}
              <div>
                <h1 className="text-3xl font-extrabold text-white leading-tight">{title}</h1>
                <p className="text-white/70 text-sm mt-0.5">
                  {t('name')}
                  {org.industry && ` · ${tSector.has(org.industry) ? tSector(org.industry) : org.industry}`}
                  {org.country && ` · ${org.country}`}
                </p>
              </div>
            </div>
            <div className="flex flex-col items-end gap-2 self-start sm:self-auto">
              <div className="flex items-center gap-2 bg-white/10 rounded-xl px-4 py-2">
                <svg className="w-4 h-4 text-white/70" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
                  <path fillRule="evenodd" d="M10 1a4.5 4.5 0 00-4.5 4.5V9H5a2 2 0 00-2 2v6a2 2 0 002 2h10a2 2 0 002-2v-6a2 2 0 00-2-2h-.5V5.5A4.5 4.5 0 0010 1zm3 8V5.5a3 3 0 10-6 0V9h6z" clipRule="evenodd"/>
                </svg>
                <span className="text-white/80 text-xs">{t('lastUpdate', { date: formatDate(updatedAt, dateLocale) })}</span>
              </div>
              <CopyLinkButton accent={accent} />
            </div>
          </div>

          {settings.customMessage && (
            <p className="text-white/85 text-base max-w-2xl mb-10 leading-relaxed">
              {settings.customMessage}
            </p>
          )}

          {/* Score gauge + quick stats */}
          <div className="flex flex-col sm:flex-row items-start gap-6">
            <div className="bg-white rounded-2xl p-6 flex items-center gap-6 shadow-md flex-shrink-0">
              <ScoreGauge score={stats.overallScore} accent={accent} t={t} />
              <div>
                <p className="text-gray-900 font-bold text-base">{t('overallScore')}</p>
                <p className="text-gray-500 text-xs mt-0.5">{t('averageActive')}</p>
                <div className="mt-3 flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: scoreColor(stats.overallScore) }}
                  />
                  <span className="text-xs font-medium" style={{ color: scoreColor(stats.overallScore) }}>
                    {t(stats.overallScore >= 80 ? 'excellent' : stats.overallScore >= 50 ? 'inProgress' : 'needsAttention')}
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 flex-1 w-full">
              {settings.showFrameworks && (
                <div className="bg-white/15 backdrop-blur rounded-xl p-4 text-center">
                  <p className="text-2xl font-extrabold text-white">{frameworkCount}</p>
                  <p className="text-white/70 text-xs mt-0.5">{t('activeFrameworks')}</p>
                </div>
              )}
              {showControls && (
                <div className="bg-white/15 backdrop-blur rounded-xl p-4 text-center">
                  <p className="text-2xl font-extrabold text-white">{controlsCount}</p>
                  <p className="text-white/70 text-xs mt-0.5">{t('controlsImplemented')}</p>
                </div>
              )}
              {settings.showEvidence && (
                <div className="bg-white/15 backdrop-blur rounded-xl p-4 text-center">
                  <p className="text-2xl font-extrabold text-white">{stats.evidence}</p>
                  <p className="text-white/70 text-xs mt-0.5">{t('evidenceVerified')}</p>
                </div>
              )}
              {settings.showPolicies && (
                <div className="bg-white/15 backdrop-blur rounded-xl p-4 text-center">
                  <p className="text-2xl font-extrabold text-white">{stats.policies}</p>
                  <p className="text-white/70 text-xs mt-0.5">{t('activePolicies')}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ── Body ── */}
      <div className="max-w-5xl mx-auto px-6 py-12 space-y-12">

        {/* Stats row */}
        <section>
          <h2 className="text-lg font-bold text-gray-900 mb-5">{t('summary')}</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard value={`${stats.overallScore}%`} label={t('generalScore')} color={accent} />
            {settings.showFrameworks && (
              <StatCard value={frameworkCount} label={t('activeFrameworksStat')} color={accent} />
            )}
            {showControls && (
              <StatCard value={controlsCount} label={t('controlsImplemented')} color={accent} />
            )}
            {settings.showEvidence && (
              <StatCard value={stats.evidence ?? 0} label={t('evidenceVerified')} color={accent} />
            )}
            {typeof stats.audits === 'number' && settings.showAudits && (
              <StatCard value={stats.audits} label={t('auditsDone')} color={accent} />
            )}
            {typeof stats.vendors === 'number' && settings.showVendors && (
              <StatCard value={stats.vendors} label={t('vendorsAssessed')} color={accent} />
            )}
            {typeof stats.risks === 'number' && (
              <StatCard value={stats.risks} label={t('risksRecorded')} color={accent} />
            )}
          </div>
        </section>

        {stats.riskSummary && <RiskSummary totals={stats.riskSummary} t={t} />}

        {/* Active Frameworks */}
        {settings.showFrameworks && projects.length > 0 && (
          <section>
            <h2 className="text-lg font-bold text-gray-900 mb-5 flex items-center gap-2">
              <svg className="w-5 h-5" style={{ color: accent }} viewBox="0 0 20 20" fill="currentColor" aria-hidden>
                <path fillRule="evenodd" d="M10 1.944A11.954 11.954 0 012.166 5C2.056 5.649 2 6.319 2 7c0 5.225 3.34 9.67 8 11.317C14.66 16.67 18 12.225 18 7c0-.682-.057-1.35-.166-2.001A11.954 11.954 0 0110 1.944zM11 14a1 1 0 11-2 0 1 1 0 012 0zm0-7a1 1 0 10-2 0v3a1 1 0 102 0V7z" clipRule="evenodd"/>
              </svg>
              {t('activeFrameworksTitle')}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {projects.map((p) => (
                <FrameworkCard key={p.id} project={p} accent={accent} t={t} dateLocale={dateLocale} />
              ))}
            </div>
          </section>
        )}

        {/* Recent Policies */}
        {settings.showPolicies && (isDemo || policyCount > 0) && (
          <section>
            <h2 className="text-lg font-bold text-gray-900 mb-5 flex items-center gap-2">
              <svg className="w-5 h-5" style={{ color: accent }} viewBox="0 0 20 20" fill="currentColor" aria-hidden>
                <path fillRule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4zm2 6a1 1 0 011-1h6a1 1 0 110 2H7a1 1 0 01-1-1zm1 3a1 1 0 100 2h6a1 1 0 100-2H7z" clipRule="evenodd"/>
              </svg>
              {t('recentPolicies')}
            </h2>
            {isDemo ? (
            <div className="bg-white border border-gray-100 rounded-2xl shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="bg-gray-50">
                      <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-5 py-3">
                        {t('colPolicy')}
                      </th>
                      <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-4 py-3 whitespace-nowrap">
                        {t('colVersion')}
                      </th>
                      <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-4 py-3 whitespace-nowrap">
                        {t('colUpdate')}
                      </th>
                      <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-5 py-3">
                        {t('colStatus')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {DEMO_POLICIES.slice(0, 5).map((p) => (
                      <PolicyRow key={p.key} policy={p} t={t} dateLocale={dateLocale} />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            ) : (
            <div className="bg-white border border-gray-100 rounded-2xl p-6 shadow-sm text-center text-gray-500 text-sm">
              {t.rich('approvedPolicies', {
                count: policyCount,
                strong: (chunks) => <span className="font-semibold text-gray-700">{chunks}</span>,
              })}
            </div>
            )}
          </section>
        )}

        {/* Last audit */}
        {settings.showAudits && stats.lastAudit && (
          <section>
            <h2 className="text-lg font-bold text-gray-900 mb-5 flex items-center gap-2">
              <svg className="w-5 h-5" style={{ color: accent }} viewBox="0 0 20 20" fill="currentColor" aria-hidden>
                <path fillRule="evenodd" d="M6.267 3.455a3.066 3.066 0 001.745-.723 3.066 3.066 0 013.976 0 3.066 3.066 0 001.745.723 3.066 3.066 0 012.812 2.812c.051.643.304 1.254.723 1.745a3.066 3.066 0 010 3.976 3.066 3.066 0 00-.723 1.745 3.066 3.066 0 01-2.812 2.812 3.066 3.066 0 00-1.745.723 3.066 3.066 0 01-3.976 0 3.066 3.066 0 00-1.745-.723 3.066 3.066 0 01-2.812-2.812 3.066 3.066 0 00-.723-1.745 3.066 3.066 0 010-3.976 3.066 3.066 0 00.723-1.745 3.066 3.066 0 012.812-2.812zm7.44 5.252a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"/>
              </svg>
              {t('lastAuditCompleted')}
            </h2>
            <div className="bg-white border border-gray-100 rounded-2xl p-6 shadow-sm flex flex-col sm:flex-row sm:items-center gap-5">
              <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center flex-shrink-0">
                <svg className="w-6 h-6 text-gray-500" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
                  <path fillRule="evenodd" d="M6 2a1 1 0 00-1 1v1H4a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V6a2 2 0 00-2-2h-1V3a1 1 0 10-2 0v1H7V3a1 1 0 00-1-1zm0 5a1 1 0 000 2h8a1 1 0 100-2H6z" clipRule="evenodd"/>
                </svg>
              </div>
              <div className="flex-1">
                <p className="font-semibold text-gray-900">{stats.lastAudit.title}</p>
                <p className="text-sm text-gray-500 mt-0.5">
                  {t('completedOn', { date: formatDate(stats.lastAudit.completedAt, dateLocale) })}
                </p>
              </div>
            </div>
          </section>
        )}

        {/* Contact */}
        {settings.contactEmail && (
          <section className="bg-white border border-gray-100 rounded-2xl p-8 text-center shadow-sm">
            <h2 className="text-xl font-bold text-gray-900 mb-2">{t('questions')}</h2>
            <p className="text-gray-500 mb-5 text-sm max-w-sm mx-auto">
              {t('contactOwner')}
            </p>
            <a
              href={`mailto:${settings.contactEmail}`}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-white font-medium hover:opacity-90 transition-opacity"
              style={{ background: accent }}
            >
              <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
                <path d="M2.003 5.884L10 9.882l7.997-3.998A2 2 0 0016 4H4a2 2 0 00-1.997 1.884z"/>
                <path d="M18 8.118l-8 4-8-4V14a2 2 0 002 2h12a2 2 0 002-2V8.118z"/>
              </svg>
              {settings.contactEmail}
            </a>
          </section>
        )}

        {/* Footer */}
        <footer className="text-center pt-6 pb-4 border-t border-gray-200">
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2 text-xs text-gray-400">
            <span>{t('verifiedBy')}</span>
            <a
              href="https://icomply.pt"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-blue-600 hover:underline"
            >
              iComply OS{/* i18n-ignore */}
            </a>
            <span className="hidden sm:inline">·</span>
            <span>{t('platform')}</span>
            <span className="hidden sm:inline">·</span>
            <span>© {new Date().getFullYear()}</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
