'use client';

import { useLocale, useTranslations } from 'next-intl';
import { intlLocale } from '@/i18n/format';
import { useState, useEffect } from 'react';
import { ScrollText, Plus, Search, AlertTriangle, Clock, CheckCircle2, X } from 'lucide-react';
import { unifiedControlsApi } from '@/lib/api';
import { showError } from '@/components/ui/toaster';
import { usePermissions } from '@/hooks/use-permissions';

// One entry per status the API accepts (OBLIGATION_STATUSES).
const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  ACTIVE:         { label: 'status.ACTIVE',         color: 'bg-green-50 text-green-700 border-green-200' },
  PENDING:        { label: 'status.PENDING',        color: 'bg-yellow-50 text-yellow-700 border-yellow-200' },
  MONITORING:     { label: 'status.MONITORING',     color: 'bg-cyan-50 text-cyan-700 border-cyan-200' },
  IN_PROGRESS:    { label: 'status.IN_PROGRESS',    color: 'bg-blue-50 text-blue-700 border-blue-200' },
  COMPLIANT:      { label: 'status.COMPLIANT',      color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  NON_COMPLIANT:  { label: 'status.NON_COMPLIANT',  color: 'bg-orange-50 text-orange-700 border-orange-200' },
  NOT_APPLICABLE: { label: 'status.NOT_APPLICABLE',          color: 'bg-gray-100 text-gray-700 border-gray-300' },
  EXPIRED:        { label: 'status.EXPIRED',        color: 'bg-red-50 text-red-700 border-red-200' },
  ARCHIVED:       { label: 'status.ARCHIVED',       color: 'bg-gray-50 text-gray-500 border-gray-200' },
};

const IMPACT_COLOR: Record<string, string> = {
  CRITICAL: 'text-red-600',
  HIGH:     'text-orange-600',
  MEDIUM:   'text-yellow-700',
  LOW:      'text-blue-600',
};

// The values of the GovernanceDomain enum in the API.
const DOMAINS: Record<string, string> = {
  SECURITY: 'domain.SECURITY', PRIVACY: 'domain.PRIVACY', AI_GOVERNANCE: 'domain.AI_GOVERNANCE', ETHICS_SPEAKUP: 'domain.ETHICS_SPEAKUP',
  WORKFORCE: 'domain.WORKFORCE', THIRD_PARTY: 'domain.THIRD_PARTY', AUDIT_ASSURANCE: 'domain.AUDIT_ASSURANCE',
  REGULATORY_CHANGE: 'domain.REGULATORY_CHANGE', AML_FINANCIAL: 'domain.AML_FINANCIAL', ESG: 'domain.ESG', DATA_RECORDS: 'domain.DATA_RECORDS',
  RESILIENCE: 'domain.RESILIENCE', QUALITY: 'domain.QUALITY', CORPORATE: 'domain.CORPORATE',
};

// ── CreateModal ───────────────────────────────────────────────

