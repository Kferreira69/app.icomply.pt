'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { auditTemplatesApi } from '@/lib/api';
import { ClipboardList, Plus, Trash2, Edit2, CheckCircle, Loader2, X, ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '@/lib/utils';

const FRAMEWORKS = ['ISO 27001','NIS2','DORA','GDPR','SOC 2','CIS v8','ISO 27701','ISO 9001','EU AI Act','ISO 45001'];
const AUDIT_TYPES = ['INTERNAL','EXTERNAL','CERTIFICATION','SURVEILLANCE'];
// Suggested items by message key: the form is filled in the user's language and saves what the user sees.
const DEFAULT_CHECKLIST_ITEMS: Record<string, Array<{ section: string; question: string }>> = {
  'ISO 27001': [
    { section: 'context', question: 'isoContext' },
    { section: 'leadership', question: 'isoLeadership' },
    { section: 'riskManagement', question: 'isoRisk' },
    { section: 'controls', question: 'isoSoa' },
    { section: 'evidence', question: 'isoRecords' },
    { section: 'audits', question: 'isoAudits' },
    { section: 'managementReview', question: 'isoReview' },
  ],
  'NIS2': [
    { section: 'riskManagement', question: 'nisPolicy' },
    { section: 'incidents', question: 'nisIncidents' },
    { section: 'continuity', question: 'nisContinuity' },
    { section: 'supplyChain', question: 'nisSuppliers' },
    { section: 'hygiene', question: 'nisHygiene' },
    { section: 'topManagement', question: 'nisGovernance' },
  ],
  'GDPR': [
    { section: 'ropa', question: 'gdprRopa' },
    { section: 'dpo', question: 'gdprDpo' },
    { section: 'dpia', question: 'gdprDpia' },
    { section: 'breaches', question: 'gdprBreaches' },
    { section: 'contracts', question: 'gdprContracts' },
    { section: 'rights', question: 'gdprRights' },
  ],
};

const inp = 'w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:ring-2 focus:ring-green-500/20 focus:border-green-500 outline-none';

export default function AuditTemplatesPage() {
  const t = useTranslations('auditTemplates');
  const tCommon = useTranslations('common');
  const typeLabel = (v: string) => (t.has(`type.${v}`) ? t(`type.${v}`) : v);
  // Framework names are codes, except GDPR, which is RGPD outside English.
  const frameworkLabel = (fw: string) => (fw === 'GDPR' ? t('gdpr') : fw);
  const defaultItems = (fw: string) => DEFAULT_CHECKLIST_ITEMS[fw]?.map(i => ({
    section: t(`sections.${i.section}`), question: t(`questions.${i.question}`), required: true,
  }));
  const qc = useQueryClient();
  const [showNew, setShowNew] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', type: 'INTERNAL', framework: 'ISO 27001', description: '' });
  const [checklistItems, setChecklistItems] = useState<Array<{ section: string; question: string; required: boolean }>>(
    () => defaultItems('ISO 27001')!
  );

  const { data: templates = [], isLoading } = useQuery({
    queryKey: ['audit-templates'],
    queryFn: () => auditTemplatesApi.list().then(r => r.data),
  });

  const createMutation = useMutation({
    mutationFn: (d: any) => auditTemplatesApi.create(d),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['audit-templates'] }); setShowNew(false); },
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => auditTemplatesApi.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['audit-templates'] }),
  });

  const handleFrameworkChange = (fw: string) => {
    setForm(p => ({ ...p, framework: fw }));
    const defaults = defaultItems(fw);
    if (defaults) setChecklistItems(defaults);
    else setChecklistItems([{ section: t('sections.general'), question: '', required: true }]);
  };

  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-br from-green-600 to-teal-700 rounded-2xl p-6 text-white">
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2 mb-1"><ClipboardList className="w-5 h-5 text-green-300" /><span className="text-green-200 text-xs font-medium uppercase tracking-widest">{t('kicker')}</span></div>
            <h1 className="text-2xl font-bold">{t('title')}</h1>
            <p className="text-green-200 text-sm mt-1">{t('subtitle')}</p>
          </div>
          <button onClick={() => setShowNew(true)} className="flex items-center gap-2 bg-white text-green-700 px-4 py-2 rounded-xl text-sm font-bold hover:bg-green-50">
            <Plus className="w-4 h-4" /> {t('newTemplate')}
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 animate-spin text-green-600" /></div>
      ) : (templates as any[]).length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm flex flex-col items-center justify-center py-16">
          <ClipboardList className="w-12 h-12 text-gray-200 mb-4" />
          <p className="text-gray-400 font-medium">{t('empty')}</p>
          <button onClick={() => setShowNew(true)} className="mt-4 flex items-center gap-2 bg-green-600 text-white px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-green-700">
            <Plus className="w-4 h-4" /> {t('createFirst')}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {(templates as any[]).map((tpl: any) => (
            <div key={tpl.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="flex items-center gap-4 p-5 cursor-pointer" onClick={() => setExpanded(expanded === tpl.id ? null : tpl.id)}>
                <div className="w-10 h-10 rounded-xl bg-green-100 flex items-center justify-center flex-shrink-0">
                  <ClipboardList className="w-5 h-5 text-green-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900">{tpl.name}</p>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-medium">{frameworkLabel(tpl.framework)}</span>
                    <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">{typeLabel(tpl.type)}</span>
                    {tpl.checklistItems && <span className="text-xs text-gray-400">{t('itemCount', { count: JSON.parse(JSON.stringify(tpl.checklistItems || [])).length })}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={e => { e.stopPropagation(); removeMutation.mutate(tpl.id); }} className="p-1.5 hover:bg-red-50 rounded-lg text-gray-400 hover:text-red-500">
                    <Trash2 className="w-4 h-4" />
                  </button>
                  {expanded === tpl.id ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
                </div>
              </div>
              {expanded === tpl.id && tpl.checklistItems && (
                <div className="border-t border-gray-100 p-5">
                  <div className="space-y-2">
                    {(Array.isArray(tpl.checklistItems) ? tpl.checklistItems : []).map((item: any, i: number) => (
                      <div key={i} className="flex items-start gap-3 p-3 bg-gray-50 rounded-xl">
                        <CheckCircle className="w-4 h-4 text-green-500 flex-shrink-0 mt-0.5" />
                        <div>
                          <p className="text-xs font-semibold text-gray-500">{item.section}</p>
                          <p className="text-sm text-gray-700">{item.question}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {showNew && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b px-6 py-4 flex items-center justify-between">
              <h2 className="text-lg font-bold">{t('modalTitle')}</h2>
              <button onClick={() => setShowNew(false)} className="p-2 hover:bg-gray-100 rounded-xl"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2"><label className="block text-xs font-semibold text-gray-600 mb-1.5">{t('name')}</label><input className={inp} value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder={t('namePlaceholder')} /></div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">{t('typeLabel')}</label>
                  <select className={inp} value={form.type} onChange={e => setForm(p => ({ ...p, type: e.target.value }))}>
                    {AUDIT_TYPES.map(v => <option key={v} value={v}>{typeLabel(v)}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">{t('frameworkLabel')}</label>
                  <select className={inp} value={form.framework} onChange={e => handleFrameworkChange(e.target.value)}>
                    {FRAMEWORKS.map(f => <option key={f} value={f}>{frameworkLabel(f)}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-semibold text-gray-600">{t('checklistItems')}</label>
                  <button onClick={() => setChecklistItems(p => [...p, { section: '', question: '', required: true }])} className="text-xs text-green-600 hover:underline flex items-center gap-1"><Plus className="w-3 h-3" /> {t('addItem')}</button>
                </div>
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {checklistItems.map((item, i) => (
                    <div key={i} className="grid grid-cols-3 gap-2 p-2 bg-gray-50 rounded-xl">
                      <input className={inp + ' col-span-1'} value={item.section} onChange={e => setChecklistItems(p => p.map((x, j) => j === i ? { ...x, section: e.target.value } : x))} placeholder={t('sectionPlaceholder')} />
                      <input className={inp + ' col-span-2'} value={item.question} onChange={e => setChecklistItems(p => p.map((x, j) => j === i ? { ...x, question: e.target.value } : x))} placeholder={t('questionPlaceholder')} />
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex gap-3">
                <button onClick={() => setShowNew(false)} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm text-gray-600">{tCommon('cancel')}</button>
                <button onClick={() => createMutation.mutate({ ...form, checklistItems: checklistItems.filter(i => i.question) })} disabled={!form.name || createMutation.isPending}
                  className="flex-1 flex items-center justify-center gap-2 bg-green-600 text-white py-2.5 rounded-xl text-sm font-semibold disabled:opacity-50 hover:bg-green-700">
                  {createMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                  {t('create')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
