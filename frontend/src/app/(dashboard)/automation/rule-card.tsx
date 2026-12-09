'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import {
  AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Edit2, History, Info, Loader2, MinusCircle, Play, Trash2,
  XCircle, Zap,
} from 'lucide-react';
import { automationApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { intlLocale } from '@/i18n/format';
import { Action, Options, personName, Rule, toFormAction } from './types';
import { useOptionLabel } from './labels';
import { ExistingRecords } from './rule-form';

// Examples saved by the first version of this screen kept their Portuguese text: only the display is translated.
const PRESET_TEXT: Record<string, string> = {
  'Alerta riscos críticos': 'preset_criticalRisks_name', // i18n-ignore: stored value
  'Notifica o compliance manager quando um risco tem score ≥ 8': 'preset_criticalRisks_description', // i18n-ignore: stored value
  'Risco crítico identificado': 'preset_criticalRisks_action', // i18n-ignore: stored value
  'CAPA vencida → tarefa automática': 'preset_overdueCapa_name', // i18n-ignore: stored value
  'Cria uma tarefa de follow-up quando um CAPA passa da data limite sem ser fechado': 'preset_overdueCapa_description', // i18n-ignore: stored value
  'Formulário submetido → aprovação': 'preset_formApproval_name', // i18n-ignore: stored value
  'Cria pedido de aprovação automático quando um intake form é submetido': 'preset_formApproval_description', // i18n-ignore: stored value
};

const STATE_STYLE = {
  ACTIVE: { badge: 'bg-green-100 text-green-700', label: 'active' },
  INACTIVE: { badge: 'bg-gray-100 text-gray-500', label: 'inactive' },
  NEEDS_ACTIVATION: { badge: 'bg-amber-100 text-amber-800', label: 'needsActivation' },
};

type Outcome = { type: string; status: 'ok' | 'skipped' | 'failed'; code: string; params?: Record<string, any> };

const OUTCOME_ICON = {
  ok: <CheckCircle2 className="w-3.5 h-3.5 text-green-500 flex-shrink-0 mt-0.5" />,
  skipped: <MinusCircle className="w-3.5 h-3.5 text-gray-400 flex-shrink-0 mt-0.5" />,
  failed: <XCircle className="w-3.5 h-3.5 text-red-500 flex-shrink-0 mt-0.5" />,
};

function Outcomes({ actions }: { actions: Outcome[] }) {
  const t = useTranslations('automationRules');
  const label = useOptionLabel();
  return (
    <ul className="space-y-0.5">
      {actions.map((a, i) => (
        <li key={i} className="flex items-start gap-1.5 text-xs">
          {OUTCOME_ICON[a.status]}
          <span className={a.status === 'failed' ? 'text-red-600' : 'text-gray-600'}>
            <span className="font-medium">{t(`action_${a.type}`)}: </span>
            {t(`result_${a.code}`, {
              sent: 0, muted: 0, errors: 0, title: '', name: '', project: '', reason: '',
              ...a.params,
              ...(a.params?.rag ? { rag: label('rag', String(a.params.rag)) } : {}),
            })}
          </span>
        </li>
      ))}
    </ul>
  );
}

function LogEntry({ log }: { log: any }) {
  const t = useTranslations('automationRules');
  const locale = useLocale();
  const result = log.result;
  const when = new Date(log.triggeredAt).toLocaleString(intlLocale(locale));

  // entries from before the engine said "executed" without anything being done
  if (!result || Array.isArray(result)) {
    return (
      <div className="flex items-start gap-1.5 text-xs text-gray-400">
        <Info className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" /><span>{when} · {t('legacyLog')}</span>
      </div>
    );
  }
  return (
    <div className="bg-white border border-gray-100 rounded-lg px-3 py-2 space-y-1">
      <p className="text-[11px] text-gray-500">
        {when}
        {result.source && <> · {t(`kind_${result.source.kind}`)}{result.source.kind === 'MANUAL' ? '' : `: ${result.source.title}`}</>}
      </p>
      {result.note === 'PAUSED' && <p className="text-xs text-red-600">{t('logPaused', { reason: result.reason })}</p>}
      {result.note === 'INTERRUPTED' && <p className="text-xs text-red-600">{t('logInterrupted')}</p>}
      {result.actions && <Outcomes actions={result.actions} />}
      {result.willRetry && <p className="text-[11px] text-amber-600">{t('willRetry')}</p>}
    </div>
  );
}

function useDescribe(options: Options | undefined) {
  const t = useTranslations('automationRules');
  const label = useOptionLabel();
  const person = (id: string) => {
    const found = options?.people.find(p => p.id === id);
    return found ? personName(found) : t('unknownPerson');
  };
  const project = (id: string) => options?.projects.find(p => p.id === id)?.name ?? t('unknownProject');

  return {
    condition: (field: string, value: any): string => {
      const shown = field === 'projectId' ? project(value)
        : field === 'formId' ? options?.forms.find(f => f.id === value)?.title ?? '—'
        : Array.isArray(value) ? value.map(v => label(field, v)).join(', ')
        : label(field, String(value));
      return `${t(`cond_${field}`)}: ${shown}`;
    },
    action: (stored: Action): string => {
      const { type, params: p } = toFormAction(stored);
      switch (type) {
        case 'CREATE_TASK': return `${p.title || '—'}${p.projectId ? ` · ${project(p.projectId)}` : ''}`;
        case 'SEND_NOTIFICATION': {
          const to = [
            ...(p.recordOwner ? [t('recordOwner')] : []),
            ...p.roles.map((r: string) => label('role', r)),
            ...p.userIds.map(person),
          ];
          return `«${PRESET_TEXT[p.message] ? t(PRESET_TEXT[p.message]) : p.message}»${to.length ? ` → ${to.join(', ')}` : ''}`;
        }
        case 'UPDATE_RAG_STATUS': return `${label('rag', p.status)} · ${p.projectId ? project(p.projectId) : t('recordProject')}`;
        case 'ASSIGN_USER': return p.userId ? person(p.userId) : '—';
        case 'CREATE_APPROVAL': return `${p.title || '—'}${p.approverIds.length ? ` → ${p.approverIds.map(person).join(', ')}` : ''}`;
        default: return '';
      }
    },
  };
}

function ActivateDialog({ rule, onClose }: { rule: Rule; onClose: () => void }) {
  const qc = useQueryClient();
  const t = useTranslations('automationRules');
  const [include, setInclude] = useState(false);
  const activate = useMutation({
    mutationFn: () => automationApi.update(rule.id, { isActive: true, ...(include ? { includeExisting: true } : {}) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['automation-rules'] });
      qc.invalidateQueries({ queryKey: ['automation-summary'] });
      onClose();
    },
  });
  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50 p-4">
      <div role="dialog" aria-modal="true" className="bg-white rounded-2xl shadow-xl p-6 w-full max-w-md space-y-4">
        <h2 className="text-base font-bold text-gray-800">{t('activateTitle')}</h2>
        {rule.trigger !== 'MANUAL' && <p className="text-sm text-gray-600">{t('activationNote')}</p>}
        <ExistingRecords trigger={rule.trigger} conditions={rule.conditions ?? []} include={include} onInclude={setInclude} />
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-500 hover:text-gray-700">{t('cancel')}</button>
          <button onClick={() => activate.mutate()} disabled={activate.isPending}
            className="px-5 py-2 bg-primary text-white text-sm font-semibold rounded-xl disabled:opacity-40 flex items-center gap-1.5">
            {activate.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}{t('activate')}
          </button>
        </div>
      </div>
    </div>
  );
}

