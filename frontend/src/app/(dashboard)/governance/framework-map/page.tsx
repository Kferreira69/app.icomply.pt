'use client';

import { useTranslations } from 'next-intl';
import { useState, useEffect } from 'react';
import { GitMerge, CheckCircle2, AlertTriangle, Minus, Clock, Shield } from 'lucide-react';
import { unifiedControlsApi } from '@/lib/api';

// Status symbol for matrix cell
const STATUS_SYMBOL: Record<string, { symbol: string; bg: string }> = {
  IMPLEMENTED:    { symbol: '✓', bg: 'bg-green-100 text-green-800' },
  VERIFIED:       { symbol: '✓', bg: 'bg-emerald-700 text-white' },
  IN_PROGRESS:    { symbol: '~', bg: 'bg-blue-100 text-blue-800' },
  PLANNED:        { symbol: '○', bg: 'bg-yellow-100 text-yellow-800' },
  GAP:            { symbol: '!', bg: 'bg-red-100 text-red-800' },
  NOT_STARTED:    { symbol: '!', bg: 'bg-red-100 text-red-800' },
  NOT_APPLICABLE: { symbol: '—', bg: 'bg-gray-100 text-gray-500' },
};

const CONTROL_STATUSES = ['NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IMPLEMENTED', 'VERIFIED', 'NOT_APPLICABLE', 'GAP'];
const DOMAINS = ['SECURITY', 'PRIVACY', 'AI_GOVERNANCE', 'ETHICS_SPEAKUP', 'WORKFORCE', 'THIRD_PARTY', 'AUDIT_ASSURANCE',
  'REGULATORY_CHANGE', 'AML_FINANCIAL', 'ESG', 'DATA_RECORDS', 'RESILIENCE', 'QUALITY', 'CORPORATE'];

const FRAMEWORKS = ['ISO27001', 'NIS2', 'DORA', 'GDPR', 'AI_Act', 'ISO42001', 'SOC2', 'CIS'];

