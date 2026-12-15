'use client';
import { DocumentsShortcut } from '@/components/documents/documents-shortcut';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { workforceApi, hrComplianceApi } from '@/lib/api';
import { usePermissions } from '@/hooks/use-permissions';
import { useAuthStore } from '@/store/auth-store';
import { cn, formatDate } from '@/lib/utils';
import {
  Users, CheckCircle2, XCircle, AlertCircle, MinusCircle, Circle, Pencil, X,
  BookOpen, Plus, Loader2, CheckCheck, Clock, BarChart2, ChevronDown, ChevronUp,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell,
} from 'recharts';

// ── Types ─────────────────────────────────────────────────────────────────────

type FilterFramework = 'ALL' | 'ISO_45001' | 'HR_GDPR' | 'WORKING_TIME' | 'DISCRIMINATION';
type MainTab = 'controlos' | 'formacoes' | 'meus-cursos' | 'relatorio';

interface Training {
  id: string;
  title: string;
  description?: string;
  category?: string;
  instructor?: string;
  location?: string;
  trainingDate: string;
  durationHours?: number;
  _count?: { enrollments: number };
  enrollments?: { id: string; status: string; userId?: string; completedAt?: string; user?: { firstName: string; lastName: string } }[];
}

// ── Config ────────────────────────────────────────────────────────────────────

// Labels come from the messages: workforce.tabs, .frameworkFilter, .frameworkName, .complianceStatus, .trainingCategory
const MAIN_TABS: { key: MainTab; icon: React.ElementType }[] = [
  { key: 'controlos',    icon: CheckCircle2 },
  { key: 'formacoes',    icon: BookOpen },
  { key: 'meus-cursos',  icon: Users },
  { key: 'relatorio',    icon: BarChart2 },
];

const FRAMEWORK_FILTERS: FilterFramework[] = ['ALL', 'ISO_45001', 'HR_GDPR', 'WORKING_TIME', 'DISCRIMINATION'];

