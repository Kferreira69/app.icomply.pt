'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { qualityApi } from '@/lib/api';
import { Button } from '@/components/ui/button';
import {
  ShieldCheck, Plus, Pencil, X, ClipboardList, AlertTriangle,
  XCircle, BarChart2, FileText,
} from 'lucide-react';
import Link from 'next/link';
import { format } from 'date-fns';
import { WriteOnly } from '@/components/permissions/write-only';

// ── Config ────────────────────────────────────────────────────

type Style = { color: string; bg: string };

const CONTROL_STATUS: Record<string, Style> = {
  IMPLEMENTED:     { color: 'text-green-700',  bg: 'bg-green-100' },
  PARTIAL:         { color: 'text-yellow-700', bg: 'bg-yellow-100' },
  NOT_ASSESSED:    { color: 'text-red-600',    bg: 'bg-red-100' },
  NOT_APPLICABLE:  { color: 'text-gray-500',   bg: 'bg-gray-100' },
};

const CAPA_TYPE: Record<string, Style> = {
  CORRECTIVE:  { color: 'text-orange-700', bg: 'bg-orange-100' },
  PREVENTIVE:  { color: 'text-blue-700',   bg: 'bg-blue-100' },
};

const CAPA_STATUS: Record<string, Style> = {
  OPEN:                 { color: 'text-red-600',    bg: 'bg-red-100' },
  IN_PROGRESS:          { color: 'text-yellow-600', bg: 'bg-yellow-100' },
  PENDING_VERIFICATION: { color: 'text-purple-600', bg: 'bg-purple-100' },
  CLOSED:               { color: 'text-green-600',  bg: 'bg-green-100' },
  CANCELLED:            { color: 'text-gray-400',   bg: 'bg-gray-50' },
};

const SOURCE_TYPES = ['AUDIT', 'INCIDENT', 'CUSTOMER_COMPLAINT', 'INTERNAL', 'RISK', 'OTHER'];

// ── NC Config ─────────────────────────────────────────────────

const NC_CATEGORY: Record<string, Style> = {
  PRODUCT:   { color: 'text-blue-700',   bg: 'bg-blue-100' },
  PROCESS:   { color: 'text-purple-700', bg: 'bg-purple-100' },
  SUPPLIER:  { color: 'text-orange-700', bg: 'bg-orange-100' },
  SYSTEM:    { color: 'text-gray-700',   bg: 'bg-gray-100' },
};

const NC_SEVERITY: Record<string, Style> = {
  MINOR:    { color: 'text-yellow-700', bg: 'bg-yellow-100' },
  MAJOR:    { color: 'text-orange-700', bg: 'bg-orange-100' },
  CRITICAL: { color: 'text-red-700',    bg: 'bg-red-100' },
};

const NC_STATUS: Record<string, Style> = {
  OPEN:          { color: 'text-red-600',    bg: 'bg-red-100' },
  INVESTIGATING: { color: 'text-yellow-600', bg: 'bg-yellow-100' },
  CORRECTED:     { color: 'text-blue-600',   bg: 'bg-blue-100' },
  CLOSED:        { color: 'text-green-600',  bg: 'bg-green-100' },
};

/** The code if it is a known one, otherwise the fallback (used for both colour and label). */
const known = (map: Record<string, Style>, code: string, fallback: string) => (map[code] ? code : fallback);

// ── Modals ────────────────────────────────────────────────────

function ControlEditModal({ initial, onClose, onSave }: { initial: any; onClose: () => void; onSave: (d: any) => void }) {
  const [form, setForm] = useState({
    status:   initial?.status   ?? 'NOT_ASSESSED',
    evidence: initial?.evidence ?? '',
    notes:    initial?.notes    ?? '',
  });
  const s = (k: string, v: any) => setForm(p => ({ ...p, [k]: v }));
  const t = useTranslations('quality');
  const tCommon = useTranslations('common');
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="p-5 border-b flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold">{initial.clauseNumber} — {initial.title}</h2>
            {initial.description && <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{initial.description}</p>}
          </div>
          <button onClick={onClose}><X className="w-4 h-4 text-gray-400" /></button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('status')}</label>
            <select className="w-full border rounded-lg px-3 py-2 text-sm" value={form.status} onChange={e => s('status', e.target.value)}>
              {Object.keys(CONTROL_STATUS).map(k => <option key={k} value={k}>{t(`controlStatus.${k}`)}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('evidenceLabel')}</label>
            <textarea className="w-full border rounded-lg px-3 py-2 text-sm resize-none" rows={3} value={form.evidence} onChange={e => s('evidence', e.target.value)} placeholder={t('evidencePlaceholder')} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('notes')}</label>
            <textarea className="w-full border rounded-lg px-3 py-2 text-sm resize-none" rows={2} value={form.notes} onChange={e => s('notes', e.target.value)} />
          </div>
        </div>
        <div className="p-5 border-t flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>{tCommon('cancel')}</Button>
          <WriteOnly module="quality">
            <Button size="sm" onClick={() => onSave({ status: form.status, evidence: form.evidence, notes: form.notes })}>{tCommon('save')}</Button>
          </WriteOnly>
        </div>
      </div>
    </div>
  );
}

