'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { intlLocale } from '@/i18n/format';
import { trustCenterApi } from '@/lib/api';
import { Calendar, CheckCircle2, Shield, FileText, Users, ClipboardCheck, Globe, Mail, AlertCircle } from 'lucide-react';
import { LoadProblem } from '../load-problem';
import { RiskSummary } from '../risk-summary';

function ScoreRing({ score, size = 80, color = '#2563eb' }: { score: number; size?: number; color?: string }) {
  const r = (size - 8) / 2;
  const circ = 2 * Math.PI * r;
  const dash = (score / 100) * circ;

  return (
    <svg width={size} height={size}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e5e7eb" strokeWidth={6} />
      <circle
        cx={size / 2} cy={size / 2} r={r}
        fill="none" stroke={color} strokeWidth={6}
        strokeDasharray={`${dash} ${circ}`}
        strokeLinecap="round"
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text
        x={size / 2} y={size / 2 + 5}
        textAnchor="middle" fontSize={18} fontWeight="700" fill="#111827"
      >
        {score}%
      </text>
    </svg>
  );
}

const FRAMEWORK_ICONS: Record<string, string> = {
  ISO27001: '🔒', ISO9001: '⭐', GDPR: '🇪🇺', NIS2: '🛡️',
  DORA: '🏦', RGPC: '📢', PAY_TRANSPARENCY: '⚖️',
};

const FRAMEWORK_COLORS: Record<string, string> = {
  ISO27001: 'from-blue-600 to-blue-800',
  ISO9001: 'from-amber-500 to-amber-700',
  GDPR: 'from-purple-600 to-purple-800',
  NIS2: 'from-teal-600 to-teal-800',
  DORA: 'from-orange-600 to-orange-800',
  RGPC: 'from-red-600 to-red-800',
  PAY_TRANSPARENCY: 'from-green-600 to-green-800',
};