function CreateObligationModal({
  onClose,
  onCreate,
}: {
  onClose: () => void;
  onCreate: (data: any) => Promise<void>;
}) {
  const t = useTranslations('governanceHub');
  const tCommon = useTranslations('common');
  const [form, setForm] = useState({
    title: '',
    description: '',
    domain: 'SECURITY',
    regulation: '',
    obligationCode: '',
    jurisdiction: 'EU',
    effectiveDate: '',
    priority: 'MEDIUM',
    status: 'PENDING',
  });
  const [saving, setSaving] = useState(false);

  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try { await onCreate(form); onClose(); } catch (err) { showError(err); } finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-white border border-gray-200 rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-bold text-gray-900">{t('newObligation')}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">{t('titleRequired')}</label>
            <input required value={form.title} onChange={e => set('title', e.target.value)}
              className="w-full px-3 py-2 bg-white border border-gray-300 text-gray-900 rounded-xl text-sm focus:outline-none focus:border-blue-500" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">{t('regulationRequired')}</label>
              <input required value={form.regulation} onChange={e => set('regulation', e.target.value)}
                placeholder={t('regulationPlaceholder')}
                className="w-full px-3 py-2 bg-white border border-gray-300 text-gray-900 rounded-xl text-sm focus:outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">{t('clause')}</label>
              <input value={form.obligationCode} onChange={e => set('obligationCode', e.target.value)}
                placeholder={t('clausePlaceholder')}
                className="w-full px-3 py-2 bg-white border border-gray-300 text-gray-900 rounded-xl text-sm focus:outline-none focus:border-blue-500" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">{t('domainRequired')}</label>
            <select value={form.domain} onChange={e => set('domain', e.target.value)}
              className="w-full px-3 py-2 bg-white border border-gray-300 text-gray-700 rounded-xl text-sm focus:outline-none">
              {Object.entries(DOMAINS).map(([k, v]) => (
                <option key={k} value={k}>{t(v)}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">{t('jurisdiction')}</label>
              <select value={form.jurisdiction} onChange={e => set('jurisdiction', e.target.value)}
                className="w-full px-3 py-2 bg-white border border-gray-300 text-gray-700 rounded-xl text-sm focus:outline-none">
                {['EU', 'PT', 'ES', 'DE', 'FR', 'UK', 'GLOBAL'].map(j => (
                  <option key={j} value={j}>{j}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">{t('impactLevel')}</label>
              <select value={form.priority} onChange={e => set('priority', e.target.value)}
                className="w-full px-3 py-2 bg-white border border-gray-300 text-gray-700 rounded-xl text-sm focus:outline-none">
                {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map(l => (
                  <option key={l} value={l}>{t(`level.${l}`)}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">{t('effectiveDate')}</label>
            <input type="date" value={form.effectiveDate} onChange={e => set('effectiveDate', e.target.value)}
              className="w-full px-3 py-2 bg-white border border-gray-300 text-gray-900 rounded-xl text-sm focus:outline-none focus:border-blue-500" />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">{tCommon('description')}</label>
            <textarea value={form.description} onChange={e => set('description', e.target.value)}
              rows={3}
              className="w-full px-3 py-2 bg-white border border-gray-300 text-gray-900 rounded-xl text-sm focus:outline-none focus:border-blue-500 resize-none" />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose}
              className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900 transition-colors">{tCommon('cancel')}</button>
            <button type="submit" disabled={saving}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-sm font-medium rounded-xl transition-colors disabled:opacity-50">
              {saving ? t('creating') : t('createObligation')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────

export default function ObligationsPage() {
  const locale = useLocale();
  const t = useTranslations('governanceHub');
  const tCommon = useTranslations('common');
  const [obligations, setObligations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const canWrite = usePermissions().can('soa', 2);

  const load = async () => {
    try {
      setLoading(true);
      setFailed(false);
      setObligations(await unifiedControlsApi.listAllObligations());
    } catch {
      setObligations([]);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleCreate = async (data: any) => {
    await unifiedControlsApi.createObligation(data);
    await load();
  };

  const handleStatusChange = async (id: string, status: string) => {
    try {
      await unifiedControlsApi.updateObligation(id, { status });
      setObligations(prev => prev.map(o => o.id === id ? { ...o, status } : o));
    } catch (err) {
      showError(err);
    }
  };

  const filtered = obligations.filter(o =>
    !search ||
    o.title?.toLowerCase().includes(search.toLowerCase()) ||
    o.regulation?.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="p-6 space-y-6">
      {showCreate && (
        <CreateObligationModal onClose={() => setShowCreate(false)} onCreate={handleCreate} />
      )}

      {/* Header */}
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-2">
          <ScrollText className="w-6 h-6 text-rose-600" />
          <div>
            <h1 className="text-2xl font-bold text-gray-900">{t('horizonTitle')}</h1>
            <p className="text-gray-500 text-sm">{t('horizonSubtitle')}</p>
          </div>
        </div>
        {canWrite && (
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-2 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-sm font-medium transition-colors"
          >
            <Plus className="w-4 h-4" />
            {t('addObligation')}
          </button>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: tCommon('total'),   value: obligations.length,                                          color: 'text-gray-900' },
          { label: t('statActive'),  value: obligations.filter(o => o.status === 'ACTIVE').length,        color: 'text-green-600' },
          { label: t('statPending'), value: obligations.filter(o => o.status === 'PENDING').length,       color: 'text-yellow-700' },
          { label: t('statExpired'), value: obligations.filter(o => o.status === 'EXPIRED').length,       color: 'text-red-600' },
        ].map(({ label, value, color }) => (
          <div key={label} className="bg-white border border-gray-200 rounded-xl p-4">
            <p className="text-xs text-gray-500 mb-1">{label}</p>
            <p className={`text-2xl font-bold ${color}`}>{failed ? '—' : value}</p>
          </div>
        ))}
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
        <input
          type="text"
          placeholder={t('searchObligations')}
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="w-full pl-9 pr-3 py-2 bg-white border border-gray-300 text-gray-900 rounded-xl text-sm focus:outline-none focus:border-rose-500"
        />
      </div>

      {/* List */}
      {loading ? (
        <div className="flex items-center justify-center h-48 text-gray-500">{t('loading')}</div>
      ) : failed ? (
        <div className="flex flex-col items-center justify-center h-64 text-center">
          <AlertTriangle className="w-12 h-12 text-red-500 mb-4" />
          <p className="text-red-700 font-medium">{t('loadFailed')}</p>
          <button onClick={load} className="mt-3 px-4 py-2 bg-white hover:bg-gray-50 border border-gray-300 text-gray-700 text-sm rounded-xl transition-colors">
            {t('tryAgain')}
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-64 text-center">
          <ScrollText className="w-12 h-12 text-gray-300 mb-4" />
          <p className="text-gray-600">
            {obligations.length === 0 ? t('noObligations') : tCommon('noResults')}
          </p>
          {obligations.length === 0 && canWrite && (
            <button
              onClick={() => setShowCreate(true)}
              className="mt-3 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-sm rounded-xl transition-colors"
            >
              {t('addFirstObligation')}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(obl => {
            const statusCfg = STATUS_CONFIG[obl.status] || STATUS_CONFIG.PENDING;
            const impactColor = IMPACT_COLOR[obl.priority] || 'text-gray-500';
            return (
              <div key={obl.id} className="bg-white border border-gray-200 rounded-xl p-4 hover:bg-gray-50 transition-colors">
                <div className="flex items-start gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <p className="text-sm font-medium text-gray-900">{obl.title}</p>
                      <span className={`text-xs border px-2 py-0.5 rounded-full flex-shrink-0 ${statusCfg.color}`}>
                        {t(statusCfg.label)}
                      </span>
                      {obl.priority && (
                        <span className={`text-xs font-bold flex-shrink-0 ${impactColor}`}>
                          {IMPACT_COLOR[obl.priority] ? t(`level.${obl.priority}`) : obl.priority}
                        </span>
                      )}
                    </div>
                    {obl.description && (
                      <p className="text-xs text-gray-500 mb-2">{obl.description}</p>
                    )}
                    <div className="flex flex-wrap gap-3 text-xs text-gray-500">
                      {obl.regulation && <span className="font-mono bg-gray-100 text-gray-700 px-2 py-0.5 rounded">{obl.regulation}</span>}
                      {obl.obligationCode && <span>{obl.obligationCode}</span>}
                      {obl.jurisdiction && <span>🌍 {obl.jurisdiction}</span>}
                      {obl.effectiveDate && (
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {new Date(obl.effectiveDate).toLocaleDateString(intlLocale(locale))}
                        </span>
                      )}
                    </div>
                  </div>
                  <select
                    value={obl.status}
                    onChange={e => handleStatusChange(obl.id, e.target.value)}
                    disabled={!canWrite}
                    className={`text-xs border rounded-lg px-2 py-1 bg-transparent cursor-pointer flex-shrink-0 ${statusCfg.color}`}
                  >
                    {Object.entries(STATUS_CONFIG).map(([val, cfg]) => (
                      <option key={val} value={val}>{t(cfg.label)}</option>
                    ))}
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