const FRAMEWORK_CONFIG: Record<string, { color: string; bg: string; border: string }> = {
  ISO_45001:      { color: 'text-blue-700',   bg: 'bg-blue-50',   border: 'border-blue-200' },
  HR_GDPR:        { color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200' },
  WORKING_TIME:   { color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200' },
  DISCRIMINATION: { color: 'text-rose-700',   bg: 'bg-rose-50',   border: 'border-rose-200' },
  HEALTH_SAFETY:  { color: 'text-teal-700',   bg: 'bg-teal-50',   border: 'border-teal-200' },
};

const STATUS_CONFIG: Record<string, { color: string; bg: string; icon: React.ElementType }> = {
  NOT_ASSESSED:   { color: 'text-gray-500',  bg: 'bg-gray-100',  icon: Circle },
  NON_COMPLIANT:  { color: 'text-red-600',   bg: 'bg-red-100',   icon: XCircle },
  PARTIAL:        { color: 'text-amber-600', bg: 'bg-amber-100', icon: AlertCircle },
  COMPLIANT:      { color: 'text-green-600', bg: 'bg-green-100', icon: CheckCircle2 },
  NOT_APPLICABLE: { color: 'text-gray-400',  bg: 'bg-gray-50',   icon: MinusCircle },
};

// Stored values (sent to the API as they are); only their labels are translated.
const CATEGORY_OPTIONS = [
  'ISO 45001',
  'HR GDPR',
  'Tempo de Trabalho', // i18n-ignore
  'Discriminação', // i18n-ignore
  'Saúde & Segurança', // i18n-ignore
  'Ética & Conduta', // i18n-ignore
  'Outro', // i18n-ignore
];

// Training categories: the values stored by this page and the codes stored by HR compliance.
const CATEGORY_KEYS: Record<string, string> = {
  'HR GDPR': 'hrGdpr',
  'Tempo de Trabalho': 'workingTime', // i18n-ignore
  'Discriminação': 'discrimination', // i18n-ignore
  'Saúde & Segurança': 'healthSafety', // i18n-ignore
  'Ética & Conduta': 'ethics', // i18n-ignore
  'Outro': 'other', // i18n-ignore
  COMPLIANCE: 'compliance',
  SAFETY: 'safety',
  ONBOARDING: 'onboarding',
  LEADERSHIP: 'leadership',
  TECHNICAL: 'technical',
  GENERAL: 'general',
};

function useCategoryLabel() {
  const t = useTranslations('workforce');
  return (value: string) => (CATEGORY_KEYS[value] ? t(`trainingCategory.${CATEGORY_KEYS[value]}`) : value);
}

// ── Shared helpers ─────────────────────────────────────────────────────────────

function LoadingSpinner() {
  return (
    <div className="flex justify-center py-12">
      <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
    </div>
  );
}

function EmptyState({ icon: Icon, title, description, action }: {
  icon: React.ElementType;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 text-center py-16 px-6">
      <div className="w-14 h-14 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
        <Icon className="w-7 h-7 text-gray-400" />
      </div>
      <h3 className="text-sm font-semibold text-gray-700 mb-1">{title}</h3>
      <p className="text-sm text-gray-400 max-w-xs mx-auto mb-4">{description}</p>
      {action}
    </div>
  );
}

// ── Edit Control Modal ─────────────────────────────────────────────────────────

function EditControlModal({
  control,
  onClose,
  onSave,
}: {
  control: any;
  onClose: () => void;
  onSave: (d: any) => void;
}) {
  const t = useTranslations('workforce');
  const tc = useTranslations('common');
  const [form, setForm] = useState({
    status:   control.status   ?? 'NOT_ASSESSED',
    evidence: control.evidence ?? '',
    notes:    control.notes    ?? '',
  });
  const set = (k: string, v: any) => setForm(p => ({ ...p, [k]: v }));
  const fw = FRAMEWORK_CONFIG[control.framework] ?? { color: 'text-gray-600', bg: 'bg-gray-50', border: '' };
  const fwName = FRAMEWORK_CONFIG[control.framework] ? t(`frameworkName.${control.framework}`) : control.framework;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="p-5 border-b flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs font-mono text-gray-400">{control.controlCode}</span>
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${fw.bg} ${fw.color}`}>
                {fwName}
              </span>
            </div>
            <h2 className="text-sm font-semibold text-gray-900 max-w-md">{control.clauseTitle ?? control.title}</h2>
          </div>
          <button onClick={onClose} className="flex-shrink-0 mt-0.5">
            <X className="w-4 h-4 text-gray-400" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {control.description && (
            <p className="text-xs text-gray-500 bg-gray-50 rounded p-3">{control.description}</p>
          )}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">{t('complianceStatusLabel')}</label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {Object.entries(STATUS_CONFIG).map(([k, v]) => {
                const Icon = v.icon;
                return (
                  <button
                    key={k}
                    onClick={() => set('status', k)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs transition-all ${
                      form.status === k
                        ? `${v.bg} border-current font-medium ${v.color}`
                        : 'border-gray-200 text-gray-500 hover:border-gray-300'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 ${form.status === k ? v.color : 'text-gray-400'}`} />
                    {t(`complianceStatus.${k}`)}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('evidence')}</label>
            <textarea
              className="w-full border rounded-lg px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-blue-300"
              rows={3}
              value={form.evidence}
              onChange={e => set('evidence', e.target.value)}
              placeholder={t('evidencePlaceholder')}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('notes')}</label>
            <textarea
              className="w-full border rounded-lg px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-blue-300"
              rows={2}
              value={form.notes}
              onChange={e => set('notes', e.target.value)}
              placeholder={t('notesPlaceholder')}
            />
          </div>
        </div>

        <div className="p-5 border-t flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>{tc('cancel')}</Button>
          <Button
            size="sm"
            onClick={() => onSave({ status: form.status, evidence: form.evidence || null, notes: form.notes || null })}
          >
            {tc('save')}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ── Create Training Modal ──────────────────────────────────────────────────────

function CreateTrainingModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: () => void;
}) {
  const t = useTranslations('workforce');
  const tc = useTranslations('common');
  const categoryLabel = useCategoryLabel();
  const [form, setForm] = useState({
    title: '',
    description: '',
    category: 'ISO 45001',
    instructor: '',
    location: '',
    trainingDate: '',
    durationHours: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = (k: string, v: string) => setForm(p => ({ ...p, [k]: v }));

  async function handleSubmit() {
    if (!form.title.trim() || !form.trainingDate) {
      setError(t('trainingForm.required'));
      return;
    }
    setSaving(true);
    setError('');
    try {
      await hrComplianceApi.createTraining({
        title: form.title.trim(),
        description: form.description.trim() || undefined,
        category: form.category,
        instructor: form.instructor.trim() || undefined,
        location: form.location.trim() || undefined,
        trainingDate: form.trainingDate,
        durationHours: form.durationHours ? Number(form.durationHours) : undefined,
      });
      onCreated();
    } catch {
      setError(t('trainingForm.error'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="p-5 border-b flex items-center justify-between">
          <h2 className="text-base font-semibold text-gray-900">{t('trainingForm.title')}</h2>
          <button onClick={onClose}><X className="w-4 h-4 text-gray-400" /></button>
        </div>

        <div className="p-5 space-y-4">
          {error && (
            <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</div>
          )}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('trainingForm.name')}</label>
            <input
              className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
              value={form.title}
              onChange={e => set('title', e.target.value)}
              placeholder={t('trainingForm.namePlaceholder')}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('trainingForm.description')}</label>
            <textarea
              className="w-full border rounded-lg px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-blue-300"
              rows={2}
              value={form.description}
              onChange={e => set('description', e.target.value)}
              placeholder={t('trainingForm.descriptionPlaceholder')}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('category')}</label>
              <select
                className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
                value={form.category}
                onChange={e => set('category', e.target.value)}
              >
                {CATEGORY_OPTIONS.map(c => <option key={c} value={c}>{categoryLabel(c)}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('trainingForm.duration')}</label>
              <input
                type="number"
                min="0.5"
                step="0.5"
                className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
                value={form.durationHours}
                onChange={e => set('durationHours', e.target.value)}
                placeholder={t('trainingForm.durationPlaceholder')}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('trainingForm.instructor')}</label>
              <input
                className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
                value={form.instructor}
                onChange={e => set('instructor', e.target.value)}
                placeholder={t('trainingForm.instructorPlaceholder')}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('trainingForm.location')}</label>
              <input
                className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
                value={form.location}
                onChange={e => set('location', e.target.value)}
                placeholder={t('trainingForm.locationPlaceholder')}
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('trainingForm.date')}</label>
            <input
              type="date"
              className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
              value={form.trainingDate}
              onChange={e => set('trainingDate', e.target.value)}
            />
          </div>
        </div>

        <div className="p-5 border-t flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>{tc('cancel')}</Button>
          <Button size="sm" onClick={handleSubmit} disabled={saving}>
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null}
            {t('createTraining')}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ── Tab: Controlos ─────────────────────────────────────────────────────────────

function ControlosTab() {
  const t = useTranslations('workforce');
  const qc = useQueryClient();
  const [editControl, setEditControl] = useState<any>(null);
  const [activeFilter, setActiveFilter] = useState<FilterFramework>('ALL');
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  const { data: dashboard, isLoading } = useQuery({
    queryKey: ['workforce-dashboard'],
    queryFn:  () => workforceApi.dashboard().then(r => r.data),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => workforceApi.updateControl(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workforce-dashboard'] });
      setEditControl(null);
    },
  });

  const allControls: any[] = dashboard?.controls ?? (() => {
    // backend returns byFramework structure
    if (!dashboard?.byFramework) return [];
    return Object.values(dashboard.byFramework).flat();
  })();

  // Handle both response shapes: { controls: [] } and { byFramework: {} }
  const flatControls: any[] = (() => {
    if (dashboard?.controls) return dashboard.controls;
    if (dashboard?.byFramework) return Object.values(dashboard.byFramework as Record<string, any[]>).flat();
    return [];
  })();

  const filteredControls = activeFilter === 'ALL'
    ? flatControls
    : flatControls.filter((c: any) => c.framework === activeFilter);

  const grouped: Record<string, any[]> = {};
  for (const c of filteredControls) {
    const fw = c.framework ?? 'OTHER';
    if (!grouped[fw]) grouped[fw] = [];
    grouped[fw].push(c);
  }

  const total        = flatControls.length;
  const compliant    = flatControls.filter((c: any) => c.status === 'COMPLIANT').length;
  const partial      = flatControls.filter((c: any) => c.status === 'PARTIAL').length;
  const nonCompliant = flatControls.filter((c: any) => c.status === 'NON_COMPLIANT').length;
  const score        = dashboard?.overallScore ?? dashboard?.score ?? (total > 0 ? Math.round((compliant / total) * 100) : 0);

  const toggleGroup = (fw: string) => setExpandedGroups(p => ({ ...p, [fw]: !p[fw] }));

  if (isLoading) return <LoadingSpinner />;
  if (!dashboard) return null;

  return (
    <div className="space-y-5">
      {/* Stat cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="md:col-span-1 bg-blue-50 rounded-xl p-4">
          <div className="text-xs font-medium text-blue-600 uppercase mb-2">{t('stats.score')}</div>
          <div className="text-3xl font-bold text-blue-700">{score}%</div>
        </div>
        <div className="bg-gray-50 rounded-xl p-4">
          <div className="text-xs font-medium text-gray-500 uppercase mb-2">{t('stats.total')}</div>
          <div className="text-3xl font-bold text-gray-700">{total}</div>
        </div>
        <div className="bg-green-50 rounded-xl p-4">
          <div className="text-xs font-medium text-green-600 uppercase mb-2">{t('complianceStatus.COMPLIANT')}</div>
          <div className="text-3xl font-bold text-green-700">{compliant}</div>
        </div>
        <div className="bg-amber-50 rounded-xl p-4">
          <div className="text-xs font-medium text-amber-600 uppercase mb-2">{t('complianceStatus.PARTIAL')}</div>
          <div className="text-3xl font-bold text-amber-700">{partial}</div>
        </div>
        <div className="bg-red-50 rounded-xl p-4">
          <div className="text-xs font-medium text-red-600 uppercase mb-2">{t('complianceStatus.NON_COMPLIANT')}</div>
          <div className="text-3xl font-bold text-red-700">{nonCompliant}</div>
        </div>
      </div>

      {/* Filter buttons */}
      <div className="flex flex-wrap items-center gap-2">
        {FRAMEWORK_FILTERS.map(key => (
          <button
            key={key}
            onClick={() => setActiveFilter(key)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              activeFilter === key
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white border border-gray-200 text-gray-600 hover:border-blue-300 hover:text-blue-700'
            }`}
          >
            {t(`frameworkFilter.${key}`)}
          </button>
        ))}
        <span className="ml-auto text-xs text-gray-400">
          {t('controlCount', { count: filteredControls.length })}
        </span>
      </div>

      {/* Controls grouped by framework */}
      {Object.keys(grouped).length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title={t('noControls')}
          description={t('noControlsDesc')}
        />
      ) : (
        Object.entries(grouped).map(([fw, controls]) => {
          const fwCfg = FRAMEWORK_CONFIG[fw] ?? { color: 'text-gray-700', bg: 'bg-gray-50', border: 'border-gray-200' };
          const fwLabel = FRAMEWORK_CONFIG[fw] ? t(`frameworkName.${fw}`) : fw;
          const isExpanded = expandedGroups[fw] !== false; // default open
          const fwCompliant = controls.filter((c: any) => c.status === 'COMPLIANT').length;
          const fwPct = controls.length > 0 ? Math.round((fwCompliant / controls.length) * 100) : 0;
          return (
            <div key={fw} className="bg-white rounded-xl border overflow-hidden">
              <button
                onClick={() => toggleGroup(fw)}
                className={`w-full px-4 py-3 ${fwCfg.bg} border-b flex items-center gap-2 hover:brightness-95 transition-all`}
              >
                <span className={`text-sm font-semibold ${fwCfg.color}`}>{fwLabel}</span>
                <span className={`text-xs ${fwCfg.color}`}>({controls.length})</span>
                <span className={`ml-auto text-xs font-medium ${fwCfg.color}`}>{fwPct}%</span>
                {isExpanded
                  ? <ChevronUp className={`w-4 h-4 ${fwCfg.color}`} />
                  : <ChevronDown className={`w-4 h-4 ${fwCfg.color}`} />
                }
              </button>

              {isExpanded && (
                <div className="divide-y divide-gray-100">
                  {controls.map((c: any) => {
                    const stKey = STATUS_CONFIG[c.status] ? c.status : 'NOT_ASSESSED';
                    const st = STATUS_CONFIG[stKey];
                    const StatusIcon = st.icon;
                    return (
                      <div key={c.id} className="flex items-start gap-3 px-4 py-4 hover:bg-gray-50 group">
                        <span className="text-xs font-mono text-gray-500 w-20 flex-shrink-0 mt-0.5">
                          {c.controlCode}
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-gray-900">{c.clauseTitle ?? c.title}</p>
                          {c.description && (
                            <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{c.description}</p>
                          )}
                          {c.evidence && (
                            <p className="text-xs text-green-600 mt-1 truncate">&#10003; {c.evidence}</p>
                          )}
                        </div>
                        <span className={`flex-shrink-0 text-xs px-2 py-1 rounded-full flex items-center gap-1 font-medium ${st.bg} ${st.color}`}>
                          <StatusIcon className="w-3 h-3" />
                          {t(`complianceStatus.${stKey}`)}
                        </span>
                        <button
                          onClick={() => setEditControl(c)}
                          className="opacity-0 group-hover:opacity-100 flex-shrink-0 p-1.5 hover:bg-gray-200 rounded text-gray-400 transition-opacity"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })
      )}

      {editControl && (
        <EditControlModal
          control={editControl}
          onClose={() => setEditControl(null)}
          onSave={d => updateMut.mutate({ id: editControl.id, data: d })}
        />
      )}
    </div>
  );
}

// ── Tab: Formações ─────────────────────────────────────────────────────────────

function FormacoesTab() {
  const t = useTranslations('workforce');
  const categoryLabel = useCategoryLabel();
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const { data: trainings, isLoading } = useQuery<Training[]>({
    queryKey: ['hr-trainings'],
    queryFn: () => hrComplianceApi.listTrainings().then(r => r.data),
  });

  // Enrolling is a write on HR compliance; the people list comes from the same module.
  const { can } = usePermissions();
  const canEnrol = can('hrCompliance', 2);
  const { data: people } = useQuery<{ id: string; firstName: string; lastName: string }[]>({
    queryKey: ['hr-enrollable-users'],
    queryFn: () => hrComplianceApi.listEnrollable().then(r => r.data),
    enabled: canEnrol,
  });

  const enrollMut = useMutation({
    mutationFn: ({ trainingId, userId }: { trainingId: string; userId: string }) =>
      hrComplianceApi.enroll(trainingId, userId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['hr-trainings'] }),
  });

  function completionPct(tr: Training) {
    const total = tr._count?.enrollments ?? 0;
    const done = tr.enrollments?.filter(e => e.status === 'COMPLETED').length ?? 0;
    return total > 0 ? Math.round((done / total) * 100) : 0;
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold text-gray-900">{t('catalogue.title')}</h3>
          <p className="text-sm text-gray-500">{t('catalogue.subtitle')}</p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="flex items-center gap-1.5 bg-blue-600 text-white px-3 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors"
        >
          <Plus className="w-4 h-4" />
          {t('createTraining')}
        </button>
      </div>

      {isLoading ? <LoadingSpinner /> : (
        <>
          {!trainings?.length ? (
            <EmptyState
              icon={BookOpen}
              title={t('catalogue.emptyTitle')}
              description={t('catalogue.emptyBody')}
              action={
                <button
                  onClick={() => setShowCreate(true)}
                  className="inline-flex items-center gap-1.5 bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700"
                >
                  <Plus className="w-4 h-4" />
                  {t('createTraining')}
                </button>
              }
            />
          ) : (
            <div className="bg-white rounded-xl border overflow-hidden">
              {/* Table header */}
              <div className="hidden md:grid grid-cols-12 gap-2 px-4 py-2.5 bg-gray-50 border-b text-xs font-medium text-gray-500 uppercase tracking-wide">
                <div className="col-span-4">{t('catalogue.colTitle')}</div>
                <div className="col-span-2">{t('category')}</div>
                <div className="col-span-2">{t('catalogue.colDate')}</div>
                <div className="col-span-1 text-center">{t('catalogue.colEnrolled')}</div>
                <div className="col-span-2">{t('catalogue.colCompletion')}</div>
                <div className="col-span-1" />
              </div>

              {trainings.map(tr => {
                const pct = completionPct(tr);
                const isExpanded = expandedId === tr.id;
                return (
                  <div key={tr.id} className="border-b last:border-0">
                    {/* Row */}
                    <button
                      onClick={() => setExpandedId(isExpanded ? null : tr.id)}
                      className="w-full grid grid-cols-12 gap-2 px-4 py-3.5 hover:bg-gray-50 text-left items-center transition-colors"
                    >
                      <div className="col-span-12 md:col-span-4">
                        <p className="text-sm font-medium text-gray-900 truncate">{tr.title}</p>
                        {tr.instructor && (
                          <p className="text-xs text-gray-400 mt-0.5 truncate">{tr.instructor} · {tr.location || t('online')}</p>
                        )}
                      </div>
                      <div className="col-span-6 md:col-span-2">
                        <span className="text-xs px-2 py-1 bg-blue-50 text-blue-700 rounded-full font-medium">
                          {tr.category ? categoryLabel(tr.category) : '—'}
                        </span>
                      </div>
                      <div className="col-span-6 md:col-span-2 text-xs text-gray-500">
                        {formatDate(tr.trainingDate)}
                        {tr.durationHours && <span className="ml-1 text-gray-400">({tr.durationHours}h)</span>}
                      </div>
                      <div className="col-span-4 md:col-span-1 text-center text-sm font-semibold text-gray-700">
                        {tr._count?.enrollments ?? 0}
                      </div>
                      <div className="col-span-7 md:col-span-2">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 bg-gray-100 rounded-full h-1.5">
                            <div
                              className={`h-1.5 rounded-full transition-all ${pct >= 80 ? 'bg-green-500' : pct >= 40 ? 'bg-amber-500' : 'bg-red-400'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-xs text-gray-500 w-7 text-right">{pct}%</span>
                        </div>
                      </div>
                      <div className="col-span-1 flex justify-end">
                        {isExpanded
                          ? <ChevronUp className="w-4 h-4 text-gray-400" />
                          : <ChevronDown className="w-4 h-4 text-gray-400" />
                        }
                      </div>
                    </button>

                    {/* Expanded: enrolled users */}
                    {isExpanded && (
                      <div className="px-4 pb-4 bg-gray-50 border-t">
                        {tr.description && (
                          <p className="text-xs text-gray-500 mt-3 mb-3 bg-white rounded p-3 border">{tr.description}</p>
                        )}

                        <div className="mt-3">
                          <div className="flex items-center justify-between mb-2">
                            <p className="text-xs font-medium text-gray-700 uppercase tracking-wide">{t('participants.title')}</p>
                            {/* Enroll user button - shows dropdown of unenrolled users */}
                            {canEnrol && people && (
                              <select
                                className="text-xs border rounded px-2 py-1 bg-white focus:outline-none focus:ring-1 focus:ring-blue-300"
                                defaultValue=""
                                onChange={e => {
                                  if (e.target.value) {
                                    enrollMut.mutate({ trainingId: tr.id, userId: e.target.value });
                                    e.target.value = '';
                                  }
                                }}
                              >
                                <option value="">{t('participants.enrol')}</option>
                                {people.filter(u => !tr.enrollments?.some(e => e.userId === u.id)).map(u => (
                                  <option key={u.id} value={u.id}>
                                    {u.firstName} {u.lastName}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>

                          {!tr.enrollments?.length ? (
                            <p className="text-xs text-gray-400 py-3 text-center">{t('participants.none')}</p>
                          ) : (
                            <div className="space-y-1">
                              {tr.enrollments.map(e => (
                                <div key={e.id} className="flex items-center gap-2 text-xs text-gray-700 bg-white rounded px-3 py-2 border">
                                  {e.status === 'COMPLETED'
                                    ? <CheckCircle2 className="w-3.5 h-3.5 text-green-500 flex-shrink-0" />
                                    : <Clock className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" />
                                  }
                                  <span className="flex-1">{e.user ? `${e.user.firstName} ${e.user.lastName}` : t('employee')}</span>
                                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                    e.status === 'COMPLETED' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
                                  }`}>
                                    {e.status === 'COMPLETED' ? t('courseStatus.completed') : t('courseStatus.pending')}
                                  </span>
                                  {e.completedAt && (
                                    <span className="text-gray-400">{formatDate(e.completedAt)}</span>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {showCreate && (
        <CreateTrainingModal
          onClose={() => setShowCreate(false)}
          onCreated={() => {
            setShowCreate(false);
            qc.invalidateQueries({ queryKey: ['hr-trainings'] });
          }}
        />
      )}
    </div>
  );
}

// ── Tab: Os Meus Cursos ────────────────────────────────────────────────────────

function MeusCursosTab() {
  const t = useTranslations('workforce');
  const categoryLabel = useCategoryLabel();
  const qc = useQueryClient();
  const user = useAuthStore(s => s.user);
  const { can } = usePermissions();

  const { data: trainings, isLoading } = useQuery<Training[]>({
    queryKey: ['hr-trainings'],
    queryFn: () => hrComplianceApi.listTrainings().then(r => r.data),
  });

  const completeMut = useMutation({
    mutationFn: (enrollmentId: string) =>
      hrComplianceApi.complete(enrollmentId, { completedAt: new Date().toISOString() }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['hr-trainings'] }),
  });

  // Filter to trainings where the current user is enrolled
  const myTrainings = (trainings ?? []).filter(tr =>
    tr.enrollments?.some(e => e.userId === user?.id),
  );

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-base font-semibold text-gray-900">{t('tabs.meus-cursos')}</h3>
        <p className="text-sm text-gray-500">{t('myCourses.subtitle')}</p>
      </div>

      {!myTrainings.length ? (
        <EmptyState
          icon={BookOpen}
          title={t('myCourses.emptyTitle')}
          description={t('myCourses.emptyBody')}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {myTrainings.map(tr => {
            const myEnrollment = tr.enrollments?.find(e => e.userId === user?.id);
            const done = myEnrollment?.status === 'COMPLETED';
            const overdue = !done && new Date(tr.trainingDate) < new Date();

            return (
              <div
                key={tr.id}
                className={cn(
                  'bg-white rounded-xl border p-5 flex flex-col gap-3 shadow-sm',
                  done ? 'border-green-200' : overdue ? 'border-red-200' : 'border-gray-100',
                )}
              >
                {/* Status badge */}
                <div className="flex items-start justify-between">
                  <span className={cn(
                    'text-xs px-2 py-0.5 rounded-full font-medium',
                    done ? 'bg-green-100 text-green-700'
                      : overdue ? 'bg-red-100 text-red-700'
                      : 'bg-amber-100 text-amber-700',
                  )}>
                    {done ? t('courseStatus.completed') : overdue ? t('courseStatus.overdue') : t('courseStatus.pending')}
                  </span>
                  {tr.category && (
                    <span className="text-xs text-gray-400">{categoryLabel(tr.category)}</span>
                  )}
                </div>

                {/* Title */}
                <div>
                  <h4 className="text-sm font-semibold text-gray-900">{tr.title}</h4>
                  {tr.description && (
                    <p className="text-xs text-gray-500 mt-1 line-clamp-2">{tr.description}</p>
                  )}
                </div>

                {/* Meta */}
                <div className="text-xs text-gray-400 space-y-0.5">
                  <div className="flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    <span>{formatDate(tr.trainingDate)}</span>
                    {tr.durationHours && <span>· {tr.durationHours}h</span>}
                  </div>
                  {tr.instructor && <p>{tr.instructor} · {tr.location || t('online')}</p>}
                </div>

                {/* Progress bar */}
                <div className="w-full bg-gray-100 rounded-full h-1.5">
                  <div
                    className={cn('h-1.5 rounded-full transition-all', done ? 'bg-green-500' : 'bg-gray-300')}
                    style={{ width: done ? '100%' : '0%' }}
                  />
                </div>

                {/* Action */}
                {!done && myEnrollment && can('hrCompliance', 2) && (
                  <button
                    onClick={() => completeMut.mutate(myEnrollment.id)}
                    disabled={completeMut.isPending}
                    className="flex items-center justify-center gap-1.5 w-full bg-blue-600 text-white py-2 rounded-lg text-xs font-medium hover:bg-blue-700 transition-colors disabled:opacity-50"
                  >
                    {completeMut.isPending
                      ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      : <CheckCheck className="w-3.5 h-3.5" />
                    }
                    {t('myCourses.markDone')}
                  </button>
                )}

                {done && myEnrollment?.completedAt && (
                  <p className="text-xs text-green-600 text-center">
                    &#10003; {t('myCourses.completedOn', { date: String(formatDate(myEnrollment.completedAt)) })}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Tab: Relatório ─────────────────────────────────────────────────────────────

function RelatorioTab() {
  const t = useTranslations('workforce');
  const categoryLabel = useCategoryLabel();
  const { data: trainings, isLoading } = useQuery<Training[]>({
    queryKey: ['hr-trainings'],
    queryFn: () => hrComplianceApi.listTrainings().then(r => r.data),
  });

  if (isLoading) return <LoadingSpinner />;

  const trainingList: Training[] = trainings ?? [];

  // Chart data: completion % per training
  const chartData = trainingList.map(tr => {
    const total = tr._count?.enrollments ?? 0;
    const done  = tr.enrollments?.filter(e => e.status === 'COMPLETED').length ?? 0;
    return {
      name: tr.title.length > 22 ? tr.title.slice(0, 22) + '…' : tr.title,
      total,
      concluidos: done,
      pct: total > 0 ? Math.round((done / total) * 100) : 0,
    };
  });

  // Per-user stats, from the enrolments themselves
  const names = new Map<string, string>();
  trainingList.forEach(tr => tr.enrollments?.forEach(e => {
    if (e.userId && e.user) names.set(e.userId, `${e.user.firstName} ${e.user.lastName}`);
  }));
  const userStats = [...names].map(([id, name]) => {
    const assigned = trainingList.filter(tr => tr.enrollments?.some(e => e.userId === id)).length;
    const completed = trainingList.filter(tr => tr.enrollments?.some(e => e.userId === id && e.status === 'COMPLETED')).length;
    const pct = assigned > 0 ? Math.round((completed / assigned) * 100) : null;
    return { id, name, assigned, completed, pending: assigned - completed, pct };
  }).sort((a, b) => a.name.localeCompare(b.name));

  const totalTrainings = trainingList.length;
  const totalEnrollments = trainingList.reduce((s, t) => s + (t._count?.enrollments ?? 0), 0);
  const totalCompleted   = trainingList.reduce((s, t) => s + (t.enrollments?.filter(e => e.status === 'COMPLETED').length ?? 0), 0);
  const overallPct = totalEnrollments > 0 ? Math.round((totalCompleted / totalEnrollments) * 100) : 0;

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-base font-semibold text-gray-900">{t('report.title')}</h3>
        <p className="text-sm text-gray-500">{t('report.subtitle')}</p>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: t('tabs.formacoes'),         value: totalTrainings,   color: 'bg-blue-50 text-blue-700' },
          { label: t('report.totalEnrolments'), value: totalEnrollments, color: 'bg-purple-50 text-purple-700' },
          { label: t('report.completedTrainings'), value: totalCompleted,   color: 'bg-green-50 text-green-700' },
          { label: t('report.overallRate'),     value: `${overallPct}%`, color: overallPct >= 80 ? 'bg-green-50 text-green-700' : overallPct >= 50 ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-700' },
        ].map(card => (
          <div key={card.label} className={`rounded-xl p-4 ${card.color.split(' ')[0]}`}>
            <div className={`text-xs font-medium uppercase mb-1 ${card.color.split(' ')[1]}`}>{card.label}</div>
            <div className={`text-3xl font-bold ${card.color.split(' ')[1]}`}>{card.value}</div>
          </div>
        ))}
      </div>

      {!trainingList.length ? (
        <EmptyState
          icon={BarChart2}
          title={t('report.emptyTitle')}
          description={t('report.emptyBody')}
        />
      ) : (
        <>
          {/* Bar chart */}
          <div className="bg-white rounded-xl border p-5">
            <h4 className="text-sm font-semibold text-gray-700 mb-4">{t('report.chartTitle')}</h4>
            {chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={chartData} margin={{ top: 4, right: 16, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                  <Tooltip
                    formatter={(v: any) => [`${v}%`, t('catalogue.colCompletion')]}
                    contentStyle={{ fontSize: 12, borderRadius: 8 }}
                  />
                  <Bar dataKey="pct" radius={[4, 4, 0, 0]} maxBarSize={48}>
                    {chartData.map((entry, i) => (
                      <Cell
                        key={i}
                        fill={entry.pct >= 80 ? '#22c55e' : entry.pct >= 40 ? '#f59e0b' : '#f87171'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-xs text-gray-400 text-center py-8">{t('report.noEnrolments')}</p>
            )}
          </div>

          {/* Per-training table */}
          <div className="bg-white rounded-xl border overflow-hidden">
            <div className="px-5 py-3.5 border-b">
              <h4 className="text-sm font-semibold text-gray-700">{t('report.byTraining')}</h4>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b">
                  <tr>
                    <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">{t('report.colTraining')}</th>
                    <th className="text-center px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">{t('catalogue.colEnrolled')}</th>
                    <th className="text-center px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">{t('report.colCompletedMasc')}</th>
                    <th className="text-center px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">{t('report.colPending')}</th>
                    <th className="text-center px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">{t('catalogue.colCompletion')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {trainingList.map(tr => {
                    const total = tr._count?.enrollments ?? 0;
                    const done  = tr.enrollments?.filter(e => e.status === 'COMPLETED').length ?? 0;
                    const pending = total - done;
                    const pct = total > 0 ? Math.round((done / total) * 100) : null;
                    return (
                      <tr key={tr.id} className="hover:bg-gray-50">
                        <td className="px-4 py-3">
                          <p className="font-medium text-gray-900 text-sm">{tr.title}</p>
                          <p className="text-xs text-gray-400">{tr.category ? categoryLabel(tr.category) : ''} · {formatDate(tr.trainingDate)}</p>
                        </td>
                        <td className="px-4 py-3 text-center text-gray-700">{total}</td>
                        <td className="px-4 py-3 text-center text-green-700 font-medium">{done}</td>
                        <td className="px-4 py-3 text-center text-amber-700">{pending}</td>
                        <td className="px-4 py-3 text-center">
                          {pct !== null ? (
                            <span className={cn(
                              'text-xs font-semibold px-2 py-0.5 rounded-full',
                              pct >= 80 ? 'bg-green-100 text-green-700'
                                : pct >= 40 ? 'bg-amber-100 text-amber-700'
                                : 'bg-red-100 text-red-700',
                            )}>
                              {pct}%
                            </span>
                          ) : <span className="text-gray-400 text-xs">—</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Per-user table */}
          {userStats.length > 0 && (
            <div className="bg-white rounded-xl border overflow-hidden">
              <div className="px-5 py-3.5 border-b">
                <h4 className="text-sm font-semibold text-gray-700">{t('report.byEmployee')}</h4>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b">
                    <tr>
                      <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">{t('employee')}</th>
                      <th className="text-center px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">{t('report.colAssigned')}</th>
                      <th className="text-center px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">{t('report.completedTrainings')}</th>
                      <th className="text-center px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">{t('report.colPending')}</th>
                      <th className="text-center px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">{t('report.colCompliance')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {userStats.map(u => (
                      <tr key={u.id} className="hover:bg-gray-50">
                        <td className="px-4 py-3 font-medium text-gray-900">{u.name}</td>
                        <td className="px-4 py-3 text-center text-gray-700">{u.assigned}</td>
                        <td className="px-4 py-3 text-center text-green-700 font-medium">{u.completed}</td>
                        <td className="px-4 py-3 text-center text-amber-700">{u.pending}</td>
                        <td className="px-4 py-3 text-center">
                          {u.pct !== null ? (
                            <span className={cn(
                              'text-xs font-semibold px-2 py-0.5 rounded-full',
                              u.pct >= 80 ? 'bg-green-100 text-green-700'
                                : u.pct >= 40 ? 'bg-amber-100 text-amber-700'
                                : 'bg-red-100 text-red-700',
                            )}>
                              {u.pct}%
                            </span>
                          ) : <span className="text-gray-400 text-xs">—</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────────

export default function WorkforcePage() {
  const t = useTranslations('workforce');
  const [activeTab, setActiveTab] = useState<MainTab>('controlos');

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center">
          <Users className="w-5 h-5 text-white" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t('title')}</h1>
          <p className="text-sm text-gray-500">
            {t('pageSubtitle')}
          </p>
        </div>
      </div>

      <DocumentsShortcut standard="ISO_45001" label="ISO 45001" />

      {/* Tab bar */}
      <div className="flex overflow-x-auto gap-1 bg-gray-100 p-1 rounded-xl w-full">
        {MAIN_TABS.map(tab => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                'flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all flex-1 justify-center',
                activeTab === tab.key
                  ? 'bg-white text-blue-700 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700',
              )}
            >
              <Icon className="w-4 h-4" />
              <span className="hidden sm:inline">{t(`tabs.${tab.key}`)}</span>
            </button>
          );
        })}
      </div>

      {/* Tab content */}
      {activeTab === 'controlos'   && <ControlosTab />}
      {activeTab === 'formacoes'   && <FormacoesTab />}
      {activeTab === 'meus-cursos' && <MeusCursosTab />}
      {activeTab === 'relatorio'   && <RelatorioTab />}
    </div>
  );
}
