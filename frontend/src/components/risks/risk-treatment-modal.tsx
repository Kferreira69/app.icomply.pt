'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { risksApi } from '@/lib/api';
import { X, Shield, Loader2, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';

type TreatmentType = 'MITIGATE' | 'ACCEPT' | 'TRANSFER' | 'AVOID';
type ResidualLevel  = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'NEGLIGIBLE';

interface Props {
  risk: {
    id: string;
    title: string;
    riskLevel?: string;
    inherentScore?: number;
    treatmentType?: string | null;
    treatmentPlan?: string | null;
    treatmentStatus?: string | null;
    treatmentOwnerName?: string | null;
    treatmentDueDate?: string | null;
    targetResidualLevel?: string | null;
  };
  onClose: () => void;
  onSuccess?: () => void;
}

const TREATMENT_TYPES: { value: TreatmentType; label: string; desc: string }[] = [
  { value: 'MITIGATE',  label: 'treatmentTypes.MITIGATE',    desc: 'treatmentTypeDesc.MITIGATE' },
  { value: 'ACCEPT',   label: 'treatmentTypes.ACCEPT',     desc: 'treatmentTypeDesc.ACCEPT' },
  { value: 'TRANSFER', label: 'treatmentTypes.TRANSFER',  desc: 'treatmentTypeDesc.TRANSFER' },
  { value: 'AVOID',    label: 'treatmentTypes.AVOID',      desc: 'treatmentTypeDesc.AVOID' },
];

const RESIDUAL_LEVELS: { value: ResidualLevel; label: string; color: string }[] = [
  { value: 'CRITICAL',   label: 'residualLevels.CRITICAL',    color: 'text-red-600' },
  { value: 'HIGH',       label: 'residualLevels.HIGH',       color: 'text-orange-600' },
  { value: 'MEDIUM',     label: 'residualLevels.MEDIUM',      color: 'text-yellow-600' },
  { value: 'LOW',        label: 'residualLevels.LOW',      color: 'text-green-600' },
  { value: 'NEGLIGIBLE', label: 'residualLevels.NEGLIGIBLE', color: 'text-gray-500' },
];

const INP = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-colors';

export function RiskTreatmentModal({ risk, onClose, onSuccess }: Props) {
  const t = useTranslations('risks');
  const tCommon = useTranslations('common');
  const qc = useQueryClient();
  // Reviewing a treatment starts from what was recorded, and keeps its progress.
  const [type, setType]               = useState<TreatmentType>((risk.treatmentType as TreatmentType) || 'MITIGATE');
  const [description, setDescription] = useState(risk.treatmentPlan ?? '');
  const [responsible, setResponsible] = useState(risk.treatmentOwnerName ?? '');
  const [dueDate, setDueDate]         = useState(risk.treatmentDueDate ? risk.treatmentDueDate.split('T')[0] : '');
  const [residualLevel, setResidualLevel] = useState<ResidualLevel | ''>((risk.targetResidualLevel as ResidualLevel) || '');
  const [errors, setErrors]           = useState<Record<string, string>>({});

  const mutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => risksApi.updateTreatment(risk.id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['risks'] });
      onSuccess?.();
      onClose();
    },
  });
  const failure = mutation.isError
    ? ((mutation.error as any)?.response?.data?.message?.toString() ?? t('saveError'))
    : null;

  function validate(): boolean {
    const e: Record<string, string> = {};
    if ((type === 'MITIGATE' || type === 'TRANSFER') && !description.trim()) {
      e.description = t('descriptionRequiredForType');
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function handleSubmit(evt: React.FormEvent) {
    evt.preventDefault();
    if (!validate()) return;
    mutation.mutate({
      treatmentType:   type,
      treatmentPlan:   description.trim() || undefined,
      treatmentStatus: risk.treatmentStatus || 'PLANNED',
      treatmentDueDate: dueDate || undefined,
      treatmentOwnerName:  responsible.trim() || undefined,
      targetResidualLevel: residualLevel || undefined,
    });
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between p-6 pb-4 border-b border-gray-100">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Shield className="w-4 h-4 text-blue-600" />
              <h3 className="text-base font-bold text-gray-900">{t('treatmentPlanTitle')}</h3>
            </div>
            <p className="text-sm text-gray-500 line-clamp-2 max-w-sm">{risk.title}</p>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-400 hover:text-gray-600 transition-colors flex-shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Treatment type */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wide mb-2">
              {t('treatmentTypeRequired')}
            </label>
            <div className="grid grid-cols-2 gap-2">
              {TREATMENT_TYPES.map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setType(opt.value)}
                  className={cn(
                    'text-left p-3 rounded-xl border-2 transition-all text-sm',
                    type === opt.value
                      ? 'border-blue-500 bg-blue-50'
                      : 'border-gray-100 hover:border-gray-200 bg-white',
                  )}
                >
                  <p className={cn('font-semibold', type === opt.value ? 'text-blue-700' : 'text-gray-800')}>
                    {t(opt.label)}
                  </p>
                  <p className="text-xs text-gray-500 mt-0.5 leading-tight">{t(opt.desc)}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wide mb-1.5">
              {t('planDescription')}
              {(type === 'MITIGATE' || type === 'TRANSFER') && ' *'}
            </label>
            <textarea
              rows={4}
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder={t('planDescriptionPlaceholder')}
              className={cn(INP, 'resize-none', errors.description && 'border-red-400 focus:border-red-500')}
            />
            {errors.description && (
              <p className="text-xs text-red-600 mt-1">{errors.description}</p>
            )}
          </div>

          {/* Responsible + Due date */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wide mb-1.5">
                {tCommon('owner')}
              </label>
              <input
                type="text"
                value={responsible}
                onChange={e => setResponsible(e.target.value)}
                placeholder={t('ownerPlaceholder')}
                className={INP}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wide mb-1.5">
                {t('colDueDate')}
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={e => setDueDate(e.target.value)}
                className={INP}
              />
            </div>
          </div>

          {/* Expected residual level */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wide mb-1.5">
              {t('expectedResidualLevel')}
            </label>
            <select
              value={residualLevel}
              onChange={e => setResidualLevel(e.target.value as ResidualLevel | '')}
              className={INP}
            >
              <option value="">{t('selectExpectedResidualLevel')}</option>
              {RESIDUAL_LEVELS.map(l => (
                <option key={l.value} value={l.value}>{t(l.label)}</option>
              ))}
            </select>
          </div>

          {failure && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{failure}</p>}

          {/* Actions */}
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 border border-gray-200 rounded-xl py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
            >
              {tCommon('cancel')}
            </button>
            <button
              type="submit"
              disabled={mutation.isPending}
              className="flex-1 bg-blue-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-blue-700 disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
            >
              {mutation.isPending
                ? <Loader2 className="w-4 h-4 animate-spin" />
                : <CheckCircle2 className="w-4 h-4" />
              }
              {t('savePlan')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