function CapaModal({ initial, onClose, onSave }: { initial?: any; onClose: () => void; onSave: (d: any) => void }) {
  const t = useTranslations('quality');
  const tCommon = useTranslations('common');
  const isEdit = !!initial;
  const [form, setForm] = useState({
    type:                initial?.type                ?? 'CORRECTIVE',
    title:               initial?.title               ?? '',
    description:         initial?.description         ?? '',
    rootCause:           initial?.rootCause           ?? '',
    sourceType:          initial?.sourceType          ?? 'INTERNAL',
    sourceRef:           initial?.sourceRef           ?? '',
    correctiveAction:    initial?.correctiveAction    ?? '',
    preventiveAction:    initial?.preventiveAction    ?? '',
    dueDate:             initial?.dueDate             ? initial.dueDate.slice(0, 10) : '',
    status:              initial?.status              ?? 'OPEN',
    effectivenessCheck:  initial?.effectivenessCheck  ?? '',
    notes:               initial?.notes               ?? '',
  });
  const s = (k: string, v: any) => setForm(p => ({ ...p, [k]: v }));
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="p-5 border-b flex items-center justify-between sticky top-0 bg-white">
          <h2 className="text-base font-semibold">{isEdit ? t('editCapaTitle') : t('newCapa')}</h2>
          <button onClick={onClose}><X className="w-4 h-4 text-gray-400" /></button>
        </div>
        <div className="p-5 space-y-4">
          {!isEdit && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{t('capaType')}</label>
                  <select className="w-full border rounded-lg px-3 py-2 text-sm" value={form.type} onChange={e => s('type', e.target.value)}>
                    <option value="CORRECTIVE">{t('type_CORRECTIVE')}</option>
                    <option value="PREVENTIVE">{t('type_PREVENTIVE')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{t('sourceTypeLabel')}</label>
                  <select className="w-full border rounded-lg px-3 py-2 text-sm" value={form.sourceType} onChange={e => s('sourceType', e.target.value)}>
                    {SOURCE_TYPES.map(v => <option key={v} value={v}>{t(`sourceType.${v}`)}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('titleRequired')}</label>
                <input className="w-full border rounded-lg px-3 py-2 text-sm" value={form.title} onChange={e => s('title', e.target.value)} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('descriptionRequired')}</label>
                <textarea className="w-full border rounded-lg px-3 py-2 text-sm resize-none" rows={3} value={form.description} onChange={e => s('description', e.target.value)} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('sourceRef')}</label>
                <input className="w-full border rounded-lg px-3 py-2 text-sm" value={form.sourceRef} onChange={e => s('sourceRef', e.target.value)} placeholder={t('sourceRefPlaceholder')} />
              </div>
            </>
          )}
          {isEdit && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{t('status')}</label>
                  <select className="w-full border rounded-lg px-3 py-2 text-sm" value={form.status} onChange={e => s('status', e.target.value)}>
                    {Object.keys(CAPA_STATUS).map(k => <option key={k} value={k}>{t(`status_${k}`)}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{t('dueDate')}</label>
                  <input type="date" className="w-full border rounded-lg px-3 py-2 text-sm" value={form.dueDate} onChange={e => s('dueDate', e.target.value)} />
                </div>
              </div>
            </>
          )}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('rootCause')}</label>
            <textarea className="w-full border rounded-lg px-3 py-2 text-sm resize-none" rows={2} value={form.rootCause} onChange={e => s('rootCause', e.target.value)} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('correctiveAction')}</label>
            <textarea className="w-full border rounded-lg px-3 py-2 text-sm resize-none" rows={2} value={form.correctiveAction} onChange={e => s('correctiveAction', e.target.value)} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('preventiveAction')}</label>
            <textarea className="w-full border rounded-lg px-3 py-2 text-sm resize-none" rows={2} value={form.preventiveAction} onChange={e => s('preventiveAction', e.target.value)} />
          </div>
          {isEdit && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('effectivenessCheck')}</label>
              <textarea className="w-full border rounded-lg px-3 py-2 text-sm resize-none" rows={2} value={form.effectivenessCheck} onChange={e => s('effectivenessCheck', e.target.value)} />
            </div>
          )}
          {!isEdit && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('dueDate')}</label>
              <input type="date" className="w-full border rounded-lg px-3 py-2 text-sm" value={form.dueDate} onChange={e => s('dueDate', e.target.value)} />
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('notes')}</label>
            <textarea className="w-full border rounded-lg px-3 py-2 text-sm resize-none" rows={2} value={form.notes} onChange={e => s('notes', e.target.value)} />
          </div>
        </div>
        <div className="p-5 border-t flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>{tCommon('cancel')}</Button>
          <WriteOnly module="quality">
            <Button size="sm"
              disabled={!isEdit && (!form.title || !form.description)}
              onClick={() => onSave({
                ...(isEdit
                  // Sent as typed: an emptied field is cleared on the server.
                  ? { status: form.status, rootCause: form.rootCause, correctiveAction: form.correctiveAction, preventiveAction: form.preventiveAction, effectivenessCheck: form.effectivenessCheck, notes: form.notes, dueDate: form.dueDate }
                  : { type: form.type, title: form.title, description: form.description, rootCause: form.rootCause || undefined, sourceType: form.sourceType, sourceRef: form.sourceRef || undefined, correctiveAction: form.correctiveAction || undefined, preventiveAction: form.preventiveAction || undefined, notes: form.notes || undefined, dueDate: form.dueDate || undefined }
                ),
              })}>
              {tCommon('save')}
            </Button>
          </WriteOnly>
        </div>
      </div>
    </div>
  );
}

