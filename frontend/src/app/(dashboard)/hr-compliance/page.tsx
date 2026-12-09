'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { intlLocale } from '@/i18n/format';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { hrComplianceApi } from '@/lib/api';
import {
  Briefcase, Users, AlertTriangle, BookOpen, FileText, Globe,
  Plus, CheckCircle, XCircle, Clock, Loader2, TrendingDown,
  ChevronRight, BarChart2, Shield, Edit, TrendingUp, HardHat,
  Home, GraduationCap, X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { WriteOnly } from '@/components/permissions/write-only';

// ── Tabs ──────────────────────────────────────────────────────────────────────

// Labels come from the messages: hrCompliance.tabs.<key>
const TABS = [
  { key: 'dashboard',   icon: BarChart2 },
  { key: 'pay',         icon: TrendingDown },
  { key: 'gap',         icon: TrendingUp },
  { key: 'shst',        icon: HardHat },
  { key: 'remote',      icon: Home },
  { key: 'training',    icon: GraduationCap },
  { key: 'contracts',   icon: FileText },
];

// ── Helpers ───────────────────────────────────────────────────────────────────

function StatCard({ icon: Icon, label, value, color, sub }: { icon: any; label: string; value: any; color: string; sub?: string }) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
      <div className="flex items-start gap-4">
        <div className={cn('w-11 h-11 rounded-xl flex items-center justify-center', color)}>
          <Icon className="w-5 h-5" />
        </div>
        <div>
          <p className="text-2xl font-bold text-gray-900">{value}</p>
          <p className="text-sm text-gray-500">{label}</p>
          {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
        </div>
      </div>
    </div>
  );
}

function ModalShell({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b">
          <h2 className="text-base font-semibold text-gray-900">{title}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-5 space-y-4">{children}</div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium text-gray-600 mb-1">{label}</label>
      {children}
    </div>
  );
}

const inputCls = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30';
const selectCls = inputCls;

// ── Dashboard tab ─────────────────────────────────────────────────────────────

