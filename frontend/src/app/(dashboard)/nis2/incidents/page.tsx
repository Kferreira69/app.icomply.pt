'use client';

import { useTranslations } from 'next-intl';
import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { nis2IncidentsApi } from '@/lib/api';
import { AlertTriangle, Plus, Clock, CheckCircle, Send, FileText, Loader2, X, ChevronRight, Bell } from 'lucide-react';
import { LawDates } from '@/components/nis2/law-dates';
import type { Nis2Stage } from '@/lib/nis2-deadlines';
import { cn, formatDateTime, instantOf } from '@/lib/utils';

// Countdown timer component for NIS2 deadlines
function DeadlineTimer({ stage, label, waitingText }: { stage: Nis2Stage; label: string; waitingText: string }) {
  const t = useTranslations('nis2');
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  if (stage.sentAt) return (
    <div className="flex items-center gap-2 px-3 py-2 bg-green-50 border border-green-200 rounded-xl">
      <CheckCircle className="w-4 h-4 text-green-600 flex-shrink-0" />
      <span className="text-sm font-medium text-green-700">{label} {t('notifications.sentSuffix')}</span>
    </div>
  );

  // Not required: an update only when needed, or nothing but the end of impact after a quick resolution.
  const optional = !stage.required;
  const diff = stage.due ? new Date(stage.due).getTime() - now : null;
  const isExpired = !optional && diff !== null && diff <= 0;
  const isUrgent = !optional && diff !== null && diff > 0 && diff < 4 * 3600000;
  const countdown = diff !== null && diff > 0
    ? `${Math.floor(diff / 3600000)}h ${Math.floor((diff % 3600000) / 60000)}m ${Math.floor((diff % 60000) / 1000)}s`
    : null;
  const value = optional
    ? t(stage.key === 'INITIAL_REPORT' ? 'deadlines.ifNeeded' : 'deadlines.waived')
    : isExpired ? t('notifications.expired') : countdown ?? waitingText;

  return (
    <div className={cn('flex items-center gap-2 px-3 py-2 rounded-xl border', isExpired ? 'bg-red-100 border-red-300' : isUrgent ? 'bg-orange-50 border-orange-300 animate-pulse' : 'bg-gray-50 border-gray-200')}>
      <Clock className={cn('w-4 h-4 flex-shrink-0', isExpired ? 'text-red-600' : isUrgent ? 'text-orange-600' : 'text-gray-500')} />
      <div className="min-w-0">
        <p className={cn('text-xs font-medium', isExpired ? 'text-red-700' : 'text-gray-700')}>{label}</p>
        <p className={cn('text-sm font-mono font-bold', isExpired ? 'text-red-700' : isUrgent ? 'text-orange-700 text-base' : 'text-gray-800')}>{value}</p>
        {stage.due && <p className="text-[11px] text-gray-500">{t('deadlines.dueBy', { date: formatDateTime(stage.due) })}</p>}
      </div>
    </div>
  );
}

const SEVERITY_STYLE: Record<string, string> = {
  SIGNIFICANT: 'bg-yellow-100 text-yellow-700',
  MAJOR:       'bg-orange-100 text-orange-700',
  CRITICAL:    'bg-red-100 text-red-700',
};

const STATUS_STAGE: Record<string, string> = {
  EARLY_WARNING_SENT: 'EARLY_WARNING',
  INITIAL_REPORT_SENT: 'INITIAL_REPORT',
  IMPACT_END_SENT: 'IMPACT_END',
  FINAL_REPORT_SENT: 'FINAL_REPORT',
};

// Label of each notification in the stepper, the countdown and the button, outside Portugal.
const EU_LABELS: Record<string, { step: string; deadline: string; submit: string }> = {
  EARLY_WARNING:  { step: 'notifications.step.EARLY_WARNING_SENT',  deadline: 'notifications.earlyWarning24',   submit: 'notifications.submitEarly' },
  INITIAL_REPORT: { step: 'notifications.step.INITIAL_REPORT_SENT', deadline: 'notifications.initialReport72',  submit: 'notifications.submitInitial' },
  FINAL_REPORT:   { step: 'notifications.step.FINAL_REPORT_SENT',   deadline: 'notifications.finalReportMonth', submit: 'notifications.submitFinal' },
};