// ── NCModal ───────────────────────────────────────────────────

function NCModal({ initial, onClose, onSave }: { initial?: any; onClose: () => void; onSave: (d: any) => void }) {
  const t = useTranslations('quality');
  const tCommon = useTranslations('common');
  const isEdit = !!initial;
  const [form, setForm] = useState({
    title:             initial?.title             ?? '',
    category:          initial?.category          ?? 'PROCESS',
    severity:          initial?.severity          ?? 'MINOR',
    description:       initial?.description       ?? '',
    rootCause:         initial?.rootCause         ?? '',
    correctiveAction:  initial?.correctiveAction  ?? '',
    responsiblePerson: initial?.responsiblePerson ?? '',
    detectedAt:        initial?.detectedAt        ? initial.detectedAt.slice(0, 10) : '',
    closedAt:          initial?.closedAt          ? initial.closedAt.slice(0, 10)   : '',
    status:            initial?.status            ?? 'OPEN',
  });
  const s = (k: string, v: any) => setForm(p => ({ ...p, [k]: v }));
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="p-5 border-b flex items-center justify-between sticky top-0 bg-white">
          <h2 className="text-base font-semibold">{isEdit ? t('editNc') : t('newNc')}</h2>
          <button onClick={onClose}><X className="w-4 h-4 text-gray-400" /></button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('titleRequired')}</label>
            <input className="w-full border rounded-lg px-3 py-2 text-sm" value={form.title} onChange={e => s('title', e.target.value)} placeholder={t('ncTitlePlaceholder')} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('category')}</label>
              <select className="w-full border rounded-lg px-3 py-2 text-sm" value={form.category} onChange={e => s('category', e.target.value)}>
                {Object.keys(NC_CATEGORY).map(k => <option key={k} value={k}>{t(`ncCategory.${k}`)}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('severity')}</label>
              <select className="w-full border rounded-lg px-3 py-2 text-sm" value={form.severity} onChange={e => s('severity', e.target.value)}>
                {Object.keys(NC_SEVERITY).map(k => <option key={k} value={k}>{t(`ncSeverity.${k}`)}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('description')}</label>
            <textarea className="w-full border rounded-lg px-3 py-2 text-sm resize-none" rows={3} value={form.description} onChange={e => s('description', e.target.value)} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('rootCause')}</label>
            <textarea className="w-full border rounded-lg px-3 py-2 text-sm resize-none" rows={2} value={form.rootCause} onChange={e => s('rootCause', e.target.value)} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('correctiveAction')}</label>
            <textarea className="w-full border rounded-lg px-3 py-2 text-sm resize-none" rows={2} value={form.correctiveAction} onChange={e => s('correctiveAction', e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('owner')}</label>
              <input className="w-full border rounded-lg px-3 py-2 text-sm" value={form.responsiblePerson} onChange={e => s('responsiblePerson', e.target.value)} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('detectedOn')}</label>
              <input type="date" className="w-full border rounded-lg px-3 py-2 text-sm" value={form.detectedAt} onChange={e => s('detectedAt', e.target.value)} />
            </div>
          </div>
          {isEdit && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('status')}</label>
                <select className="w-full border rounded-lg px-3 py-2 text-sm" value={form.status} onChange={e => s('status', e.target.value)}>
                  {Object.keys(NC_STATUS).map(k => <option key={k} value={k}>{t(`ncStatus.${k}`)}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('closedOn')}</label>
                <input type="date" className="w-full border rounded-lg px-3 py-2 text-sm" value={form.closedAt} onChange={e => s('closedAt', e.target.value)} />
              </div>
            </div>
          )}
        </div>
        <div className="p-5 border-t flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>{tCommon('cancel')}</Button>
          <WriteOnly module="quality">
            <Button size="sm"
              disabled={!form.title}
              onClick={() => onSave({
                title: form.title,
                category: form.category,
                severity: form.severity,
                description: form.description || undefined,
                rootCause: form.rootCause || undefined,
                correctiveAction: form.correctiveAction || undefined,
                responsiblePerson: form.responsiblePerson || undefined,
                detectedAt: form.detectedAt || undefined,
                ...(isEdit ? {
                  status: form.status,
                  closedAt: form.closedAt || undefined,
                } : {}),
              })}>
              {tCommon('save')}
            </Button>
          </WriteOnly>
        </div>
      </div>
    </div>
  );
}

