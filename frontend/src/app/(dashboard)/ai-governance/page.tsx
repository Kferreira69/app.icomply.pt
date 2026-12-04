'use client';
import { DocumentsShortcut } from '@/components/documents/documents-shortcut';
import { InventoryTab } from '@/components/ai-governance/InventoryTab';
import { HelpButton } from '@/components/help/HelpButton';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { aiGovernanceApi } from '@/lib/api';
import { signaturesApi } from '@/lib/signatures-api';
import Link from 'next/link';
import {
  Brain, Shield, AlertTriangle, XCircle, Clock,
  Plus, Loader2, BarChart2, FileSearch, Bot, Users,
  List, ChevronRight, Edit, Zap,
} from 'lucide-react';
import { cn } from '@/lib/utils';

// ── Tabs ──────────────────────────────────────────────────────────────────────

const TABS = [
  { key: 'dashboard',    label: 'Dashboard',         icon: BarChart2 },
  { key: 'inventory',   label: 'Inventário IA',      icon: Bot },
  { key: 'risks',       label: 'Riscos IA',          icon: AlertTriangle },
  { key: 'assessments', label: 'Impact Assessment',  icon: FileSearch },
  { key: 'iso42001',    label: 'ISO 42001',          icon: Shield },
];

// ── Risk level badge ──────────────────────────────────────────────────────────

const RISK_COLORS: Record<string, string> = {
  MINIMAL:       'bg-green-100 text-green-700',
  LIMITED:       'bg-yellow-100 text-yellow-700',
  HIGH:          'bg-orange-100 text-orange-700',
  UNACCEPTABLE:  'bg-red-100 text-red-700',
};

const STATUS_COLORS: Record<string, string> = {
  NOT_STARTED: 'bg-gray-100 text-gray-500',
  PLANNED:     'bg-blue-100 text-blue-600',
  IN_PROGRESS: 'bg-yellow-100 text-yellow-700',
  IMPLEMENTED: 'bg-green-100 text-green-700',
  NOT_APPLICABLE: 'bg-gray-50 text-gray-400',
};

function Badge({ label, colorClass }: { label: string; colorClass: string }) {
  return <span className={cn('px-2 py-0.5 rounded-full text-xs font-medium', colorClass)}>{label}</span>;
}

// ── Dashboard ─────────────────────────────────────────────────────────────────

