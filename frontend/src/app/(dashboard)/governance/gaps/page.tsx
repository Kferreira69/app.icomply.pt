'use client';

import { useTranslations } from 'next-intl';
import { useState, useEffect } from 'react';
import { Zap, AlertTriangle, TrendingUp, Target, BarChart2 } from 'lucide-react';
import { unifiedControlsApi } from '@/lib/api';

const DOMAIN_LABEL: Record<string, string> = {
  SECURITY:       'domainGovernance.SECURITY',
  PRIVACY:        'domainGovernance.PRIVACY',
  AI_GOVERNANCE:  'domainGovernance.AI_GOVERNANCE',
  ETHICS_SPEAKUP: 'domainGovernance.ETHICS_SPEAKUP',
  WORKFORCE:      'domain.WORKFORCE',
  THIRD_PARTY:    'domainGovernance.THIRD_PARTY',
};

const CONTROL_STATUSES = ['NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IMPLEMENTED', 'VERIFIED', 'NOT_APPLICABLE', 'GAP'];

const STATUS_COLOR: Record<string, string> = {
  NOT_STARTED: 'text-red-400 bg-red-900/30 border-red-700/40',
  PLANNED:     'text-yellow-400 bg-yellow-900/30 border-yellow-700/40',
};

export default function GapImpactPage() {
  const t = useTranslations('governanceHub');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    unifiedControlsApi.gapImpact()
      .then(r => setData(r.data))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="p-6 flex items-center justify-center h-96 text-gray-500">
        {t('analysingGaps')}
      </div>
    );
  }

  const gaps: any[]     = data?.gaps || [];
  const fwImpact: any[] = data?.frameworkImpact || [];
  const totalGaps       = data?.totalGaps ?? gaps.length;

  if (totalGaps === 0) {
    return (
      <div className="p-6">
        <div className="flex items-center gap-2 mb-6">
          <Zap className="w-6 h-6 text-rose-400" />
          <h1 className="text-2xl font-bold text-white">{t('gapAnalysisTitle')}</h1>
        </div>
        <div className="flex flex-col items-center justify-center h-64 text-center">
          <Target className="w-12 h-12 text-green-700 mb-4" />
          <p className="text-green-400 font-medium">{t('noGaps')}</p>
          <p className="text-gray-500 text-sm mt-1">{t('noGapsDesc')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center gap-2">
        <Zap className="w-6 h-6 text-rose-400" />
        <div>
          <h1 className="text-2xl font-bold text-white">{t('gapAnalysisTitle')}</h1>
          <p className="text-gray-400 text-sm">{t('gapAnalysisSubtitle')}</p>
        </div>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        <div className="bg-red-900/20 border border-red-700/30 rounded-xl p-4">
          <p className="text-xs text-gray-400 mb-1">{t('totalGaps')}</p>
          <p className="text-3xl font-bold text-red-400">{totalGaps}</p>
        </div>
        <div className="bg-orange-900/20 border border-orange-700/30 rounded-xl p-4">
          <p className="text-xs text-gray-400 mb-1">{t('frameworksAffected')}</p>
          <p className="text-3xl font-bold text-orange-400">{fwImpact.length}</p>
        </div>
        <div className="bg-gray-800/50 border border-gray-700/50 rounded-xl p-4">
          <p className="text-xs text-gray-400 mb-1">{t('exposures')}</p>
          <p className="text-3xl font-bold text-white">
            {fwImpact.reduce((s: number, f: any) => s + f.gapCount, 0)}
          </p>
        </div>
      </div>

      {/* Framework impact bar chart */}
      {fwImpact.length > 0 && (
        <div className="bg-gray-800/50 border border-gray-700/50 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-4">
            <BarChart2 className="w-4 h-4 text-gray-400" />
            <h2 className="text-sm font-semibold text-gray-300">{t('frameworkImpact')}</h2>
          </div>
          <div className="space-y-2">
            {fwImpact.map((f: any) => {
              const maxGaps = fwImpact[0]?.gapCount || 1;
              const pct = Math.round((f.gapCount / maxGaps) * 100);
              return (
                <div key={f.framework} className="flex items-center gap-3">
                  <span className="text-xs font-mono text-gray-300 w-20 flex-shrink-0">{f.framework}</span>
                  <div className="flex-1 bg-gray-700 rounded-full h-2">
                    <div
                      className="bg-red-500 h-2 rounded-full transition-all duration-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="text-xs text-gray-400 w-16 text-right flex-shrink-0">
                    {t('gapCount', { count: f.gapCount })}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Gap list */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-gray-400 uppercase tracking-wider">
          {totalGaps > gaps.length ? t('controlsWithGapsShown', { count: gaps.length, total: totalGaps }) : t('controlsWithGaps', { count: gaps.length })}
        </h2>
        {gaps.map((gap: any, i: number) => {
          const statusCfg = STATUS_COLOR[gap.status] || STATUS_COLOR.NOT_STARTED;
          return (
            <div key={gap.controlId || i} className="bg-gray-900/50 border border-gray-700/50 rounded-xl p-4 hover:bg-gray-900/70 transition-colors">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-4 h-4 text-red-400 mt-0.5 flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <p className="text-sm font-medium text-gray-100">{gap.title}</p>
                    <span className={`text-xs border px-2 py-0.5 rounded-full flex-shrink-0 ${statusCfg}`}>
                      {CONTROL_STATUSES.includes(gap.status) ? t(`controlStatus.${gap.status}`) : gap.status}
                    </span>
                    {gap.domain && (
                      <span className="text-xs text-gray-500">
                        {DOMAIN_LABEL[gap.domain] ? t(DOMAIN_LABEL[gap.domain]) : gap.domain}
                      </span>
                    )}
                  </div>
                  {/* Affected framework mappings */}
                  {gap.frameworkMappings?.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-2">
                      <span className="text-xs text-gray-500 mr-1">{t('affects')}</span>
                      {gap.frameworkMappings.map((m: string) => (
                        <span key={m} className="text-[10px] font-mono bg-gray-800 border border-gray-700 text-gray-400 px-1.5 py-0.5 rounded">
                          {m}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                {/* Framework count = regulatory exposure */}
                <div className="text-right flex-shrink-0">
                  <p className="text-xs text-gray-500">{t('regExposure')}</p>
                  <p className="text-xl font-bold text-red-400">
                    {gap.frameworkMappings?.length ?? 0}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
