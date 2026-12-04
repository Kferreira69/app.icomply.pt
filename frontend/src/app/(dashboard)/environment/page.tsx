'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { environmentApi } from '@/lib/api';
import { usePermissions } from '@/hooks/use-permissions';
import { ModuleGuard } from '@/components/module-guard';
import { HelpButton } from '@/components/help/HelpButton';
import { Button } from '@/components/ui/button';
import {
  Recycle, CheckCircle2, XCircle, AlertCircle, MinusCircle, Pencil, Plus, Trash2, FileText, Scale, Target,
  Leaf, AlertTriangle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';

// ── labels ───────────────────────────────────────────────────────────────

// Labels come from the messages: environment.tabs, .reqStatus, .clauses, .conditions, .objStatus, .categories, .oblStatus, .scale
const TABS = [
  { key: 'requirements', icon: CheckCircle2 },
  { key: 'aspects',      icon: Leaf },
  { key: 'objectives',   icon: Target },
  { key: 'obligations',  icon: Scale },
] as const;
type TabKey = (typeof TABS)[number]['key'];

const REQ_STATUS: Record<string, { color: string; bg: string; icon: React.ElementType }> = {
  NOT_IMPLEMENTED: { color: 'text-red-600',    bg: 'bg-red-100',    icon: XCircle },
  PARTIAL:         { color: 'text-yellow-700', bg: 'bg-yellow-100', icon: AlertCircle },
  IMPLEMENTED:     { color: 'text-green-700',  bg: 'bg-green-100',  icon: CheckCircle2 },
  NOT_APPLICABLE:  { color: 'text-gray-500',   bg: 'bg-gray-100',   icon: MinusCircle },
};

const CLAUSES = ['4', '5', '6', '7', '8', '9', '10'];

const CONDITIONS = ['NORMAL', 'ABNORMAL', 'EMERGENCY'];
const OBJ_STATUS: Record<string, { cls: string }> = {
  PLANNED:      { cls: 'bg-gray-100 text-gray-600' },
  IN_PROGRESS:  { cls: 'bg-blue-100 text-blue-700' },
  ACHIEVED:     { cls: 'bg-green-100 text-green-700' },
  NOT_ACHIEVED: { cls: 'bg-red-100 text-red-600' },
  CANCELLED:    { cls: 'bg-gray-100 text-gray-400' },
};
const CATEGORIES = ['WASTE', 'EMISSIONS', 'WATER', 'NOISE', 'ENERGY', 'CHEMICALS', 'LICENCE', 'OTHER'];
const OBL_STATUS: Record<string, { cls: string }> = {
  NOT_ASSESSED:  { cls: 'bg-gray-100 text-gray-600' },
  COMPLIANT:     { cls: 'bg-green-100 text-green-700' },
  PARTIAL:       { cls: 'bg-yellow-100 text-yellow-700' },
  NON_COMPLIANT: { cls: 'bg-red-100 text-red-600' },
};

const SCALE = [1, 2, 3, 4, 5];
const SIGNIFICANCE_THRESHOLD = 12;

function useErrMsg() {
  const t = useTranslations('environment');
  return (e: any) => e?.response?.data?.message || e?.message || t('unexpectedError');
}
const toDateInput = (d?: string | null) => (d ? String(d).slice(0, 10) : '');
const fmtDate = (d?: string | null) => (d ? format(new Date(d), 'dd/MM/yyyy') : '—');
const inp = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-lime-200 focus:border-lime-500 outline-none';

// ── small building blocks ────────────────────────────────────────────────

function Modal({ title, onClose, children, onSave, busy, valid = true }: {
  title: string; onClose: () => void; children: React.ReactNode; onSave: () => void; busy?: boolean; valid?: boolean;
}) {
  const t = useTranslations('environment');
  const tc = useTranslations('common');
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
        <div className="p-5 border-b flex items-start justify-between gap-3">
          <h2 className="text-base font-semibold text-gray-900">{title}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-2xl leading-none">&times;</button>
        </div>
        <div className="p-5 space-y-3">{children}</div>
        <div className="p-5 border-t flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>{tc('cancel')}</Button>
          <Button size="sm" disabled={!valid || busy} onClick={onSave}>{busy ? t('saving') : tc('save')}</Button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}{hint && <span className="text-gray-400 font-normal"> {hint}</span>}</label>
      {children}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone: string }) {
  return (
    <div className={cn('rounded-xl p-4', tone)}>
      <div className="text-xs font-medium uppercase opacity-70 mb-1">{label}</div>
      <div className="text-2xl font-bold">{value}</div>
    </div>
  );
}