function DashboardTab() {
  const { data, isLoading } = useQuery({
    queryKey: ['ai-gov-dashboard'],
    queryFn: () => aiGovernanceApi.dashboard().then(r => r.data),
  });

  if (isLoading) return <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>;

  const complianceColor = (data?.compliance ?? 0) >= 70 ? 'text-green-600' : (data?.compliance ?? 0) >= 40 ? 'text-yellow-600' : 'text-red-600';

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Sistemas IA inventariados', value: data?.totalSystems ?? 0, icon: Bot,           color: 'bg-blue-50 text-blue-600' },
          { label: 'Sistemas de alto risco (AI Act)', value: data?.highRiskSystems ?? 0, icon: AlertTriangle, color: 'bg-orange-50 text-orange-600' },
          { label: 'Riscos IA abertos',          value: data?.openRisks ?? 0, icon: Shield,        color: 'bg-red-50 text-red-600' },
          { label: 'Impact Assessments',          value: data?.assessments ?? 0, icon: FileSearch,  color: 'bg-purple-50 text-purple-600' },
        ].map(s => (
          <div key={s.label} className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
            <div className="flex items-start gap-3">
              <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center', s.color)}>
                <s.icon className="w-5 h-5" />
              </div>
              <div>
                <p className="text-2xl font-bold text-gray-900">{s.value}</p>
                <p className="text-xs text-gray-500">{s.label}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* ISO 42001 compliance score */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-gray-700">Conformidade ISO 42001</h3>
          <span className={cn('text-2xl font-bold', complianceColor)}>{data?.compliance ?? 0}%</span>
        </div>
        <div className="w-full bg-gray-100 rounded-full h-3">
          <div
            className={cn('h-3 rounded-full transition-all', (data?.compliance ?? 0) >= 70 ? 'bg-green-500' : (data?.compliance ?? 0) >= 40 ? 'bg-yellow-500' : 'bg-red-500')}
            style={{ width: `${data?.compliance ?? 0}%` }}
          />
        </div>
        <div className="flex justify-between text-xs text-gray-400 mt-1">
          <span>{data?.doneControls ?? 0} controlos implementados</span>
          <span>{data?.totalControls ?? 0} total</span>
        </div>
      </div>

      {/* Sub-modules overview */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
        <h3 className="text-sm font-semibold text-gray-700 mb-4">AI Governance Suite — Sub-módulos</h3>
        <div className="grid grid-cols-2 gap-3">
          {[
            { label: 'ISO 42001 — AI Management System',     status: 'active' },
            { label: 'EU AI Act Compliance & Classification', status: 'active' },
            { label: 'AI Risk Register',                      status: 'active' },
            { label: 'AI System Inventory',                   status: 'active' },
            { label: 'AI Vendor Governance',                  status: 'vendors' },
            { label: 'Human Oversight Framework',             status: 'active' },
            { label: 'AI Impact Assessment (AIIA)',           status: 'active' },
            { label: 'Evidence & Documentation AI',           status: 'evidence' },
          ].map(m => (
            <div key={m.label} className="flex items-center gap-3 p-3 rounded-lg bg-gray-50">
              <div className={cn('w-2 h-2 rounded-full flex-shrink-0', {
                'bg-green-500': m.status === 'active',
                'bg-blue-400': ['vendors', 'evidence'].includes(m.status),
              })} />
              <span className="text-sm text-gray-700">{m.label}</span>
              {['vendors', 'evidence'].includes(m.status) && (
                <span className="ml-auto text-xs text-blue-500">→ módulo separado</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Quick create (risks and impact assessments) ───────────────

const FIELD = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white';
const FIELD_LABEL = 'block text-xs font-medium text-gray-600 mb-1';

/** Options for the "which system" choice: the systems in use. */
function useSystemOptions() {
  const { data } = useQuery({
    queryKey: ['ai-systems'],
    queryFn: () => aiGovernanceApi.listSystems({ limit: 500 }).then(r => r.data),
  });
  return (data || []).filter((s: any) => !s.retiredAt);
}

function QuickForm({ onCancel, onSubmit, ready, busy, error, children }: {
  onCancel: () => void; onSubmit: () => void; ready: boolean; busy: boolean; error: any; children: React.ReactNode;
}) {
  return (
    <form className="bg-blue-50 border border-blue-200 rounded-xl p-4 grid sm:grid-cols-2 gap-3"
      onSubmit={e => { e.preventDefault(); if (ready) onSubmit(); }}>
      {children}
      {error && <p role="alert" className="sm:col-span-2 text-sm text-red-600">{error?.response?.data?.message?.toString() ?? 'Não foi possível guardar.'}</p>}
      <div className="sm:col-span-2 flex gap-2 justify-end">
        <button type="button" onClick={onCancel} className="px-3 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">Cancelar</button>
        <button type="submit" disabled={!ready || busy} className="px-4 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 disabled:opacity-50">
          {busy ? 'A guardar...' : 'Guardar'}
        </button>
      </div>
    </form>
  );
}

// ── AI Risks ──────────────────────────────────────────────────────────────────

function RisksTab() {
  const { data: risks, isLoading } = useQuery({
    queryKey: ['ai-risks'],
    queryFn: () => aiGovernanceApi.listRisks().then(r => r.data),
  });

  const qc = useQueryClient();
  const systems = useSystemOptions();
  const [form, setForm] = useState<any>(null);
  const create = useMutation({
    mutationFn: (d: any) => aiGovernanceApi.createRisk({ ...d, aiSystemId: d.aiSystemId || null }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ai-risks'] });
      qc.invalidateQueries({ queryKey: ['ai-systems'] });
      qc.invalidateQueries({ queryKey: ['ai-gov-dashboard'] });
      setForm(null);
    },
  });
  const set = (field: string, value: any) => setForm((p: any) => ({ ...p, [field]: value }));

  const CATEGORY_LABELS: Record<string, string> = {
    BIAS_DISCRIMINATION: 'Viés/Discriminação',
    PRIVACY_VIOLATION: 'Violação de Privacidade',
    SECURITY_VULNERABILITY: 'Vulnerabilidade de Segurança',
    TRANSPARENCY_LACK: 'Falta de Transparência',
    ACCOUNTABILITY_GAP: 'Gap de Responsabilização',
    SAFETY_RISK: 'Risco de Segurança',
    LEGAL_COMPLIANCE: 'Conformidade Legal',
    REPUTATIONAL: 'Reputacional',
    OPERATIONAL: 'Operacional',
    OTHER: 'Outro',
  };

  const scoreColor = (score: number) => score >= 15 ? 'text-red-600' : score >= 9 ? 'text-orange-600' : score >= 4 ? 'text-yellow-600' : 'text-green-600';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold text-gray-900">Registo de Riscos IA</h3>
          <p className="text-sm text-gray-500">Identificação e mitigação de riscos associados a sistemas de IA</p>
        </div>
        <button type="button" onClick={() => { create.reset(); setForm({ title: '', description: '', category: 'OTHER', likelihood: 3, impact: 3, aiSystemId: '' }); }}
          className="flex items-center gap-1.5 bg-blue-600 text-white px-3 py-2 rounded-lg text-sm font-medium hover:bg-blue-700">
          <Plus className="w-4 h-4" /> Novo risco
        </button>
      </div>

      {form && (
        <QuickForm onCancel={() => setForm(null)} onSubmit={() => create.mutate(form)} busy={create.isPending} error={create.error}
          ready={!!form.title.trim() && !!form.description.trim()}>
          <div className="sm:col-span-2">
            <label className={FIELD_LABEL} htmlFor="risk-title">Risco *</label>
            <input id="risk-title" className={FIELD} value={form.title} onChange={e => set('title', e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <label className={FIELD_LABEL} htmlFor="risk-description">Descrição *</label>
            <textarea id="risk-description" rows={2} className={FIELD} value={form.description} onChange={e => set('description', e.target.value)} />
          </div>
          <div>
            <label className={FIELD_LABEL} htmlFor="risk-system">Sistema de IA</label>
            <select id="risk-system" className={FIELD} value={form.aiSystemId} onChange={e => set('aiSystemId', e.target.value)}>
              <option value="">—</option>
              {systems.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className={FIELD_LABEL} htmlFor="risk-category">Categoria</label>
            <select id="risk-category" className={FIELD} value={form.category} onChange={e => set('category', e.target.value)}>
              {Object.entries(CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          {([['likelihood', 'Probabilidade (1 a 5)'], ['impact', 'Impacto (1 a 5)']] as const).map(([field, title]) => (
            <div key={field}>
              <label className={FIELD_LABEL} htmlFor={`risk-${field}`}>{title}</label>
              <select id={`risk-${field}`} className={FIELD} value={form[field]} onChange={e => set(field, Number(e.target.value))}>
                {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
          ))}
        </QuickForm>
      )}

      {isLoading ? <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin" /></div> : (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="bg-gray-50 border-b">
                {['Risco', 'Sistema IA', 'Categoria', 'Pontuação', 'Estado'].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(risks || []).map((r: any) => (
                <tr key={r.id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="px-4 py-3">
                    <p className="text-sm font-medium text-gray-900">{r.title}</p>
                    <p className="text-xs text-gray-400">{r.description?.substring(0, 60)}...</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-600">{r.aiSystem?.name || '—'}</td>
                  <td className="px-4 py-3 text-xs text-gray-600">{CATEGORY_LABELS[r.category] || r.category}</td>
                  <td className="px-4 py-3">
                    <span className={cn('text-lg font-bold', scoreColor(r.riskScore))}>{r.riskScore}</span>
                    <span className="text-xs text-gray-400 ml-1">({r.likelihood}×{r.impact})</span>
                  </td>
                  <td className="px-4 py-3">
                    <Badge label={r.status} colorClass={r.status === 'MITIGATED' ? 'bg-green-100 text-green-700' : r.status === 'IDENTIFIED' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'} />
                  </td>
                </tr>
              ))}
              {!risks?.length && (
                <tr><td colSpan={5} className="text-center py-8 text-gray-400 text-sm">Sem riscos IA identificados</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── ISO 42001 Controls ────────────────────────────────────────────────────────

function Iso42001Tab() {
  const qc = useQueryClient();
  const { data: controls, isLoading } = useQuery({
    queryKey: ['ai-42001'],
    queryFn: () => aiGovernanceApi.getControls().then(r => r.data),
  });
  // signed evidence collected for each control
  const { data: signed } = useQuery({ queryKey: ['signatures', 'coverage'], queryFn: signaturesApi.coverage });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => aiGovernanceApi.updateControl(id, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ai-42001'] }),
  });

  // items of the first list that did not match the standard are kept apart, read-only and out of the score
  const current = (controls || []).filter((c: any) => !c.retiredAt);
  const previous = (controls || []).filter((c: any) => c.retiredAt);
  const clauses = [...new Set<string>(current.map((c: any) => String(c.clause)))];
  const implemented = current.filter((c: any) => c.status === 'IMPLEMENTED').length;
  const total = current.filter((c: any) => c.applicable).length;

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-base font-semibold text-gray-900">ISO 42001 — AI Management System</h3>
        <p className="text-sm text-gray-500">Cláusulas 4 a 10 e os 38 controlos do Anexo A da ISO/IEC 42001:2023</p>
      </div>

      {/* Progress */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-medium text-gray-700">Conformidade geral</span>
          <span className="text-lg font-bold text-blue-600">{total > 0 ? Math.round((implemented / total) * 100) : 0}%</span>
        </div>
        <div className="w-full bg-gray-100 rounded-full h-2.5">
          <div className="h-2.5 rounded-full bg-blue-600" style={{ width: `${total > 0 ? (implemented / total) * 100 : 0}%` }} />
        </div>
        <p className="text-xs text-gray-400 mt-1">{implemented} de {total} controlos implementados</p>
      </div>

      {isLoading ? <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin" /></div> : (
        <div className="space-y-4">
          {clauses.map(clause => {
            const clauseControls = current.filter((c: any) => c.clause === clause);
            return (
              <div key={clause} className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
                <div className="bg-gray-50 px-4 py-3 border-b border-gray-100">
                  <h4 className="text-sm font-semibold text-gray-700">{clause}</h4>
                </div>
                <div className="divide-y divide-gray-100">
                  {clauseControls.map((ctrl: any) => (
                    <div key={ctrl.id} className="px-4 py-3 flex items-center gap-3">
                      <div className="flex-1">
                        <p className="text-xs font-mono text-gray-400">{ctrl.controlCode}</p>
                        <p className="text-sm text-gray-900">{ctrl.title}</p>
                        {ctrl.implementationNotes && (
                          <p className="text-xs text-gray-500 mt-0.5 whitespace-pre-line">{ctrl.implementationNotes}</p>
                        )}
                        {signed?.[ctrl.controlCode] && (
                          <Link href={`/signatures?request=${signed[ctrl.controlCode].requestId}`} className="inline-block text-xs text-blue-700 hover:underline mt-1">
                            Assinaturas: {signed[ctrl.controlCode].signed} de {signed[ctrl.controlCode].total} · {signed[ctrl.controlCode].title} v{signed[ctrl.controlCode].version}
                            {signed[ctrl.controlCode].newerPolicyVersion ? ' (há versão mais recente)' : ''}
                          </Link>
                        )}
                      </div>
                      <select
                        value={ctrl.status}
                        onChange={e => updateMutation.mutate({ id: ctrl.id, data: { status: e.target.value } })}
                        className={cn(
                          'border rounded-lg px-2 py-1 text-xs font-medium',
                          STATUS_COLORS[ctrl.status],
                        )}
                      >
                        {['NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IMPLEMENTED', 'NOT_APPLICABLE'].map(s => (
                          <option key={s} value={s}>{s.replace('_', ' ')}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
          {previous.length > 0 && (
            <details className="bg-white rounded-xl border border-amber-200 shadow-sm p-4">
              <summary className="cursor-pointer text-sm font-semibold text-amber-800">Itens da lista anterior ({previous.length}), só para consulta</summary>
              <p className="mt-2 text-xs text-gray-500">A lista foi corrigida para os códigos da norma. O que estava escrito nestes itens foi copiado para o controlo correspondente, que deve ser confirmado.</p>
              <div className="mt-2 divide-y divide-gray-100">
                {previous.map((ctrl: any) => (
                  <div key={ctrl.id} className="py-2">
                    <p className="text-xs font-mono text-gray-400">{ctrl.controlCode.replace('ANT-', '')} · {ctrl.status.replace('_', ' ')}</p>
                    <p className="text-sm text-gray-700">{ctrl.title}</p>
                    {ctrl.implementationNotes && <p className="text-xs text-gray-500 mt-0.5 whitespace-pre-line">{ctrl.implementationNotes}</p>}
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
    </div>
  );
}

// ── Impact Assessments ────────────────────────────────────────────────────────

function AssessmentsTab() {
  const qc = useQueryClient();
  const systems = useSystemOptions();
  const [form, setForm] = useState<any>(null);
  const create = useMutation({
    mutationFn: (d: any) => aiGovernanceApi.createAssessment({ ...d, aiSystemId: d.aiSystemId || null }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ai-assessments'] });
      qc.invalidateQueries({ queryKey: ['ai-systems'] });
      qc.invalidateQueries({ queryKey: ['ai-gov-dashboard'] });
      setForm(null);
    },
  });
  const set = (field: string, value: string) => setForm((p: any) => ({ ...p, [field]: value }));
  const { data: assessments, isLoading } = useQuery({
    queryKey: ['ai-assessments'],
    queryFn: () => aiGovernanceApi.listAssessments().then(r => r.data),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold text-gray-900">AI Impact Assessments (AIIA)</h3>
          <p className="text-sm text-gray-500">Avaliações de impacto de sistemas de alto risco (EU AI Act Art. 9)</p>
          <Link href="/fria" className="text-sm text-blue-700 hover:underline">Avaliação de impacto nos direitos fundamentais (art. 27.º) →</Link>
        </div>
        <button type="button" onClick={() => { create.reset(); setForm({ title: '', scope: '', aiSystemId: '' }); }}
          className="flex items-center gap-1.5 bg-blue-600 text-white px-3 py-2 rounded-lg text-sm font-medium hover:bg-blue-700">
          <Plus className="w-4 h-4" /> Nova avaliação
        </button>
      </div>

      {form && (
        <QuickForm onCancel={() => setForm(null)} onSubmit={() => create.mutate(form)} busy={create.isPending} error={create.error}
          ready={!!form.title.trim()}>
          <div>
            <label className={FIELD_LABEL} htmlFor="aiia-title">Título *</label>
            <input id="aiia-title" className={FIELD} value={form.title} onChange={e => set('title', e.target.value)} />
          </div>
          <div>
            <label className={FIELD_LABEL} htmlFor="aiia-system">Sistema de IA</label>
            <select id="aiia-system" className={FIELD} value={form.aiSystemId} onChange={e => set('aiSystemId', e.target.value)}>
              <option value="">—</option>
              {systems.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className={FIELD_LABEL} htmlFor="aiia-scope">Âmbito</label>
            <textarea id="aiia-scope" rows={2} className={FIELD} value={form.scope} onChange={e => set('scope', e.target.value)} />
          </div>
        </QuickForm>
      )}

      {isLoading ? <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin" /></div> : (
        <div className="grid grid-cols-1 gap-4">
          {(assessments || []).map((a: any) => (
            <div key={a.id} className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-sm font-semibold text-gray-900">{a.title}</p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {a.aiSystem?.name || 'Sistema não especificado'} ·
                    {a.owner ? ` ${a.owner.firstName} ${a.owner.lastName} · ` : ' '}
                    {new Date(a.createdAt).toLocaleDateString()}
                  </p>
                  {a.aiActClassification && (
                    <Badge label={`AI Act: ${a.aiActClassification}`} colorClass={RISK_COLORS[a.aiActClassification] || 'bg-gray-100 text-gray-600'} />
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Badge label={a.status} colorClass={a.status === 'COMPLETED' ? 'bg-green-100 text-green-700' : a.status === 'IN_REVIEW' ? 'bg-yellow-100 text-yellow-700' : 'bg-gray-100 text-gray-600'} />
                </div>
              </div>
            </div>
          ))}
          {!assessments?.length && (
            <div className="text-center py-12 text-gray-400 bg-white rounded-xl border border-gray-100">
              <FileSearch className="w-10 h-10 mx-auto mb-3" />
              <p className="text-sm">Sem avaliações de impacto registadas</p>
              <p className="text-xs mt-1">Sistemas de alto risco requerem avaliação de impacto obrigatória</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────

export default function AiGovernancePage() {
  const [activeTab, setActiveTab] = useState('dashboard');

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-gradient-to-r from-blue-600 to-purple-600 rounded-xl p-6 text-white">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 bg-white/20 rounded-xl flex items-center justify-center flex-shrink-0">
            <Brain className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold">AI Governance Suite</h1>
            <p className="text-sm text-white/80 mt-1">
              ISO 42001 · EU AI Act · AI Risk Management · AI Inventory · Human Oversight · AI Impact Assessment
            </p>
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              {['ISO 42001:2023', 'EU AI Act 2024', 'Regulamento (UE) 2024/1689', 'ALTAI'].map(tag => (
                <span key={tag} className="text-xs bg-white/20 text-white px-2 py-0.5 rounded-full">{tag}</span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <DocumentsShortcut standard="ISO_42001" label="ISO 42001" />

      {/* Tabs */}
      <div className="flex gap-1 bg-gray-100 p-1 rounded-xl w-fit">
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
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Content */}
      {activeTab === 'dashboard'    && <DashboardTab />}
      {activeTab === 'inventory'    && <InventoryTab />}
      {activeTab === 'risks'        && <RisksTab />}
      {activeTab === 'assessments'  && <AssessmentsTab />}
      {activeTab === 'iso42001'     && <Iso42001Tab />}

      <HelpButton page="ai-governance" />
    </div>
  );
}