function DashboardTab() {
  const t = useTranslations('hrCompliance');
  const { data, isLoading } = useQuery({
    queryKey: ['hr-dashboard'],
    queryFn: () => hrComplianceApi.dashboard().then(r => r.data),
  });

  if (isLoading) return <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard icon={TrendingDown} label={t('stats.salaryBands')}  value={data?.salaryBands ?? 0}          color="bg-blue-50 text-blue-600" />
        <StatCard icon={Shield}       label={t('stats.openIncidents')}   value={data?.shstOpenIncidents ?? 0}    color="bg-red-50 text-red-600" />
        <StatCard icon={Users}        label={t('stats.activeContracts')}          value={data?.activeContracts ?? 0}     color="bg-green-50 text-green-600" />
        <StatCard icon={Globe}        label={t('stats.remoteWorkers')}      value={data?.remoteWorkers ?? 0}       color="bg-purple-50 text-purple-600" />
        <StatCard icon={BookOpen}     label={t('stats.completedTraining')}       value={data?.trainingCompletions ?? 0} color="bg-orange-50 text-orange-600" />
        <StatCard icon={BookOpen}     label={t('stats.plannedTraining')}        value={data?.trainings ?? 0}           color="bg-yellow-50 text-yellow-600" />
      </div>

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
        <h3 className="text-sm font-semibold text-gray-700 mb-4">{t('submodules.title')}</h3>
        <div className="grid grid-cols-2 gap-3">
          {[
            { key: 'payTransparency', status: 'active' },
            { key: 'payGap', status: 'active' },
            { key: 'shst', status: 'active' },
            { key: 'whistleblowing', status: 'nav' },
            { key: 'training', status: 'active' },
            { key: 'policies', status: 'nav' },
            { key: 'esg', status: 'coming' },
            { key: 'gdpr', status: 'nav' },
            { key: 'contracts', status: 'active' },
            { key: 'remote', status: 'active' },
          ].map(m => (
            <div key={m.key} className="flex items-center gap-3 p-3 rounded-lg bg-gray-50">
              <div className={cn('w-2 h-2 rounded-full flex-shrink-0', {
                'bg-green-500': m.status === 'active',
                'bg-blue-400':  m.status === 'nav',
                'bg-gray-300':  m.status === 'coming',
              })} />
              <span className="text-sm text-gray-700">{t(`submodules.${m.key}`)}</span>
              {m.status === 'coming' && <span className="ml-auto text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded">{t('submodules.soon')}</span>}
              {m.status === 'nav'    && <span className="ml-auto text-xs text-blue-500">{t('submodules.separate')}</span>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Pay Transparency tab ──────────────────────────────────────────────────────

function PayTab() {
  const t = useTranslations('hrCompliance');
  const tc = useTranslations('common');
  const locale = intlLocale(useLocale());
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<any>({ jobFamily: '', jobLevel: '', minSalary: '', maxSalary: '', currency: 'EUR' });

  const { data: bands, isLoading } = useQuery({
    queryKey: ['hr-salary-bands'],
    queryFn: () => hrComplianceApi.listBands().then(r => r.data),
  });

  const createMutation = useMutation({
    mutationFn: (d: any) => hrComplianceApi.createBand(d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['hr-salary-bands'] });
      setShowForm(false);
      setForm({ jobFamily: '', jobLevel: '', minSalary: '', maxSalary: '', currency: 'EUR' });
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold text-gray-900">{t('pay.title')}</h3>
          <p className="text-sm text-gray-500">{t('pay.subtitle')}</p>
        </div>
        <WriteOnly module="hrCompliance">
          <button onClick={() => setShowForm(true)} className="flex items-center gap-1.5 bg-blue-600 text-white px-3 py-2 rounded-lg text-sm font-medium hover:bg-blue-700">
            <Plus className="w-4 h-4" /> {t('pay.newBand')}
          </button>
        </WriteOnly>
      </div>

      {showForm && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 grid grid-cols-3 gap-3">
          {[
            { label: t('pay.jobFamily'), field: 'jobFamily', placeholder: t('pay.jobFamilyPlaceholder') },
            { label: t('level'), field: 'jobLevel', placeholder: t('levelPlaceholder') },
            { label: t('pay.minSalary'), field: 'minSalary', type: 'number' },
            { label: t('pay.maxSalary'), field: 'maxSalary', type: 'number' },
            { label: t('currency'), field: 'currency', placeholder: 'EUR' },
          ].map(f => (
            <div key={f.field}>
              <label className="block text-xs font-medium text-gray-600 mb-1">{f.label}</label>
              <input
                type={f.type || 'text'}
                value={form[f.field]}
                onChange={e => setForm((p: any) => ({ ...p, [f.field]: e.target.value }))}
                placeholder={f.placeholder || ''}
                className={inputCls}
              />
            </div>
          ))}
          <div className="col-span-3 flex gap-2 justify-end">
            <button onClick={() => setShowForm(false)} className="px-3 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">{tc('cancel')}</button>
            <button onClick={() => createMutation.mutate(form)} disabled={createMutation.isPending} className="px-4 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 disabled:opacity-50">
              {createMutation.isPending ? tc('saving') : tc('save')}
            </button>
          </div>
        </div>
      )}

      {isLoading ? <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div> : (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="bg-gray-50 border-b">
                {[t('pay.colFamily'), t('level'), t('pay.colMin'), t('pay.colMax'), t('currency'), t('pay.colGap'), t('pay.colActive')].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(bands || []).map((b: any) => {
                const latestGap = b.payGapAnalyses?.[0];
                const gap = latestGap?.gapPercentage != null ? Number(latestGap.gapPercentage) : null;
                return (
                  <tr key={b.id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm font-medium text-gray-900">{b.jobFamily}</td>
                    <td className="px-4 py-3 text-sm text-gray-600">{b.jobLevel}</td>
                    <td className="px-4 py-3 text-sm text-gray-600">€{Number(b.minSalary).toLocaleString(locale)}</td>
                    <td className="px-4 py-3 text-sm text-gray-600">€{Number(b.maxSalary).toLocaleString(locale)}</td>
                    <td className="px-4 py-3 text-xs text-gray-500">{b.currency}</td>
                    <td className="px-4 py-3">
                      {gap !== null ? (
                        <span className={cn('text-xs font-medium', gap > 5 ? 'text-red-600' : gap > 0 ? 'text-yellow-600' : 'text-green-600')}>
                          {gap > 0 ? `+${gap.toFixed(1)}%` : `${gap.toFixed(1)}%`}
                        </span>
                      ) : <span className="text-xs text-gray-400">{t('na')}</span>}
                    </td>
                    <td className="px-4 py-3">
                      {b.isActive ? <CheckCircle className="w-4 h-4 text-green-500" /> : <XCircle className="w-4 h-4 text-gray-300" />}
                    </td>
                  </tr>
                );
              })}
              {!bands?.length && (
                <tr><td colSpan={7} className="text-center py-8 text-gray-400 text-sm">{t('pay.empty')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Gap Salarial tab ──────────────────────────────────────────────────────────

interface SalaryBandForm {
  role: string;
  level: string;
  minSalary: string;
  maxSalary: string;
  medianSalary: string;
  currency: string;
  genderPayGap: string;
}

const gapText = (analysis?: any): string =>
  analysis?.gapPercentage != null ? String(Number(analysis.gapPercentage)) : '';

const EMPTY_BAND_FORM: SalaryBandForm = { role: '', level: '', minSalary: '', maxSalary: '', medianSalary: '', currency: 'EUR', genderPayGap: '' };

function SalaryBandModal({ initial, onClose, onSave, saving }: { initial: SalaryBandForm; onClose: () => void; onSave: (d: SalaryBandForm) => void; saving: boolean }) {
  const t = useTranslations('hrCompliance');
  const tc = useTranslations('common');
  const [form, setForm] = useState<SalaryBandForm>(initial);
  const gapOutOfRange = form.genderPayGap !== '' && Math.abs(Number(form.genderPayGap)) > 999.99;
  const set = (k: keyof SalaryBandForm) => (e: React.ChangeEvent<HTMLInputElement>) => setForm(p => ({ ...p, [k]: e.target.value }));

  return (
    <ModalShell title={initial.role ? t('band.edit') : t('band.new')} onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <Field label={`${t('band.role')} *`}><input value={form.role} onChange={set('role')} className={inputCls} placeholder={t('band.rolePlaceholder')} /></Field>
        </div>
        <Field label={t('level')}><input value={form.level} onChange={set('level')} className={inputCls} placeholder={t('levelPlaceholder')} /></Field>
        <Field label={t('currency')}><input value={form.currency} onChange={set('currency')} className={inputCls} /></Field>
        <Field label={t('band.minSalary')}><input type="number" value={form.minSalary} onChange={set('minSalary')} className={inputCls} /></Field>
        <Field label={t('band.maxSalary')}><input type="number" value={form.maxSalary} onChange={set('maxSalary')} className={inputCls} /></Field>
        <Field label={t('band.median')}><input type="number" value={form.medianSalary} onChange={set('medianSalary')} className={inputCls} /></Field>
        <Field label={t('band.genderGap')}><input type="number" step="0.1" value={form.genderPayGap} onChange={set('genderPayGap')} className={inputCls} placeholder={t('band.genderGapPlaceholder')} /></Field>
      </div>
      {gapOutOfRange && <p className="text-xs text-red-600">{t('band.gapRange')}</p>}
      <div className="flex gap-2 justify-end pt-2">
        <button onClick={onClose} className="px-3 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">{tc('cancel')}</button>
        <button onClick={() => onSave(form)} disabled={saving || !form.role || gapOutOfRange} className="px-4 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 disabled:opacity-50">
          {saving ? tc('saving') : tc('save')}
        </button>
      </div>
    </ModalShell>
  );
}

function GapTab() {
  const t = useTranslations('hrCompliance');
  const locale = intlLocale(useLocale());
  const qc = useQueryClient();
  const [modal, setModal] = useState<{ open: boolean; record: any | null }>({ open: false, record: null });

  const { data: bands, isLoading } = useQuery({
    queryKey: ['hr-salary-bands'],
    queryFn: () => hrComplianceApi.listBands().then(r => r.data),
  });

  const bandPayload = (d: SalaryBandForm) => ({
    jobFamily: d.role, jobLevel: d.level, minSalary: d.minSalary, maxSalary: d.maxSalary,
    midSalary: d.medianSalary, currency: d.currency,
  });

  // The gender pay gap is stored per year in the band's pay gap analysis, not on the band.
  const savePayGap = async (bandId: string, typed: string, latest?: any) => {
    if (typed === gapText(latest)) return;
    const year = Math.max(latest?.year ?? 0, new Date().getFullYear());
    await hrComplianceApi.upsertPayGap(bandId, { year, gapPercentage: typed });
  };

  const createMutation = useMutation({
    mutationFn: async (d: SalaryBandForm) => {
      const { data: band } = await hrComplianceApi.createBand(bandPayload(d));
      await savePayGap(band.id, d.genderPayGap);
    },
    onSuccess: () => setModal({ open: false, record: null }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['hr-salary-bands'] }),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ record, data }: { record: any; data: SalaryBandForm }) => {
      await hrComplianceApi.updateBand(record.id, bandPayload(data));
      await savePayGap(record.id, data.genderPayGap, record.payGapAnalyses?.[0]);
    },
    onSuccess: () => setModal({ open: false, record: null }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['hr-salary-bands'] }),
  });

  const items: any[] = bands || [];
  // Bands without a recorded gap do not count as 0%.
  const gaps: number[] = items
    .map((b: any) => b.payGapAnalyses?.[0]?.gapPercentage)
    .filter((g: any) => g !== null && g !== undefined)
    .map(Number);
  const avgGap = gaps.length ? (gaps.reduce((a: number, b: number) => a + b, 0) / gaps.length) : 0;
  const highGapCount = gaps.filter((g: number) => g > 5).length;

  const saving = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="space-y-4">
      {/* KPIs */}
      <div className="grid grid-cols-3 gap-4">
        <StatCard icon={TrendingUp} label={t('gap.average')} value={`${avgGap.toFixed(1)}%`} color="bg-blue-50 text-blue-600" />
        <StatCard icon={AlertTriangle} label={t('gap.highGap')} value={highGapCount} color="bg-red-50 text-red-600" />
        <StatCard icon={BarChart2} label={t('gap.totalBands')} value={items.length} color="bg-green-50 text-green-600" />
      </div>

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold text-gray-900">{t('gap.title')}</h3>
          <p className="text-sm text-gray-500">{t('gap.subtitle')}</p>
        </div>
        <WriteOnly module="hrCompliance">
          <button onClick={() => setModal({ open: true, record: null })} className="flex items-center gap-1.5 bg-blue-600 text-white px-3 py-2 rounded-lg text-sm font-medium hover:bg-blue-700">
            <Plus className="w-4 h-4" /> {t('pay.newBand')}
          </button>
        </WriteOnly>
      </div>

      {isLoading ? <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div> : (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="bg-gray-50 border-b">
                {[t('band.role'), t('level'), t('band.minSalary'), t('band.maxSalary'), t('band.median'), t('band.genderGap'), ''].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((b: any) => {
                const latestGap = b.payGapAnalyses?.[0];
                const gap = latestGap?.gapPercentage != null ? Number(latestGap.gapPercentage) : null;
                return (
                  <tr key={b.id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm font-medium text-gray-900">{b.jobFamily}</td>
                    <td className="px-4 py-3 text-sm text-gray-600">{b.jobLevel || '—'}</td>
                    <td className="px-4 py-3 text-sm text-gray-600">€{Number(b.minSalary).toLocaleString(locale)}</td>
                    <td className="px-4 py-3 text-sm text-gray-600">€{Number(b.maxSalary).toLocaleString(locale)}</td>
                    <td className="px-4 py-3 text-sm text-gray-600">
                      {b.midSalary ? `€${Number(b.midSalary).toLocaleString(locale)}` : '—'}
                    </td>
                    <td className="px-4 py-3">
                      {gap !== null ? (
                        <span className={cn('text-xs font-semibold px-2 py-0.5 rounded-full', gap > 5 ? 'bg-red-100 text-red-700' : gap > 0 ? 'bg-yellow-100 text-yellow-700' : 'bg-green-100 text-green-700')}>
                          {gap > 0 ? `+${gap.toFixed(1)}%` : `${gap.toFixed(1)}%`}
                        </span>
                      ) : <span className="text-xs text-gray-400">{t('na')}</span>}
                    </td>
                    <td className="px-4 py-3">
                      <WriteOnly module="hrCompliance">
                        <button onClick={() => setModal({ open: true, record: b })} className="text-gray-400 hover:text-blue-600">
                          <Edit className="w-4 h-4" />
                        </button>
                      </WriteOnly>
                    </td>
                  </tr>
                );
              })}
              {!items.length && (
                <tr><td colSpan={7} className="text-center py-8 text-gray-400 text-sm">{t('pay.empty')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {modal.open && (
        <SalaryBandModal
          initial={modal.record ? { role: modal.record.jobFamily, level: modal.record.jobLevel || '', minSalary: String(modal.record.minSalary), maxSalary: String(modal.record.maxSalary), medianSalary: String(modal.record.midSalary || ''), currency: modal.record.currency, genderPayGap: gapText(modal.record.payGapAnalyses?.[0]) } : EMPTY_BAND_FORM}
          onClose={() => setModal({ open: false, record: null })}
          onSave={d => modal.record ? updateMutation.mutate({ record: modal.record, data: d }) : createMutation.mutate(d)}
          saving={saving}
        />
      )}
    </div>
  );
}

// ── SHST tab ──────────────────────────────────────────────────────────────────

interface ShstForm {
  incidentDate: string;
  type: string;
  severity: string;
  department: string;
  description: string;
  injuriesCount: string;
  correctiveAction: string;
  status: string;
}

const EMPTY_SHST: ShstForm = { incidentDate: new Date().toISOString().split('T')[0], type: 'ACCIDENT', severity: 'LOW', department: '', description: '', injuriesCount: '0', correctiveAction: '', status: 'OPEN' };

// Stored in the incident title (and read back from it), so not translated; on screen: hrCompliance.shstType.<code>
const SHST_TYPE_LABELS: Record<string, string> = { ACCIDENT: 'Acidente', NEAR_MISS: 'Quase-acidente', HAZARD_REPORT: 'Reporte de Perigo' }; // i18n-ignore
const SHST_TYPES = ['ACCIDENT', 'NEAR_MISS', 'HAZARD_REPORT'];
const SHST_SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const SHST_SEV_COLORS: Record<string, string> = { LOW: 'bg-blue-100 text-blue-700', MEDIUM: 'bg-yellow-100 text-yellow-700', HIGH: 'bg-orange-100 text-orange-700', CRITICAL: 'bg-red-100 text-red-700' };
const SHST_STATUSES = ['OPEN', 'INVESTIGATING', 'CLOSED'];
const SHST_STATUS_COLORS: Record<string, string> = { OPEN: 'bg-red-100 text-red-700', INVESTIGATING: 'bg-yellow-100 text-yellow-700', CLOSED: 'bg-green-100 text-green-700' };

// Map existing DB severity/status values to new ones for display
const SEV_MAP: Record<string, string> = { NEAR_MISS: 'LOW', MINOR: 'LOW', MODERATE: 'MEDIUM', SERIOUS: 'HIGH', FATAL: 'CRITICAL' };
const STATUS_MAP: Record<string, string> = { REPORTED: 'OPEN', INVESTIGATING: 'INVESTIGATING', CORRECTIVE_ACTION: 'INVESTIGATING', CLOSED: 'CLOSED' };

function ShstModal({ initial, isEdit, onClose, onSave, saving }: { initial: ShstForm; isEdit: boolean; onClose: () => void; onSave: (d: ShstForm) => void; saving: boolean }) {
  const t = useTranslations('hrCompliance');
  const tc = useTranslations('common');
  const [form, setForm] = useState<ShstForm>(initial);
  const set = (k: keyof ShstForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm(p => ({ ...p, [k]: e.target.value }));

  return (
    <ModalShell title={isEdit ? t('shst.edit') : t('shst.new')} onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('shst.date')}>
          <input type="date" value={form.incidentDate} onChange={set('incidentDate')} className={inputCls} />
        </Field>
        <Field label={`${t('type')} *`}>
          <select value={form.type} onChange={set('type')} className={selectCls}>
            {SHST_TYPES.map(v => <option key={v} value={v}>{t(`shstType.${v}`)}</option>)}
          </select>
        </Field>
        <Field label={t('severityLabel')}>
          <select value={form.severity} onChange={set('severity')} className={selectCls}>
            {SHST_SEVERITIES.map(v => <option key={v} value={v}>{t(`severity.${v}`)}</option>)}
          </select>
        </Field>
        <Field label={t('department')}>
          <input value={form.department} onChange={set('department')} className={inputCls} placeholder={t('shst.departmentPlaceholder')} />
        </Field>
        <div className="col-span-2">
          <Field label={t('description')}>
            <textarea value={form.description} onChange={set('description')} rows={3} className={inputCls + ' resize-none'} />
          </Field>
        </div>
        <Field label={t('shst.injured')}>
          <input type="number" value={form.injuriesCount} onChange={set('injuriesCount')} className={inputCls} min="0" />
        </Field>
        {isEdit && (
          <Field label={t('statusLabel')}>
            <select value={form.status} onChange={set('status')} className={selectCls}>
              {SHST_STATUSES.map(v => <option key={v} value={v}>{t(`shstStatus.${v}`)}</option>)}
            </select>
          </Field>
        )}
        <div className="col-span-2">
          <Field label={t('correctiveAction')}>
            <textarea value={form.correctiveAction} onChange={set('correctiveAction')} rows={2} className={inputCls + ' resize-none'} />
          </Field>
        </div>
      </div>
      <div className="flex gap-2 justify-end pt-2">
        <button onClick={onClose} className="px-3 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">{tc('cancel')}</button>
        <button onClick={() => onSave(form)} disabled={saving} className="px-4 py-2 bg-red-600 text-white text-sm rounded-lg hover:bg-red-700 disabled:opacity-50">
          {saving ? tc('saving') : tc('save')}
        </button>
      </div>
    </ModalShell>
  );
}

function ShstTab() {
  const t = useTranslations('hrCompliance');
  const locale = intlLocale(useLocale());
  const qc = useQueryClient();
  const [modal, setModal] = useState<{ open: boolean; record: any | null }>({ open: false, record: null });

  const { data: incidents, isLoading } = useQuery({
    queryKey: ['hr-shst'],
    queryFn: () => hrComplianceApi.listShst().then(r => r.data),
  });

  const createMutation = useMutation({
    mutationFn: (d: ShstForm) => hrComplianceApi.createShst({
      title: `${SHST_TYPE_LABELS[d.type] || d.type} — ${d.department || 'Geral'}`, // i18n-ignore: stored value
      description: d.description,
      incidentDate: d.incidentDate,
      severity: d.severity === 'LOW' ? 'MINOR' : d.severity === 'MEDIUM' ? 'MODERATE' : d.severity === 'HIGH' ? 'SERIOUS' : 'FATAL',
      injuredWorkers: Number(d.injuriesCount),
      correctiveAction: d.correctiveAction,
      location: d.department,
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['hr-shst'] }); setModal({ open: false, record: null }); },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: ShstForm }) => hrComplianceApi.updateShst(id, {
      severity: data.severity === 'LOW' ? 'MINOR' : data.severity === 'MEDIUM' ? 'MODERATE' : data.severity === 'HIGH' ? 'SERIOUS' : 'FATAL',
      status: data.status === 'OPEN' ? 'REPORTED' : data.status === 'CLOSED' ? 'CLOSED' : 'INVESTIGATING',
      injuredWorkers: Number(data.injuriesCount),
      correctiveAction: data.correctiveAction,
      location: data.department,
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['hr-shst'] }); setModal({ open: false, record: null }); },
  });

  const items: any[] = incidents || [];
  const year = new Date().getFullYear();
  const accidents = items.filter((i: any) => i.severity !== 'NEAR_MISS').length;
  const nearMisses = items.filter((i: any) => i.severity === 'NEAR_MISS').length;
  const open = items.filter((i: any) => i.status === 'REPORTED' || i.status === 'INVESTIGATING').length;
  const saving = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="space-y-4">
      {/* KPIs */}
      <div className="grid grid-cols-3 gap-4">
        <StatCard icon={HardHat} label={t('shst.accidentsYear', { year: String(year) })} value={accidents} color="bg-red-50 text-red-600" />
        <StatCard icon={AlertTriangle} label={t('shst.nearMisses')} value={nearMisses} color="bg-yellow-50 text-yellow-600" />
        <StatCard icon={Clock} label={t('shst.open')} value={open} color="bg-orange-50 text-orange-600" />
      </div>

      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold text-gray-900">{t('shst.title')}</h3>
          <p className="text-sm text-gray-500">{t('shst.subtitle')}</p>
        </div>
        <WriteOnly module="hrCompliance">
          <button onClick={() => setModal({ open: true, record: null })} className="flex items-center gap-1.5 bg-blue-600 text-white px-3 py-2 rounded-lg text-sm font-medium hover:bg-blue-700">
            <Plus className="w-4 h-4" /> {t('shst.register')}
          </button>
        </WriteOnly>
      </div>

      {isLoading ? <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div> : (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="bg-gray-50 border-b">
                {[t('date'), t('type'), t('severityLabel'), t('department'), t('statusLabel'), t('correctiveAction'), ''].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((inc: any) => {
                const mappedSev = SEV_MAP[inc.severity] || inc.severity;
                const mappedStatus = STATUS_MAP[inc.status] || inc.status;
                return (
                  <tr key={inc.id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="px-4 py-3 text-xs text-gray-500">{new Date(inc.incidentDate).toLocaleDateString(locale)}</td>
                    <td className="px-4 py-3">
                      <span className="text-xs px-2 py-1 rounded-full font-medium bg-gray-100 text-gray-700">
                        {t(`shstType.${inc.title?.includes('Acidente') ? 'ACCIDENT' : inc.title?.includes('Quase') ? 'NEAR_MISS' : 'HAZARD_REPORT'}`)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={cn('text-xs px-2 py-1 rounded-full font-medium', SHST_SEV_COLORS[mappedSev] || 'bg-gray-100 text-gray-600')}>
                        {SHST_SEVERITIES.includes(mappedSev) ? t(`severity.${mappedSev}`) : mappedSev}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600">{inc.location || '—'}</td>
                    <td className="px-4 py-3">
                      <span className={cn('text-xs px-2 py-1 rounded-full font-medium', SHST_STATUS_COLORS[mappedStatus] || 'bg-gray-100 text-gray-600')}>
                        {SHST_STATUSES.includes(mappedStatus) ? t(`shstStatus.${mappedStatus}`) : mappedStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500 max-w-[180px] truncate">{inc.correctiveAction || '—'}</td>
                    <td className="px-4 py-3">
                      <WriteOnly module="hrCompliance">
                        <button onClick={() => setModal({ open: true, record: inc })} className="text-gray-400 hover:text-blue-600">
                          <Edit className="w-4 h-4" />
                        </button>
                      </WriteOnly>
                    </td>
                  </tr>
                );
              })}
              {!items.length && (
                <tr><td colSpan={7} className="text-center py-8 text-gray-400 text-sm">{t('shst.empty')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {modal.open && (
        <ShstModal
          initial={modal.record ? {
            incidentDate: new Date(modal.record.incidentDate).toISOString().split('T')[0],
            type: 'ACCIDENT',
            severity: SEV_MAP[modal.record.severity] || 'LOW',
            department: modal.record.location || '',
            description: modal.record.description || '',
            injuriesCount: String(modal.record.injuredWorkers || 0),
            correctiveAction: modal.record.correctiveAction || '',
            status: STATUS_MAP[modal.record.status] || 'OPEN',
          } : EMPTY_SHST}
          isEdit={!!modal.record}
          onClose={() => setModal({ open: false, record: null })}
          onSave={d => modal.record ? updateMutation.mutate({ id: modal.record.id, data: d }) : createMutation.mutate(d)}
          saving={saving}
        />
      )}
    </div>
  );
}

// ── Contracts tab ─────────────────────────────────────────────────────────────

const CONTRACT_TYPES = ['PERMANENT', 'FIXED_TERM', 'TEMPORARY', 'INTERNSHIP', 'SERVICE_AGREEMENT', 'PART_TIME', 'REMOTE'];
const CONTRACT_STATUSES = ['DRAFT', 'ACTIVE', 'EXPIRED', 'TERMINATED', 'SUSPENDED'];

const EMPTY_CONTRACT = {
  employeeName: '', employeeEmail: '', jobTitle: '', department: '', contractType: 'PERMANENT',
  status: 'ACTIVE', startDate: '', endDate: '', salary: '',
};

function ContractModal({ onClose, onSave, saving }: { onClose: () => void; onSave: (d: typeof EMPTY_CONTRACT) => void; saving: boolean }) {
  const t = useTranslations('hrCompliance');
  const tc = useTranslations('common');
  const [form, setForm] = useState(EMPTY_CONTRACT);
  const set = (k: keyof typeof EMPTY_CONTRACT) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm(p => ({ ...p, [k]: e.target.value }));

  return (
    <ModalShell title={t('contracts.new')} onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        <Field label={`${t('employee')} *`}><input value={form.employeeName} onChange={set('employeeName')} className={inputCls} placeholder={t('employeeName')} /></Field>
        <Field label={t('contracts.email')}><input type="email" value={form.employeeEmail} onChange={set('employeeEmail')} className={inputCls} /></Field>
        <Field label={`${t('contracts.colRole')} *`}><input value={form.jobTitle} onChange={set('jobTitle')} className={inputCls} /></Field>
        <Field label={t('department')}><input value={form.department} onChange={set('department')} className={inputCls} /></Field>
        <Field label={t('type')}>
          <select value={form.contractType} onChange={set('contractType')} className={selectCls}>
            {CONTRACT_TYPES.map(v => <option key={v} value={v}>{t(`contractType.${v}`)}</option>)}
          </select>
        </Field>
        <Field label={t('statusLabel')}>
          <select value={form.status} onChange={set('status')} className={selectCls}>
            {CONTRACT_STATUSES.map(v => <option key={v} value={v}>{t(`contractStatus.${v}`)}</option>)}
          </select>
        </Field>
        <Field label={`${t('contracts.colStart')} *`}><input type="date" value={form.startDate} onChange={set('startDate')} className={inputCls} /></Field>
        <Field label={t('contracts.colEnd')}><input type="date" value={form.endDate} onChange={set('endDate')} className={inputCls} /></Field>
        <Field label={t('contracts.colSalary')}><input type="number" min="0" step="0.01" value={form.salary} onChange={set('salary')} className={inputCls} /></Field>
      </div>
      <div className="flex gap-2 justify-end pt-2">
        <button onClick={onClose} className="px-3 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">{tc('cancel')}</button>
        <button onClick={() => onSave(form)} disabled={saving || !form.employeeName.trim() || !form.jobTitle.trim() || !form.startDate} className="px-4 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 disabled:opacity-50">
          {saving ? tc('saving') : tc('save')}
        </button>
      </div>
    </ModalShell>
  );
}

function ContractsTab() {
  const t = useTranslations('hrCompliance');
  const locale = intlLocale(useLocale());
  const qc = useQueryClient();
  const [creating, setCreating] = useState(false);
  const createMutation = useMutation({
    mutationFn: (d: typeof EMPTY_CONTRACT) => hrComplianceApi.createContract(d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['hr-contracts'] });
      qc.invalidateQueries({ queryKey: ['hr-dashboard'] });
      setCreating(false);
    },
  });
  const { data: contracts, isLoading } = useQuery({
    queryKey: ['hr-contracts'],
    queryFn: () => hrComplianceApi.listContracts().then(r => r.data),
  });

  const STATUS_COLORS: Record<string, string> = {
    ACTIVE:     'bg-green-100 text-green-700',
    DRAFT:      'bg-gray-100 text-gray-600',
    EXPIRED:    'bg-red-100 text-red-700',
    TERMINATED: 'bg-gray-100 text-gray-500',
    SUSPENDED:  'bg-yellow-100 text-yellow-700',
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold text-gray-900">{t('contracts.title')}</h3>
          <p className="text-sm text-gray-500">{t('contracts.subtitle')}</p>
        </div>
        <WriteOnly module="hrCompliance">
          <button onClick={() => setCreating(true)} className="flex items-center gap-1.5 bg-blue-600 text-white px-3 py-2 rounded-lg text-sm font-medium hover:bg-blue-700">
            <Plus className="w-4 h-4" /> {t('contracts.new')}
          </button>
        </WriteOnly>
      </div>

      {isLoading ? <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div> : (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="bg-gray-50 border-b">
                {[t('employee'), t('contracts.colRole'), t('type'), t('statusLabel'), t('contracts.colStart'), t('contracts.colEnd'), t('contracts.colSalary')].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(contracts || []).map((c: any) => (
                <tr key={c.id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="px-4 py-3">
                    <p className="text-sm font-medium text-gray-900">
                      {c.user ? `${c.user.firstName} ${c.user.lastName}` : c.employeeName}
                    </p>
                    <p className="text-xs text-gray-400">{c.user?.email || c.employeeEmail}</p>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600">{c.jobTitle}</td>
                  <td className="px-4 py-3 text-xs text-gray-600">{CONTRACT_TYPES.includes(c.contractType) ? t(`contractType.${c.contractType}`) : c.contractType}</td>
                  <td className="px-4 py-3">
                    <span className={cn('px-2 py-0.5 rounded-full text-xs font-medium', STATUS_COLORS[c.status])}>
                      {STATUS_COLORS[c.status] ? t(`contractStatus.${c.status}`) : c.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-500">{new Date(c.startDate).toLocaleDateString(locale)}</td>
                  <td className="px-4 py-3 text-xs text-gray-500">{c.endDate ? new Date(c.endDate).toLocaleDateString(locale) : '—'}</td>
                  <td className="px-4 py-3 text-sm text-gray-600">
                    {c.salary ? `€${Number(c.salary).toLocaleString(locale)}` : '—'}
                  </td>
                </tr>
              ))}
              {!contracts?.length && (
                <tr><td colSpan={7} className="text-center py-8 text-gray-400 text-sm">{t('contracts.empty')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {creating && (
        <ContractModal onClose={() => setCreating(false)} onSave={d => createMutation.mutate(d)} saving={createMutation.isPending} />
      )}
    </div>
  );
}

// ── Remote Workers tab ────────────────────────────────────────────────────────

interface RemoteForm {
  employeeName: string;
  country: string;
  agreementStart: string;
  agreementEnd: string;
  status: string;
  taxCompliance: boolean;
  socialSecurityNotes: string;
}

const EMPTY_REMOTE: RemoteForm = { employeeName: '', country: '', agreementStart: '', agreementEnd: '', status: 'ACTIVE', taxCompliance: false, socialSecurityNotes: '' };

const REMOTE_STATUS_COLORS: Record<string, string> = {
  ACTIVE: 'bg-green-100 text-green-700',
  EXPIRED: 'bg-red-100 text-red-700',
  PENDING: 'bg-yellow-100 text-yellow-700',
};

const EU_COUNTRIES = new Set(['AT','BE','BG','CY','CZ','DE','DK','EE','ES','FI','FR','GR','HR','HU','IE','IT','LT','LU','LV','MT','NL','PL','PT','RO','SE','SI','SK']);

function RemoteModal({ initial, onClose, onSave, saving }: { initial: RemoteForm; onClose: () => void; onSave: (d: RemoteForm) => void; saving: boolean }) {
  const t = useTranslations('hrCompliance');
  const tc = useTranslations('common');
  const [form, setForm] = useState<RemoteForm>(initial);
  const set = (k: keyof RemoteForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm(p => ({ ...p, [k]: e.target.value }));

  return (
    <ModalShell title={initial.employeeName ? t('remote.edit') : t('remote.new')} onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <Field label={`${t('employee')} *`}><input value={form.employeeName} onChange={set('employeeName')} className={inputCls} placeholder={t('employeeName')} /></Field>
        </div>
        <Field label={t('remote.countryRequired')}><input value={form.country} onChange={set('country')} className={inputCls} placeholder={t('remote.countryPlaceholder')} /></Field>
        <Field label={t('statusLabel')}>
          <select value={form.status} onChange={set('status')} className={selectCls}>
            <option value="ACTIVE">{t('remoteStatus.ACTIVE')}</option>
            <option value="PENDING">{t('remoteStatus.PENDING')}</option>
            <option value="EXPIRED">{t('remoteStatus.EXPIRED')}</option>
          </select>
        </Field>
        <Field label={`${t('remote.agreementStart')} *`}><input type="date" value={form.agreementStart} onChange={set('agreementStart')} className={inputCls} /></Field>
        <Field label={t('remote.agreementEnd')}><input type="date" value={form.agreementEnd} onChange={set('agreementEnd')} className={inputCls} /></Field>
        <div className="col-span-2 flex items-center gap-3">
          <input type="checkbox" id="taxComp" checked={form.taxCompliance} onChange={e => setForm(p => ({ ...p, taxCompliance: e.target.checked }))} className="w-4 h-4" />
          <label htmlFor="taxComp" className="text-sm text-gray-700">{t('remote.taxChecked')}</label>
        </div>
        <div className="col-span-2">
          <Field label={t('remote.socialSecurityNotes')}>
            <textarea value={form.socialSecurityNotes} onChange={set('socialSecurityNotes')} rows={2} className={inputCls + ' resize-none'} />
          </Field>
        </div>
      </div>
      <div className="flex gap-2 justify-end pt-2">
        <button onClick={onClose} className="px-3 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">{tc('cancel')}</button>
        <button onClick={() => onSave(form)} disabled={saving || !form.employeeName || !form.country || !form.agreementStart} className="px-4 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 disabled:opacity-50">
          {saving ? tc('saving') : tc('save')}
        </button>
      </div>
    </ModalShell>
  );
}

function RemoteTab() {
  const t = useTranslations('hrCompliance');
  const locale = intlLocale(useLocale());
  const qc = useQueryClient();
  const [modal, setModal] = useState<{ open: boolean; record: any | null }>({ open: false, record: null });

  const { data: workers, isLoading } = useQuery({
    queryKey: ['hr-remote'],
    queryFn: () => hrComplianceApi.listRemote().then(r => r.data),
  });

  const createMutation = useMutation({
    mutationFn: (d: RemoteForm) => hrComplianceApi.createRemote({
      employeeName: d.employeeName,
      country: d.country,
      startDate: d.agreementStart,
      endDate: d.agreementEnd || undefined,
      taxCompliant: d.taxCompliance,
      notes: d.socialSecurityNotes,
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['hr-remote'] }); setModal({ open: false, record: null }); },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: RemoteForm }) => hrComplianceApi.updateRemote(id, {
      country: data.country,
      endDate: data.agreementEnd || undefined,
      taxCompliant: data.taxCompliance,
      notes: data.socialSecurityNotes,
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['hr-remote'] }); setModal({ open: false, record: null }); },
  });

  const items: any[] = workers || [];
  const now = new Date();
  const in30 = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const active = items.filter((w: any) => !w.endDate || new Date(w.endDate) > now).length;
  const outsideEU = items.filter((w: any) => !EU_COUNTRIES.has(w.country?.toUpperCase())).length;
  const expiring = items.filter((w: any) => w.endDate && new Date(w.endDate) <= in30 && new Date(w.endDate) > now).length;
  const saving = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="space-y-4">
      {/* KPIs */}
      <div className="grid grid-cols-3 gap-4">
        <StatCard icon={Home} label={t('remote.active')} value={active} color="bg-purple-50 text-purple-600" />
        <StatCard icon={Globe} label={t('remote.outsideEu')} value={outsideEU} color="bg-orange-50 text-orange-600" />
        <StatCard icon={Clock} label={t('remote.expiring')} value={expiring} color="bg-yellow-50 text-yellow-600" />
      </div>

      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold text-gray-900">{t('tabs.remote')}</h3>
          <p className="text-sm text-gray-500">{t('remote.subtitle')}</p>
        </div>
        <WriteOnly module="hrCompliance">
          <button onClick={() => setModal({ open: true, record: null })} className="flex items-center gap-1.5 bg-blue-600 text-white px-3 py-2 rounded-lg text-sm font-medium hover:bg-blue-700">
            <Plus className="w-4 h-4" /> {t('remote.newRecord')}
          </button>
        </WriteOnly>
      </div>

      {isLoading ? <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div> : (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="bg-gray-50 border-b">
                {[t('employee'), t('remote.country'), t('remote.agreementStart'), t('remote.agreementEnd'), t('statusLabel'), t('remote.taxCompliance'), ''].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((w: any) => {
                const isExpired = w.endDate && new Date(w.endDate) < now;
                const isExpiring = w.endDate && new Date(w.endDate) <= in30 && !isExpired;
                const statusKey = isExpired ? 'EXPIRED' : (w.taxCompliant === false && !w.startDate) ? 'PENDING' : 'ACTIVE';
                return (
                  <tr key={w.id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="px-4 py-3">
                      <p className="text-sm font-medium text-gray-900">{w.user ? `${w.user.firstName} ${w.user.lastName}` : w.employeeName}</p>
                      <p className="text-xs text-gray-400">{w.jobTitle}</p>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600">{w.country}</td>
                    <td className="px-4 py-3 text-xs text-gray-500">{new Date(w.startDate).toLocaleDateString(locale)}</td>
                    <td className="px-4 py-3 text-xs text-gray-500">
                      {w.endDate ? (
                        <span className={isExpiring ? 'text-orange-600 font-medium' : ''}>{new Date(w.endDate).toLocaleDateString(locale)}</span>
                      ) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span className={cn('text-xs px-2 py-1 rounded-full font-medium', REMOTE_STATUS_COLORS[statusKey])}>
                        {t(`remoteStatus.${statusKey}`)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {w.taxCompliant
                        ? <CheckCircle className="w-4 h-4 text-green-500" />
                        : <XCircle className="w-4 h-4 text-gray-300" />}
                    </td>
                    <td className="px-4 py-3">
                      <WriteOnly module="hrCompliance">
                        <button onClick={() => setModal({ open: true, record: w })} className="text-gray-400 hover:text-blue-600">
                          <Edit className="w-4 h-4" />
                        </button>
                      </WriteOnly>
                    </td>
                  </tr>
                );
              })}
              {!items.length && (
                <tr><td colSpan={7} className="text-center py-8 text-gray-400 text-sm">{t('remote.empty')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {modal.open && (
        <RemoteModal
          initial={modal.record ? {
            employeeName: modal.record.user ? `${modal.record.user.firstName} ${modal.record.user.lastName}` : modal.record.employeeName,
            country: modal.record.country || '',
            agreementStart: new Date(modal.record.startDate).toISOString().split('T')[0],
            agreementEnd: modal.record.endDate ? new Date(modal.record.endDate).toISOString().split('T')[0] : '',
            status: 'ACTIVE',
            taxCompliance: !!modal.record.taxCompliant,
            socialSecurityNotes: modal.record.notes || '',
          } : EMPTY_REMOTE}
          onClose={() => setModal({ open: false, record: null })}
          onSave={d => modal.record ? updateMutation.mutate({ id: modal.record.id, data: d }) : createMutation.mutate(d)}
          saving={saving}
        />
      )}
    </div>
  );
}

// ── Training tab ──────────────────────────────────────────────────────────────

interface TrainingForm {
  employeeName: string;
  courseTitle: string;
  trainingType: string;
  status: string;
  completedAt: string;
  expiresAt: string;
  provider: string;
  certificationNumber: string;
}

const EMPTY_TRAINING: TrainingForm = { employeeName: '', courseTitle: '', trainingType: 'COMPLIANCE', status: 'PENDING', completedAt: '', expiresAt: '', provider: '', certificationNumber: '' };

const TRAINING_STATUS_COLORS: Record<string, string> = {
  PENDING:     'bg-yellow-100 text-yellow-700',
  IN_PROGRESS: 'bg-blue-100 text-blue-700',
  COMPLETED:   'bg-green-100 text-green-700',
  EXPIRED:     'bg-red-100 text-red-700',
};

const TRAINING_TYPES = ['COMPLIANCE', 'SAFETY', 'ONBOARDING', 'LEADERSHIP', 'TECHNICAL', 'GENERAL'];

const dayOf = (value?: string | null): string => (value ? new Date(value).toISOString().split('T')[0] : '');

// A row is either one person's record (employee, status and dates typed here) or a course with
// enrolments (Workforce), in which case the same columns are worked out from the enrolments.
function trainingView(tr: any, now: Date) {
  const enrolments: any[] = tr.enrollments ?? [];
  const done = enrolments.filter(e => e.status === 'COMPLETED');
  const allDone = enrolments.length > 0 && done.length === enrolments.length;
  const completedAt: string | null = tr.completedAt
    ?? (allDone ? done.map(e => e.completedAt).filter(Boolean).sort().pop() ?? null : null);
  const expiresAt: Date | null = tr.expiresAt
    ? new Date(tr.expiresAt)
    : tr.expiresAfterMonths
      ? new Date(new Date(tr.trainingDate).getTime() + tr.expiresAfterMonths * 30 * 24 * 60 * 60 * 1000)
      : null;
  const stored: string = tr.status ?? (allDone ? 'COMPLETED' : done.length ? 'IN_PROGRESS' : 'PENDING');
  // The expiry date counts until the end of that day.
  const expired = !!expiresAt && expiresAt.getTime() + 24 * 60 * 60 * 1000 <= now.getTime();
  const person = enrolments.length === 1 && enrolments[0].user
    ? `${enrolments[0].user.firstName} ${enrolments[0].user.lastName}`
    : null;
  return { status: expired ? 'EXPIRED' : stored, stored, completedAt, expiresAt, person, enrolled: enrolments.length };
}

function TrainingModal({ initial, isEdit, onClose, onSave, saving }: { initial: TrainingForm; isEdit: boolean; onClose: () => void; onSave: (d: TrainingForm) => void; saving: boolean }) {
  const t = useTranslations('hrCompliance');
  const tc = useTranslations('common');
  const [form, setForm] = useState<TrainingForm>(initial);
  const set = (k: keyof TrainingForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm(p => ({ ...p, [k]: e.target.value }));

  // A course with enrolments has no single employee, so editing it does not ask for one.
  const employeeRequired = !isEdit || !!initial.employeeName;

  return (
    <ModalShell title={isEdit ? t('training.edit') : t('training.new')} onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <Field label={employeeRequired ? `${t('employee')} *` : t('employee')}><input value={form.employeeName} onChange={set('employeeName')} className={inputCls} placeholder={t('employeeName')} /></Field>
        </div>
        <div className="col-span-2">
          <Field label={`${t('training.course')} *`}><input value={form.courseTitle} onChange={set('courseTitle')} className={inputCls} placeholder={t('training.coursePlaceholder')} /></Field>
        </div>
        <Field label={t('type')}>
          <select value={form.trainingType} onChange={set('trainingType')} className={selectCls}>
            {TRAINING_TYPES.map(v => <option key={v} value={v}>{t(`trainingType.${v}`)}</option>)}
          </select>
        </Field>
        <Field label={t('statusLabel')}>
          <select value={form.status} onChange={set('status')} className={selectCls}>
            <option value="PENDING">{t('trainingStatus.PENDING')}</option>
            <option value="IN_PROGRESS">{t('trainingStatus.IN_PROGRESS')}</option>
            <option value="COMPLETED">{t('trainingStatus.COMPLETED')}</option>
            <option value="EXPIRED">{t('trainingStatus.EXPIRED')}</option>
          </select>
        </Field>
        <Field label={t('training.completedOn')}><input type="date" value={form.completedAt} onChange={set('completedAt')} className={inputCls} /></Field>
        <Field label={t('training.expiresOn')}><input type="date" value={form.expiresAt} onChange={set('expiresAt')} className={inputCls} /></Field>
        <Field label={t('training.provider')}><input value={form.provider} onChange={set('provider')} className={inputCls} /></Field>
        <Field label={t('training.certificate')}><input value={form.certificationNumber} onChange={set('certificationNumber')} className={inputCls} /></Field>
      </div>
      <div className="flex gap-2 justify-end pt-2">
        <button onClick={onClose} className="px-3 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">{tc('cancel')}</button>
        <button onClick={() => onSave(form)} disabled={saving || (employeeRequired && !form.employeeName.trim()) || !form.courseTitle.trim()} className="px-4 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 disabled:opacity-50">
          {saving ? tc('saving') : tc('save')}
        </button>
      </div>
    </ModalShell>
  );
}

function TrainingTab() {
  const t = useTranslations('hrCompliance');
  const locale = intlLocale(useLocale());
  const qc = useQueryClient();
  const [modal, setModal] = useState<{ open: boolean; record: any | null }>({ open: false, record: null });

  const { data: trainings, isLoading } = useQuery({
    queryKey: ['hr-trainings'],
    queryFn: () => hrComplianceApi.listTrainings().then(r => r.data),
  });

  const now = new Date();
  const toForm = (tr: any): TrainingForm => ({
    employeeName: tr.employeeName ?? '',
    courseTitle: tr.title || '',
    trainingType: tr.category || 'COMPLIANCE',
    status: trainingView(tr, now).stored,
    completedAt: dayOf(tr.completedAt),
    expiresAt: dayOf(tr.expiresAt),
    provider: tr.instructor || '',
    certificationNumber: tr.certificateNumber ?? '',
  });

  // Name in the form -> name in the API.
  const FIELDS: [keyof TrainingForm, string][] = [
    ['courseTitle', 'title'], ['trainingType', 'category'], ['provider', 'instructor'],
    ['employeeName', 'employeeName'], ['status', 'status'], ['completedAt', 'completedAt'],
    ['expiresAt', 'expiresAt'], ['certificationNumber', 'certificateNumber'],
  ];
  const payload = (d: TrainingForm, previous?: TrainingForm) => Object.fromEntries(
    FIELDS.filter(([key]) => !previous || d[key] !== previous[key]).map(([key, name]) => [name, d[key]]),
  );

  const done = () => {
    qc.invalidateQueries({ queryKey: ['hr-trainings'] });
    qc.invalidateQueries({ queryKey: ['hr-dashboard'] });
    setModal({ open: false, record: null });
  };

  const createMutation = useMutation({
    mutationFn: (d: TrainingForm) => hrComplianceApi.createTraining({
      ...payload(d),
      trainingDate: d.completedAt || new Date().toISOString().split('T')[0],
      durationHours: 1,
    }),
    onSuccess: done,
  });

  // Only what was changed is sent: values worked out from enrolments are not stored by just saving.
  const updateMutation = useMutation({
    mutationFn: ({ record, data }: { record: any; data: TrainingForm }) =>
      hrComplianceApi.updateTraining(record.id, payload(data, toForm(record))),
    onSuccess: done,
  });

  const items: any[] = trainings || [];
  const year = now.getFullYear();
  const views = items.map((tr: any) => ({ tr, view: trainingView(tr, now) }));
  const completed = views.filter(({ tr, view }) => view.status === 'COMPLETED' && new Date(view.completedAt ?? tr.trainingDate).getFullYear() === year).length;
  const pending = views.filter(({ view }) => view.status === 'PENDING' || view.status === 'IN_PROGRESS').length;
  const expired = views.filter(({ view }) => view.status === 'EXPIRED').length;
  const saving = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="space-y-4">
      {/* KPIs */}
      <div className="grid grid-cols-3 gap-4">
        <StatCard icon={GraduationCap} label={t('training.completedYear', { year: String(year) })} value={completed} color="bg-green-50 text-green-600" />
        <StatCard icon={Clock} label={t('training.pending')} value={pending} color="bg-yellow-50 text-yellow-600" />
        <StatCard icon={AlertTriangle} label={t('training.expired')} value={expired} color="bg-red-50 text-red-600" />
      </div>

      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold text-gray-900">{t('tabs.training')}</h3>
          <p className="text-sm text-gray-500">{t('training.subtitle')}</p>
        </div>
        <WriteOnly module="hrCompliance">
          <button onClick={() => setModal({ open: true, record: null })} className="flex items-center gap-1.5 bg-blue-600 text-white px-3 py-2 rounded-lg text-sm font-medium hover:bg-blue-700">
            <Plus className="w-4 h-4" /> {t('training.add')}
          </button>
        </WriteOnly>
      </div>

      {isLoading ? <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div> : (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="bg-gray-50 border-b">
                {[t('employee'), t('training.course'), t('type'), t('statusLabel'), t('training.colCompleted'), t('training.colExpires'), ''].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {views.map(({ tr, view }) => (
                <tr key={tr.id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm text-gray-700">
                    {tr.employeeName || view.person || (view.enrolled ? t('training.enrolledCount', { count: view.enrolled }) : '—')}
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-sm font-medium text-gray-900">{tr.title}</p>
                    <p className="text-xs text-gray-400">{[tr.instructor, tr.location].filter(Boolean).join(' · ') || t('online')}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-600">{TRAINING_TYPES.includes(tr.category) ? t(`trainingType.${tr.category}`) : tr.category}</td>
                  <td className="px-4 py-3">
                    <span className={cn('text-xs px-2 py-1 rounded-full font-medium', TRAINING_STATUS_COLORS[view.status])}>
                      {t(`trainingStatus.${view.status}`)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-500">
                    {view.completedAt ? new Date(view.completedAt).toLocaleDateString(locale) : '—'}
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-500">
                    {view.expiresAt ? view.expiresAt.toLocaleDateString(locale) : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <WriteOnly module="hrCompliance">
                      <button onClick={() => setModal({ open: true, record: tr })} className="text-gray-400 hover:text-blue-600">
                        <Edit className="w-4 h-4" />
                      </button>
                    </WriteOnly>
                  </td>
                </tr>
              ))}
              {!items.length && (
                <tr><td colSpan={7} className="text-center py-8 text-gray-400 text-sm">{t('training.empty')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {modal.open && (
        <TrainingModal
          initial={modal.record ? toForm(modal.record) : EMPTY_TRAINING}
          isEdit={!!modal.record}
          onClose={() => setModal({ open: false, record: null })}
          onSave={d => modal.record ? updateMutation.mutate({ record: modal.record, data: d }) : createMutation.mutate(d)}
          saving={saving}
        />
      )}
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────

export default function HrCompliancePage() {
  const t = useTranslations('hrCompliance');
  const [activeTab, setActiveTab] = useState('dashboard');

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 bg-blue-600 rounded-xl flex items-center justify-center flex-shrink-0">
            <Briefcase className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-gray-900">{t('title')}</h1>
            <p className="text-sm text-gray-500 mt-1">
              {t('subtitle')}
            </p>
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              {[t('tags.law60'), t('tags.directive970'), t('tags.law83'), 'ACT', t('tags.dl146')].map(tag => (
                <span key={tag} className="text-xs bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full">{tag}</span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-gray-100 p-1 rounded-xl w-fit flex-wrap">
        {TABS.map(tab => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                'flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-all',
                activeTab === tab.key ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700',
              )}
            >
              <Icon className="w-3.5 h-3.5" />
              {t(`tabs.${tab.key}`)}
            </button>
          );
        })}
      </div>

      {/* Content */}
      {activeTab === 'dashboard' && <DashboardTab />}
      {activeTab === 'pay'       && <PayTab />}
      {activeTab === 'gap'       && <GapTab />}
      {activeTab === 'shst'      && <ShstTab />}
      {activeTab === 'remote'    && <RemoteTab />}
      {activeTab === 'training'  && <TrainingTab />}
      {activeTab === 'contracts' && <ContractsTab />}
    </div>
  );
}
