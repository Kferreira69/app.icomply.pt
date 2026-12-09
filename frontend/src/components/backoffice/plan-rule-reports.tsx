'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { licensingApi } from '@/lib/api';
import { cn } from '@/lib/utils';

/**
 * Backoffice view of the plan rule: who it would refuse before it is applied to the API, and where the plan flags and
 * the modules each plan sells disagree. Both come from the environment the page is opened in.
 */
export function PlanRuleReports() {
  const t = useTranslations('backofficeFlags.rule');
  const [open, setOpen] = useState(false);
  const kept = useQuery({
    queryKey: ['plan-kept-exceptions'],
    queryFn: () => licensingApi.keptExceptions().then(r => r.data),
    enabled: open,
  });
  const blocked = useQuery({
    queryKey: ['plan-would-block'],
    queryFn: () => licensingApi.wouldBlock().then(r => r.data),
    enabled: open,
  });
  const gaps = useQuery({
    queryKey: ['plan-reconciliation'],
    queryFn: () => licensingApi.reconciliation().then(r => r.data as any[]),
    enabled: open,
  });
  const differing = (gaps.data ?? []).filter(g => g.gap !== 'same');

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-gray-800">{t('title')}</h2>
          <p className="text-xs text-gray-500 mt-0.5">{t('intro')}</p>
        </div>
        <button onClick={() => setOpen(o => !o)}
          className="shrink-0 rounded-lg bg-gray-100 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-200">
          {open ? t('hide') : t('show')}
        </button>
      </div>

      {open && (
        <div className="mt-4 space-y-6">
          <div>
            <h3 className="text-xs font-semibold text-gray-700">{t('keptTitle')}</h3>
            {kept.isError ? <p className="text-xs text-red-600">{t('error')}</p>
              : !kept.data ? <p className="text-xs text-gray-400">…</p>
              : !kept.data.rows?.length ? <p className="text-xs text-gray-400">{t('keptEmpty')}</p> : (
              <>
                <p className="text-xs text-gray-500 mb-2">{t('keptCount', { count: kept.data.organizations })}</p>
                <table className="w-full text-xs">
                  <thead><tr className="text-left text-gray-500 border-b">
                    <th className="py-1 pr-3">{t('organization')}</th><th className="pr-3">{t('plan')}</th><th>{t('feature')}</th>
                  </tr></thead>
                  <tbody>
                    {kept.data.rows.map((r: any) => (
                      <tr key={r.organizationId} className="border-b last:border-b-0 align-top">
                        <td className="py-1 pr-3">{r.organization}</td><td className="pr-3">{r.plan ?? '-'}</td><td>{r.features.join(', ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>

          <div>
            <h3 className="text-xs font-semibold text-gray-700">{t('wouldBlockTitle')}</h3>
            <p className="text-xs text-gray-500 mb-2">{t('mode', { mode: blocked.data?.mode ?? '…' })}</p>
            {blocked.isError ? <p className="text-xs text-red-600">{t('error')}</p>
              : (blocked.data?.rows?.length ?? 0) === 0 ? <p className="text-xs text-gray-400">{t('wouldBlockEmpty')}</p> : (
              <table className="w-full text-xs">
                <thead><tr className="text-left text-gray-500 border-b">
                  <th className="py-1 pr-3">{t('organization')}</th><th className="pr-3">{t('plan')}</th><th className="pr-3">{t('feature')}</th><th className="pr-3 text-right">{t('requests')}</th><th>{t('last')}</th>
                </tr></thead>
                <tbody>
                  {blocked.data.rows.map((r: any) => (
                    <tr key={`${r.organizationId}:${r.feature}`} className="border-b last:border-b-0">
                      <td className="py-1 pr-3">{r.organization}</td><td className="pr-3">{r.plan ?? '-'}</td><td className="pr-3">{r.feature}</td>
                      <td className="pr-3 text-right">{r.count}</td><td>{String(r.last).slice(0, 16).replace('T', ' ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div>
            <h3 className="text-xs font-semibold text-gray-700">{t('gapsTitle')}</h3>
            <p className="text-xs text-gray-500 mb-2">{t('gapsIntro')}</p>
            {gaps.isError ? <p className="text-xs text-red-600">{t('error')}</p>
              : differing.length === 0 ? <p className="text-xs text-gray-400">{t('gapsEmpty')}</p> : (
              <table className="w-full text-xs">
                <thead><tr className="text-left text-gray-500 border-b">
                  <th className="py-1 pr-3">{t('feature')}</th><th className="pr-3">{t('module')}</th><th className="pr-3">{t('flagPlan')}</th><th className="pr-3">{t('modulePlan')}</th><th>{t('state')}</th>
                </tr></thead>
                <tbody>
                  {differing.map(g => (
                    <tr key={`${g.feature}:${g.module}`} className="border-b last:border-b-0">
                      <td className="py-1 pr-3">{g.feature}</td><td className="pr-3">{g.module}</td><td className="pr-3">{g.flagPlan}</td><td className="pr-3">{g.modulePlan}</td>
                      <td className={cn(g.gap === 'flag-lower' ? 'text-amber-700' : 'text-blue-700')}>{t(g.gap === 'flag-lower' ? 'flagLower' : 'flagHigher')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