// ── Tabs config ───────────────────────────────────────────────

const TABS = [
  { id: 'controls',  labelKey: 'controls',   icon: ShieldCheck },
  { id: 'capas',     labelKey: 'capas',      icon: ClipboardList },
  { id: 'nc',        labelKey: 'tabNc',      icon: XCircle },
  { id: 'metrics',   labelKey: 'tabMetrics', icon: BarChart2 },
];

// ── Main Page ─────────────────────────────────────────────────

export default function QualityPage() {
  const t = useTranslations('quality');
  const tCommon = useTranslations('common');
  const qc = useQueryClient();
  const [tab, setTab] = useState('controls');
  const [capaTypeFilter, setCapaTypeFilter] = useState<string>('ALL');
  const [capaStatusFilter, setCapaStatusFilter] = useState<string>('ALL');
  const [ncStatusFilter, setNcStatusFilter] = useState<string>('ALL');
  const [editControl, setEditControl] = useState<any>(null);
  const [editCapa, setEditCapa] = useState<any>(null);
  const [showNewCapa, setShowNewCapa] = useState(false);
  const [editNC, setEditNC] = useState<any>(null);
  const [showNewNC, setShowNewNC] = useState(false);

  const { data: dashboard } = useQuery({
    queryKey: ['quality-dashboard'],
    queryFn: () => qualityApi.dashboard().then((r: any) => r.data),
  });

  const { data: ncList = [] } = useQuery({
    queryKey: ['quality-nc'],
    queryFn: () => qualityApi.listNCs().then((r: any) => r.data),
  });

  const updateControlMut = useMutation({
    mutationFn: ({ id, data }: any) => qualityApi.updateControl(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['quality-dashboard'] });
      setEditControl(null);
    },
  });

  const createCapaMut = useMutation({
    mutationFn: (d: any) => qualityApi.createCapa(d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['quality-dashboard'] });
      setShowNewCapa(false);
    },
  });

  const updateCapaMut = useMutation({
    mutationFn: ({ id, data }: any) => qualityApi.updateCapa(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['quality-dashboard'] });
      setEditCapa(null);
    },
  });

  const removeCapaMut = useMutation({
    mutationFn: (id: string) => qualityApi.removeCapa(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['quality-dashboard'] });
      setEditCapa(null);
    },
  });

  const createNCMut = useMutation({
    mutationFn: (d: any) => qualityApi.createNC(d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['quality-nc'] });
      setShowNewNC(false);
    },
  });

  const updateNCMut = useMutation({
    mutationFn: ({ id, data }: any) => qualityApi.updateNC(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['quality-nc'] });
      setEditNC(null);
    },
  });

  const controls: any[] = dashboard?.controls ?? [];
  const capas: any[] = dashboard?.capas ?? dashboard?.recentCapas ?? [];
  const ncs: any[] = Array.isArray(ncList) ? ncList : [];

  const filteredCapas = capas.filter(c => {
    if (capaTypeFilter !== 'ALL' && c.type !== capaTypeFilter) return false;
    if (capaStatusFilter !== 'ALL' && c.status !== capaStatusFilter) return false;
    return true;
  });

  const filteredNCs = ncs.filter(nc => {
    if (ncStatusFilter !== 'ALL' && nc.status !== ncStatusFilter) return false;
    return true;
  });

  const now = new Date();
  const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const stats = {
    total:        controls.length,
    implemented:  controls.filter(c => c.status === 'IMPLEMENTED').length,
    openCapas:    capas.filter(c => c.status === 'OPEN' || c.status === 'IN_PROGRESS').length,
    closedCapas:  capas.filter(c => c.status === 'CLOSED').length,
    overdueCapas: capas.filter(c => c.dueDate && new Date(c.dueDate) < now && c.status !== 'CLOSED' && c.status !== 'CANCELLED').length,
    notAssessed:  controls.filter(c => c.status === 'NOT_ASSESSED').length,
  };

  // NC derived stats
  const ncOpen      = ncs.filter(nc => nc.status === 'OPEN').length;
  const ncCritical  = ncs.filter(nc => nc.severity === 'CRITICAL').length;
  const ncCorrected = ncs.filter(nc => {
    if (nc.status !== 'CORRECTED' && nc.status !== 'CLOSED') return false;
    if (!nc.closedAt) return false;
    return new Date(nc.closedAt) >= thisMonthStart;
  }).length;

  // Metrics derived from controls
  const totalControls   = controls.length;
  const implCount       = controls.filter(c => c.status === 'IMPLEMENTED').length;
  const verifiedCount   = controls.filter(c => c.status === 'IMPLEMENTED' || c.status === 'PARTIAL').length;
  const notImplCount    = controls.filter(c => c.status === 'NOT_ASSESSED').length;
  const implPct         = totalControls > 0 ? Math.round((implCount / totalControls) * 100) : 0;

  // Controls by category (clause prefix)
  const categoryGroups: Record<string, { total: number; implemented: number; partial: number; notAssessed: number }> = {};
  controls.forEach(c => {
    const cat = c.clauseNumber?.split('.')[0] ?? 'Other';
    if (!categoryGroups[cat]) categoryGroups[cat] = { total: 0, implemented: 0, partial: 0, notAssessed: 0 };
    categoryGroups[cat].total++;
    if (c.status === 'IMPLEMENTED') categoryGroups[cat].implemented++;
    else if (c.status === 'PARTIAL') categoryGroups[cat].partial++;
    else if (c.status === 'NOT_ASSESSED') categoryGroups[cat].notAssessed++;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-green-600 rounded-xl flex items-center justify-center">
            <ShieldCheck className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">{t('pageTitle')}</h1>
            <p className="text-sm text-gray-500">{t('pageSubtitle')}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/quality/documents"
            className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
          >
            <FileText className="w-4 h-4 text-cyan-600" /> {t('documentsLink')}
          </Link>
          {tab === 'capas' && (
            <WriteOnly module="quality">
              <Button onClick={() => setShowNewCapa(true)}>
                <Plus className="w-4 h-4 mr-1.5" />{t('newCapa')}
              </Button>
            </WriteOnly>
          )}
          {tab === 'nc' && (
            <WriteOnly module="quality">
              <Button onClick={() => setShowNewNC(true)}>
                <Plus className="w-4 h-4 mr-1.5" />{t('newNcButton')}
              </Button>
            </WriteOnly>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-6 gap-3">
        <div className="bg-blue-50 rounded-xl p-3 text-center">
          <div className="text-xs text-blue-600 font-medium mb-1">{t('totalControls')}</div>
          <div className="text-2xl font-bold text-blue-700">{stats.total}</div>
        </div>
        <div className="bg-green-50 rounded-xl p-3 text-center">
          <div className="text-xs text-green-600 font-medium mb-1">{t('implemented')}</div>
          <div className="text-2xl font-bold text-green-700">{stats.implemented}</div>
        </div>
        <div className="bg-red-50 rounded-xl p-3 text-center">
          <div className="text-xs text-red-600 font-medium mb-1">{t('openCapas')}</div>
          <div className="text-2xl font-bold text-red-700">{stats.openCapas}</div>
        </div>
        <div className="bg-emerald-50 rounded-xl p-3 text-center">
          <div className="text-xs text-emerald-600 font-medium mb-1">{t('closedCapas')}</div>
          <div className="text-2xl font-bold text-emerald-700">{stats.closedCapas}</div>
        </div>
        <div className="bg-orange-50 rounded-xl p-3 text-center">
          <div className="text-xs text-orange-600 font-medium mb-1">{t('overdueCapas')}</div>
          <div className="text-2xl font-bold text-orange-700">{stats.overdueCapas}</div>
        </div>
        <div className="bg-yellow-50 rounded-xl p-3 text-center">
          <div className="text-xs text-yellow-600 font-medium mb-1">{t('notAssessed')}</div>
          <div className="text-2xl font-bold text-yellow-700">{stats.notAssessed}</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-gray-200">
        {TABS.map(item => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${tab === item.id ? 'border-green-600 text-green-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
            >
              <Icon className="w-4 h-4" />{t(item.labelKey)}
            </button>
          );
        })}
      </div>

      {/* ISO 9001 Controls Tab */}
      {tab === 'controls' && (
        <div className="space-y-2">
          {controls.length === 0 ? (
            <div className="bg-white rounded-xl border text-center py-12 text-gray-400">
              <ShieldCheck className="w-10 h-10 mx-auto mb-2 opacity-30" />
              <p>{t('noControls')}</p>
            </div>
          ) : (
            controls.map((ctrl: any) => {
              const statusKey = known(CONTROL_STATUS, ctrl.status, 'NOT_ASSESSED');
              const st = CONTROL_STATUS[statusKey];
              return (
                <div
                  key={ctrl.id}
                  className="bg-white rounded-xl border px-4 py-3 flex items-start justify-between gap-4 hover:border-green-300 cursor-pointer group transition-colors"
                  onClick={() => setEditControl(ctrl)}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="text-xs font-mono font-semibold text-green-700 bg-green-50 px-1.5 py-0.5 rounded">{ctrl.clauseNumber}</span>
                      <span className="text-sm font-medium text-gray-900">{ctrl.title}</span>
                    </div>
                    {ctrl.description && <p className="text-xs text-gray-500 line-clamp-2">{ctrl.description}</p>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-xs px-2 py-1 rounded-full font-medium ${st.bg} ${st.color}`}>{t(`controlStatus.${statusKey}`)}</span>
                    <button className="opacity-0 group-hover:opacity-100 p-1.5 hover:bg-gray-100 rounded text-gray-400 transition-opacity">
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* CAPA Records Tab */}
      {tab === 'capas' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex gap-1">
              {['ALL', 'CORRECTIVE', 'PREVENTIVE'].map(f => (
                <button
                  key={f}
                  onClick={() => setCapaTypeFilter(f)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${capaTypeFilter === f ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
                >
                  {f === 'ALL' ? t('allTypes') : t(`type_${f}`)}
                </button>
              ))}
            </div>
            <div className="w-px h-5 bg-gray-200" />
            <div className="flex gap-1">
              {['ALL', 'OPEN', 'IN_PROGRESS', 'PENDING_VERIFICATION', 'CLOSED', 'CANCELLED'].map(f => {
                const st = CAPA_STATUS[f];
                return (
                  <button
                    key={f}
                    onClick={() => setCapaStatusFilter(f)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${capaStatusFilter === f ? (st ? `${st.bg} ${st.color} ring-1 ring-inset ring-current` : 'bg-gray-900 text-white') : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
                  >
                    {f === 'ALL' ? t('allStatuses') : (st ? t(`status_${f}`) : f)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="bg-white rounded-xl border overflow-hidden">
            {filteredCapas.length === 0 ? (
              <div className="text-center py-12 text-gray-400">
                <ClipboardList className="w-10 h-10 mx-auto mb-2 opacity-30" />
                <p>{t('noCapaMatch')}</p>
              </div>
            ) : (
              <table className="w-full">
                <thead className="bg-gray-50 border-b">
                  <tr>
                    {[t('capaId'), t('capaType'), t('titleDescription'), t('dueDate'), t('status'), t('owner'), ''].map(h => (
                      <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredCapas.map((capa: any) => {
                    const typeKey = known(CAPA_TYPE, capa.type, 'CORRECTIVE');
                    const statusKey = known(CAPA_STATUS, capa.status, 'OPEN');
                    const typ = CAPA_TYPE[typeKey];
                    const st = CAPA_STATUS[statusKey];
                    const isOverdue = capa.dueDate && new Date(capa.dueDate) < now && capa.status !== 'CLOSED' && capa.status !== 'CANCELLED';
                    return (
                      <tr key={capa.id} className="hover:bg-gray-50 group">
                        <td className="px-4 py-3 text-xs font-mono text-gray-500">{capa.capaId}</td>
                        <td className="px-4 py-3">
                          <span className={`text-xs px-2 py-1 rounded-full font-medium ${typ.bg} ${typ.color}`}>{t(`type_${typeKey}`)}</span>
                        </td>
                        <td className="px-4 py-3 max-w-xs">
                          <p className="text-sm font-medium text-gray-900">{capa.title}</p>
                          {capa.description && <p className="text-xs text-gray-500 truncate">{capa.description}</p>}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {capa.dueDate ? (
                            <span className={isOverdue ? 'text-red-600 font-semibold flex items-center gap-1' : 'text-gray-500'}>
                              {isOverdue && <AlertTriangle className="w-3 h-3" />}
                              {format(new Date(capa.dueDate), 'dd/MM/yyyy')}
                            </span>
                          ) : '—'}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`text-xs px-2 py-1 rounded-full font-medium ${st.bg} ${st.color}`}>{t(`status_${statusKey}`)}</span>
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-500">{capa.responsible ?? '—'}</td>
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={() => setEditCapa(capa)}
                            className="opacity-0 group-hover:opacity-100 p-1.5 hover:bg-gray-200 rounded text-gray-400"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Não Conformidades Tab */}
      {tab === 'nc' && (
        <div className="space-y-4">
          {/* NC KPIs */}
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-red-50 rounded-xl p-4">
              <div className="text-xs text-red-600 font-medium mb-1">{t('kpiOpen')}</div>
              <div className="text-2xl font-bold text-red-700">{ncOpen}</div>
            </div>
            <div className="bg-orange-50 rounded-xl p-4">
              <div className="text-xs text-orange-600 font-medium mb-1">{t('kpiCritical')}</div>
              <div className="text-2xl font-bold text-orange-700">{ncCritical}</div>
            </div>
            <div className="bg-green-50 rounded-xl p-4">
              <div className="text-xs text-green-600 font-medium mb-1">{t('kpiCorrectedMonth')}</div>
              <div className="text-2xl font-bold text-green-700">{ncCorrected}</div>
            </div>
          </div>

          {/* Status filter */}
          <div className="flex gap-1">
            {(['ALL', 'OPEN', 'INVESTIGATING', 'CORRECTED', 'CLOSED'] as const).map(f => {
              const st = NC_STATUS[f as string];
              return (
                <button
                  key={f}
                  onClick={() => setNcStatusFilter(f)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${ncStatusFilter === f ? (st ? `${st.bg} ${st.color} ring-1 ring-inset ring-current` : 'bg-gray-900 text-white') : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
                >
                  {f === 'ALL' ? t('filterAll') : (st ? t(`ncStatus.${f}`) : f)}
                </button>
              );
            })}
          </div>

          {/* NC Table */}
          <div className="bg-white rounded-xl border overflow-hidden">
            {filteredNCs.length === 0 ? (
              <div className="text-center py-12 text-gray-400">
                <XCircle className="w-10 h-10 mx-auto mb-2 opacity-30" />
                <p>{t('noNc')}</p>
              </div>
            ) : (
              <table className="w-full">
                <thead className="bg-gray-50 border-b">
                  <tr>
                    {[t('capaId'), t('capaTitle'), t('category'), t('severity'), t('status'), t('detectedOn'), t('owner'), ''].map(h => (
                      <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredNCs.map((nc: any) => {
                    const catKey = known(NC_CATEGORY, nc.category, 'PROCESS');
                    const sevKey = known(NC_SEVERITY, nc.severity, 'MINOR');
                    const statusKey = known(NC_STATUS, nc.status, 'OPEN');
                    const cat = NC_CATEGORY[catKey];
                    const sev = NC_SEVERITY[sevKey];
                    const st  = NC_STATUS[statusKey];
                    return (
                      <tr key={nc.id} className="hover:bg-gray-50 group">
                        <td className="px-4 py-3 text-xs font-mono text-gray-500">{nc.ncId ?? nc.id?.slice(0, 8)}</td>
                        <td className="px-4 py-3 max-w-xs">
                          <p className="text-sm font-medium text-gray-900 truncate">{nc.title}</p>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`text-xs px-2 py-1 rounded-full font-medium ${cat.bg} ${cat.color}`}>{t(`ncCategory.${catKey}`)}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`text-xs px-2 py-1 rounded-full font-medium ${sev.bg} ${sev.color}`}>{t(`ncSeverity.${sevKey}`)}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`text-xs px-2 py-1 rounded-full font-medium ${st.bg} ${st.color}`}>{t(`ncStatus.${statusKey}`)}</span>
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-500">
                          {nc.detectedAt ? format(new Date(nc.detectedAt), 'dd/MM/yyyy') : '—'}
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-500">{nc.responsiblePerson ?? '—'}</td>
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={() => setEditNC(nc)}
                            className="opacity-0 group-hover:opacity-100 p-1.5 hover:bg-gray-200 rounded text-gray-400"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Métricas Qualidade Tab */}
      {tab === 'metrics' && (
        <div className="space-y-6">
          {/* Summary cards */}
          <div className="grid grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border p-4">
              <div className="text-xs text-gray-500 font-medium mb-2">{t('implementationPct')}</div>
              <div className="text-3xl font-bold text-green-700 mb-2">{implPct}%</div>
              <div className="w-full bg-gray-100 rounded-full h-2">
                <div
                  className="bg-green-500 h-2 rounded-full transition-all"
                  style={{ width: `${implPct}%` }}
                />
              </div>
              <div className="text-xs text-gray-400 mt-1">{t('controlsOfTotal', { done: implCount, total: totalControls })}</div>
            </div>
            <div className="bg-white rounded-xl border p-4">
              <div className="text-xs text-gray-500 font-medium mb-2">{t('verifiedControls')}</div>
              <div className="text-3xl font-bold text-blue-700">{verifiedCount}</div>
              <div className="text-xs text-gray-400 mt-1">{t('implementedPlusPartial')}</div>
            </div>
            <div className="bg-white rounded-xl border p-4">
              <div className="text-xs text-gray-500 font-medium mb-2">{t('notImplemented')}</div>
              <div className="text-3xl font-bold text-red-600">{notImplCount}</div>
              <div className="text-xs text-gray-400 mt-1">{t('noAssessment')}</div>
            </div>
            <div className="bg-white rounded-xl border p-4">
              <div className="text-xs text-gray-500 font-medium mb-2">{t('openNc')}</div>
              <div className="text-3xl font-bold text-orange-600">{ncOpen}</div>
              <div className="text-xs text-gray-400 mt-1">{t('activeNc')}</div>
            </div>
          </div>

          {/* Controls breakdown by clause section */}
          <div className="bg-white rounded-xl border overflow-hidden">
            <div className="px-4 py-3 border-b bg-gray-50">
              <h3 className="text-sm font-semibold text-gray-700">{t('controlsBySection')}</h3>
            </div>
            <table className="w-full">
              <thead className="bg-gray-50 border-b">
                <tr>
                  {[t('section'), tCommon('total'), t('implemented'), t('partial'), t('notAssessed'), t('progress')].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {Object.entries(categoryGroups)
                  .sort(([a], [b]) => Number(a) - Number(b))
                  .map(([section, g]) => {
                    const pct = g.total > 0 ? Math.round((g.implemented / g.total) * 100) : 0;
                    return (
                      <tr key={section} className="hover:bg-gray-50">
                        <td className="px-4 py-3">
                          <span className="text-xs font-mono font-semibold text-green-700 bg-green-50 px-1.5 py-0.5 rounded">§{section === 'Other' ? t('otherSection') : section}</span>
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-700 font-medium">{g.total}</td>
                        <td className="px-4 py-3">
                          <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-green-100 text-green-700">{g.implemented}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-yellow-100 text-yellow-700">{g.partial}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-red-100 text-red-700">{g.notAssessed}</span>
                        </td>
                        <td className="px-4 py-3 w-36">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 bg-gray-100 rounded-full h-1.5">
                              <div
                                className="bg-green-500 h-1.5 rounded-full"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="text-xs text-gray-500 w-8 text-right">{pct}%</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modals */}
      {editControl && (
        <ControlEditModal
          initial={editControl}
          onClose={() => setEditControl(null)}
          onSave={d => updateControlMut.mutate({ id: editControl.id, data: d })}
        />
      )}
      {showNewCapa && (
        <CapaModal
          onClose={() => setShowNewCapa(false)}
          onSave={d => createCapaMut.mutate(d)}
        />
      )}
      {editCapa && (
        <CapaModal
          initial={editCapa}
          onClose={() => setEditCapa(null)}
          onSave={d => updateCapaMut.mutate({ id: editCapa.id, data: d })}
        />
      )}
      {showNewNC && (
        <NCModal
          onClose={() => setShowNewNC(false)}
          onSave={d => createNCMut.mutate(d)}
        />
      )}
      {editNC && (
        <NCModal
          initial={editNC}
          onClose={() => setEditNC(null)}
          onSave={d => updateNCMut.mutate({ id: editNC.id, data: d })}
        />
      )}
    </div>
  );
}
