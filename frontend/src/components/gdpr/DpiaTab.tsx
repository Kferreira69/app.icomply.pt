'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { ClipboardCheck, ClipboardList, Pencil, Plus, Trash2 } from 'lucide-react';
import { gdprApi } from '@/lib/api';
import { usePermissions } from '@/hooks/use-permissions';
import { Button } from '@/components/ui/button';
import { DpiaAssessmentModal } from './DpiaAssessmentModal';
import { DPIA_STATUSES, DPIA_STATUS_STYLES, LEVEL_STYLES, Risk, residualLevel } from './dpia-shared';

const input = 'w-full border rounded-lg px-3 py-2 text-sm';
const label = 'block text-sm font-medium text-gray-700 mb-1';

// ── Create / edit the free text (open to everyone) ────────────
function DpiaModal({ onClose, onSave, initial, error }: { onClose: () => void; onSave: (d: any) => void; initial?: any; error: string | null }) {
  const t = useTranslations('gdpr');
  const tCommon = useTranslations('common');
  const [form, setForm] = useState({
    title: initial?.title ?? '',
    description: initial?.description ?? '',
    necessityTest: initial?.necessityTest ?? '',
    proportionalityTest: initial?.proportionalityTest ?? '',
    riskAssessment: initial?.riskAssessment ?? '',
    mitigationMeasures: initial?.mitigationMeasures ?? '',
    status: initial?.status ?? 'DRAFT',
  });
  const set = (k: string, v: string) => setForm((p) => ({ ...p, [k]: v }));
  const area = (key: 'necessityTest' | 'proportionalityTest' | 'riskAssessment' | 'mitigationMeasures') => (
    <div>
      <label className={label} htmlFor={`dpia-basic-${key}`}>{t(key)}</label>
      <textarea id={`dpia-basic-${key}`} className={input} rows={3} value={form[key]} onChange={(e) => set(key, e.target.value)}
        placeholder={t(`${key}Placeholder`)} />
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div role="dialog" aria-modal="true" aria-label={initial ? t('editDpia') : t('newDpia')}
        className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="p-6 border-b flex items-center justify-between">
          <h2 className="text-lg font-semibold">{initial ? t('editDpia') : t('newDpia')}</h2>
          <button type="button" onClick={onClose} aria-label={tCommon('cancel')} className="text-gray-400 hover:text-gray-600 text-2xl">&times;</button>
        </div>
        <div className="p-6 space-y-4">
          <div>
            <label className={label} htmlFor="dpia-basic-title">{t('dpiaTitle')} *</label>
            <input id="dpia-basic-title" className={input} value={form.title} onChange={(e) => set('title', e.target.value)} placeholder={t('dpiaTitlePlaceholder')} />
          </div>
          <div>
            <label className={label} htmlFor="dpia-basic-description">{t('dpiaDescription2')} *</label>
            <textarea id="dpia-basic-description" className={input} rows={3} value={form.description} onChange={(e) => set('description', e.target.value)} />
          </div>
          {area('necessityTest')}
          {area('proportionalityTest')}
          {area('riskAssessment')}
          {area('mitigationMeasures')}
          {initial && (
            <div>
              <label className={label} htmlFor="dpia-basic-status">{t('statusLabel')}</label>
              <select id="dpia-basic-status" className={input} value={form.status} onChange={(e) => set('status', e.target.value)}>
                {DPIA_STATUSES.map((s) => <option key={s} value={s}>{t(`dpiaStatus.${s}`)}</option>)}
              </select>
            </div>
          )}
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        </div>
        <div className="p-6 border-t flex justify-end gap-3">
          <Button variant="outline" onClick={onClose}>{tCommon('cancel')}</Button>
          <Button onClick={() => { if (!form.title.trim() || !form.description.trim()) return; onSave(form); }}>
            {initial ? tCommon('save') : t('createDpia')}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ── Tab ───────────────────────────────────────────────────────
export function DpiaTab() {
  const t = useTranslations('gdpr');
  const td = useTranslations('dpia');
  const locale = useLocale();
  const qc = useQueryClient();
  const canWrite = usePermissions().can('gdpr', 2);
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [assessing, setAssessing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: dpias = [], isLoading } = useQuery({
    queryKey: ['gdpr', 'dpias'],
    queryFn: () => gdprApi.dpias.list().then((r) => r.data),
  });
  const { data: features } = useQuery({
    queryKey: ['gdpr', 'dpia-features'],
    queryFn: () => gdprApi.dpias.features().then((r) => r.data as { addon: boolean }),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['gdpr', 'dpias'] });
    qc.invalidateQueries({ queryKey: ['gdpr', 'dashboard'] });
  };
  const failed = (e: any) => setError(e?.response?.data?.message?.toString() ?? td('actionError'));
  const open = (set: () => void) => { setError(null); set(); };

  const createMutation = useMutation({
    mutationFn: (data: any) => gdprApi.dpias.create(data),
    onSuccess: () => { invalidate(); setShowCreate(false); },
    onError: failed,
  });
  const updateMutation = useMutation({
    mutationFn: ({ id, data }: any) => gdprApi.dpias.update(id, data),
    onSuccess: () => { invalidate(); setEditing(null); },
    onError: failed,
  });
  const removeMutation = useMutation({
    mutationFn: (id: string) => gdprApi.dpias.remove(id),
    onSuccess: invalidate,
    onError: (e: any) => alert(e?.response?.data?.message?.toString() ?? td('actionError')),
  });

  return (
    <>
      {/* the windows stay outside the spaced column, so that they cover the whole screen */}
      <div className="space-y-4">
        <div className="flex justify-between items-center gap-3">
          <p className="text-sm text-gray-500">{t('dpiaDescription')}</p>
          {canWrite && (
            <Button onClick={() => open(() => setShowCreate(true))} className="gap-2" size="sm">
              <Plus className="w-4 h-4" /> {t('addDpia')}
            </Button>
          )}
        </div>

        {isLoading ? (
          <div className="text-center py-8 text-gray-400">{t('loading')}</div>
        ) : dpias.length === 0 ? (
          <div className="text-center py-12">
            <ClipboardList className="w-12 h-12 text-gray-200 mx-auto mb-3" />
            <p className="text-gray-500 font-medium">{t('noDpias')}</p>
            <p className="text-gray-400 text-sm mt-1">{t('noDpiasDesc')}</p>
          </div>
        ) : (
          <div className="bg-white rounded-xl border overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-gray-50 text-gray-600 text-xs uppercase tracking-wider">
                  {[t('colTitle'), t('colStatus'), td('colResidual'), t('colOutcome'), t('colOwner'), t('colDate')].map((h) => (
                    <th key={h} className="text-left px-4 py-3 font-medium">{h}</th>
                  ))}
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {dpias.map((d: any) => {
                  const level = residualLevel((d.risks ?? []) as Risk[]);
                  return (
                    <tr key={d.id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-medium text-gray-900">{d.title}</div>
                        <div className="text-xs text-gray-400 truncate max-w-xs">{d.description}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-xs px-2 py-1 rounded-full font-medium whitespace-nowrap ${DPIA_STATUS_STYLES[d.status]}`}>{t(`dpiaStatus.${d.status}`)}</span>
                      </td>
                      <td className="px-4 py-3">
                        {level
                          ? <span className={`text-xs px-2 py-1 rounded-full font-medium ${LEVEL_STYLES[level]}`}>{td(`level_${level}`)}</span>
                          : <span className="text-gray-400">—</span>}
                      </td>
                      <td className="px-4 py-3 text-gray-500">{d.outcome ? td(`outcome_${d.outcome}`) : '—'}</td>
                      <td className="px-4 py-3 text-gray-600">{d.owner ? `${d.owner.firstName} ${d.owner.lastName}` : '—'}</td>
                      <td className="px-4 py-3 text-gray-500">{new Date(d.createdAt).toLocaleDateString(locale)}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-right">
                        <button type="button" onClick={() => setAssessing(d.id)} aria-label={td('guided')} title={td('guided')}
                          className="p-1.5 hover:bg-gray-100 rounded text-gray-400 hover:text-blue-600"><ClipboardCheck className="w-4 h-4" /></button>
                        {canWrite && (
                          <>
                            <button type="button" onClick={() => open(() => setEditing(d))} aria-label={t('editDpia')} title={t('editDpia')}
                              className="p-1.5 hover:bg-gray-100 rounded text-gray-400 hover:text-gray-700"><Pencil className="w-4 h-4" /></button>
                            <button type="button" onClick={() => { if (confirm(t('deleteDpiaConfirm'))) removeMutation.mutate(d.id); }}
                              aria-label={td('delete')} title={td('delete')}
                              className="p-1.5 hover:bg-red-50 rounded text-gray-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showCreate && <DpiaModal error={error} onClose={() => setShowCreate(false)} onSave={(data) => createMutation.mutate(data)} />}
      {editing && <DpiaModal error={error} initial={editing} onClose={() => setEditing(null)} onSave={(data) => updateMutation.mutate({ id: editing.id, data })} />}
      {assessing && <DpiaAssessmentModal id={assessing} addon={features?.addon} onClose={() => setAssessing(null)} onChanged={invalidate} />}
    </>
  );
}
