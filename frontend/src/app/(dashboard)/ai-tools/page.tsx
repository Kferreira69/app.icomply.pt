'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { aiAssistantApi } from '@/lib/api';
import { AiBalanceNotice, useRefreshAiBalance } from '@/components/ai/ai-balance';
import { Brain, FileText, Search, ClipboardList, Loader2, Copy, CheckCircle, ChevronDown, Sparkles, Download } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTranslations } from 'next-intl';

const FRAMEWORKS = ['ISO 27001', 'NIS2', 'DORA', 'GDPR', 'EU AI Act', 'SOC 2', 'ISO 9001', 'ISO 27701', 'CIS v8', 'ISO 45001', 'ESG/CSRD'];
// `value` goes to the API as it is; only the label is translated (aiTools.policy_<key> / audit_<key>)
const POLICY_TYPES = [
  { value: 'Segurança da Informação', key: 'infoSecurity' }, // i18n-ignore: API value
  { value: 'Proteção de Dados', key: 'dataProtection' }, // i18n-ignore: API value
  { value: 'Gestão de Incidentes', key: 'incidentManagement' }, // i18n-ignore: API value
  { value: 'Continuidade de Negócio', key: 'businessContinuity' }, // i18n-ignore: API value
  { value: 'Controlo de Acessos', key: 'accessControl' }, // i18n-ignore: API value
  { value: 'Gestão de Fornecedores', key: 'vendorManagement' }, // i18n-ignore: API value
  { value: 'Criptografia', key: 'cryptography' }, // i18n-ignore: API value
  { value: 'Desenvolvimento Seguro', key: 'secureDevelopment' }, // i18n-ignore: API value
  { value: 'Resposta a Violações de Dados', key: 'breachResponse' }, // i18n-ignore: API value
  { value: 'Uso Aceitável', key: 'acceptableUse' }, // i18n-ignore: API value
  { value: 'Classificação da Informação', key: 'classification' }, // i18n-ignore: API value
  { value: 'Gestão de Riscos', key: 'riskManagement' }, // i18n-ignore: API value
  { value: 'Anti-Suborno e Anti-Corrupção', key: 'antiBribery' }, // i18n-ignore: API value
  { value: 'Whistleblowing', key: 'whistleblowing' }, // i18n-ignore: API value
  { value: 'Trabalho Remoto', key: 'remoteWork' }, // i18n-ignore: API value
  { value: 'IA Responsável', key: 'responsibleAi' }, // i18n-ignore: API value
];
const AUDIT_TYPES = [
  { value: 'Certificação', key: 'certification' }, // i18n-ignore: API value
  { value: 'Vigilância', key: 'surveillance' }, // i18n-ignore: API value
  { value: 'Interno', key: 'internal' }, // i18n-ignore: API value
  { value: 'Externo', key: 'external' }, // i18n-ignore: API value
];

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const t = useTranslations('aiTools');
  return (
    <button onClick={() => { navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
      className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all', copied ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600 hover:bg-gray-200')}>
      {copied ? <><CheckCircle className="w-3.5 h-3.5" /> {t('copied')}</> : <><Copy className="w-3.5 h-3.5" /> {t('copy')}</>}
    </button>
  );
}

function ResultCard({ title, content, onDownload }: { title: string; content: string; onDownload: () => void }) {
  const [expanded, setExpanded] = useState(true);
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3 bg-gradient-to-r from-blue-50 to-indigo-50 border-b border-gray-100">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-blue-600" />
          <span className="text-sm font-semibold text-gray-900">{title}</span>
        </div>
        <div className="flex items-center gap-2">
          <CopyButton text={content} />
          <button onClick={onDownload} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-100 text-blue-700 hover:bg-blue-200">
            <Download className="w-3.5 h-3.5" /> .txt
          </button>
          <button onClick={() => setExpanded(p => !p)} className="p-1.5 hover:bg-white rounded-lg">
            <ChevronDown className={cn('w-4 h-4 text-gray-500 transition-transform', expanded ? 'rotate-180' : '')} />
          </button>
        </div>
      </div>
      {expanded && (
        <div className="p-5">
          <pre className="text-sm text-gray-700 whitespace-pre-wrap font-sans leading-relaxed">{content}</pre>
        </div>
      )}
    </div>
  );
}

const downloadText = (content: string, filename: string) => {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain' }));
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
};