function useCrud(key: string, api: { create: (d: any) => Promise<any>; update: (id: string, d: any) => Promise<any>; remove: (id: string) => Promise<any> }) {
  const qc = useQueryClient();
  const errMsg = useErrMsg();
  const done = () => { qc.invalidateQueries({ queryKey: [key] }); qc.invalidateQueries({ queryKey: ['env-dashboard'] }); };
  const onError = (e: any) => alert(errMsg(e));
  return {
    save: useMutation({ mutationFn: ({ id, data }: { id?: string; data: any }) => (id ? api.update(id, data) : api.create(data)), onSuccess: done, onError }),
    remove: useMutation({ mutationFn: (id: string) => api.remove(id), onSuccess: done, onError }),
  };
}

// ── tab: ISO 14001 requirements ──────────────────────────────────────────

function RequirementModal({ item, onClose }: { item: any; onClose: () => void }) {
  const t = useTranslations('environment');
  const errMsg = useErrMsg();
  const qc = useQueryClient();
  const [form, setForm] = useState({ status: item.status, evidence: item.evidence ?? '', notes: item.notes ?? '' });
  const mut = useMutation({
    mutationFn: () => environmentApi.updateRequirement(item.id, form),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['env-dashboard'] }); onClose(); },
    onError: (e: any) => alert(errMsg(e)),
  });
  return (
    <Modal title={`${item.clauseNumber} — ${item.title}`} onClose={onClose} onSave={() => mut.mutate()} busy={mut.isPending}>
      {item.description && <p className="text-xs text-gray-500 bg-gray-50 rounded p-3">{item.description}</p>}
      <Field label={t('implementationStatus')}>
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(REQ_STATUS).map(([k, v]) => {
            const Icon = v.icon;
            return (
              <button key={k} type="button" onClick={() => setForm(p => ({ ...p, status: k }))}
                className={cn('flex items-center gap-2 px-3 py-2 rounded-lg border text-xs transition-all',
                  form.status === k ? `${v.bg} border-current font-medium ${v.color}` : 'border-gray-200 text-gray-500 hover:border-gray-300')}>
                <Icon className="w-3.5 h-3.5" /> {t(`reqStatus.${k}`)}
              </button>
            );
          })}
        </div>
      </Field>
      <Field label={t('evidence')} hint={t('evidenceHint')}>
        <textarea className={cn(inp, 'resize-none')} rows={3} value={form.evidence} onChange={e => setForm(p => ({ ...p, evidence: e.target.value }))} />
      </Field>
      <Field label={t('notes')}>
        <textarea className={cn(inp, 'resize-none')} rows={2} value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
      </Field>
    </Modal>
  );
}

