'use client';

import { useLocale, useTranslations } from 'next-intl';
import { intlLocale } from '@/i18n/format';
import { useState, useEffect } from 'react';
import { ScrollText, Plus, Search, AlertTriangle, Clock, CheckCircle2, X } from 'lucide-react';
import { unifiedControlsApi } from '@/lib/api';
import { showError } from '@/components/ui/toaster';

// One entry per status the API accepts (OBLIGATION_STATUSES).
const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  ACTIVE:         { label: 'status.ACTIVE',         color: 'bg-green-900/30 text-green-400 border-green-700/30' },
  PENDING:        { label: 'status.PENDING',        color: 'bg-yellow-900/30 text-yellow-400 border-yellow-700/30' },
  MONITORING:     { label: 'status.MONITORING',     color: 'bg-cyan-900/30 text-cyan-400 border-cyan-700/30' },
  IN_PROGRESS:    { label: 'status.IN_PROGRESS',    color: 'bg-blue-900/30 text-blue-400 border-blue-700/30' },
  COMPLIANT:      { label: 'status.COMPLIANT',      color: 'bg-emerald-900/30 text-emerald-400 border-emerald-700/30' },
  NON_COMPLIANT:  { label: 'status.NON_COMPLIANT',  color: 'bg-orange-900/30 text-orange-400 border-orange-700/30' },
  NOT_APPLICABLE: { label: 'status.NOT_APPLICABLE',          color: 'bg-gray-800 text-gray-400 border-gray-700/30' },
  EXPIRED:        { label: 'status.EXPIRED',        color: 'bg-red-900/30 text-red-400 border-red-700/30' },
  ARCHIVED:       { label: 'status.ARCHIVED',       color: 'bg-gray-800 text-gray-500 border-gray-700/30' },
};

