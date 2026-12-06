'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { auditorPortalApi, auditsApi, evidenceApi } from '@/lib/api';
import {
  Shield, Plus, Trash2, Copy, CheckCircle, Loader2, Clock, X, Mail,
  ChevronDown, ExternalLink, AlertTriangle, FileText, BarChart2,
} from 'lucide-react';
import { cn, formatDate, formatRelative } from '@/lib/utils';
import { errorMessage } from '@/lib/download';
import { usePermissions } from '@/hooks/use-permissions';
import { ModuleGuard } from '@/components/module-guard';
import { DocumentRequestDialog } from '@/components/audits/document-request-dialog';
import { useAuditReport } from '@/components/audits/use-audit-report';

const PERMISSIONS = ['EVIDENCE', 'CONTROLS', 'FINDINGS', 'POLICIES', 'RISKS'];

// ── Evidence status helpers ─────────────────────────────────────────────────

type EvidenceStatus = 'AVAILABLE' | 'EXPIRING' | 'MISSING' | 'IN_REVIEW';

function evidenceStatusStyle(s: EvidenceStatus) {
  return {
    AVAILABLE: 'bg-green-50 text-green-700 border-green-200',
    EXPIRING: 'bg-amber-50 text-amber-700 border-amber-200',
    MISSING: 'bg-red-50 text-red-700 border-red-200',
    IN_REVIEW: 'bg-blue-50 text-blue-700 border-blue-200',
  }[s] ?? 'bg-gray-50 text-gray-600 border-gray-200';
}

// Map evidence API status to our display status
function mapEvidenceStatus(ev: any): EvidenceStatus {
  if (!ev) return 'MISSING';
  const s: string = ev.status ?? '';
  if (s === 'IN_REVIEW' || s === 'PENDING_REVIEW') return 'IN_REVIEW';
  if (s === 'APPROVED' || s === 'ACTIVE') {
    const exp = ev.expiresAt ? new Date(ev.expiresAt) : null;
    if (exp) {
      const daysLeft = Math.ceil((exp.getTime() - Date.now()) / 86400000);
      if (daysLeft <= 30) return 'EXPIRING';
    }
    return 'AVAILABLE';
  }
  return 'MISSING';
}

// ── FRAMEWORK CONTROLS catalogue ──────────────────────────────────────────
type Control = { key: string; match: string };

// The Portuguese `match` is what the evidence is compared with; what is shown comes from the messages.
const FRAMEWORK_CONTROLS: Record<string, Control[]> = {
  'ISO 27001': [
    { key: 'isoPolicies', match: 'A.5 Políticas de Segurança' }, // i18n-ignore
    { key: 'isoOrganisation', match: 'A.6 Organização da Segurança' }, // i18n-ignore
    { key: 'isoHr', match: 'A.7 Segurança de RH' }, // i18n-ignore
    { key: 'isoAssets', match: 'A.8 Gestão de Ativos' }, // i18n-ignore
    { key: 'isoAccess', match: 'A.9 Controlo de Acessos' }, // i18n-ignore
    { key: 'isoCrypto', match: 'A.10 Criptografia' }, // i18n-ignore
    { key: 'isoOperations', match: 'A.12 Segurança de Operações' }, // i18n-ignore
    { key: 'isoCommunications', match: 'A.13 Segurança de Comunicações' }, // i18n-ignore
    { key: 'isoIncidents', match: 'A.16 Gestão de Incidentes' }, // i18n-ignore
    { key: 'isoCompliance', match: 'A.18 Conformidade' }, // i18n-ignore
  ],
  NIS2: [
    { key: 'nisRisk', match: 'Art.21 Gestão de Riscos' }, // i18n-ignore
    { key: 'nisNotification', match: 'Art.21 Notificação de Incidentes' }, // i18n-ignore
    { key: 'nisContinuity', match: 'Art.21 Continuidade de Negócio' }, // i18n-ignore
    { key: 'nisSupplyChain', match: 'Art.21 Segurança da Cadeia de Abastecimento' }, // i18n-ignore
    { key: 'nisHygiene', match: 'Art.21 Higiene Digital' }, // i18n-ignore
    { key: 'nisTraining', match: 'Art.20 Formação de Gestão' }, // i18n-ignore
  ],
  GDPR: [
    { key: 'gdprRopa', match: 'Art.30 ROPA' }, // i18n-ignore
    { key: 'gdprDpo', match: 'Art.37 DPO' }, // i18n-ignore
    { key: 'gdprDpia', match: 'Art.35 DPIA' }, // i18n-ignore
    { key: 'gdprBreaches', match: 'Art.33 Notificação de Violações' }, // i18n-ignore
    { key: 'gdprContracts', match: 'Art.28 Contratos DPA' }, // i18n-ignore
    { key: 'gdprRights', match: 'Art.15-22 Direitos dos Titulares' }, // i18n-ignore
  ],
  'SOC 2': [
    { key: 'socEnvironment', match: 'CC1 Ambiente de Controlo' }, // i18n-ignore
    { key: 'socCommunication', match: 'CC2 Comunicação' }, // i18n-ignore
    { key: 'socRisk', match: 'CC3 Avaliação de Risco' }, // i18n-ignore
    { key: 'socAccess', match: 'CC6 Controlo de Acesso Lógico' }, // i18n-ignore
    { key: 'socOperations', match: 'CC7 Operações do Sistema' }, // i18n-ignore
    { key: 'socVendors', match: 'CC9 Gestão de Risco de Fornecedores' }, // i18n-ignore
  ],
};