export default function AiToolsPage() {
  const t = useTranslations('aiTools');
  const [activeTab, setActiveTab] = useState<'policy' | 'gap' | 'audit'>('policy');
  const [policyForm, setPolicyForm]   = useState({ policyType: '', framework: 'ISO 27001', language: t('outputLanguage') });
  const [gapForm, setGapForm]         = useState({ framework: 'NIS2' });
  const [auditForm, setAuditForm]     = useState({ framework: 'ISO 27001', auditType: AUDIT_TYPES[0].value });
  const [policyResult, setPolicyResult] = useState<string | null>(null);
  const [gapResult, setGapResult]       = useState<string | null>(null);
  const [auditResult, setAuditResult]   = useState<string | null>(null);

  const refreshBalance = useRefreshAiBalance();
  const [refusal, setRefusal] = useState<string | null>(null);
  // a request stopped by the prepaid balance says so; other failures keep the behaviour they had
  const around = {
    onMutate: () => setRefusal(null),
    onError: (e: any) => { if (e?.response?.status === 402) setRefusal(e.response.data?.message ?? null); },
    onSettled: refreshBalance,
  };
  const policyMutation = useMutation({
    mutationFn: () => aiAssistantApi.generatePolicy(policyForm).then(r => r.data),
    ...around,
    onSuccess: (d: any) => setPolicyResult(d.policy),
  });
  const gapMutation = useMutation({
    mutationFn: () => aiAssistantApi.gapAnalysis(gapForm).then(r => r.data),
    ...around,
    onSuccess: (d: any) => setGapResult(d.analysis),
  });
  const auditMutation = useMutation({
    mutationFn: () => aiAssistantApi.auditPrep(auditForm).then(r => r.data),
    ...around,
    onSuccess: (d: any) => setAuditResult(d.checklist),
  });

  const frameworkLabel = (value: string) => (value === 'GDPR' ? t('gdpr') : value);
  const policyLabel = (value: string) => {
    const item = POLICY_TYPES.find(p => p.value === value);
    return item ? t(`policy_${item.key}`) : value;
  };
  const auditLabel = (value: string) => {
    const item = AUDIT_TYPES.find(a => a.value === value);
    return item ? t(`audit_${item.key}`) : value;
  };

  const sel = 'w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none';

  const tabs = [
    { key: 'policy', label: t('tabPolicy'), icon: FileText, color: 'text-blue-600', bg: 'bg-blue-50' },
    { key: 'gap',    label: t('tabGap'), icon: Search,   color: 'text-purple-600', bg: 'bg-purple-50' },
    { key: 'audit',  label: t('tabAudit'), icon: ClipboardList, color: 'text-green-600', bg: 'bg-green-50' },
  ] as const;

  return (
    <div className="space-y-6">
      <AiBalanceNotice />
      {refusal && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">{refusal}</p>}
      {/* Header */}
      <div className="bg-gradient-to-br from-violet-700 to-blue-700 rounded-2xl p-6 text-white">
        <div className="flex items-center gap-3 mb-2">
          <Brain className="w-6 h-6 text-violet-300" />
          <span className="text-violet-200 text-xs font-medium uppercase tracking-widest">iComply AI</span> {/* i18n-ignore: product name */}
        </div>
        {/* i18n-ignore: module name, as in the sidebar */}
        <h1 className="text-2xl font-bold">AI Compliance Tools</h1>
        <p className="text-violet-200 text-sm mt-1">{t('subtitle')}</p>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 gap-3">
        {tabs.map(tab => (
          <button key={tab.key} onClick={() => setActiveTab(tab.key)}
            className={cn('flex items-center gap-3 p-4 rounded-2xl border-2 transition-all text-left', activeTab === tab.key ? 'border-blue-500 bg-blue-50' : 'border-gray-100 bg-white hover:border-gray-300 shadow-sm')}>
            <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0', tab.bg)}>
              <tab.icon className={cn('w-5 h-5', tab.color)} />
            </div>
            <span className={cn('text-sm font-semibold', activeTab === tab.key ? 'text-blue-700' : 'text-gray-700')}>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Policy Generator */}
      {activeTab === 'policy' && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
          <h3 className="font-semibold text-gray-900 flex items-center gap-2"><FileText className="w-4 h-4 text-blue-600" /> {t('tabPolicy')}</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1.5">{t('policyType')}</label>
              <select className={sel} value={policyForm.policyType} onChange={e => setPolicyForm(p => ({ ...p, policyType: e.target.value }))}>
                <option value="">{t('select')}</option>
                {POLICY_TYPES.map(p => <option key={p.value} value={p.value}>{t(`policy_${p.key}`)}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1.5">{t('referenceFramework')}</label>
              <select className={sel} value={policyForm.framework} onChange={e => setPolicyForm(p => ({ ...p, framework: e.target.value }))}>
                {FRAMEWORKS.map(f => <option key={f} value={f}>{frameworkLabel(f)}</option>)}
              </select>
            </div>
          </div>
          <button onClick={() => policyMutation.mutate()} disabled={!policyForm.policyType || policyMutation.isPending}
            className="flex items-center gap-2 bg-blue-600 text-white px-6 py-3 rounded-xl text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors">
            {policyMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {policyMutation.isPending ? t('generatingPolicy') : t('generatePolicy')}
          </button>
          {policyResult && <ResultCard title={t('policyResultTitle', { policy: policyLabel(policyForm.policyType), framework: frameworkLabel(policyForm.framework) })} content={policyResult} onDownload={() => downloadText(policyResult, `politica-${policyForm.policyType.toLowerCase().replace(/\s+/g, '-')}.txt`)} />}
        </div>
      )}

      {/* Gap Analysis */}
      {activeTab === 'gap' && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
          <h3 className="font-semibold text-gray-900 flex items-center gap-2"><Search className="w-4 h-4 text-purple-600" /> {t('gapHeading')}</h3>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1.5">{t('frameworkToAnalyse')}</label>
            <select className={sel} value={gapForm.framework} onChange={e => setGapForm(p => ({ ...p, framework: e.target.value }))}>
              {FRAMEWORKS.map(f => <option key={f} value={f}>{frameworkLabel(f)}</option>)}
            </select>
          </div>
          <button onClick={() => gapMutation.mutate()} disabled={gapMutation.isPending}
            className="flex items-center gap-2 bg-purple-600 text-white px-6 py-3 rounded-xl text-sm font-semibold hover:bg-purple-700 disabled:opacity-50 transition-colors">
            {gapMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {gapMutation.isPending ? t('analysingGaps') : t('analyseGaps')}
          </button>
          {gapResult && <ResultCard title={t('gapResultTitle', { framework: frameworkLabel(gapForm.framework) })} content={gapResult} onDownload={() => downloadText(gapResult, `gap-analysis-${gapForm.framework.toLowerCase().replace(/\s+/g, '-')}.txt`)} />}
        </div>
      )}

      {/* Audit Prep */}
      {activeTab === 'audit' && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
          <h3 className="font-semibold text-gray-900 flex items-center gap-2"><ClipboardList className="w-4 h-4 text-green-600" /> {t('auditHeading')}</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1.5">{t('framework')}</label>
              <select className={sel} value={auditForm.framework} onChange={e => setAuditForm(p => ({ ...p, framework: e.target.value }))}>
                {FRAMEWORKS.map(f => <option key={f} value={f}>{frameworkLabel(f)}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1.5">{t('auditType')}</label>
              <select className={sel} value={auditForm.auditType} onChange={e => setAuditForm(p => ({ ...p, auditType: e.target.value }))}>
                {AUDIT_TYPES.map(a => <option key={a.value} value={a.value}>{t(`audit_${a.key}`)}</option>)}
              </select>
            </div>
          </div>
          <button onClick={() => auditMutation.mutate()} disabled={auditMutation.isPending}
            className="flex items-center gap-2 bg-green-600 text-white px-6 py-3 rounded-xl text-sm font-semibold hover:bg-green-700 disabled:opacity-50 transition-colors">
            {auditMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {auditMutation.isPending ? t('preparingChecklist') : t('generateChecklist')}
          </button>
          {auditResult && <ResultCard title={t('auditResultTitle', { type: auditLabel(auditForm.auditType), framework: frameworkLabel(auditForm.framework) })} content={auditResult} onDownload={() => downloadText(auditResult, `audit-prep-${auditForm.framework.toLowerCase().replace(/\s+/g, '-')}.txt`)} />}
        </div>
      )}
    </div>
  );
}