function RequirementsTab({ requirements, canWrite }: { requirements: any[]; canWrite: boolean }) {
  const t = useTranslations('environment');
  const tc = useTranslations('common');
  const [edit, setEdit] = useState<any>(null);
  const groups = new Map<string, any[]>();
  requirements.forEach(r => { const k = r.clauseNumber.split('.')[0]; groups.set(k, [...(groups.get(k) ?? []), r]); });
  return (
    <div className="space-y-4">
      {[...groups.entries()].map(([clause, items]) => (
        <div key={clause} className="bg-white rounded-xl border overflow-hidden">
          <div className="px-5 py-2.5 bg-gray-50 border-b font-semibold text-sm text-gray-800">
            {t('clauseHeading', { clause: String(clause), title: CLAUSES.includes(clause) ? t(`clauses.c${clause}`) : '' })}
            <span className="ml-2 text-xs font-normal text-gray-400">{t('requirementCount', { count: items.length })}</span>
          </div>
          <div className="divide-y divide-gray-100">
            {items.map(r => {
              const stKey = REQ_STATUS[r.status] ? r.status : 'NOT_IMPLEMENTED';
              const st = REQ_STATUS[stKey];
              const Icon = st.icon;
              return (
                <div key={r.id} className="flex items-start gap-3 px-5 py-3 hover:bg-gray-50 group">
                  <span className="text-xs font-mono bg-lime-50 text-lime-700 rounded px-2 py-0.5 mt-0.5 w-14 text-center">{r.clauseNumber}</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900">{r.title}</p>
                    {r.description && <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{r.description}</p>}
                    {r.evidence && <p className="text-xs text-lime-700 mt-1 truncate">✓ {r.evidence}</p>}
                  </div>
                  <span className={cn('flex-shrink-0 text-xs px-2 py-1 rounded-full flex items-center gap-1 font-medium', st.bg, st.color)}>
                    <Icon className="w-3 h-3" /> {t(`reqStatus.${stKey}`)}
                  </span>
                  {canWrite && (
                    <button onClick={() => setEdit(r)} title={tc('edit')} className="opacity-0 group-hover:opacity-100 p-1.5 hover:bg-gray-200 rounded text-gray-400 transition-opacity">
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
      {edit && <RequirementModal item={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

// ── tab: aspects & impacts (6.1.2) ───────────────────────────────────────

function AspectModal({ item, onClose, onSave, busy }: { item: any | null; onClose: () => void; onSave: (d: any) => void; busy: boolean }) {
  const t = useTranslations('environment');
  const [f, setF] = useState({
    activity: item?.activity ?? '', aspect: item?.aspect ?? '', impact: item?.impact ?? '',
    condition: item?.condition ?? 'NORMAL', lifecycleStage: item?.lifecycleStage ?? '',
    severity: item?.severity ?? 1, probability: item?.probability ?? 1,
    controls: item?.controls ?? '', reviewDate: toDateInput(item?.reviewDate), status: item?.status ?? 'ACTIVE',
  });
  const s = (k: string, v: any) => setF(p => ({ ...p, [k]: v }));
  const score = Number(f.severity) * Number(f.probability);
  const significant = score >= SIGNIFICANCE_THRESHOLD || (f.condition === 'EMERGENCY' && Number(f.severity) >= 4);
  const valid = f.activity.trim() && f.aspect.trim() && f.impact.trim();
  return (
    <Modal title={item ? t('aspect.edit') : t('aspect.new')} onClose={onClose} busy={busy} valid={!!valid}
      onSave={() => onSave({ ...f, severity: Number(f.severity), probability: Number(f.probability), reviewDate: f.reviewDate || null })}>
      <Field label={t('aspect.activity')}><input className={inp} placeholder={t('aspect.activityPlaceholder')} value={f.activity} onChange={e => s('activity', e.target.value)} /></Field>
      <Field label={t('aspect.aspect')} hint={t('aspect.aspectHint')}><input className={inp} placeholder={t('aspect.aspectPlaceholder')} value={f.aspect} onChange={e => s('aspect', e.target.value)} /></Field>
      <Field label={t('aspect.impact')} hint={t('aspect.impactHint')}><input className={inp} placeholder={t('aspect.impactPlaceholder')} value={f.impact} onChange={e => s('impact', e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('aspect.condition')}>
          <select className={inp} value={f.condition} onChange={e => s('condition', e.target.value)}>
            {CONDITIONS.map(k => <option key={k} value={k}>{t(`conditions.${k}`)}</option>)}
          </select>
        </Field>
        <Field label={t('aspect.lifecycle')}><input className={inp} placeholder={t('aspect.lifecyclePlaceholder')} value={f.lifecycleStage} onChange={e => s('lifecycleStage', e.target.value)} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('aspect.severity')}>
          <select className={inp} value={f.severity} onChange={e => s('severity', e.target.value)}>{SCALE.map(n => <option key={n} value={n}>{t(`scale.s${n}`)}</option>)}</select>
        </Field>
        <Field label={t('aspect.probability')}>
          <select className={inp} value={f.probability} onChange={e => s('probability', e.target.value)}>{SCALE.map(n => <option key={n} value={n}>{t(`scale.s${n}`)}</option>)}</select>
        </Field>
      </div>
      <div className={cn('rounded-lg px-3 py-2 text-sm flex items-center justify-between', significant ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700')}>
        <span>{t.rich('aspect.significanceFormula', { score: String(score), b: chunks => <strong>{chunks}</strong> })}</span>
        <strong>{significant ? t('aspect.significant') : t('aspect.notSignificant')}</strong>
      </div>
      <p className="text-xs text-gray-400 -mt-1">{t('aspect.significanceRule', { threshold: String(SIGNIFICANCE_THRESHOLD) })}</p>
      <Field label={t('aspect.controls')}><textarea className={cn(inp, 'resize-none')} rows={2} value={f.controls} onChange={e => s('controls', e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('aspect.nextReview')}><input type="date" className={inp} value={f.reviewDate} onChange={e => s('reviewDate', e.target.value)} /></Field>
        <Field label={t('status')}>
          <select className={inp} value={f.status} onChange={e => s('status', e.target.value)}><option value="ACTIVE">{t('aspect.active')}</option><option value="CLOSED">{t('aspect.closed')}</option></select>
        </Field>
      </div>
    </Modal>
  );
}

function AspectsTab({ canWrite }: { canWrite: boolean }) {
  const t = useTranslations('environment');
  const tc = useTranslations('common');
  const { data = [], isLoading } = useQuery<any[]>({ queryKey: ['env-aspects'], queryFn: () => environmentApi.aspects.list().then(r => r.data) });
  const crud = useCrud('env-aspects', environmentApi.aspects);
  const [modal, setModal] = useState<{ item: any | null } | null>(null);
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500">{t('aspect.intro')}</p>
        {canWrite && <Button size="sm" onClick={() => setModal({ item: null })}><Plus className="w-4 h-4 mr-1" /> {t('aspect.add')}</Button>}
      </div>
      <div className="bg-white rounded-xl border overflow-x-auto">
        {isLoading ? <p className="p-6 text-sm text-gray-400">{tc('loading')}</p> : data.length === 0 ? (
          <p className="p-8 text-center text-sm text-gray-400">{t('aspect.empty')}</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-xs text-gray-500 uppercase">
              <tr><th className="text-left px-4 py-2">{t('aspect.colActivity')}</th><th className="text-left px-4 py-2">{t('aspect.colAspectImpact')}</th><th className="px-4 py-2">{t('aspect.condition')}</th><th className="px-4 py-2">S×P</th><th className="text-left px-4 py-2">{t('aspect.colControls')}</th><th /></tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data.map(a => (
                <tr key={a.id} className={cn('hover:bg-gray-50', a.status === 'CLOSED' && 'opacity-50')}>
                  <td className="px-4 py-3 align-top text-gray-700">{a.activity}{a.lifecycleStage && <div className="text-xs text-gray-400">{a.lifecycleStage}</div>}</td>
                  <td className="px-4 py-3 align-top"><div className="font-medium text-gray-900">{a.aspect}</div><div className="text-xs text-gray-500">→ {a.impact}</div></td>
                  <td className="px-4 py-3 align-top text-center text-xs text-gray-600">{CONDITIONS.includes(a.condition) ? t(`conditions.${a.condition}`) : a.condition}</td>
                  <td className="px-4 py-3 align-top text-center">
                    <span className={cn('inline-block text-xs font-semibold rounded-full px-2.5 py-0.5', a.isSignificant ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700')}>
                      {a.significance}{a.isSignificant ? ` · ${t('aspect.significantTag')}` : ''}
                    </span>
                  </td>
                  <td className="px-4 py-3 align-top text-xs text-gray-500 max-w-xs">{a.controls ?? '—'}</td>
                  <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                    {canWrite && (<>
                      <button title={tc('edit')} className="p-1.5 rounded hover:bg-gray-100 text-gray-400" onClick={() => setModal({ item: a })}><Pencil className="w-4 h-4" /></button>
                      <button title={tc('delete')} className="p-1.5 rounded hover:bg-red-50 text-red-500" onClick={() => { if (confirm(t('aspect.confirmDelete', { name: String(a.aspect) }))) crud.remove.mutate(a.id); }}><Trash2 className="w-4 h-4" /></button>
                    </>)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {modal && <AspectModal item={modal.item} busy={crud.save.isPending} onClose={() => setModal(null)}
        onSave={d => crud.save.mutate({ id: modal.item?.id, data: d }, { onSuccess: () => setModal(null) })} />}
    </div>
  );
}

// ── tab: objectives & targets (6.2) ──────────────────────────────────────

// When an objective follows an ESG metric, the server sends that metric's reported value as `effectiveCurrent`.
const currentOf = (o: any) => o.effectiveCurrent ?? o.current;

function progressOf(o: any): number | null {
  const cur = currentOf(o);
  if (o.baseline == null || o.target == null || cur == null || o.target === o.baseline) return null;
  return Math.max(0, Math.min(100, Math.round(((cur - o.baseline) / (o.target - o.baseline)) * 100)));
}

function ObjectiveModal({ item, onClose, onSave, busy }: { item: any | null; onClose: () => void; onSave: (d: any) => void; busy: boolean }) {
  const t = useTranslations('environment');
  const [f, setF] = useState({
    title: item?.title ?? '', description: item?.description ?? '', indicator: item?.indicator ?? '', unit: item?.unit ?? '',
    baseline: item?.baseline ?? '', target: item?.target ?? '', current: item?.current ?? '',
    deadline: toDateInput(item?.deadline), status: item?.status ?? 'PLANNED', actions: item?.actions ?? '',
    esgMetricId: item?.esgMetricId ?? '',
  });
  const s = (k: string, v: any) => setF(p => ({ ...p, [k]: v }));

  // Environmental ESG metrics (CSRD / GRI) this objective can follow; empty without ESG access.
  const { data: metrics = [] } = useQuery<any[]>({ queryKey: ['env-esg-metrics'], queryFn: () => environmentApi.esgMetrics().then(r => r.data) });
  const linked = metrics.find(m => m.id === f.esgMetricId);
  function pickMetric(id: string) {
    const m = metrics.find(x => x.id === id);
    setF(p => ({
      ...p, esgMetricId: id,
      // first time a metric is chosen, borrow its indicator / unit / target instead of retyping them
      indicator: id && !p.indicator ? `${m?.standardCode} · ${m?.indicator}` : p.indicator,
      unit: id && !p.unit ? m?.unit ?? '' : p.unit,
      target: id && p.target === '' && m?.targetValue != null ? m.targetValue : p.target,
    }));
  }

  return (
    <Modal title={item ? t('objective.edit') : t('objective.new')} onClose={onClose} busy={busy} valid={!!f.title.trim()}
      onSave={() => {
        const body: any = { ...f, deadline: f.deadline || null, esgMetricId: f.esgMetricId || null };
        // users without ESG access cannot see the link: sending it back unchanged must not be treated as an edit of the link
        if (item && (item.esgMetricId ?? null) === body.esgMetricId) delete body.esgMetricId;
        onSave(body);
      }}>
      <Field label={t('objective.title')}><input className={inp} placeholder={t('objective.titlePlaceholder')} value={f.title} onChange={e => s('title', e.target.value)} /></Field>
      <Field label={t('objective.description')}><textarea className={cn(inp, 'resize-none')} rows={2} value={f.description} onChange={e => s('description', e.target.value)} /></Field>
      {metrics.length > 0 && (
        <Field label={t('objective.linkMetric')} hint={t('objective.linkMetricHint')}>
          <select className={inp} value={f.esgMetricId} onChange={e => pickMetric(e.target.value)}>
            <option value="">{t('objective.noLink')}</option>
            {metrics.map(m => (
              <option key={m.id} value={m.id}>
                {m.framework} {m.standardCode} · {m.indicator} ({m.year}){m.actualValue != null ? ` — ${m.actualValue}${m.unit ? ` ${m.unit}` : ''}` : ` — ${t('objective.noValueYet')}`}
              </option>
            ))}
          </select>
        </Field>
      )}
      <div className="grid grid-cols-3 gap-3">
        <div className="col-span-2"><Field label={t('objective.indicator')}><input className={inp} placeholder={t('objective.indicatorPlaceholder')} value={f.indicator} onChange={e => s('indicator', e.target.value)} /></Field></div>
        <Field label={t('objective.unit')}><input className={inp} placeholder="kWh, t, %" value={f.unit} onChange={e => s('unit', e.target.value)} /></Field>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Field label={t('objective.baseline')}><input type="number" className={inp} value={f.baseline} onChange={e => s('baseline', e.target.value)} /></Field>
        <Field label={t('objective.target')}><input type="number" className={inp} value={f.target} onChange={e => s('target', e.target.value)} /></Field>
        <Field label={t('objective.current')}>
          {linked?.actualValue != null ? (
            <input type="number" className={cn(inp, 'bg-gray-50 text-gray-500')} value={linked.actualValue} disabled title={t('objective.fromMetric')} />
          ) : (
            <input type="number" className={inp} value={f.current} onChange={e => s('current', e.target.value)} />
          )}
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('objective.deadline')}><input type="date" className={inp} value={f.deadline} onChange={e => s('deadline', e.target.value)} /></Field>
        <Field label={t('status')}>
          <select className={inp} value={f.status} onChange={e => s('status', e.target.value)}>
            {Object.keys(OBJ_STATUS).map(k => <option key={k} value={k}>{t(`objStatus.${k}`)}</option>)}
          </select>
        </Field>
      </div>
      <Field label={t('objective.actions')} hint={t('objective.actionsHint')}><textarea className={cn(inp, 'resize-none')} rows={2} value={f.actions} onChange={e => s('actions', e.target.value)} /></Field>
    </Modal>
  );
}

function ObjectivesTab({ canWrite }: { canWrite: boolean }) {
  const t = useTranslations('environment');
  const tc = useTranslations('common');
  const { data = [], isLoading } = useQuery<any[]>({ queryKey: ['env-objectives'], queryFn: () => environmentApi.objectives.list().then(r => r.data) });
  const crud = useCrud('env-objectives', environmentApi.objectives);
  const [modal, setModal] = useState<{ item: any | null } | null>(null);
  const now = Date.now();
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500">{t('objective.intro')}</p>
        {canWrite && <Button size="sm" onClick={() => setModal({ item: null })}><Plus className="w-4 h-4 mr-1" /> {t('objective.add')}</Button>}
      </div>
      {isLoading ? <p className="text-sm text-gray-400">{tc('loading')}</p> : data.length === 0 ? (
        <div className="bg-white rounded-xl border p-8 text-center text-sm text-gray-400">{t('objective.empty')}</div>
      ) : (
        <div className="grid md:grid-cols-2 gap-3">
          {data.map(o => {
            const stKey = OBJ_STATUS[o.status] ? o.status : 'PLANNED';
            const st = OBJ_STATUS[stKey];
            const pct = progressOf(o);
            const overdue = o.deadline && new Date(o.deadline).getTime() < now && ['PLANNED', 'IN_PROGRESS'].includes(o.status);
            return (
              <div key={o.id} className="bg-white rounded-xl border p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium text-gray-900 text-sm">{o.title}</p>
                  <span className={cn('text-xs font-medium rounded-full px-2.5 py-0.5 whitespace-nowrap', st.cls)}>{t(`objStatus.${stKey}`)}</span>
                </div>
                {o.indicator && <p className="text-xs text-gray-500">{o.indicator}{o.unit ? ` (${o.unit})` : ''}</p>}
                {o.esgLinked && (
                  <Link href="/esg" className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 rounded-full px-2 py-0.5 hover:bg-emerald-100">
                    <Leaf className="w-3 h-3" /> {t('objective.linkedEsg')}{o.esgMetric ? ` · ${o.esgMetric.standardCode} (${o.esgMetric.year})` : ''}
                  </Link>
                )}
                {pct !== null && (
                  <div>
                    <div className="h-2 bg-gray-100 rounded-full overflow-hidden"><div className="h-full bg-lime-500" style={{ width: `${pct}%` }} /></div>
                    <p className="text-xs text-gray-500 mt-1">{o.baseline} → <strong>{currentOf(o)}</strong> → {t('objective.targetValue', { target: String(o.target) })}{o.unit ? ` ${o.unit}` : ''} · {pct}%</p>
                  </div>
                )}
                <div className="flex items-center justify-between text-xs">
                  <span className={cn(overdue ? 'text-red-600 font-medium' : 'text-gray-400')}>{t('objective.deadlineValue', { date: fmtDate(o.deadline) })}{overdue ? ` · ${t('overdue')}` : ''}</span>
                  {canWrite && (
                    <span>
                      <button title={tc('edit')} className="p-1.5 rounded hover:bg-gray-100 text-gray-400" onClick={() => setModal({ item: o })}><Pencil className="w-4 h-4" /></button>
                      <button title={tc('delete')} className="p-1.5 rounded hover:bg-red-50 text-red-500" onClick={() => { if (confirm(t('objective.confirmDelete', { name: String(o.title) }))) crud.remove.mutate(o.id); }}><Trash2 className="w-4 h-4" /></button>
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {modal && <ObjectiveModal item={modal.item} busy={crud.save.isPending} onClose={() => setModal(null)}
        onSave={d => crud.save.mutate({ id: modal.item?.id, data: d }, { onSuccess: () => setModal(null) })} />}
    </div>
  );
}

// ── tab: legal & other requirements (6.1.3 / 9.1.2) ──────────────────────

function ObligationModal({ item, onClose, onSave, busy }: { item: any | null; onClose: () => void; onSave: (d: any) => void; busy: boolean }) {
  const t = useTranslations('environment');
  const [f, setF] = useState({
    title: item?.title ?? '', source: item?.source ?? '', category: item?.category ?? 'OTHER',
    requirement: item?.requirement ?? '', applicability: item?.applicability ?? '',
    complianceStatus: item?.complianceStatus ?? 'NOT_ASSESSED', nextEvaluationAt: toDateInput(item?.nextEvaluationAt), notes: item?.notes ?? '',
  });
  const s = (k: string, v: any) => setF(p => ({ ...p, [k]: v }));
  return (
    <Modal title={item ? t('obligation.edit') : t('obligation.new')} onClose={onClose} busy={busy} valid={!!f.title.trim()}
      onSave={() => onSave({ ...f, nextEvaluationAt: f.nextEvaluationAt || null })}>
      <Field label={t('obligation.title')}><input className={inp} placeholder={t('obligation.titlePlaceholder')} value={f.title} onChange={e => s('title', e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('obligation.source')} hint={t('obligation.sourceHint')}><input className={inp} placeholder={t('obligation.sourcePlaceholder')} value={f.source} onChange={e => s('source', e.target.value)} /></Field>
        <Field label={t('obligation.category')}>
          <select className={inp} value={f.category} onChange={e => s('category', e.target.value)}>
            {CATEGORIES.map(k => <option key={k} value={k}>{t(`categories.${k}`)}</option>)}
          </select>
        </Field>
      </div>
      <Field label={t('obligation.requirement')}><textarea className={cn(inp, 'resize-none')} rows={2} value={f.requirement} onChange={e => s('requirement', e.target.value)} /></Field>
      <Field label={t('obligation.applicability')} hint={t('obligation.applicabilityHint')}><input className={inp} value={f.applicability} onChange={e => s('applicability', e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('obligation.complianceStatus')}>
          <select className={inp} value={f.complianceStatus} onChange={e => s('complianceStatus', e.target.value)}>
            {Object.keys(OBL_STATUS).map(k => <option key={k} value={k}>{t(`oblStatus.${k}`)}</option>)}
          </select>
        </Field>
        <Field label={t('obligation.nextEvaluation')}><input type="date" className={inp} value={f.nextEvaluationAt} onChange={e => s('nextEvaluationAt', e.target.value)} /></Field>
      </div>
      <Field label={t('notes')}><textarea className={cn(inp, 'resize-none')} rows={2} value={f.notes} onChange={e => s('notes', e.target.value)} /></Field>
    </Modal>
  );
}

function ObligationsTab({ canWrite }: { canWrite: boolean }) {
  const t = useTranslations('environment');
  const tc = useTranslations('common');
  const { data = [], isLoading } = useQuery<any[]>({ queryKey: ['env-obligations'], queryFn: () => environmentApi.obligations.list().then(r => r.data) });
  const crud = useCrud('env-obligations', environmentApi.obligations);
  const [modal, setModal] = useState<{ item: any | null } | null>(null);
  const now = Date.now();
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500">{t('obligation.intro')}</p>
        {canWrite && <Button size="sm" onClick={() => setModal({ item: null })}><Plus className="w-4 h-4 mr-1" /> {t('obligation.add')}</Button>}
      </div>
      <div className="bg-white rounded-xl border overflow-x-auto">
        {isLoading ? <p className="p-6 text-sm text-gray-400">{tc('loading')}</p> : data.length === 0 ? (
          <p className="p-8 text-center text-sm text-gray-400">{t('obligation.empty')}</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-xs text-gray-500 uppercase">
              <tr><th className="text-left px-4 py-2">{t('obligation.colRequirement')}</th><th className="text-left px-4 py-2">{t('obligation.category')}</th><th className="px-4 py-2">{t('obligation.colCompliance')}</th><th className="px-4 py-2">{t('obligation.nextEvaluation')}</th><th /></tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data.map(o => {
                const stKey = OBL_STATUS[o.complianceStatus] ? o.complianceStatus : 'NOT_ASSESSED';
                const st = OBL_STATUS[stKey];
                const overdue = o.nextEvaluationAt && new Date(o.nextEvaluationAt).getTime() < now;
                return (
                  <tr key={o.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 align-top"><div className="font-medium text-gray-900">{o.title}</div>{o.source && <div className="text-xs text-gray-500">{o.source}</div>}</td>
                    <td className="px-4 py-3 align-top text-xs text-gray-600">{CATEGORIES.includes(o.category) ? t(`categories.${o.category}`) : o.category}</td>
                    <td className="px-4 py-3 align-top text-center"><span className={cn('text-xs font-medium rounded-full px-2.5 py-0.5', st.cls)}>{t(`oblStatus.${stKey}`)}</span></td>
                    <td className={cn('px-4 py-3 align-top text-center text-xs', overdue ? 'text-red-600 font-medium' : 'text-gray-500')}>{fmtDate(o.nextEvaluationAt)}{overdue ? ` · ${t('overdue')}` : ''}</td>
                    <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                      {canWrite && (<>
                        <button title={tc('edit')} className="p-1.5 rounded hover:bg-gray-100 text-gray-400" onClick={() => setModal({ item: o })}><Pencil className="w-4 h-4" /></button>
                        <button title={tc('delete')} className="p-1.5 rounded hover:bg-red-50 text-red-500" onClick={() => { if (confirm(t('obligation.confirmDelete', { name: String(o.title) }))) crud.remove.mutate(o.id); }}><Trash2 className="w-4 h-4" /></button>
                      </>)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {modal && <ObligationModal item={modal.item} busy={crud.save.isPending} onClose={() => setModal(null)}
        onSave={d => crud.save.mutate({ id: modal.item?.id, data: d }, { onSuccess: () => setModal(null) })} />}
    </div>
  );
}

// ── page ─────────────────────────────────────────────────────────────────

function EnvironmentInner() {
  const t = useTranslations('environment');
  const tc = useTranslations('common');
  const params = useSearchParams();
  const initial = params.get('tab') as TabKey | null;
  const [tab, setTab] = useState<TabKey>(TABS.some(x => x.key === initial) ? (initial as TabKey) : 'requirements');
  // a link to another tab while the page is already open (e.g. from search) only changes the query string
  useEffect(() => { if (initial && TABS.some(x => x.key === initial)) setTab(initial); }, [initial]);
  const { can } = usePermissions();
  const canWrite = can('environment', 2);

  const { data: dash, isLoading } = useQuery({ queryKey: ['env-dashboard'], queryFn: () => environmentApi.dashboard().then(r => r.data) });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-lime-600 rounded-xl flex items-center justify-center"><Recycle className="w-5 h-5 text-white" /></div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">{t('title')}</h1>
            <p className="text-sm text-gray-500">
              {t('subtitle')}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Link href="/quality/documents?standard=ISO_14001" className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50">
            <FileText className="w-4 h-4 text-lime-600" /> {t('documentsLink')}
          </Link>
          <Link href="/esg" className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50">
            <Leaf className="w-4 h-4 text-emerald-600" /> {t('esgLink')}
          </Link>
          <Link href="/policies" className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50">
            {t('policyLink')}
          </Link>
        </div>
      </div>

      {isLoading || !dash ? <p className="text-center py-12 text-gray-400">{tc('loading')}</p> : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
            <Stat label={t('stats.compliance')} value={`${dash.score}%`} tone="bg-lime-50 text-lime-800" />
            <Stat label={t('stats.implemented')} value={`${dash.summary.implemented}/${dash.summary.total}`} tone="bg-green-50 text-green-800" />
            <Stat label={t('stats.partial')} value={dash.summary.partial} tone="bg-yellow-50 text-yellow-800" />
            <Stat label={t('stats.toImplement')} value={dash.summary.notImplemented} tone="bg-red-50 text-red-700" />
            <Stat label={t('stats.significantAspects')} value={`${dash.aspects.significant}/${dash.aspects.total}`} tone="bg-orange-50 text-orange-800" />
            <Stat label={t('stats.overdueObjectives')} value={dash.objectives.overdue} tone={dash.objectives.overdue ? 'bg-red-50 text-red-700' : 'bg-gray-50 text-gray-700'} />
            <Stat label={t('stats.nonCompliant')} value={dash.obligations.nonCompliant} tone={dash.obligations.nonCompliant ? 'bg-red-50 text-red-700' : 'bg-gray-50 text-gray-700'} />
          </div>

          {(dash.obligations.evaluationOverdue > 0 || dash.obligations.notAssessed > 0) && (
            <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-4 py-2.5 text-sm">
              <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              <span>
                {dash.obligations.evaluationOverdue > 0 && <>{t('evaluationOverdue', { count: Number(dash.obligations.evaluationOverdue) })} </>}
                {dash.obligations.notAssessed > 0 && <>{t('notAssessed', { count: Number(dash.obligations.notAssessed) })}</>}
              </span>
            </div>
          )}

          <div className="flex gap-1 border-b overflow-x-auto">
            {TABS.map(item => {
              const Icon = item.icon;
              return (
                <button key={item.key} onClick={() => setTab(item.key)}
                  className={cn('flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition-colors',
                    tab === item.key ? 'border-lime-600 text-lime-700' : 'border-transparent text-gray-500 hover:text-gray-800')}>
                  <Icon className="w-4 h-4" /> {t(`tabs.${item.key}`)}
                </button>
              );
            })}
          </div>

          {tab === 'requirements' && <RequirementsTab requirements={dash.requirements} canWrite={canWrite} />}
          {tab === 'aspects' && <AspectsTab canWrite={canWrite} />}
          {tab === 'objectives' && <ObjectivesTab canWrite={canWrite} />}
          {tab === 'obligations' && <ObligationsTab canWrite={canWrite} />}
        </>
      )}
    </div>
  );
}

export default function EnvironmentPage() {
  return (
    <ModuleGuard moduleKey="environment">
      <Suspense fallback={null}>
        <EnvironmentInner />
      </Suspense>
      <HelpButton page="environment" />
    </ModuleGuard>
  );
}
