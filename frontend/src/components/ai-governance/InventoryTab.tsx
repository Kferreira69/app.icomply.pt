'use client';

// Inventory of AI systems. Listing and registering are open to everyone; the rest is the AI Inventory add-on.
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { AlertTriangle, Bot, CheckCircle, FileSpreadsheet, FileText, Loader2, Plus } from 'lucide-react';
import { aiGovernanceApi } from '@/lib/api';
import { usePermissions } from '@/hooks/use-permissions';
import { cn } from '@/lib/utils';
import { InventoryDocument } from './InventoryDocument';
import { SystemModal } from './SystemModal';
import { LEVEL_STYLES, RISK_LEVELS, SYSTEM_STATUSES } from './inventory-shared';

const input = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white';
const label = 'block text-xs font-medium text-gray-600 mb-1';
const secondary = 'inline-flex items-center gap-1.5 border px-3 py-2 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50';
const EMPTY = {
  name: '', vendor: '', purpose: '', aiActRiskLevel: 'LIMITED', status: 'DEPLOYED', isThirdParty: false, humanOversight: true,
};

function Badge({ text, className }: { text: string; className: string }) {
  return <span className={cn('px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap', className)}>{text}</span>;
}

export function InventoryTab() {
  const t = useTranslations('aiInventory');
  const qc = useQueryClient();
  const canWrite = usePermissions().can('aiGovernance', 2);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [showDocument, setShowDocument] = useState(false);
  const [showRetired, setShowRetired] = useState(false);
  const [exporting, setExporting] = useState(false);

  const { data: systems = [], isLoading } = useQuery({
    queryKey: ['ai-systems'],
    queryFn: () => aiGovernanceApi.listSystems({ limit: 500 }).then((r) => r.data),
  });
  const { data: features } = useQuery({
    queryKey: ['ai-inventory-features'],
    queryFn: () => aiGovernanceApi.inventoryFeatures().then((r) => r.data as { addon: boolean }),
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['ai-systems'] });
    qc.invalidateQueries({ queryKey: ['ai-gov-dashboard'] });
    qc.invalidateQueries({ queryKey: ['ai-assessments'] });
  };
  const failed = (e: any) => setError(e?.response?.data?.message?.toString() ?? t('actionError'));

  const createMutation = useMutation({
    mutationFn: (d: typeof EMPTY) => aiGovernanceApi.createSystem(d),
    onSuccess: () => { refresh(); setShowForm(false); setForm(EMPTY); },
    onError: failed,
  });

  async function exportExcel() {
    setExporting(true);
    setError(null);
    try {
      const { data } = await aiGovernanceApi.exportSystems();
      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${new Date().toISOString().slice(0, 10).replace(/-/g, '')}_${t('fileName')}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch { setError(t('actionError')); } finally { setExporting(false); }
  }

  const retired = systems.filter((s: any) => s.retiredAt);
  const visible = showRetired ? systems : systems.filter((s: any) => !s.retiredAt);
  const text = (field: 'name' | 'vendor' | 'purpose', title: string, wide = false) => (
    <div className={wide ? 'sm:col-span-2' : ''}>
      <label className={label} htmlFor={`ai-new-${field}`}>{title}</label>
      <input id={`ai-new-${field}`} className={input} value={form[field]} onChange={(e) => setForm((p) => ({ ...p, [field]: e.target.value }))} />
    </div>
  );

  return (
    <>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-gray-900">{t('title')}</h3>
            <p className="text-sm text-gray-500">{t('subtitle')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {features?.addon && (
              <>
                <button type="button" onClick={exportExcel} disabled={exporting || !systems.length} className={secondary}>
                  <FileSpreadsheet className="w-4 h-4" /> {t('excel')}
                </button>
                <button type="button" onClick={() => setShowDocument(true)} disabled={!systems.length} className={secondary}>
                  <FileText className="w-4 h-4" /> {t('document')}
                </button>
              </>
            )}
            {canWrite && (
              <button type="button" onClick={() => { setError(null); setShowForm(true); }}
                className="inline-flex items-center gap-1.5 bg-blue-600 text-white px-3 py-2 rounded-lg text-sm font-medium hover:bg-blue-700">
                <Plus className="w-4 h-4" /> {t('add')}
              </button>
            )}
          </div>
        </div>

        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

        {showForm && (
          <form className="bg-blue-50 border border-blue-200 rounded-xl p-4 grid sm:grid-cols-2 gap-3"
            onSubmit={(e) => { e.preventDefault(); if (form.name.trim()) createMutation.mutate(form); }}>
            {text('name', `${t('name')} *`, true)}
            {text('vendor', t('vendor'))}
            {text('purpose', t('purpose'))}
            <div>
              <label className={label} htmlFor="ai-new-level">{t('level')}</label>
              <select id="ai-new-level" className={input} value={form.aiActRiskLevel} onChange={(e) => setForm((p) => ({ ...p, aiActRiskLevel: e.target.value }))}>
                {RISK_LEVELS.map((l) => <option key={l} value={l}>{t(`level_${l}`)}</option>)}
              </select>
            </div>
            <div>
              <label className={label} htmlFor="ai-new-status">{t('status')}</label>
              <select id="ai-new-status" className={input} value={form.status} onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}>
                {SYSTEM_STATUSES.map((s) => <option key={s} value={s}>{t(`status_${s}`)}</option>)}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
              <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                <input type="checkbox" checked={form.isThirdParty} onChange={(e) => setForm((p) => ({ ...p, isThirdParty: e.target.checked }))} />
                {t('thirdParty')}
              </label>
              <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                <input type="checkbox" checked={form.humanOversight} onChange={(e) => setForm((p) => ({ ...p, humanOversight: e.target.checked }))} />
                {t('oversight')}
              </label>
            </div>
            <div className="sm:col-span-2 flex gap-2 justify-end">
              <button type="button" onClick={() => setShowForm(false)} className="px-3 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">{t('cancel')}</button>
              <button type="submit" disabled={createMutation.isPending || !form.name.trim()}
                className="px-4 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 disabled:opacity-50">{t('save')}</button>
            </div>
          </form>
        )}

        {retired.length > 0 && (
          <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer w-fit">
            <input type="checkbox" checked={showRetired} onChange={(e) => setShowRetired(e.target.checked)} />
            {t('showRetired', { count: retired.length })}
          </label>
        )}

        {isLoading ? <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin" /></div> : (
          <div className="grid grid-cols-1 gap-4">
            {visible.map((sys: any) => (
              <div key={sys.id} className={cn('bg-white rounded-xl border border-gray-100 shadow-sm p-4', sys.retiredAt && 'opacity-70')}>
                <div className="flex flex-wrap items-start gap-4">
                  <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-purple-600 rounded-xl flex items-center justify-center flex-shrink-0">
                    <Bot className="w-5 h-5 text-white" />
                  </div>
                  <div className="flex-1 min-w-[12rem]">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold text-gray-900 break-words">{sys.name}</p>
                      <Badge text={t(`level_${sys.aiActRiskLevel}`)} className={LEVEL_STYLES[sys.aiActRiskLevel]} />
                      {sys.isThirdParty && <Badge text={t('thirdPartyShort')} className="bg-gray-100 text-gray-500" />}
                      {sys.retiredAt && <Badge text={t('retired')} className="bg-gray-200 text-gray-700" />}
                    </div>
                    <p className="text-xs text-gray-500 mt-0.5 break-words">{[sys.vendor, sys.purpose].filter(Boolean).join(' · ')}</p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-xs text-gray-400">
                      <span>{t('risksCount', { count: sys._count?.risks ?? 0 })}</span>
                      <span>{t('assessmentsCount', { count: sys._count?.impactAssessments ?? 0 })}</span>
                      {sys.humanOversight
                        ? <span className="text-green-600 flex items-center gap-1"><CheckCircle className="w-3 h-3" /> {t('withOversight')}</span>
                        : <span className="text-orange-600 flex items-center gap-1"><AlertTriangle className="w-3 h-3" /> {t('withoutOversight')}</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge text={t(`status_${sys.status}`)} className="bg-gray-100 text-gray-600" />
                    <button type="button" onClick={() => setOpenId(sys.id)} aria-label={t('openSystem', { name: sys.name })} className={secondary}>{t('open')}</button>
                  </div>
                </div>
              </div>
            ))}
            {!visible.length && (
              <div className="text-center py-12 text-gray-400 bg-white rounded-xl border border-gray-100">
                <Bot className="w-10 h-10 mx-auto mb-3" />
                <p className="text-sm">{t('empty')}</p>
                <p className="text-xs mt-1">{t('emptyHint')}</p>
              </div>
            )}
          </div>
        )}
      </div>

      {openId && <SystemModal id={openId} addon={features?.addon} canEdit={canWrite} onClose={() => setOpenId(null)} onChanged={refresh} />}
      {showDocument && <InventoryDocument systems={systems} onClose={() => setShowDocument(false)} />}
    </>
  );
}