const GENERIC_CONTROLS: Control[] = [
  { key: 'genPolicies', match: 'Políticas e Procedimentos' }, // i18n-ignore
  { key: 'genAccess', match: 'Controlo de Acessos' }, // i18n-ignore
  { key: 'genRisk', match: 'Gestão de Riscos' }, // i18n-ignore
  { key: 'genContinuity', match: 'Continuidade de Negócio' }, // i18n-ignore
  { key: 'genIncidents', match: 'Gestão de Incidentes' }, // i18n-ignore
  { key: 'genLegal', match: 'Conformidade Legal' }, // i18n-ignore
];

function getControlsForSession(session: any): Control[] {
  // Infer from session notes / framework field if present, else generic list
  const fw: string = session?.framework ?? '';
  return FRAMEWORK_CONTROLS[fw] ?? GENERIC_CONTROLS;
}

// Each control with the evidence that best matches it: what the screen shows and what is exported.
function checklistItems(session: any, evidence: any[]) {
  return getControlsForSession(session).map(({ key, match: ctrl }) => {
    const ev = evidence.find((e: any) =>
      e.title?.toLowerCase().includes(ctrl.split(' ')[0].toLowerCase()) ||
      e.tags?.some((tag: string) => ctrl.toLowerCase().includes(tag.toLowerCase()))
    );
    return { control: key, evidence: ev, status: mapEvidenceStatus(ev) };
  });
}

