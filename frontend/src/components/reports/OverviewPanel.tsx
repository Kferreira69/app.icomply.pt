'use client';

import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import type { ReportOverview } from './shared';

const LEVELS = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const;
const LEVEL_BAR: Record<string, string> = { CRITICAL: 'bg-red-600', HIGH: 'bg-orange-500', MEDIUM: 'bg-amber-400', LOW: 'bg-green-600' };
const LEVEL_CELL: Record<string, string> = { CRITICAL: 'bg-red-100', HIGH: 'bg-orange-100', MEDIUM: 'bg-amber-100', LOW: 'bg-green-100' };
const LIKELIHOOD = ['RARE', 'UNLIKELY', 'POSSIBLE', 'LIKELY', 'ALMOST_CERTAIN'] as const;
const IMPACT = ['NEGLIGIBLE', 'MINOR', 'MODERATE', 'MAJOR', 'CATASTROPHIC'] as const;
const TASK_STATES = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE', 'CANCELLED'] as const;
const EVIDENCE_STATES = ['APPROVED', 'PENDING', 'REJECTED', 'EXPIRED'] as const;

const levelOf = (score: number) => (score >= 20 ? 'CRITICAL' : score >= 12 ? 'HIGH' : score >= 6 ? 'MEDIUM' : 'LOW');

const CARD = 'bg-white rounded-xl border border-gray-100 shadow-sm p-5';

interface BarItem { key: string; label: string; value: number; color?: string; suffix?: string }

/** Horizontal bars with the name and the number written out, so nothing depends on colour or hovering. */
function Bars({ items, max, empty }: { items: BarItem[]; max?: number; empty: string }) {
  const top = max ?? Math.max(0, ...items.map((i) => i.value));
  if (!items.length || (max === undefined && top === 0)) {
    return <p className="text-sm text-gray-400 py-6 text-center">{empty}</p>;
  }
  return (
    <ul className="space-y-2.5">
      {items.map((i) => (
        <li key={i.key} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_3rem] items-center gap-3 text-sm" title={`${i.label}: ${i.value}${i.suffix ?? ''}`}>
          <span className="truncate text-gray-600">{i.label}</span>
          <span className="h-2.5 rounded-r bg-gray-100 overflow-hidden">
            <span className={cn('block h-full rounded-r', i.color ?? 'bg-blue-600')} style={{ width: `${top ? (i.value / top) * 100 : 0}%` }} />
          </span>
          <span className="text-right font-semibold text-gray-900 tabular-nums">{i.value}{i.suffix}</span>
        </li>
      ))}
    </ul>
  );
}

function Stat({ label, value, hint, alert }: { label: string; value: string | number; hint?: string; alert?: boolean }) {
  return (
    <div className={CARD}>
      <p className="text-sm text-gray-500">{label}</p>
      <p className={cn('mt-1 text-2xl font-bold', alert ? 'text-red-700' : 'text-gray-900')}>{value}</p>
      {hint && <p className="mt-1 text-xs text-gray-400">{hint}</p>}
    </div>
  );
}

export function OverviewPanel({ data }: { data: ReportOverview }) {
  const t = useTranslations('reports');
  const evidenceTotal = data.totals.evidence;
  const matrixHasValues = data.riskMatrix?.some((row) => row.some((v) => v > 0));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <Stat
          label={t('complianceIndex')}
          value={`${Math.round(data.complianceScore)}%`}
          hint={data.scoreIsOfProjects ? t('scoreOfProjects') : t('scoreOfOrg')}
        />
        <Stat label={t('kpiHighRisks')} value={data.highRisks} alert={data.highRisks > 0}
          hint={t('kpiOpenRisks', { count: data.totals.openRisks })} />
        <Stat label={t('kpiOverdueTasks')} value={data.overdueTasks} alert={data.overdueTasks > 0}
          hint={t('kpiTasksTotal', { count: data.totals.tasks })} />
        <Stat label={t('kpiValidEvidence')} value={evidenceTotal ? `${data.evidence.APPROVED}/${evidenceTotal}` : '—'}
          hint={t('kpiExpiredEvidence', { count: data.evidence.EXPIRED })} />
        <Stat label={t('kpiAudits')} value={`${data.auditsCompleted}/${data.totalAudits}`} />
        <Stat label={t('kpiCapa')} value={data.openCapas} alert={data.overdueCapas > 0}
          hint={t('kpiOverdueCapas', { count: data.overdueCapas })} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className={CARD}>
          <h3 className="text-sm font-semibold text-gray-700 mb-3">{t('risksByLevel')}</h3>
          <Bars
            empty={t('emptyRisks')}
            items={LEVELS.map((l) => ({ key: l, label: t(`level.${l}`), value: data.risks[l] ?? 0, color: LEVEL_BAR[l] }))}
          />
        </section>

        <section className={CARD}>
          <h3 className="text-sm font-semibold text-gray-700 mb-3">{t('heatMap')}</h3>
          {!matrixHasValues ? (
            <p className="text-sm text-gray-400 py-6 text-center">{t('emptyRisks')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-separate border-spacing-0.5 text-xs">
                <caption className="sr-only">{t('heatMap')}</caption>
                <thead>
                  <tr>
                    <th className="text-left font-medium text-gray-400 pr-2">{t('heatAxis')}</th>
                    {IMPACT.map((i) => <th key={i} scope="col" className="font-medium text-gray-500 px-1">{t(`impact.${i}`)}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {[...LIKELIHOOD].reverse().map((likelihood) => {
                    const row = LIKELIHOOD.indexOf(likelihood);
                    return (
                      <tr key={likelihood}>
                        <th scope="row" className="text-left font-medium text-gray-500 pr-2 whitespace-nowrap">{t(`likelihood.${likelihood}`)}</th>
                        {IMPACT.map((impact, col) => {
                          const value = data.riskMatrix[row][col];
                          return (
                            <td key={impact}
                              title={`${t(`likelihood.${likelihood}`)} × ${t(`impact.${impact}`)}: ${value}`}
                              className={cn('h-8 text-center rounded', LEVEL_CELL[levelOf((row + 1) * (col + 1))], value ? 'font-bold text-gray-900' : 'text-gray-300')}>
                              {value || '·'}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className={CARD}>
          <h3 className="text-sm font-semibold text-gray-700 mb-3">{t('tasksStatus')}</h3>
          <Bars
            empty={t('emptyTasks')}
            items={data.totals.tasks ? TASK_STATES.map((s) => ({ key: s, label: t(`taskState.${s}`), value: data.tasks[s] ?? 0 })) : []}
          />
        </section>

        <section className={CARD}>
          <h3 className="text-sm font-semibold text-gray-700 mb-3">{t('evidenceStatus')}</h3>
          <Bars
            empty={t('emptyEvidence')}
            items={evidenceTotal ? EVIDENCE_STATES.map((s) => ({ key: s, label: t(`evidenceState.${s}`), value: data.evidence[s] ?? 0 })) : []}
          />
        </section>
      </div>

      <section className={CARD}>
        <h3 className="text-sm font-semibold text-gray-700 mb-3">{t('projectsProgress', { count: data.projects.total })}</h3>
        <Bars
          max={100}
          empty={t('emptyProjects')}
          items={data.projects.list.map((p) => ({
            key: p.id,
            label: p.framework ? `${p.name} · ${p.framework}` : p.name,
            value: Math.round(p.complianceScore),
            suffix: '%',
          }))}
        />
      </section>
    </div>
  );
}