export default function Nis2IncidentsPage() {
  const t = useTranslations('nis2');
  const tCommon = useTranslations('common');
  const qc = useQueryClient();
  const [showNew, setShowNew] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  const [newForm, setNewForm] = useState({
    title: '', description: '', severity: 'SIGNIFICANT', incidentDate: '',
    detectionDate: '', significantAt: '', affectedSystems: '', affectedServices: '', authorityCountry: 'PT',
  });

  // The country of the organisation decides which deadlines apply.
  const { data: regime } = useQuery({
    queryKey: ['nis2-regime'],
    queryFn: () => nis2IncidentsApi.regime().then(r => r.data.regime as 'PT' | 'EU'),
  });
  const law = regime === 'PT';
  const label = (key: string, kind: 'step' | 'deadline' | 'submit') => {
    if (!law) return EU_LABELS[key] ? t(EU_LABELS[key][kind]) : key;
    if (kind === 'step') return t(`notifications.stepPt.${key}`);
    const stage = t(`deadlines.stagePt.${key}`);
    return kind === 'submit' ? t('notifications.submitStage', { stage }) : stage;
  };
  const statusLabel = (status: string) =>
    status === 'DRAFT' || status === 'CLOSED' ? t(`notifications.step.${status}`)
      : STATUS_STAGE[status] ? label(STATUS_STAGE[status], 'step') : status;

  const { data: incidents = [] } = useQuery({
    queryKey: ['nis2-incidents'],
    queryFn: () => nis2IncidentsApi.list().then(r => r.data),
  });

  const { data: selectedDetail } = useQuery({
    queryKey: ['nis2-incident', selected?.id],
    queryFn: () => selected ? nis2IncidentsApi.get(selected.id).then(r => r.data) : null,
    enabled: !!selected?.id,
    refetchInterval: 30000,
  });

  const createMutation = useMutation({
    mutationFn: (d: any) => nis2IncidentsApi.create(d),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['nis2-incidents'] }); setSelected(r.data); setShowNew(false); },
  });

  const submitMutation = useMutation({
    mutationFn: ({ id, type }: { id: string; type: string }) => nis2IncidentsApi.submit(id, type),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['nis2-incidents'] }); qc.invalidateQueries({ queryKey: ['nis2-incident', selected?.id] }); },
    onError: (e: any) => {
      alert(e?.response?.data?.message || tCommon('error'));
      qc.invalidateQueries({ queryKey: ['nis2-incidents'] });
      qc.invalidateQueries({ queryKey: ['nis2-incident', selected?.id] });
    },
  });

  // A recorded notification cannot be undone.
  const register = (id: string, type: string) => {
    const closes = type === 'FINAL_REPORT' || (type === 'IMPACT_END' && detail?.resolvedInTwoHours);
    const question = closes ? 'deadlines.confirmFinal' : 'deadlines.confirmRegister';
    if (confirm(t(question, { stage: t(`deadlines.${law ? 'stagePt' : 'stage'}.${type}`) }))) submitMutation.mutate({ id, type });
  };

  const inp = 'w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:ring-2 focus:ring-red-500/20 focus:border-red-500 outline-none transition-all';

  const detail = selectedDetail || selected;
  const stages: Nis2Stage[] = detail?.stages ?? [];
  // Draft first; the step in progress is the first notification still required.
  const steps = [
    { key: 'DRAFT', label: t('notifications.step.DRAFT'), done: stages.some(s => s.sentAt) },
    ...stages.map(s => ({ key: s.key, label: label(s.key, 'step'), done: !!s.sentAt })),
  ];
  const currentStep = steps.findIndex(s => !s.done && (s.key === 'DRAFT' || stages.find(x => x.key === s.key)?.required));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-gradient-to-br from-red-600 to-red-800 rounded-2xl p-6 text-white">
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Bell className="w-5 h-5 text-red-300" />
              <span className="text-red-200 text-xs font-medium uppercase tracking-widest">{t(law ? 'notifications.articlePt' : 'notifications.article')}</span>
            </div>
            <h1 className="text-2xl font-bold">{t('notifications.title')}</h1>
            <p className="text-red-200 text-sm mt-1">{t('notifications.subtitle')}</p>
          </div>
          <button onClick={() => setShowNew(true)} className="flex items-center gap-2 bg-white text-red-700 px-4 py-2 rounded-xl text-sm font-bold hover:bg-red-50">
            <Plus className="w-4 h-4" /> {t('notifications.newIncident')}
          </button>
        </div>
        {/* Timeline reminder */}
        <div className={cn('grid gap-3 mt-5', law ? 'grid-cols-2 lg:grid-cols-4' : 'grid-cols-3')}>
          {(law ? [
            { t: '24h', label: label('EARLY_WARNING', 'step'), desc: t('notifications.tilePt.EARLY_WARNING') },
            { t: '72h', label: label('INITIAL_REPORT', 'step'), desc: t('notifications.tilePt.INITIAL_REPORT') },
            { t: '24h', label: label('IMPACT_END', 'step'), desc: t('notifications.tilePt.IMPACT_END') },
            { t: t('notifications.thirtyWorkingDays'), label: label('FINAL_REPORT', 'step'), desc: t('notifications.tilePt.FINAL_REPORT') },
          ] : [
            { t: '24h', label: t('notifications.step.EARLY_WARNING_SENT'), desc: t('notifications.earlyWarningDesc') },
            { t: '72h', label: t('notifications.step.INITIAL_REPORT_SENT'), desc: t('notifications.initialReportDesc') },
            { t: t('notifications.oneMonth'), label: t('notifications.step.FINAL_REPORT_SENT'), desc: t('notifications.finalReportDesc') },
          ]).map(d => (
            <div key={d.label} className="bg-white/15 rounded-xl p-3">
              <p className="text-2xl font-black text-white">{d.t}</p>
              <p className="text-red-200 text-xs font-semibold mt-0.5">{d.label}</p>
              <p className="text-red-300 text-[10px]">{d.desc}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Incident list */}
        <div className="space-y-3">
          {(incidents as any[]).length === 0 ? (
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-8 text-center">
              <AlertTriangle className="w-10 h-10 text-gray-200 mx-auto mb-3" />
              <p className="text-gray-400 text-sm">{t('notifications.empty')}</p>
            </div>
          ) : (incidents as any[]).map((inc: any) => (
            <button key={inc.id} onClick={() => setSelected(inc)}
              className={cn('w-full text-left bg-white rounded-2xl border shadow-sm p-4 transition-all hover:shadow-md', selected?.id === inc.id ? 'border-red-400 ring-2 ring-red-200' : 'border-gray-100')}>
              <div className="flex items-start gap-3">
                <div className={cn('w-2.5 h-2.5 rounded-full mt-1 flex-shrink-0', inc.status === 'DRAFT' ? 'bg-gray-400' : inc.status === 'CLOSED' ? 'bg-green-500' : 'bg-red-500 animate-pulse')} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-gray-900 truncate">{inc.title}</p>
                  <p className="text-xs text-gray-400 font-mono mt-0.5">{inc.incidentRef}</p>
                  <div className="flex items-center gap-2 mt-2">
                    <span className={cn('text-xs px-2 py-0.5 rounded-full font-medium', SEVERITY_STYLE[inc.severity] || 'bg-gray-100 text-gray-600')}>
                      {SEVERITY_STYLE[inc.severity] ? t(`notifications.severity.${inc.severity}`) : inc.severity}
                    </span>
                    <span className="text-xs text-gray-400">{statusLabel(inc.status)}</span>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-gray-300 flex-shrink-0 mt-1" />
              </div>
            </button>
          ))}
        </div>

        {/* Detail panel */}
        {detail ? (
          <div className="lg:col-span-2 bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
            <div className="bg-gray-50 border-b px-5 py-4">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-bold text-gray-900">{detail.title}</h3>
                  <p className="text-xs text-gray-500 font-mono mt-0.5">{detail.incidentRef}</p>
                </div>
                <span className={cn('text-xs px-2.5 py-1 rounded-full font-semibold', SEVERITY_STYLE[detail.severity] || '')}>
                  {SEVERITY_STYLE[detail.severity] ? t(`notifications.severity.${detail.severity}`) : detail.severity}
                </span>
              </div>
              {/* Progress stepper */}
              <div className="flex items-center mt-4 gap-1">
                {steps.map((step, i) => (
                  <div key={step.key} className="flex items-center gap-1 flex-1">
                    <div className={cn('w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 transition-all',
                      step.done ? 'bg-green-500 text-white' : currentStep === i ? 'bg-red-500 text-white' : 'bg-gray-200 text-gray-500')}>
                      {step.done ? '✓' : i + 1}
                    </div>
                    <p className={cn('text-[10px] flex-1', step.done || currentStep === i ? 'text-gray-700 font-medium' : 'text-gray-400')}>{step.label}</p>
                    {i < steps.length - 1 && <div className={cn('h-0.5 w-4 flex-shrink-0', step.done ? 'bg-green-400' : 'bg-gray-200')} />}
                  </div>
                ))}
              </div>
            </div>

            <div className="p-5 space-y-5">
              {/* Deadlines with live countdown */}
              {stages.length > 0 && detail.status !== 'CLOSED' && (
                <div className={cn('grid gap-2', law ? 'grid-cols-2' : 'grid-cols-3')}>
                  {stages.map(stage => (
                    <DeadlineTimer key={stage.key} stage={stage} label={label(stage.key, 'deadline')}
                      waitingText={t(stage.key === 'IMPACT_END' ? 'deadlines.waiting' : 'deadlines.afterImpactEnd')} />
                  ))}
                </div>
              )}

              {law && detail.stages && <LawDates key={detail.id} incident={detail} />}
              {law && <p className="text-[11px] text-gray-500">{t('law.interim')}</p>}

              {/* NCA info */}
              {detail.nca && (
                <div className="flex items-center gap-3 p-3 bg-blue-50 rounded-xl border border-blue-100">
                  <AlertTriangle className="w-4 h-4 text-blue-600 flex-shrink-0" />
                  <div>
                    <p className="text-xs font-semibold text-blue-800">{detail.nca.name}</p>
                    {detail.nca.email && <p className="text-xs text-blue-600">{detail.nca.email}</p>}
                  </div>
                </div>
              )}

              {/* Description */}
              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">{tCommon('description')}</p>
                <p className="text-sm text-gray-700">{detail.description || '—'}</p>
              </div>

              {/* Submit actions */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('notifications.submitActions')}</p>
                {stages.map(stage => ({
                  type: stage.key, label: label(stage.key, 'submit'), sent: !!stage.sentAt, disabled: !stage.canRegister,
                })).map(action => (
                  <button key={action.type}
                    onClick={() => !action.disabled && !action.sent && register(detail.id, action.type)}
                    disabled={action.disabled || submitMutation.isPending}
                    className={cn('w-full flex items-center justify-between px-4 py-3 rounded-xl border text-sm font-medium transition-all',
                      action.sent ? 'bg-green-50 border-green-200 text-green-700 cursor-default' :
                      action.disabled ? 'bg-gray-50 border-gray-200 text-gray-400 cursor-not-allowed' :
                      'bg-red-50 border-red-200 text-red-700 hover:bg-red-100')}>
                    <div className="flex items-center gap-2">
                      {action.sent ? <CheckCircle className="w-4 h-4" /> : <Send className="w-4 h-4" />}
                      {action.label}
                    </div>
                    {action.sent && <span className="text-xs">{t('notifications.sent')}</span>}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="lg:col-span-2 bg-white rounded-2xl border border-gray-100 shadow-sm flex items-center justify-center py-20">
            <div className="text-center">
              <FileText className="w-10 h-10 text-gray-200 mx-auto mb-3" />
              <p className="text-gray-400 text-sm">{t('notifications.selectIncident')}</p>
            </div>
          </div>
        )}
      </div>

      {/* New incident modal */}
      {showNew && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b px-6 py-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-gray-900">{t('notifications.registerTitle')}</h2>
              <button onClick={() => setShowNew(false)} className="p-2 hover:bg-gray-100 rounded-xl"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">{t('notifications.incidentTitle')}</label>
                <input className={inp.replace('red', 'blue')} value={newForm.title} onChange={e => setNewForm(p => ({ ...p, title: e.target.value }))} placeholder={t('notifications.incidentTitlePlaceholder')} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">{t('notifications.severityLabel')}</label>
                  <select className={inp.replace('red', 'blue')} value={newForm.severity} onChange={e => setNewForm(p => ({ ...p, severity: e.target.value }))}>
                    <option value="SIGNIFICANT">{t('notifications.severity.SIGNIFICANT')}</option>
                    <option value="MAJOR">{t('notifications.severity.MAJOR')}</option>
                    <option value="CRITICAL">{t('notifications.severity.CRITICAL')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">{t('notifications.nationalAuthority')}</label>
                  <select className={inp.replace('red', 'blue')} value={newForm.authorityCountry} onChange={e => setNewForm(p => ({ ...p, authorityCountry: e.target.value }))}>
                    {['PT','DE','FR','ES','NL','IT','BE','PL','SE'].map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">{t('notifications.incidentDate')}</label>
                  <input type="datetime-local" className={inp.replace('red', 'blue')} value={newForm.incidentDate} onChange={e => setNewForm(p => ({ ...p, incidentDate: e.target.value }))} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">{t('notifications.detectionDate')}</label>
                  <input type="datetime-local" className={inp.replace('red', 'blue')} value={newForm.detectionDate} onChange={e => setNewForm(p => ({ ...p, detectionDate: e.target.value }))} />
                </div>
                {law && (
                  <label className="col-span-2 block text-xs font-semibold text-gray-600">
                    {t('law.significantAt')}
                    <input type="datetime-local" className={inp.replace('red', 'blue') + ' mt-1.5 font-normal'} value={newForm.significantAt} onChange={e => setNewForm(p => ({ ...p, significantAt: e.target.value }))} />
                    <span className="mt-1 block text-[11px] font-normal text-gray-500">{t('law.significantHint')}</span>
                  </label>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">{tCommon('description')}</label>
                <textarea className={inp.replace('red', 'blue') + ' resize-none'} rows={3} value={newForm.description} onChange={e => setNewForm(p => ({ ...p, description: e.target.value }))} placeholder={t('notifications.descriptionPlaceholder')} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">{t('notifications.affectedSystems')}</label>
                  <input className={inp.replace('red', 'blue')} value={newForm.affectedSystems} onChange={e => setNewForm(p => ({ ...p, affectedSystems: e.target.value }))} placeholder={t('notifications.affectedSystemsPlaceholder')} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">{t('notifications.affectedServices')}</label>
                  <input className={inp.replace('red', 'blue')} value={newForm.affectedServices} onChange={e => setNewForm(p => ({ ...p, affectedServices: e.target.value }))} placeholder={t('notifications.affectedServicesPlaceholder')} />
                </div>
              </div>
              <div className="flex gap-3 pt-2">
                <button onClick={() => setShowNew(false)} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm text-gray-600">{tCommon('cancel')}</button>
                <button onClick={() => createMutation.mutate({ ...newForm, incidentDate: instantOf(newForm.incidentDate), detectionDate: instantOf(newForm.detectionDate), significantAt: instantOf(newForm.significantAt), affectedSystems: newForm.affectedSystems.split(',').map(s => s.trim()).filter(Boolean), affectedServices: newForm.affectedServices.split(',').map(s => s.trim()).filter(Boolean) })}
                  disabled={!newForm.title || !newForm.incidentDate || !newForm.detectionDate || createMutation.isPending}
                  className="flex-1 flex items-center justify-center gap-2 bg-red-600 text-white py-2.5 rounded-xl text-sm font-semibold hover:bg-red-700 disabled:opacity-50">
                  {createMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <AlertTriangle className="w-4 h-4" />}
                  {t('notifications.register')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