export default function CoverageMatrixPage() {
  const t = useTranslations('governanceHub');
  const [controls, setControls] = useState<any[]>([]);
  const [frameworkSummary, setFrameworkSummary] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = () => {
    Promise.all([
      unifiedControlsApi.list({ limit: 200 }),
      unifiedControlsApi.coverageMatrix(),
    ])
      .then(([ctrlRes, matrixRes]) => {
        setControls(ctrlRes.data || []);
        setFrameworkSummary(Array.isArray(matrixRes.data) ? matrixRes.data : []);
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const retry = () => {
    setLoading(true);
    setFailed(false);
    load();
  };

  if (loading) {
    return (
      <div className="p-6 flex items-center justify-center h-96 text-gray-500">
        {t('buildingMatrix')}
      </div>
    );
  }

  // Determine which frameworks are actually present in the data
  const fwsInData = new Set<string>();
  controls.forEach(c => {
    (c.frameworkMappings || []).forEach((m: string) => fwsInData.add(m.split(':')[0]));
  });
  const cols = FRAMEWORKS.filter(f => fwsInData.has(f));

  // A failed request must not read as "there are no controls".
  if (failed) {
    return (
      <div className="p-6">
        <div className="flex items-center gap-2 mb-6">
          <GitMerge className="w-6 h-6 text-rose-600" />
          <h1 className="text-2xl font-bold text-gray-900">{t('matrixTitle')}</h1>
        </div>
        <div className="flex flex-col items-center justify-center h-64 text-center">
          <AlertTriangle className="w-12 h-12 text-red-500 mb-4" />
          <p className="text-red-700 font-medium">{t('loadFailed')}</p>
          <button onClick={retry} className="mt-3 px-4 py-2 bg-white hover:bg-gray-50 border border-gray-300 text-gray-700 text-sm rounded-xl transition-colors">
            {t('tryAgain')}
          </button>
        </div>
      </div>
    );
  }

  if (controls.length === 0) {
    return (
      <div className="p-6">
        <div className="flex items-center gap-2 mb-6">
          <GitMerge className="w-6 h-6 text-rose-600" />
          <h1 className="text-2xl font-bold text-gray-900">{t('matrixTitle')}</h1>
        </div>
        <div className="flex flex-col items-center justify-center h-64 text-center">
          <GitMerge className="w-12 h-12 text-gray-300 mb-4" />
          <p className="text-gray-600">{t('matrixEmpty')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center gap-2">
        <GitMerge className="w-6 h-6 text-rose-600" />
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t('matrixTitle')}</h1>
          <p className="text-gray-500 text-sm">{t('matrixSubtitle')}</p>
        </div>
      </div>

      {/* Per-framework summary cards */}
      {frameworkSummary.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {frameworkSummary.slice(0, 8).map((fw: any) => (
            <div key={fw.framework} className="bg-white border border-gray-200 rounded-xl p-3">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-mono font-semibold text-gray-700">{fw.framework}</p>
                <p className="text-sm font-bold text-gray-900">{fw.coverage}%</p>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-1.5">
                <div
                  className={`h-1.5 rounded-full transition-all duration-500 ${fw.coverage >= 80 ? 'bg-green-500' : fw.coverage >= 50 ? 'bg-yellow-500' : 'bg-red-500'}`}
                  style={{ width: `${fw.coverage}%` }}
                />
              </div>
              <p className="text-xs text-gray-500 mt-1">{fw.implemented}/{fw.total} {t('controlsWord')}</p>
            </div>
          ))}
        </div>
      )}

      {/* Legend */}
      <div className="flex flex-wrap gap-3">
        {Object.entries(STATUS_SYMBOL).map(([k, v]) => (
          <div key={k} className="flex items-center gap-1.5 text-xs text-gray-600">
            <div className={`w-5 h-5 rounded text-center text-[10px] leading-5 font-bold ${v.bg}`}>{v.symbol}</div>
            <span>{CONTROL_STATUSES.includes(k) ? t(`controlStatus.${k}`) : k}</span>
          </div>
        ))}
      </div>

      {/* Matrix table */}
      <div className="overflow-x-auto bg-white border border-gray-200 rounded-xl">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="border-b border-gray-200">
              <th className="text-left py-3 px-3 text-gray-500 font-medium text-xs uppercase tracking-wider w-56 min-w-40 sticky left-0 bg-white">
                {t('controlHeader')}
              </th>
              {cols.map(fw => (
                <th key={fw} className="py-3 px-2 text-center text-gray-500 font-mono text-[11px] w-16 min-w-14">
                  {fw}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {controls.map((ctrl: any) => {
              const statusCfg = STATUS_SYMBOL[ctrl.status] || STATUS_SYMBOL.NOT_STARTED;
              return (
                <tr key={ctrl.id} className="group border-b border-gray-100 hover:bg-gray-50 transition-colors">
                  <td className="py-2.5 px-3 sticky left-0 bg-white group-hover:bg-gray-50">
                    <p className="text-gray-900 font-medium text-xs truncate max-w-52" title={ctrl.title}>
                      {ctrl.title}
                    </p>
                    <p className="text-gray-500 text-[10px]">{DOMAINS.includes(ctrl.domain) ? t(`domain.${ctrl.domain}`) : ctrl.domain}</p>
                  </td>
                  {cols.map(fw => {
                    const mapping = (ctrl.frameworkMappings || []).find((m: string) => m.startsWith(fw + ':'));
                    return (
                      <td key={fw} className="py-2.5 px-2 text-center">
                        {mapping ? (
                          <div
                            title={mapping}
                            className={`mx-auto w-6 h-6 rounded flex items-center justify-center text-[10px] font-bold ${statusCfg.bg}`}
                          >
                            {statusCfg.symbol}
                          </div>
                        ) : (
                          <div className="mx-auto w-6 h-6 flex items-center justify-center">
                            <span className="text-gray-300 text-xs">·</span>
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