export default function TrustCenterPage() {
  const t = useTranslations('trustCenter.public');
  const tSector = useTranslations('orgPage.industry');
  const dateLocale = intlLocale(useLocale());
  const { slug } = useParams<{ slug: string }>();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<'unavailable' | 'busy' | 'failed' | null>(null);

  useEffect(() => {
    if (!slug) return;
    trustCenterApi.getPublic(slug)
      .then(r => setData(r.data))
      .catch((e) => setError(e?.response?.status === 404 ? 'unavailable' : e?.response?.status === 429 ? 'busy' : 'failed'))
      .finally(() => setLoading(false));
  }, [slug]);

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-gray-500">{t('loading')}</p>
        </div>
      </div>
    );
  }

  if (error === 'busy' || error === 'failed') {
    return (
      <LoadProblem
        title={t(error === 'busy' ? 'busy' : 'loadError')}
        text={t(error === 'busy' ? 'busyText' : 'loadErrorText')}
        retry={t('retry')}
      />
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center max-w-md">
          <AlertCircle className="w-16 h-16 text-gray-300 mx-auto mb-4" />
          <h2 className="text-xl font-semibold text-gray-700 mb-2">{t('unavailable')}</h2>
          <p className="text-gray-500 text-sm">
            {t('unavailableText')}
          </p>
        </div>
      </div>
    );
  }

  const { organization: org, settings, stats, projects, updatedAt } = data;
  const accent = settings.accentColor || '#2563eb';

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Hero header */}
      <div
        className="py-16 px-6 text-white"
        style={{ background: `linear-gradient(135deg, ${accent}ee 0%, ${accent} 100%)` }}
      >
        <div className="max-w-4xl mx-auto">
          <div className="flex items-center gap-4 mb-8">
            {org.logoUrl ? (
              <img src={org.logoUrl} alt={org.name} className="h-12 rounded-lg bg-white/20 p-1" />
            ) : (
              <div className="w-12 h-12 bg-white/20 rounded-lg flex items-center justify-center text-2xl font-bold">
                {org.name[0]}
              </div>
            )}
            <div>
              <h1 className="text-3xl font-bold">{settings.customTitle || org.name}</h1>
              <p className="text-white/70 mt-0.5 flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5" />
                {org.industry ? (tSector.has(org.industry) ? tSector(org.industry) : org.industry) : t('organisation')} · {org.country}
              </p>
            </div>
          </div>

          {settings.customMessage && (
            <p className="text-white/85 text-lg max-w-2xl mb-8 leading-relaxed">
              {settings.customMessage}
            </p>
          )}

          {/* Overall score */}
          <div className="flex items-center gap-8">
            <div className="bg-white/15 backdrop-blur rounded-2xl p-6 flex items-center gap-5">
              <ScoreRing score={stats.overallScore} size={88} color="white" />
              <div>
                <p className="text-white font-bold text-lg">{t('overallScore')}</p>
                <p className="text-white/70 text-sm">{t('averageActive')}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {settings.showEvidence && (
                <div className="bg-white/15 backdrop-blur rounded-xl p-4 text-center">
                  <p className="text-2xl font-bold text-white">{stats.evidence}</p>
                  <p className="text-white/70 text-xs mt-0.5">{t('approvedEvidence')}</p>
                </div>
              )}
              {settings.showPolicies && (
                <div className="bg-white/15 backdrop-blur rounded-xl p-4 text-center">
                  <p className="text-2xl font-bold text-white">{stats.policies}</p>
                  <p className="text-white/70 text-xs mt-0.5">{t('activePolicies')}</p>
                </div>
              )}
              {settings.showAudits && (
                <div className="bg-white/15 backdrop-blur rounded-xl p-4 text-center">
                  <p className="text-2xl font-bold text-white">{stats.audits}</p>
                  <p className="text-white/70 text-xs mt-0.5">{t('auditsDone')}</p>
                </div>
              )}
              {settings.showVendors && (
                <div className="bg-white/15 backdrop-blur rounded-xl p-4 text-center">
                  <p className="text-2xl font-bold text-white">{stats.vendors}</p>
                  <p className="text-white/70 text-xs mt-0.5">{t('vendorsAssessed')}</p>
                </div>
              )}
              {typeof stats.controlsImplemented === 'number' && (
                <div className="bg-white/15 backdrop-blur rounded-xl p-4 text-center">
                  <p className="text-2xl font-bold text-white">{stats.controlsImplemented}</p>
                  <p className="text-white/70 text-xs mt-0.5">{t('controlsImplemented')}</p>
                </div>
              )}
              {typeof stats.risks === 'number' && (
                <div className="bg-white/15 backdrop-blur rounded-xl p-4 text-center">
                  <p className="text-2xl font-bold text-white">{stats.risks}</p>
                  <p className="text-white/70 text-xs mt-0.5">{t('risksRecorded')}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Body */}
      <div className="max-w-4xl mx-auto px-6 py-12 space-y-10">

        {/* Frameworks */}
        {settings.showFrameworks && projects.length > 0 && (
          <section>
            <h2 className="text-xl font-bold text-gray-900 mb-6 flex items-center gap-2">
              <Shield className="w-5 h-5" style={{ color: accent }} />
              {t('frameworksTitle')}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {projects.map((p: any) => {
                const fcode = p.framework?.code?.replace(/[^A-Z0-9]/g, '') || '';
                const gradClass = FRAMEWORK_COLORS[fcode] || 'from-gray-600 to-gray-800';
                const icon = FRAMEWORK_ICONS[fcode] || '📋';
                return (
                  <div key={p.id} className="bg-white border border-gray-100 rounded-2xl overflow-hidden shadow-sm">
                    <div className={`bg-gradient-to-r ${gradClass} p-4 flex items-center gap-3`}>
                      <span className="text-2xl">{icon}</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-white font-bold truncate">{p.framework?.name || p.name}</p>
                        <p className="text-white/70 text-xs">{p.framework?.code}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-white text-2xl font-bold">{p.complianceScore}%</p>
                      </div>
                    </div>
                    <div className="p-4">
                      <div className="w-full bg-gray-100 rounded-full h-2 mb-3">
                        <div
                          className="h-2 rounded-full transition-all"
                          style={{
                            width: `${p.complianceScore}%`,
                            background: accent,
                          }}
                        />
                      </div>
                      <div className="flex items-center justify-between">
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                          p.complianceScore >= 80 ? 'bg-green-100 text-green-700' :
                          p.complianceScore >= 50 ? 'bg-amber-100 text-amber-700' :
                          'bg-red-100 text-red-700'
                        }`}>
                          {t(p.complianceScore >= 80 ? 'inCompliance' :
                             p.complianceScore >= 50 ? 'inProgress' : 'initial')}
                        </span>
                        {p.targetDate && (
                          <span className="text-xs text-gray-400">
                            {t('target', { date: new Date(p.targetDate).toLocaleDateString(dateLocale) })}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Last audit */}
        {settings.showAudits && stats.lastAudit && (
          <section>
            <h2 className="text-xl font-bold text-gray-900 mb-4 flex items-center gap-2">
              <ClipboardCheck className="w-5 h-5" style={{ color: accent }} />
              {t('lastAudit')}
            </h2>
            <div className="bg-white border border-gray-100 rounded-2xl p-6 shadow-sm flex items-center gap-6">
              <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center flex-shrink-0">
                <Calendar className="w-6 h-6 text-gray-500" />
              </div>
              <div>
                <p className="font-semibold text-gray-900">{stats.lastAudit.title}</p>
                <p className="text-sm text-gray-500 mt-0.5">
                  {t('completedOn', { date: new Date(stats.lastAudit.completedAt).toLocaleDateString(dateLocale, {
                    day: 'numeric', month: 'long', year: 'numeric',
                  }) })}
                </p>
              </div>
            </div>
          </section>
        )}

        {/* What's verified */}
        <section>
          <h2 className="text-xl font-bold text-gray-900 mb-6 flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5" style={{ color: accent }} />
            {t('verifiedTitle')}
          </h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              settings.showFrameworks && { icon: Shield, label: t('activeFrameworks'), value: projects.length },
              settings.showEvidence && { icon: FileText, label: t('evidence'), value: stats.evidence },
              settings.showPolicies && { icon: ClipboardCheck, label: t('policies'), value: stats.policies },
              settings.showAudits && { icon: Users, label: t('audits'), value: stats.audits },
              typeof stats.controlsImplemented === 'number' && { icon: CheckCircle2, label: t('controlsImplemented'), value: stats.controlsImplemented },
            ].filter(Boolean).map((item: any) => {
              const Icon = item.icon;
              return (
                <div key={item.label} className="bg-white border border-gray-100 rounded-2xl p-5 text-center shadow-sm">
                  <div className="w-10 h-10 rounded-full mx-auto mb-3 flex items-center justify-center"
                    style={{ backgroundColor: `${accent}15` }}
                  >
                    <Icon className="w-5 h-5" style={{ color: accent }} />
                  </div>
                  <p className="text-2xl font-bold text-gray-900">{item.value}</p>
                  <p className="text-xs text-gray-500 mt-0.5">{item.label}</p>
                </div>
              );
            })}
          </div>
        </section>

        {stats.riskSummary && <RiskSummary totals={stats.riskSummary} t={t} />}

        {/* Contact */}
        {settings.contactEmail && (
          <section className="bg-white border border-gray-100 rounded-2xl p-8 text-center shadow-sm">
            <h2 className="text-xl font-bold text-gray-900 mb-2">{t('questions')}</h2>
            <p className="text-gray-500 mb-4 text-sm">
              {t('contactOwner')}
            </p>
            <a
              href={`mailto:${settings.contactEmail}`}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-white font-medium hover:opacity-90 transition-opacity"
              style={{ background: accent }}
            >
              <Mail className="w-4 h-4" />
              {settings.contactEmail}
            </a>
          </section>
        )}

        {/* Footer */}
        <footer className="text-center pt-4 pb-8 border-t border-gray-200">
          <p className="text-xs text-gray-400">
            {t('lastUpdate', { date: new Date(updatedAt).toLocaleDateString(dateLocale) })} ·{' '}
            {t('poweredBy')}{' '}
            <a href="https://icomply.pt" className="text-blue-600 hover:underline font-medium">
              iComply
            </a>
            {' '}— {t('platform')}
          </p>
        </footer>
      </div>
    </div>
  );
}