export function RuleCard({ rule, options, canWrite, onEdit }: {
  rule: Rule; options: Options | undefined; canWrite: boolean; onEdit: (r: Rule) => void;
}) {
  const qc = useQueryClient();
  const t = useTranslations('automationRules');
  const locale = useLocale();
  const describe = useDescribe(options);
  const [expanded, setExpanded] = useState(false);
  const [activating, setActivating] = useState(false);
  const state = STATE_STYLE[rule.state];
  const text = (value: string) => (PRESET_TEXT[value] ? t(PRESET_TEXT[value]) : value);
  const when = (value: string) => new Date(value).toLocaleString(intlLocale(locale));

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['automation-rules'] });
    qc.invalidateQueries({ queryKey: ['automation-summary'] });
  };
  const deactivate = useMutation({ mutationFn: () => automationApi.update(rule.id, { isActive: false }), onSuccess: refresh });
  const remove = useMutation({ mutationFn: () => automationApi.remove(rule.id), onSuccess: refresh });
  const run = useMutation({
    mutationFn: () => automationApi.trigger(rule.id),
    onSuccess: () => {
      setExpanded(true);
      refresh();
      qc.invalidateQueries({ queryKey: ['automation-logs', rule.id] });
    },
  });

  const { data: logs, isLoading } = useQuery({
    queryKey: ['automation-logs', rule.id],
    queryFn: () => automationApi.getLogs(rule.id).then(r => r.data as any[]),
    enabled: expanded,
    refetchInterval: 60_000,
  });

  // the ceiling is daily: yesterday's notice is over
  const limited = !!rule.limitHitAt && rule.limitHitAt.slice(0, 10) === new Date().toISOString().slice(0, 10);

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="p-4">
        <div className="flex flex-wrap items-start gap-3">
          <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0', rule.state === 'ACTIVE' ? 'bg-amber-100' : 'bg-gray-100')}>
            <Zap className={cn('w-4 h-4', rule.state === 'ACTIVE' ? 'text-amber-600' : 'text-gray-400')} />
          </div>
          <div className="flex-1 min-w-[12rem]">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="font-semibold text-sm text-gray-800">{text(rule.name)}</p>
              <span className={cn('text-[10px] font-bold px-2 py-0.5 rounded-full', state.badge)}>{t(state.label)}</span>
            </div>
            {rule.description && <p className="text-xs text-gray-500 mt-0.5">{text(rule.description)}</p>}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[11px] text-gray-400">
              <span className="flex items-center gap-1"><Zap className="w-3 h-3" />{t(`trigger_${rule.trigger}`)}</span>
              <span className="flex items-center gap-1"><History className="w-3 h-3" />{t('runCount', { count: rule.runCount ?? 0 })}</span>
              {rule.lastRunAt && <span>{t('lastRun', { date: when(rule.lastRunAt) })}</span>}
              {rule.state === 'ACTIVE' && rule.lastCheckedAt && <span>{t('lastCheck', { date: when(rule.lastCheckedAt) })}</span>}
            </div>
            {rule.state === 'NEEDS_ACTIVATION' && (
              <p className="flex items-start gap-1 text-xs text-amber-700 mt-1">
                <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />{t('notRunning')}
              </p>
            )}
            {limited && <p className="text-xs text-amber-700 mt-1">{t('limitReached')}</p>}
          </div>
          <div className="flex items-center gap-1 flex-shrink-0 ml-auto">
            {canWrite && (
              <>
                {rule.trigger === 'MANUAL' && rule.state === 'ACTIVE' && (
                  <button onClick={() => run.mutate()} disabled={run.isPending}
                    className="flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:bg-blue-50 px-2.5 py-1 rounded-lg">
                    {run.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />} {t('run')}
                  </button>
                )}
                {rule.state === 'ACTIVE' ? (
                  <button onClick={() => deactivate.mutate()} disabled={deactivate.isPending}
                    className="text-[11px] font-semibold text-gray-600 hover:bg-gray-100 px-2.5 py-1 rounded-lg">{t('deactivate')}</button>
                ) : (
                  <button onClick={() => setActivating(true)}
                    className="text-[11px] font-semibold text-white bg-primary hover:opacity-90 px-2.5 py-1 rounded-lg">{t('activate')}</button>
                )}
                <button onClick={() => onEdit(rule)} disabled={!options} className="p-1.5 hover:bg-gray-100 rounded-lg" title={t('editRule')}>
                  <Edit2 className="w-3.5 h-3.5 text-gray-400" />
                </button>
                <button onClick={() => { if (confirm(t('confirmDelete'))) remove.mutate(); }} title={t('deleteRule')}
                  className="p-1.5 hover:bg-red-50 rounded-lg text-red-400"><Trash2 className="w-3.5 h-3.5" /></button>
              </>
            )}
            <button onClick={() => setExpanded(e => !e)} className="p-1.5 hover:bg-gray-100 rounded-lg" title={t('details')} aria-expanded={expanded}>
              {expanded ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
            </button>
          </div>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-gray-50 bg-gray-50/30 p-4 space-y-3">
          {(rule.conditions ?? []).length > 0 && (
            <div>
              <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1.5">{t('conditions')}</p>
              <ul className="space-y-1">
                {rule.conditions.map((c, i) => (
                  <li key={i} className="text-xs text-gray-600 bg-white rounded-lg px-3 py-1.5 border border-gray-100">
                    {describe.condition(c.field, c.value)}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div>
            <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1.5">{t('actionsTitle', { count: rule.actions.length })}</p>
            <ul className="space-y-1">
              {rule.actions.map((a, i) => (
                <li key={i} className="flex items-start gap-2 text-xs text-gray-600 bg-white rounded-lg px-3 py-1.5 border border-gray-100">
                  <Zap className="w-3 h-3 text-amber-500 flex-shrink-0 mt-0.5" />
                  <span><span className="font-medium">{t(`action_${a.type}`)}</span> <span className="text-gray-500">{describe.action(a)}</span></span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1.5">{t('recentHistory')}</p>
            {isLoading && <Loader2 className="w-4 h-4 animate-spin text-gray-300" />}
            {logs && !logs.length && <p className="text-xs text-gray-400">{t('noHistory')}</p>}
            {logs && logs.length > 0 && (
              <div className="space-y-1.5 max-h-72 overflow-y-auto">
                {logs.map(log => <LogEntry key={log.id} log={log} />)}
              </div>
            )}
          </div>
        </div>
      )}
      {activating && <ActivateDialog rule={rule} onClose={() => setActivating(false)} />}
    </div>
  );
}