const IMPACT_COLOR: Record<string, string> = {
  CRITICAL: 'text-red-400',
  HIGH:     'text-orange-400',
  MEDIUM:   'text-yellow-400',
  LOW:      'text-blue-400',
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
      <div className="bg-gray-900 border border-gray-700 rounded-2xl w-full max-w-lg p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-bold text-white">{t('newObligation')}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-gray-400 mb-1">{t('titleRequired')}</label>
            <input required value={form.title} onChange={e => set('title', e.target.value)}
              className="w-full px-3 py-2 bg-gray-800 border border-gray-700 text-gray-100 rounded-xl text-sm focus:outline-none focus:border-blue-500" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-400 mb-1">{t('regulationRequired')}</label>
              <input required value={form.regulation} onChange={e => set('regulation', e.target.value)}
                placeholder={t('regulationPlaceholder')}
                className="w-full px-3 py-2 bg-gray-800 border border-gray-700 text-gray-100 rounded-xl text-sm focus:outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-400 mb-1">{t('clause')}</label>
              <input value={form.obligationCode} onChange={e => set('obligationCode', e.target.value)}
                placeholder={t('clausePlaceholder')}
                className="w-full px-3 py-2 bg-gray-800 border border-gray-700 text-gray-100 rounded-xl text-sm focus:outline-none focus:border-blue-500" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-400 mb-1">{t('domainRequired')}</label>
            <select value={form.domain} onChange={e => set('domain', e.target.value)}
              className="w-full px-3 py-2 bg-gray-800 border border-gray-700 text-gray-300 rounded-xl text-sm focus:outline-none">
              {Object.entries(DOMAINS).map(([k, v]) => (
                <option key={k} value={k}>{t(v)}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-400 mb-1">{t('jurisdiction')}</label>
              <select value={form.jurisdiction} onChange={e => set('jurisdiction', e.target.value)}
                className="w-full px-3 py-2 bg-gray-800 border border-gray-700 text-gray-300 rounded-xl text-sm focus:outline-none">
                {['EU', 'PT', 'ES', 'DE', 'FR', 'UK', 'GLOBAL'].map(j => (
                  <option key={j} value={j}>{j}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-400 mb-1">{t('impactLevel')}</label>
              <select value={form.priority} onChange={e => set('priority', e.target.value)}
                className="w-full px-3 py-2 bg-gray-800 border border-gray-700 text-gray-300 rounded-xl text-sm focus:outline-none">
                {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map(l => (
                  <option key={l} value={l}>{t(`level.${l}`)}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-400 mb-1">{t('effectiveDate')}</label>
            <input type="date" value={form.effectiveDate} onChange={e => set('effectiveDate', e.target.value)}
              className="w-full px-3 py-2 bg-gray-800 border border-gray-700 text-gray-100 rounded-xl text-sm focus:outline-none focus:border-blue-500" />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-400 mb-1">{tCommon('description')}</label>
            <textarea value={form.description} onChange={e => set('description', e.target.value)}
              rows={3}
              className="w-full px-3 py-2 bg-gray-800 border border-gray-700 text-gray-100 rounded-xl text-sm focus:outline-none focus:border-blue-500 resize-none" />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose}
              className="px-4 py-2 text-sm text-gray-400 hover:text-white transition-colors">{tCommon('cancel')}</button>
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
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  const load = async () => {
    try {
      setLoading(true);
      const res = await unifiedControlsApi.listObligations();
      setObligations(res.data);
    } catch {
      setObligations([]);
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
    await unifiedControlsApi.updateObligation(id, { status });
    setObligations(prev => prev.map(o => o.id === id ? { ...o, status } : o));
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
          <ScrollText className="w-6 h-6 text-rose-400" />
          <div>
            <h1 className="text-2xl font-bold text-white">{t('horizonTitle')}</h1>
            <p className="text-gray-400 text-sm">{t('horizonSubtitle')}</p>
          </div>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="flex items-center gap-2 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-sm font-medium transition-colors"
        >
          <Plus className="w-4 h-4" />
          {t('addObligation')}
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: tCommon('total'),   value: obligations.length,                                          color: 'text-white' },
          { label: t('statActive'),  value: obligations.filter(o => o.status === 'ACTIVE').length,        color: 'text-green-400' },
          { label: t('statPending'), value: obligations.filter(o => o.status === 'PENDING').length,       color: 'text-yellow-400' },
          { label: t('statExpired'), value: obligations.filter(o => o.status === 'EXPIRED').length,       color: 'text-red-400' },
        ].map(({ label, value, color }) => (
          <div key={label} className="bg-gray-800/50 border border-gray-700/50 rounded-xl p-4">
            <p className="text-xs text-gray-400 mb-1">{label}</p>
            <p className={`text-2xl font-bold ${color}`}>{value}</p>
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
          className="w-full pl-9 pr-3 py-2 bg-gray-800 border border-gray-700 text-gray-100 rounded-xl text-sm focus:outline-none focus:border-rose-500"
        />
      </div>

      {/* List */}
      {loading ? (
        <div className="flex items-center justify-center h-48 text-gray-500">{t('loading')}</div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-64 text-center">
          <ScrollText className="w-12 h-12 text-gray-700 mb-4" />
          <p className="text-gray-400">
            {obligations.length === 0 ? t('noObligations') : tCommon('noResults')}
          </p>
          {obligations.length === 0 && (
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
            const impactColor = IMPACT_COLOR[obl.priority] || 'text-gray-400';
            return (
              <div key={obl.id} className="bg-gray-900/50 border border-gray-700/50 rounded-xl p-4 hover:bg-gray-900/70 transition-colors">
                <div className="flex items-start gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <p className="text-sm font-medium text-gray-100">{obl.title}</p>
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
                      {obl.regulation && <span className="font-mono bg-gray-800 px-2 py-0.5 rounded">{obl.regulation}</span>}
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
                    className={`text-xs border rounded-lg px-2 py-1 bg-transparent cursor-pointer flex-shrink-0 ${statusCfg.color}`}
                  >
                    {Object.entries(STATUS_CONFIG).map(([val, cfg]) => (
                      <option key={val} value={val} className="bg-gray-900 text-gray-100">{t(cfg.label)}</option>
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
