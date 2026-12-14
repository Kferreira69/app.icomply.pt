'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { capaApi } from '@/lib/api';
import { Plus, AlertCircle, Loader2, Calendar, Pencil, Download, Eye } from 'lucide-react';
import { usePdfExport } from '@/hooks/usePdfExport';
import { cn, formatDate, getStatusColor, isOverdue, cleanFormData } from '@/lib/utils';
import { useForm, type UseFormRegister } from 'react-hook-form';
import { usePermissions } from '@/hooks/use-permissions';
import { useOpenOnNew } from '@/hooks/use-open-on-new';
import { RecordGovernanceButton } from '@/components/governance/record-governance';

// Uma ação está em atraso quando o prazo passou e ainda não terminou. O estado OVERDUE nunca
// é gravado pelo servidor, por isso o contador e o filtro «Em Atraso» usam a mesma regra das linhas a vermelho.
const isLate = (c: any) =>
  c.status === 'OVERDUE' || (isOverdue(c.dueDate) && c.status !== 'CLOSED' && c.status !== 'CANCELLED');
const matchesStatus = (c: any, status: string) => (status === 'OVERDUE' ? isLate(c) : c.status === status);

// Who is responsible and which finding the action answers.
function CapaLinkFields({ register, capa, readOnly }: { register: UseFormRegister<any>; capa?: any; readOnly?: boolean }) {
  const t = useTranslations('capa');
  // The options are only for whoever can change the action.
  const { data } = useQuery({ queryKey: ['capa', 'options'], queryFn: () => capaApi.options().then(r => r.data), enabled: !readOnly });
  // The current choice is listed from the start, even before (or without) the options:
  // a select that lacks its own value would save it as empty.
  const withCurrent = (list: any[] = [], current?: any) =>
    current ? [current, ...list.filter(o => o.id !== current.id)] : list;
  const assignees = withCurrent(data?.assignees, capa?.assignee);
  const findings = withCurrent(data?.findings, capa?.finding);
  const field = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none';

  return (
    <div className="grid grid-cols-2 gap-3">
      <div>
        <label htmlFor="capa-assignee" className="block text-sm font-medium text-gray-700 mb-1">{t('colAssignee')}</label>
        <select id="capa-assignee" {...register('assigneeId')} className={field}>
          <option value="">{t('noAssignee')}</option>
          {assignees.map(u => <option key={u.id} value={u.id}>{u.firstName} {u.lastName}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="capa-finding" className="block text-sm font-medium text-gray-700 mb-1">{t('colFinding')}</label>
        <select id="capa-finding" {...register('findingId')} className={field}>
          <option value="">{t('noFinding')}</option>
          {findings.map(f => <option key={f.id} value={f.id}>{f.audit?.title ? `${f.title} — ${f.audit.title}` : f.title}</option>)}
        </select>
      </div>
    </div>
  );
}

function NewCapaModal({ onClose }: { onClose: () => void }) {
  const t = useTranslations('capa');
  const tCommon = useTranslations('common');
  const qc = useQueryClient();
  const { register, handleSubmit, formState: { isSubmitting } } = useForm();
  const createMutation = useMutation({
    mutationFn: (data: any) => capaApi.create(cleanFormData(data)),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['capa'] }); onClose(); },
  });

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
        <h3 className="text-lg font-bold text-gray-900 mb-4">{t('newCapaFull')}</h3>
        <form onSubmit={handleSubmit(d => createMutation.mutate(d))} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{tCommon('name')} *</label>
            <input {...register('title', { required: true })} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{tCommon('description')} *</label>
            <textarea {...register('description', { required: true })} rows={2} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none resize-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('rootCause')}</label>
            <textarea {...register('rootCause')} rows={2} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none resize-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('correctiveAction')}</label>
            <textarea {...register('correctiveAction')} rows={2} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none resize-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{tCommon('dueDate')}</label>
            <input {...register('dueDate')} type="date" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none" />
          </div>
          <CapaLinkFields register={register} />
          {createMutation.isError && (
            <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {t('createError')}
            </p>
          )}
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="flex-1 border border-gray-300 rounded-lg py-2 text-sm hover:bg-gray-50">{tCommon('cancel')}</button>
            <button type="submit" disabled={createMutation.isPending} className="flex-1 bg-primary text-white rounded-lg py-2 text-sm font-medium hover:bg-primary/90 disabled:opacity-60 flex items-center justify-center gap-2">
              {createMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              {t('newCapa')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function EditCapaModal({ capa, readOnly, onClose }: { capa: any; readOnly: boolean; onClose: () => void }) {
  const t = useTranslations('capa');
  const tCommon = useTranslations('common');
  const qc = useQueryClient();
  const { register, handleSubmit, formState: { isSubmitting } } = useForm({
    defaultValues: {
      title: capa.title,
      description: capa.description || '',
      rootCause: capa.rootCause || '',
      correctiveAction: capa.correctiveAction || '',
      preventiveAction: capa.preventiveAction || '',
      dueDate: capa.dueDate ? capa.dueDate.slice(0, 10) : '',
      status: capa.status,
      assigneeId: capa.assignee?.id ?? '',
      findingId: capa.finding?.id ?? '',
    },
  });

  const CAPA_STATUS_LABELS: Record<string, string> = {
    OPEN: t('status.OPEN'),
    IN_PROGRESS: t('status.IN_PROGRESS'),
    PENDING_VERIFICATION: t('status.PENDING_VERIFICATION'),
    CLOSED: t('status.CLOSED'),
    OVERDUE: t('status.OVERDUE'),
  };

  const updateMutation = useMutation({
    // An emptied field goes as null: left out of the request, the old value would stay.
    mutationFn: (data: any) =>
      capaApi.update(capa.id, Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v === '' ? null : v]))),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['capa'] }); onClose(); },
  });

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
        <h3 className="text-lg font-bold text-gray-900 mb-4">{t(readOnly ? 'viewCapa' : 'editCapa')}</h3>
        <form onSubmit={handleSubmit(d => updateMutation.mutate(d))} className="space-y-4">
          <fieldset disabled={readOnly} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{tCommon('name')} *</label>
              <input {...register('title', { required: true })} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{tCommon('description')} *</label>
              <textarea {...register('description', { required: true })} rows={2} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none resize-none" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('rootCause')}</label>
              <textarea {...register('rootCause')} rows={2} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none resize-none" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('correctiveAction')}</label>
              <textarea {...register('correctiveAction')} rows={2} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none resize-none" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('preventiveAction')}</label>
              <textarea {...register('preventiveAction')} rows={2} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none resize-none" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{tCommon('status')}</label>
                <select {...register('status')} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none">
                  {Object.entries(CAPA_STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{tCommon('dueDate')}</label>
                <input {...register('dueDate')} type="date" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none" />
              </div>
            </div>
            <CapaLinkFields register={register} capa={capa} readOnly={readOnly} />
          </fieldset>
          {updateMutation.isError && (
            <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {t('saveError')}
            </p>
          )}
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="flex-1 border border-gray-300 rounded-lg py-2 text-sm hover:bg-gray-50">{tCommon(readOnly ? 'close' : 'cancel')}</button>
            {!readOnly && (
              <button type="submit" disabled={updateMutation.isPending} className="flex-1 bg-primary text-white rounded-lg py-2 text-sm font-medium hover:bg-primary/90 disabled:opacity-60 flex items-center justify-center gap-2">
                {updateMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                {tCommon('save')}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

export default function CapaPage() {
  const t = useTranslations('capa');
  const tCommon = useTranslations('common');
  const [showNew, setShowNew] = useState(false);
  const [editingCapa, setEditingCapa] = useState<any | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const qc = useQueryClient();
  const { exportCapas } = usePdfExport();

  const CAPA_STATUS_LABELS: Record<string, string> = {
    OPEN: t('status.OPEN'),
    IN_PROGRESS: t('status.IN_PROGRESS'),
    PENDING_VERIFICATION: t('status.PENDING_VERIFICATION'),
    CLOSED: t('status.CLOSED'),
    OVERDUE: t('status.OVERDUE'),
  };

  const { can } = usePermissions();
  const canWrite = can('capa', 2);
  useOpenOnNew(canWrite, () => setShowNew(true));

  const { data, isLoading } = useQuery({
    queryKey: ['capa', 'list'],
    queryFn: () => capaApi.list().then(r => r.data),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      capaApi.update(id, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['capa'] }),
  });

  const allCapas: any[] = data || [];
  const capas = statusFilter ? allCapas.filter(c => matchesStatus(c, statusFilter)) : allCapas;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
          className="border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-primary outline-none"
        >
          <option value="">{t('allStatuses')}</option>
          {Object.entries(CAPA_STATUS_LABELS).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </select>
        <button onClick={() => exportCapas(capas)} className="flex items-center gap-2 px-3 py-2 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50 bg-white transition-colors">
          <Download className="w-4 h-4" />PDF
        </button>
        {canWrite && (
          <button onClick={() => setShowNew(true)} className="flex items-center gap-2 bg-primary text-white px-4 py-2.5 rounded-lg text-sm font-medium hover:bg-primary/90">
            <Plus className="w-4 h-4" /> {t('newCapa')}
          </button>
        )}
      </div>

      {/* Summary */}
      <div className="grid grid-cols-5 gap-3">
        {Object.entries(CAPA_STATUS_LABELS).map(([status, label]) => (
          <div key={status} className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 text-center">
            <p className="text-2xl font-bold text-gray-900">
              {allCapas.filter(c => matchesStatus(c, status)).length}
            </p>
            <p className="text-xs text-gray-500">{label}</p>
          </div>
        ))}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-48">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100">
                {[t('colTitle'), t('colFinding'), t('colAssignee'), t('colStatus'), t('colDueDate'), t('colAction')].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {capas.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-12 text-gray-400">
                    <AlertCircle className="w-8 h-8 mx-auto mb-2" />
                    <p className="text-sm">{t('noCapa')}</p>
                  </td>
                </tr>
              ) : capas.map((c: any) => (
                <tr key={c.id} className={cn('border-b border-gray-100 hover:bg-gray-50', isLate(c) && 'bg-red-50/30')}>
                  <td className="px-4 py-3">
                    <p className="text-sm font-medium text-gray-900">{c.title}</p>
                    <p className="text-xs text-gray-400 line-clamp-1">{c.description}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-500">
                    {c.finding?.title ? <span className={cn('px-1.5 py-0.5 rounded', getStatusColor(c.finding.severity))}>{c.finding.title}</span> : '—'}
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-500">
                    {c.assignee ? `${c.assignee.firstName} ${c.assignee.lastName}` : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <span className={cn('text-xs px-2 py-1 rounded-full font-medium', getStatusColor(c.status))}>
                      {CAPA_STATUS_LABELS[c.status] || c.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className={cn('flex items-center gap-1 text-xs', isLate(c) ? 'text-red-600 font-medium' : 'text-gray-500')}>
                      <Calendar className="w-3.5 h-3.5" />
                      {formatDate(c.dueDate)}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      {canWrite && c.status !== 'CLOSED' && (
                        <select
                          value={c.status}
                          onChange={e => updateMutation.mutate({ id: c.id, status: e.target.value })}
                          className="text-xs border border-gray-200 rounded-lg px-2 py-1 focus:ring-1 focus:ring-primary outline-none"
                        >
                          {Object.entries(CAPA_STATUS_LABELS).map(([v, l]) => (
                            <option key={v} value={v}>{l}</option>
                          ))}
                        </select>
                      )}
                      <RecordGovernanceButton entityId={c.id} entityName={c.title} approvalType="CAPA" raciType="CAPA" />
                      <button onClick={() => setEditingCapa(c)} className="p-1 text-gray-300 hover:text-primary rounded transition-colors" title={canWrite ? tCommon('edit') as string : t('viewCapa')}>
                        {canWrite ? <Pencil className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showNew && <NewCapaModal onClose={() => setShowNew(false)} />}
      {editingCapa && <EditCapaModal capa={editingCapa} readOnly={!canWrite} onClose={() => setEditingCapa(null)} />}
    </div>
  );
}
