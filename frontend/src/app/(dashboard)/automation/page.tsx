'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { AlertTriangle, Info, Loader2, Plus, Zap } from 'lucide-react';
import { automationApi } from '@/lib/api';
import { usePermissions } from '@/hooks/use-permissions';
import { cn } from '@/lib/utils';
import { Draft, newAction, Options, Rule } from './types';
import { RuleForm } from './rule-form';
import { RuleCard } from './rule-card';

export default function AutomationPage() {
  const t = useTranslations('automationRules');
  const { can } = usePermissions();
  const canWrite = can('automation', 2);
  const [editing, setEditing] = useState<{ rule?: Rule; draft?: Draft } | null>(null);

  const { data: summary } = useQuery({
    queryKey: ['automation-summary'],
    queryFn: () => automationApi.getSummary().then(r => r.data),
  });
  const { data: rules, isLoading } = useQuery({
    queryKey: ['automation-rules'],
    queryFn: () => automationApi.list().then(r => r.data as Rule[]),
    // runs happen on the server: the counters follow
    refetchInterval: 60_000,
  });
  const { data: options } = useQuery({
    queryKey: ['automation-options'],
    queryFn: () => automationApi.getOptions().then(r => r.data as Options),
  });

  const withParams = (type: string, params: Record<string, unknown>) => {
    const action = newAction(type);
    return { ...action, params: { ...action.params, ...params } };
  };
  // Examples open the form filled in: the person chooses the project and the people before anything runs.
  const examples: Draft[] = [
    {
      name: t('preset_criticalRisks_name'),
      description: t('preset_criticalRisks_description'),
      trigger: 'RISK_SCORE_HIGH',
      conditions: [{ field: 'score', operator: 'gte', value: 8 }],
      actions: [withParams('SEND_NOTIFICATION', { message: t('preset_criticalRisks_action'), roles: ['COMPLIANCE_MANAGER'] })],
    },
    {
      name: t('preset_overdueCapa_name'),
      description: t('preset_overdueCapa_description'),
      trigger: 'CAPA_OVERDUE',
      conditions: [],
      actions: [withParams('CREATE_TASK', { title: t('preset_overdueCapa_action'), assignee: 'owner' })],
    },
    {
      name: t('preset_formApproval_name'),
      description: t('preset_formApproval_description'),
      trigger: 'FORM_SUBMITTED',
      conditions: [],
      actions: [withParams('CREATE_APPROVAL', { title: t('preset_formApproval_action') })],
    },
  ];

  const minutes = Math.max(1, Math.round((summary?.engine?.intervalSeconds ?? 300) / 60));
  const stopped = !!summary?.engine && (!summary.engine.running || !summary.engine.eligible);

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-100 flex items-center justify-center">
            <Zap className="w-5 h-5 text-amber-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">{t('pageTitle')}</h1>
            <p className="text-sm text-gray-500">{t('pageSubtitle')}</p>
          </div>
        </div>
        {canWrite && (
          <button onClick={() => setEditing({})} disabled={!options}
            className="flex items-center gap-2 px-4 py-2 bg-primary text-white text-sm font-semibold rounded-xl hover:opacity-90 disabled:opacity-40">
            <Plus className="w-4 h-4" /> {t('newRule')}
          </button>
        )}
      </div>

      <p className="flex items-start gap-2 text-xs text-gray-500 mb-4">
        <Info className="w-4 h-4 flex-shrink-0" />{t('howItRuns', { minutes })}
      </p>
      {stopped && (
        <p role="alert" className="flex items-start gap-2 text-sm text-red-700 bg-red-50 border border-red-100 rounded-xl p-3 mb-4">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />{t('engineStopped')}
        </p>
      )}
      {summary?.needsActivation > 0 && (
        <p role="alert" className="flex items-start gap-2 text-sm text-amber-800 bg-amber-50 border border-amber-100 rounded-xl p-3 mb-4">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />{t('needsActivationBanner', { count: summary.needsActivation })}
        </p>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        {[
          { label: t('totalRules'), value: summary?.total ?? 0, color: 'text-gray-600', bg: 'bg-gray-50' },
          { label: t('activeRules'), value: summary?.active ?? 0, color: 'text-green-600', bg: 'bg-green-50' },
          { label: t('waitingRules'), value: summary?.needsActivation ?? 0, color: 'text-amber-700', bg: 'bg-amber-50' },
          { label: t('runs7Days'), value: summary?.triggersLast7Days ?? 0, color: 'text-blue-600', bg: 'bg-blue-50' },
        ].map(s => (
          <div key={s.label} className={cn('rounded-xl p-4', s.bg)}>
            <p className={cn('text-xs font-medium mb-1', s.color)}>{s.label}</p>
            <p className={cn('text-2xl font-bold', s.color)}>{s.value}</p>
          </div>
        ))}
      </div>

      {canWrite && rules?.length === 0 && (
        <div className="bg-amber-50 border border-amber-100 rounded-2xl p-5 mb-6">
          <p className="text-sm font-semibold text-amber-800 mb-3">{t('presetsTitle')}</p>
          <div className="space-y-2">
            {examples.map(p => (
              <div key={p.name} className="flex items-center justify-between gap-3 bg-white rounded-xl px-4 py-3 border border-amber-100">
                <div>
                  <p className="text-sm font-medium text-gray-800">{p.name}</p>
                  <p className="text-xs text-gray-500">{p.description}</p>
                </div>
                <button onClick={() => setEditing({ draft: p })} disabled={!options}
                  className="flex-shrink-0 text-xs font-semibold text-amber-700 hover:bg-amber-100 px-3 py-1.5 rounded-lg">
                  {t('use')}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-gray-300" /></div>
      ) : (rules ?? []).length === 0 ? (
        <div className="flex flex-col items-center py-12 text-center">
          <Zap className="w-12 h-12 text-gray-200 mb-3" />
          <p className="text-gray-500">{t('noRules')}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {(rules ?? []).map(r => (
            <RuleCard key={r.id} rule={r} options={options} canWrite={canWrite} onEdit={rule => setEditing({ rule })} />
          ))}
        </div>
      )}

      {editing && options && (
        <RuleForm rule={editing.rule} draft={editing.draft} options={options} onClose={() => setEditing(null)} />
      )}
    </div>
  );
}