// A quoted CSV cell; a leading =, +, - or @ would be run as a formula by a spreadsheet.
function csvCell(value: string) {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

// The audit of this access: the one it names, or the only one its auditor leads (open ones first).
// With none, or more than one, there is no linked audit: never another auditor's.
function linkedAudit(session: any, audits: any[]) {
  if (session.auditId) return audits.find(a => a.id === session.auditId);
  const norm = (v?: string | null) => (v ?? '').trim().toLowerCase();
  const names = [norm(session.auditorName), norm(session.auditorEmail)].filter(Boolean);
  const led = audits.filter(a => names.includes(norm(a.leadAuditor)));
  const open = led.filter(a => a.status !== 'COMPLETED' && a.status !== 'CANCELLED');
  const candidates = open.length ? open : led;
  return candidates.length === 1 ? candidates[0] : undefined;
}

// ── AUDIT PROGRESS STEPS ────────────────────────────────────────────────────

const AUDIT_STEPS = ['PLANNED', 'COLLECTING', 'IN_PROGRESS', 'REPORTING', 'COMPLETED'] as const;

function getStepIndex(status: string) {
  const map: Record<string, number> = {
    PLANNED: 0,
    IN_PROGRESS: 2,
    COMPLETED: 4,
    CANCELLED: 4,
  };
  return map[status] ?? 0;
}

// ── SUB-COMPONENTS ──────────────────────────────────────────────────────────

function ProgressTracker({ status }: { status: string }) {
  const t = useTranslations('auditorSessions');
  const tAudits = useTranslations('audits');
  const current = getStepIndex(status);

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
      <h3 className="text-sm font-semibold text-gray-700 mb-4 flex items-center gap-2">
        <BarChart2 className="w-4 h-4 text-blue-500" />
        {tAudits('progressTitle')}
      </h3>
      <div className="relative flex items-start justify-between">
        {/* Connecting line */}
        <div className="absolute top-4 left-0 right-0 h-0.5 bg-gray-200 mx-8" />
        <div
          className="absolute top-4 left-0 h-0.5 bg-blue-500 mx-8 transition-all duration-500"
          style={{ width: `${(current / (AUDIT_STEPS.length - 1)) * (100 - (100 / AUDIT_STEPS.length))}%` }}
        />
        {AUDIT_STEPS.map((step, idx) => {
          const done = idx < current;
          const active = idx === current;
          return (
            <div key={step} className="relative z-10 flex flex-col items-center gap-2 flex-1">
              <div
                className={cn(
                  'w-8 h-8 rounded-full flex items-center justify-center border-2 transition-colors',
                  done ? 'bg-blue-500 border-blue-500 text-white' :
                  active ? 'bg-white border-blue-500 text-blue-600' :
                  'bg-white border-gray-300 text-gray-400',
                )}
              >
                {done ? (
                  <CheckCircle className="w-4 h-4" />
                ) : (
                  <span className="text-xs font-bold">{idx + 1}</span>
                )}
              </div>
              <div className="text-center">
                <p className={cn('text-xs font-semibold', active ? 'text-blue-600' : done ? 'text-gray-700' : 'text-gray-400')}>
                  {tAudits(`steps.${step}`)}
                </p>
                <p className={cn('text-xs mt-0.5 hidden md:block', active ? 'text-blue-500' : 'text-gray-400')}>
                  {t(`stepDesc.${step}`)}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

type EvidenceFilter = 'ALL' | 'AVAILABLE' | 'MISSING' | 'EXPIRING';

function EvidenceChecklist({ session, evidence, auditId }: { session: any; evidence: any[]; auditId?: string }) {
  const t = useTranslations('auditorSessions');
  const tAudits = useTranslations('audits');
  // A request is recorded on an audit: without a linked audit, or without write access, it is not offered.
  const { can } = usePermissions();
  const canRequest = !!auditId && can('audits', 2);
  const [filter, setFilter] = useState<EvidenceFilter>('ALL');
  const [requesting, setRequesting] = useState<string | null>(null);

  const items = checklistItems(session, evidence);

  const available = items.filter(i => i.status === 'AVAILABLE').length;
  const filtered = filter === 'ALL' ? items : items.filter(i => i.status === filter);
  const pct = Math.round((available / items.length) * 100);

  const filters: { key: EvidenceFilter; label: string }[] = [
    { key: 'ALL', label: tAudits('evidenceFilter.ALL') },
    { key: 'AVAILABLE', label: tAudits('evidenceFilter.AVAILABLE') },
    { key: 'MISSING', label: tAudits('evidenceFilter.MISSING') },
    { key: 'EXPIRING', label: tAudits('evidenceFilter.EXPIRING') },
  ];

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="p-5 border-b border-gray-100">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-gray-700 flex items-center gap-2">
            <FileText className="w-4 h-4 text-green-500" />
            {tAudits('evidenceChecklist')}
          </h3>
          <span className="text-xs text-gray-500 font-medium">{tAudits('availableCount', { available, total: items.length })}</span>
        </div>
        {/* Progress bar */}
        <div className="h-2 bg-gray-100 rounded-full overflow-hidden mb-3">
          <div
            className={cn('h-2 rounded-full transition-all', pct >= 80 ? 'bg-green-500' : pct >= 50 ? 'bg-amber-400' : 'bg-red-400')}
            style={{ width: `${pct}%` }}
          />
        </div>
        {/* Filters */}
        <div className="flex gap-1.5 flex-wrap">
          {filters.map(f => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={cn(
                'text-xs px-2.5 py-1 rounded-full border font-medium transition-colors',
                filter === f.key
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="divide-y divide-gray-50 max-h-80 overflow-y-auto">
        {filtered.map(({ control, evidence: ev, status }) => (
          <div key={control} className="flex items-center gap-3 px-5 py-3">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-800 truncate">{t(`controls.${control}`)}</p>
              {ev?.title && <p className="text-xs text-gray-400 truncate">{ev.title}</p>}
            </div>
            <span className={cn('text-xs px-2 py-0.5 rounded-full border flex-shrink-0', evidenceStatusStyle(status))}>
              {tAudits(`evidenceStatus.${status}`)}
            </span>
            {status === 'MISSING' && canRequest && (
              <button
                onClick={() => setRequesting(control)}
                className="text-xs bg-orange-50 text-orange-600 hover:bg-orange-100 border border-orange-200 px-2.5 py-1 rounded-xl font-medium flex-shrink-0 transition-colors"
              >
                {tAudits('requestShort')}
              </button>
            )}
          </div>
        ))}
        {filtered.length === 0 && (
          <p className="text-center text-sm text-gray-400 py-8">{tAudits('noItems')}</p>
        )}
      </div>

      {requesting && auditId && (
        <DocumentRequestDialog
          title={tAudits('requestEvidenceTitle')}
          auditId={auditId}
          initialDocs={t(`controls.${requesting}`)}
          onClose={() => setRequesting(null)}
        />
      )}
    </div>
  );
}

function ActionsPanel({ session, audit, evidence }: { session: any; audit?: any; evidence: any[] }) {
  const t = useTranslations('auditorSessions');
  const tAudits = useTranslations('audits');
  const tCommon = useTranslations('common');
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [showConfirmClose, setShowConfirmClose] = useState(false);
  const qc = useQueryClient();
  const { can } = usePermissions();
  const { generate, isGenerating } = useAuditReport(audit?.id);
  const canRequest = !!audit && can('audits', 2);
  const canClose = !!audit && audit.status !== 'COMPLETED' && audit.status !== 'CANCELLED' && can('audits', 2);

  const closeMutation = useMutation({
    mutationFn: () => auditsApi.update(audit.id, { status: 'COMPLETED' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['audits'] });
      setShowConfirmClose(false);
    },
    onError: async (e) => alert((await errorMessage(e)) ?? t('replyFailed')),
  });

  const exportChecklist = () => {
    const rows = [
      [tAudits('csvControl'), tAudits('csvStatus'), tAudits('csvEvidence')],
      ...checklistItems(session, evidence).map(i => [t(`controls.${i.control}`), tAudits(`evidenceStatus.${i.status}`), i.evidence?.title ?? '']),
    ];
    // the byte order mark makes Excel read the accents
    const blob = new Blob(['\uFEFF' + rows.map(r => r.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'checklist.csv'; a.click();
  };

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
      <h3 className="text-sm font-semibold text-gray-700 mb-4">{t('quickActions')}</h3>
      <div className="space-y-2">
        {!audit && <NoLinkedAudit session={session} />}
        {audit && can('reports', 2) && (
          <button
            onClick={generate}
            disabled={isGenerating}
            className="w-full flex items-center gap-3 px-4 py-3 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-xl text-sm font-medium transition-colors text-left disabled:opacity-60"
          >
            {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4 flex-shrink-0" />}
            {tAudits('generateReport')}
            <span className="ml-auto text-xs text-blue-400">PDF</span>
          </button>
        )}

        <button
          onClick={exportChecklist}
          className="w-full flex items-center gap-3 px-4 py-3 bg-green-50 hover:bg-green-100 text-green-700 rounded-xl text-sm font-medium transition-colors text-left"
        >
          <BarChart2 className="w-4 h-4 flex-shrink-0" />
          {tAudits('exportChecklist')}
          <span className="ml-auto text-xs text-green-400">CSV</span>
        </button>

        {canRequest && (
          <button
            onClick={() => setShowRequestForm(true)}
            className="w-full flex items-center gap-3 px-4 py-3 bg-amber-50 hover:bg-amber-100 text-amber-700 rounded-xl text-sm font-medium transition-colors text-left"
          >
            <Mail className="w-4 h-4 flex-shrink-0" />
            {tAudits('requestDocs')}
          </button>
        )}

        {canClose && (
          <button
            onClick={() => setShowConfirmClose(true)}
            className="w-full flex items-center gap-3 px-4 py-3 bg-gray-50 hover:bg-red-50 text-gray-600 hover:text-red-600 rounded-xl text-sm font-medium transition-colors text-left"
          >
            <CheckCircle className="w-4 h-4 flex-shrink-0" />
            {tAudits('markCompleted')}
          </button>
        )}
      </div>

      {showRequestForm && audit && (
        <DocumentRequestDialog title={tAudits('requestDocsTitle')} auditId={audit.id} onClose={() => setShowRequestForm(false)} />
      )}

      {/* Confirm close modal */}
      {showConfirmClose && audit && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <div className="w-12 h-12 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
              <CheckCircle className="w-6 h-6 text-green-600" />
            </div>
            <h3 className="text-base font-bold text-gray-900 text-center mb-2">{tAudits('markCompletedTitle')}</h3>
            <p className="text-sm text-gray-500 text-center mb-6">
              {tAudits.rich('confirmCloseText', { title: audit.title, b: chunks => <strong>{chunks}</strong> })}
            </p>
            <div className="flex gap-3">
              <button onClick={() => setShowConfirmClose(false)} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50">
                {tCommon('cancel')}
              </button>
              <button
                onClick={() => closeMutation.mutate()}
                disabled={closeMutation.isPending}
                className="flex-1 flex items-center justify-center gap-2 bg-green-600 text-white py-2.5 rounded-xl text-sm font-semibold hover:bg-green-700 disabled:opacity-50"
              >
                {closeMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                {tCommon('confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function AuditTimeline({ session, audit }: { session: any; audit?: any }) {
  const t = useTranslations('auditorSessions');
  const tAudits = useTranslations('audits');
  // Build timeline from real audit data when available, falling back to session metadata
  const events: Array<{ ts: string; icon: string; label: string; detail?: string }> = [];

  if (audit?.createdAt) {
    events.push({ ts: audit.createdAt, icon: '📋', label: tAudits('eventCreated'), detail: audit.title });
  } else if (session?.createdAt) {
    events.push({ ts: session.createdAt, icon: '🔐', label: t('sessionCreated'), detail: session.auditorName });
  }

  if (audit?.startDate) {
    events.push({ ts: audit.startDate, icon: '▶️', label: tAudits('eventStarted') });
  }

  if (audit?.findings?.length) {
    audit.findings.forEach((f: any) => {
      events.push({ ts: f.createdAt, icon: f.severity === 'CRITICAL' ? '🔴' : '🟡', label: tAudits('eventFinding', { title: f.title }), detail: tAudits.has(`severity.${f.severity}`) ? tAudits(`severity.${f.severity}`) : f.severity });
    });
  }

  if (audit?.updatedAt && audit?.updatedAt !== audit?.createdAt) {
    events.push({ ts: audit.updatedAt, icon: '✏️', label: t('lastUpdate') });
  }

  if (audit?.completedAt) {
    events.push({ ts: audit.completedAt, icon: '✅', label: tAudits('eventCompleted') });
  }

  // Sort descending
  events.sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime());

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
      <h3 className="text-sm font-semibold text-gray-700 mb-4 flex items-center gap-2">
        <Clock className="w-4 h-4 text-purple-500" />
        {tAudits('timeline')}
      </h3>
      {events.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-6">{tAudits('noEvents')}</p>
      ) : (
        <div className="space-y-3">
          {events.map((ev, idx) => (
            <div key={idx} className="flex gap-3 items-start">
              <span className="text-base flex-shrink-0 mt-0.5">{ev.icon}</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-800">{ev.label}</p>
                {ev.detail && <p className="text-xs text-gray-400 truncate">{ev.detail}</p>}
              </div>
              <time className="text-xs text-gray-400 flex-shrink-0">{formatRelative(ev.ts)}</time>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function NoLinkedAudit({ session }: { session: any }) {
  const t = useTranslations('auditorSessions');
  return (
    <p className="text-sm text-gray-500 bg-gray-50 border border-gray-200 rounded-xl px-4 py-3">
      {t('noLinkedAudit', { name: session.auditorName })}
    </p>
  );
}

function RequestItem({ request, canReply }: { request: any; canReply: boolean }) {
  const t = useTranslations('auditorSessions');
  // the same words the auditor reads in the portal
  const tPortal = useTranslations('auditorPublic');
  const [reply, setReply] = useState('');
  const qc = useQueryClient();

  const respond = useMutation({
    mutationFn: () => auditorPortalApi.respond(request.id, reply.trim()),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['auditor-sessions'] }),
  });

  const types: Record<string, string> = { CLARIFICATION: 'typeClarification', EVIDENCE_REQUEST: 'typeEvidence', FINDING: 'typeFinding' };

  return (
    <li className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-semibold text-gray-900">{request.subject}</p>
        <span className={cn('text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0', request.status === 'OPEN' ? 'bg-amber-100 text-amber-700' : 'bg-green-100 text-green-700')}>
          {tPortal.has(`requestStatus.${request.status}`) ? tPortal(`requestStatus.${request.status}`) : request.status}
        </span>
      </div>
      <p className="text-xs text-gray-400 mt-0.5">
        {types[request.type] ? tPortal(types[request.type]) : request.type} · {formatDate(request.createdAt)}
      </p>
      {request.message && <p className="text-sm text-gray-600 mt-2 whitespace-pre-line">{request.message}</p>}
      {request.response ? (
        <div className="mt-3 border border-green-200 bg-green-50 rounded-xl p-3 text-sm text-gray-700 whitespace-pre-line">
          <span className="text-xs font-semibold text-green-700 block mb-1">{tPortal('response')}</span>
          {request.response}
        </div>
      ) : canReply && (
        <form className="mt-3 space-y-2" onSubmit={e => { e.preventDefault(); if (reply.trim()) respond.mutate(); }}>
          <textarea
            className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm resize-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
            rows={3}
            aria-label={t('replyPlaceholder')}
            placeholder={t('replyPlaceholder')}
            value={reply}
            onChange={e => setReply(e.target.value)}
          />
          {respond.isError && <p role="alert" className="text-sm text-red-600">{t('replyFailed')}</p>}
          <button
            type="submit"
            disabled={!reply.trim() || respond.isPending}
            className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
          >
            {respond.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
            {t('reply')}
          </button>
        </form>
      )}
    </li>
  );
}

function RequestsPanel({ session }: { session: any }) {
  const tPortal = useTranslations('auditorPublic');
  const { can } = usePermissions();
  const requests: any[] = session.requests ?? [];

  if (!requests.length) return <p className="text-center text-sm text-gray-400 py-8">{tPortal('noRequests')}</p>;
  return (
    <ul className="space-y-3">
      {requests.map(r => <RequestItem key={r.id} request={r} canReply={can('audits', 2)} />)}
    </ul>
  );
}

// ── Session detail panel ─────────────────────────────────────────────────────

type DetailTab = 'progress' | 'evidence' | 'requests' | 'actions' | 'timeline';

function SessionDetail({ session, initialTab, onClose }: { session: any; initialTab: DetailTab; onClose: () => void }) {
  const t = useTranslations('auditorSessions');
  const tAudits = useTranslations('audits');
  const [activeTab, setActiveTab] = useState<DetailTab>(initialTab);

  // Attempt to load audits so we can pick any audit linked to this session's auditor
  const { data: auditsData } = useQuery({
    queryKey: ['audits'],
    queryFn: () => auditsApi.list({ limit: 50 }).then(r => r.data),
  });

  const audits = (auditsData?.data ?? auditsData ?? []) as any[];
  const relatedAudit = linkedAudit(session, audits);

  const { data: evidenceData } = useQuery({
    queryKey: ['evidence'],
    queryFn: () => evidenceApi.list({ limit: 100 }).then(r => r.data),
  });

  const evidenceList = (evidenceData?.data ?? evidenceData ?? []) as any[];
  const openRequests = (session.requests ?? []).filter((r: any) => r.status === 'OPEN').length;

  const tabs = [
    { key: 'progress', label: t('tabProgress') },
    { key: 'evidence', label: t('tabEvidence') },
    { key: 'requests', label: openRequests ? `${t('tabRequests')} (${openRequests})` : t('tabRequests') },
    { key: 'actions', label: t('tabActions') },
    { key: 'timeline', label: tAudits('timeline') },
  ] as const;

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-gray-50 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-white border-b px-6 py-4 flex items-center justify-between flex-shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <div className={cn('w-2.5 h-2.5 rounded-full', session.isActive ? 'bg-green-500' : 'bg-gray-300')} />
              <h2 className="text-base font-bold text-gray-900">{session.auditorName}</h2>
              {session.auditorFirm && <span className="text-sm text-gray-400">· {session.auditorFirm}</span>}
            </div>
            <p className="text-xs text-gray-500 ml-4">{session.auditorEmail} · {t('expiresOn', { date: formatDate(session.expiresAt) })}</p>
          </div>
          <div className="flex items-center gap-2">
            {relatedAudit && (
              <a
                href={`/audits/${relatedAudit.id}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 text-blue-700 rounded-xl text-xs font-medium hover:bg-blue-100"
              >
                <ExternalLink className="w-3.5 h-3.5" /> {t('viewAudit')}
              </a>
            )}
            <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-xl">
              <X className="w-5 h-5 text-gray-500" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="bg-white border-b px-6 flex gap-1 flex-shrink-0">
          {tabs.map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                'py-3 px-4 text-sm font-medium border-b-2 -mb-px transition-colors',
                activeTab === tab.key
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {activeTab === 'progress' && (
            relatedAudit ? <ProgressTracker status={relatedAudit.status} /> : <NoLinkedAudit session={session} />
          )}
          {activeTab === 'evidence' && (
            <EvidenceChecklist session={session} evidence={evidenceList} auditId={relatedAudit?.id} />
          )}
          {activeTab === 'requests' && <RequestsPanel session={session} />}
          {activeTab === 'actions' && (
            <ActionsPanel session={session} audit={relatedAudit} evidence={evidenceList} />
          )}
          {activeTab === 'timeline' && (
            <AuditTimeline session={session} audit={relatedAudit} />
          )}
        </div>
      </div>
    </div>
  );
}

// ── MAIN PAGE ───────────────────────────────────────────────────────────────

export default function AuditorSessionsPage() {
  const t = useTranslations('auditorSessions');
  const tCommon = useTranslations('common');
  // Framework names are codes, except GDPR, which is RGPD outside English.
  const frameworkLabel = (fw: string) => (fw === 'GDPR' ? t('gdpr') : fw);
  const permissionLabel = (p: string) => (t.has(`permissions.${p}`) ? t(`permissions.${p}`) : p.toLowerCase());
  const qc = useQueryClient();
  // Creating, sending and revoking accesses needs write access to audits.
  const canManage = usePermissions().can('audits', 2);
  const [showNew, setShowNew] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [selected, setSelected] = useState<{ id: string; tab: DetailTab } | null>(null);
  const [form, setForm] = useState({
    auditorName: '',
    auditorFirm: '',
    auditorEmail: '',
    permissions: ['EVIDENCE', 'CONTROLS', 'FINDINGS', 'POLICIES'],
    expiresAt: '',
    notes: '',
    framework: 'ISO 27001',
  });

  const { data: sessions = [] } = useQuery({
    queryKey: ['auditor-sessions'],
    queryFn: () => auditorPortalApi.listSessions().then(r => r.data),
  });

  const createMutation = useMutation({
    mutationFn: (d: any) => auditorPortalApi.createSession(d),
    onSuccess: ({ data }) => {
      qc.invalidateQueries({ queryKey: ['auditor-sessions'] });
      setShowNew(false);
      if (data?.emailSent === false) alert(t('inviteNotSent'));
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: (id: string) => auditorPortalApi.deactivate(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['auditor-sessions'] }),
  });

  const resendMutation = useMutation({
    mutationFn: (id: string) => auditorPortalApi.resendInvite(id),
    onSuccess: ({ data }) => alert(t(data?.emailSent === false ? 'inviteNotSent' : 'inviteResent')),
    onError: () => alert(t('inviteNotSent')),
  });

  const selectedSession = (sessions as any[]).find((s: any) => s.id === selected?.id);

  const copyLink = (token: string) => {
    const url = `${window.location.origin}/auditor/${token}`;
    navigator.clipboard.writeText(url);
    setCopied(token);
    setTimeout(() => setCopied(null), 2000);
  };

  const inp =
    'w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none';

  const activeSessions = (sessions as any[]).filter((s: any) => s.isActive).length;
  const totalSessions = (sessions as any[]).length;
  const pendingRequests = (sessions as any[]).reduce(
    (acc: number, s: any) => acc + (s.requests?.filter((r: any) => r.status === 'OPEN').length ?? 0),
    0,
  );

  return (
    <ModuleGuard moduleKey="audits">
    <div className="space-y-6">
      {/* Hero banner */}
      <div className="bg-gradient-to-br from-slate-700 to-gray-900 rounded-2xl p-6 text-white">
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Shield className="w-5 h-5 text-gray-300" />
              <span className="text-gray-400 text-xs font-medium uppercase tracking-widest">{t('kicker')}</span>
            </div>
            <h1 className="text-2xl font-bold">{t('title')}</h1>
            <p className="text-gray-300 text-sm mt-1">{t('subtitle')}</p>
          </div>
          {canManage && (
            <button
              onClick={() => setShowNew(true)}
              className="flex items-center gap-2 bg-white text-gray-900 px-4 py-2 rounded-xl text-sm font-bold hover:bg-gray-100"
            >
              <Plus className="w-4 h-4" /> {t('createAccess')}
            </button>
          )}
        </div>

        {/* Stats row */}
        {totalSessions > 0 && (
          <div className="mt-5 grid grid-cols-3 gap-3">
            {[
              { label: t('statActive'), value: activeSessions, color: 'text-green-400' },
              { label: t('statTotal'), value: totalSessions, color: 'text-white' },
              { label: t('statPending'), value: pendingRequests, color: pendingRequests > 0 ? 'text-amber-400' : 'text-white' },
            ].map(s => (
              <div key={s.label} className="bg-white/10 rounded-xl px-4 py-3">
                <p className={cn('text-xl font-bold', s.color)}>{s.value}</p>
                <p className="text-gray-400 text-xs">{s.label}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {(sessions as any[]).length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm flex flex-col items-center justify-center py-16">
          <Shield className="w-12 h-12 text-gray-200 mb-4" />
          <p className="text-gray-400 font-medium">{t('noSessions')}</p>
          {canManage && (
            <button
              onClick={() => setShowNew(true)}
              className="mt-4 flex items-center gap-2 bg-gray-800 text-white px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-gray-900"
            >
              <Plus className="w-4 h-4" /> {t('createFirst')}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {(sessions as any[]).map((s: any) => (
            <div
              key={s.id}
              className={cn(
                'bg-white rounded-2xl border shadow-sm p-5 transition-all',
                s.isActive ? 'border-gray-100 hover:border-blue-200 hover:shadow-md' : 'border-gray-200 opacity-60',
              )}
            >
              <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <div className={cn('w-2.5 h-2.5 rounded-full flex-shrink-0', s.isActive ? 'bg-green-500' : 'bg-gray-300')} />
                    <p className="font-semibold text-gray-900">{s.auditorName}</p>
                    {s.auditorFirm && <span className="text-xs text-gray-400">· {s.auditorFirm}</span>}
                  </div>
                  <p className="text-xs text-gray-500 mt-0.5 ml-4">{s.auditorEmail}</p>
                  <div className="flex flex-wrap gap-1.5 mt-3 ml-4">
                    {s.permissions?.map((p: string) => (
                      <span key={p} className="text-xs bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full font-medium">
                        {permissionLabel(p)}
                      </span>
                    ))}
                    {s.framework && (
                      <span className="text-xs bg-green-50 text-green-700 px-2 py-0.5 rounded-full font-medium">
                        {frameworkLabel(s.framework)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 ml-4 xl:flex-shrink-0">
                  <div className="text-right">
                    <p className="text-xs text-gray-400">{t('expires')}</p>
                    <p className="text-xs font-medium text-gray-700">{formatDate(s.expiresAt)}</p>
                  </div>

                  {/* Detail expand button */}
                  <button
                    onClick={() => setSelected({ id: s.id, tab: 'progress' })}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-blue-50 text-blue-700 hover:bg-blue-100"
                    title={t('viewDetails')}
                  >
                    <ChevronDown className="w-3.5 h-3.5" /> {t('details')}
                  </button>

                  {s.token && <button
                    onClick={() => copyLink(s.token)}
                    className={cn(
                      'flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors',
                      copied === s.token ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-700 hover:bg-gray-200',
                    )}
                  >
                    {copied === s.token ? (
                      <><CheckCircle className="w-3.5 h-3.5" /> {t('copied')}</>
                    ) : (
                      <><Copy className="w-3.5 h-3.5" /> {t('copyLink')}</>
                    )}
                  </button>}

                  {s.isActive && canManage && (
                    <>
                      <button
                        onClick={() => resendMutation.mutate(s.id)}
                        disabled={resendMutation.isPending}
                        className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-gray-50 text-gray-600 hover:bg-gray-100"
                        title={t('resendInvite')}
                      >
                        {resendMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        onClick={() => deactivateMutation.mutate(s.id)}
                        className="p-2 hover:bg-red-50 rounded-xl text-gray-400 hover:text-red-500"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {s.requests?.some((r: any) => r.status === 'OPEN') && (
                <button
                  type="button"
                  onClick={() => setSelected({ id: s.id, tab: 'requests' })}
                  className="mt-3 ml-4 flex items-center gap-2 text-xs text-amber-600 hover:underline"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {t('pendingRequests', { count: s.requests.filter((r: any) => r.status === 'OPEN').length })}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Session detail panel */}
      {selected && selectedSession && (
        <SessionDetail session={selectedSession} initialTab={selected.tab} onClose={() => setSelected(null)} />
      )}

      {/* New session modal */}
      {showNew && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b px-6 py-4 flex items-center justify-between">
              <h2 className="text-lg font-bold">{t('newTitle')}</h2>
              <button onClick={() => setShowNew(false)} className="p-2 hover:bg-gray-100 rounded-xl">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              {[
                { label: t('auditorName'), key: 'auditorName', ph: t('namePlaceholder') },
                { label: t('auditorFirm'), key: 'auditorFirm', ph: t('firmPlaceholder') },
                { label: t('email'), key: 'auditorEmail', ph: 'marta.santos@ey.com', type: 'email' },
              ].map(f => (
                <div key={f.key}>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">{f.label}</label>
                  <input
                    type={f.type ?? 'text'}
                    className={inp}
                    value={(form as any)[f.key]}
                    onChange={e => setForm(p => ({ ...p, [f.key]: e.target.value }))}
                    placeholder={f.ph}
                  />
                </div>
              ))}

              {/* Framework */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">{t('framework')}</label>
                <select className={inp} value={form.framework} onChange={e => setForm(p => ({ ...p, framework: e.target.value }))}>
                  {Object.keys(FRAMEWORK_CONTROLS).map(fw => <option key={fw} value={fw}>{frameworkLabel(fw)}</option>)}
                  <option value="">{t('other')}</option>
                </select>
              </div>

              {/* Permissions */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-2">{t('permissionsLabel')}</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {PERMISSIONS.map(p => (
                    <label
                      key={p}
                      className={cn(
                        'flex items-center gap-2 px-3 py-2 rounded-xl border cursor-pointer text-xs font-medium',
                        form.permissions.includes(p)
                          ? 'bg-blue-50 border-blue-300 text-blue-700'
                          : 'bg-gray-50 border-gray-200 text-gray-500',
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={form.permissions.includes(p)}
                        onChange={e =>
                          setForm(pr => ({
                            ...pr,
                            permissions: e.target.checked
                              ? [...pr.permissions, p]
                              : pr.permissions.filter(x => x !== p),
                          }))
                        }
                        className="w-3.5 h-3.5"
                      />
                      {permissionLabel(p)}
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">{t('expiry')}</label>
                <input
                  type="date"
                  className={inp}
                  value={form.expiresAt}
                  onChange={e => setForm(p => ({ ...p, expiresAt: e.target.value }))}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">{t('notes')}</label>
                <textarea
                  className={inp + ' resize-none'}
                  rows={2}
                  value={form.notes}
                  onChange={e => setForm(p => ({ ...p, notes: e.target.value }))}
                  placeholder={t('notesPlaceholder')}
                />
              </div>

              <div className="flex gap-3">
                <button onClick={() => setShowNew(false)} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50">
                  {tCommon('cancel')}
                </button>
                <button
                  onClick={() => createMutation.mutate(form)}
                  disabled={!form.auditorName || !form.auditorEmail || createMutation.isPending}
                  className="flex-1 flex items-center justify-center gap-2 bg-gray-800 text-white py-2.5 rounded-xl text-sm font-semibold disabled:opacity-50 hover:bg-gray-900"
                >
                  {createMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Shield className="w-4 h-4" />}
                  {t('createAndInvite')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
    </ModuleGuard>
  );
}
