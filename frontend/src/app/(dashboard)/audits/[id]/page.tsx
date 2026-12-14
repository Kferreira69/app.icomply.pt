'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { auditsApi, evidenceApi } from '@/lib/api';
import { errorMessage, saveBlobResponse } from '@/lib/download';
import {
  ArrowLeft, Plus, AlertTriangle, CheckCircle, Loader2, ClipboardList,
  BarChart2, FileText, ChevronDown, ChevronUp, Mail, X, Download,
  Activity,
} from 'lucide-react';
import { cn, formatDate, formatRelative } from '@/lib/utils';
import { format } from 'date-fns';
import { useForm } from 'react-hook-form';
import Link from 'next/link';
import { DocumentRequestDialog } from '@/components/audits/document-request-dialog';
import { ModuleGuard } from '@/components/module-guard';
import { usePermissions } from '@/hooks/use-permissions';
import { useAuditReport } from '@/components/audits/use-audit-report';
import { useParams } from 'next/navigation';
import { RecordGovernanceButton } from '@/components/governance/record-governance';

// ── Colour maps ──────────────────────────────────────────────────────────────

const SEVERITY_COLORS: Record<string, string> = {
  CRITICAL: 'bg-red-100 text-red-700',
  HIGH: 'bg-red-50 text-red-600',
  MAJOR: 'bg-orange-100 text-orange-700',
  MINOR: 'bg-yellow-100 text-yellow-700',
  OBSERVATION: 'bg-blue-100 text-blue-700',
};

const FINDING_STATUS_COLORS: Record<string, string> = {
  OPEN: 'bg-red-50 text-red-600',
  IN_PROGRESS: 'bg-yellow-50 text-yellow-700',
  RESOLVED: 'bg-green-50 text-green-700',
  CLOSED: 'bg-gray-100 text-gray-500',
};

// ── Progress tracker ─────────────────────────────────────────────────────────

// One step per status: a step no status leads to would never light up.
const AUDIT_STEPS = ['PLANNED', 'IN_PROGRESS', 'COMPLETED'] as const;

function getStepIndex(status: string) {
  const map: Record<string, number> = { PLANNED: 0, IN_PROGRESS: 1, COMPLETED: 2, CANCELLED: 2 };
  return map[status] ?? 0;
}

function ProgressTracker({ status }: { status: string }) {
  const t = useTranslations('audits');
  const current = getStepIndex(status);

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
      <h3 className="text-sm font-semibold text-gray-700 mb-5 flex items-center gap-2">
        <BarChart2 className="w-4 h-4 text-blue-500" />
        {t('progressTitle')}
      </h3>
      <div className="relative flex items-start justify-between">
        {/* track */}
        <div
          className="absolute top-4 h-0.5 bg-gray-200"
          style={{ left: `${50 / AUDIT_STEPS.length}%`, right: `${50 / AUDIT_STEPS.length}%` }}
        />
        <div
          className="absolute top-4 h-0.5 bg-blue-500 transition-all duration-500"
          style={{ left: `${50 / AUDIT_STEPS.length}%`, width: `${(current / AUDIT_STEPS.length) * 100}%` }}
        />
        {AUDIT_STEPS.map((step, idx) => {
          const done = idx < current;
          const active = idx === current;
          return (
            <div key={step} className="relative z-10 flex flex-col items-center gap-2 flex-1">
              <div
                className={cn(
                  'w-8 h-8 rounded-full flex items-center justify-center border-2 transition-all',
                  done ? 'bg-blue-500 border-blue-500 text-white' :
                  active ? 'bg-white border-blue-500 text-blue-600 ring-4 ring-blue-100' :
                  'bg-white border-gray-300 text-gray-400',
                )}
              >
                {done ? <CheckCircle className="w-4 h-4" /> : <span className="text-xs font-bold">{idx + 1}</span>}
              </div>
              <div className="text-center max-w-[90px]">
                <p className={cn('text-xs font-semibold leading-tight', active ? 'text-blue-600' : done ? 'text-gray-700' : 'text-gray-400')}>
                  {t(`steps.${step}`)}
                </p>
                <p className={cn('text-xs mt-0.5 leading-tight hidden lg:block', active ? 'text-blue-400' : 'text-gray-400')}>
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

// ── Evidence checklist ───────────────────────────────────────────────────────

type EvidenceStatus = 'AVAILABLE' | 'EXPIRING' | 'MISSING' | 'IN_REVIEW';

const GENERIC_CONTROLS = [
  { key: 'infoSec', match: 'Políticas de Segurança da Informação' }, // i18n-ignore
  { key: 'access', match: 'Controlo de Acessos e Autenticação' }, // i18n-ignore
  { key: 'risk', match: 'Gestão de Riscos e Vulnerabilidades' }, // i18n-ignore
  { key: 'continuity', match: 'Continuidade de Negócio / BCP' }, // i18n-ignore
  { key: 'incident', match: 'Gestão de Incidentes e Resposta' }, // i18n-ignore
  { key: 'legal', match: 'Conformidade Legal e Regulatória' }, // i18n-ignore
  { key: 'training', match: 'Formação e Consciencialização' }, // i18n-ignore
  { key: 'logs', match: 'Registos e Logs de Auditoria' }, // i18n-ignore
];

function mapEvidenceStatus(ev: any): EvidenceStatus {
  if (!ev) return 'MISSING';
  const s: string = ev.status ?? '';
  if (s === 'IN_REVIEW' || s === 'PENDING_REVIEW') return 'IN_REVIEW';
  if (s === 'APPROVED' || s === 'ACTIVE' || s === 'VALID') {
    const exp = ev.expiresAt ? new Date(ev.expiresAt) : null;
    if (exp && Math.ceil((exp.getTime() - Date.now()) / 86400000) <= 30) return 'EXPIRING';
    return 'AVAILABLE';
  }
  if (s === 'EXPIRED') return 'EXPIRING';
  return 'MISSING';
}

const EVIDENCE_STATUS_STYLES: Record<EvidenceStatus, string> = {
  AVAILABLE: 'bg-green-50 text-green-700 border-green-200',
  EXPIRING: 'bg-amber-50 text-amber-700 border-amber-200',
  MISSING: 'bg-red-50 text-red-700 border-red-200',
  IN_REVIEW: 'bg-blue-50 text-blue-700 border-blue-200',
};

type EvidenceFilter = 'ALL' | EvidenceStatus;

// The rows of the checklist, for the screen and for the exported file.
function checklistItems(evidenceList: any[]) {
  return GENERIC_CONTROLS.map(({ key, match: ctrl }) => {
    const ev = evidenceList.find((e: any) =>
      (e.title ?? '').toLowerCase().includes(ctrl.split(' ')[0].toLowerCase()) ||
      (e.controlCode ?? '').toLowerCase().includes(ctrl.split(' ')[0].toLowerCase()),
    );
    return { control: key, evidence: ev, status: mapEvidenceStatus(ev) };
  });
}

// Quoted, and never read as a formula by a spreadsheet.
const csvCell = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;

function EvidenceChecklist({ audit, evidenceList }: { audit: any; evidenceList: any[] }) {
  const t = useTranslations('audits');
  const { can } = usePermissions();
  const canRequest = can('audits', 2);
  const [filter, setFilter] = useState<EvidenceFilter>('ALL');
  const [requesting, setRequesting] = useState<string | null>(null);

  const items = checklistItems(evidenceList);

  const available = items.filter(i => i.status === 'AVAILABLE').length;
  const pct = Math.round((available / items.length) * 100);
  const filtered = filter === 'ALL' ? items : items.filter(i => i.status === filter);

  const FILTERS: { key: EvidenceFilter; label: string; count: number }[] = [
    { key: 'ALL', label: t('evidenceFilter.ALL'), count: items.length },
    { key: 'AVAILABLE', label: t('evidenceFilter.AVAILABLE'), count: items.filter(i => i.status === 'AVAILABLE').length },
    { key: 'MISSING', label: t('evidenceFilter.MISSING'), count: items.filter(i => i.status === 'MISSING').length },
    { key: 'EXPIRING', label: t('evidenceFilter.EXPIRING'), count: items.filter(i => i.status === 'EXPIRING').length },
  ];

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="p-5 border-b border-gray-100">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-gray-700 flex items-center gap-2">
            <FileText className="w-4 h-4 text-green-500" />
            {t('evidenceChecklist')}
          </h3>
          <span className="text-xs text-gray-500 font-medium">{t('availableCount', { available, total: items.length })}</span>
        </div>

        {/* Progress bar */}
        <div className="h-2 bg-gray-100 rounded-full overflow-hidden mb-3">
          <div
            className={cn('h-2 rounded-full transition-all', pct >= 80 ? 'bg-green-500' : pct >= 50 ? 'bg-amber-400' : 'bg-red-400')}
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className="text-xs text-gray-400 mb-3">{t('availablePct', { pct })}</p>

        {/* Filter tabs */}
        <div className="flex gap-1.5 flex-wrap">
          {FILTERS.map(f => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={cn(
                'text-xs px-2.5 py-1 rounded-full border font-medium transition-colors',
                filter === f.key ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300',
              )}
            >
              {f.label} <span className="opacity-70">({f.count})</span>
            </button>
          ))}
        </div>
      </div>

      <div className="divide-y divide-gray-50 max-h-72 overflow-y-auto">
        {filtered.map(({ control, evidence: ev, status }) => {
          return (
            <div key={control} className="flex items-center gap-3 px-5 py-3 hover:bg-gray-50">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-800 truncate">{t(`genericControls.${control}`)}</p>
                {ev?.title && <p className="text-xs text-gray-400 truncate">{ev.title}</p>}
              </div>
              <span className={cn('text-xs px-2 py-0.5 rounded-full border flex-shrink-0', EVIDENCE_STATUS_STYLES[status])}>
                {t(`evidenceStatus.${status}`)}
              </span>
              {status === 'MISSING' && canRequest && (
                <button
                  onClick={() => setRequesting(control)}
                  className="text-xs bg-orange-50 text-orange-600 hover:bg-orange-100 border border-orange-200 px-2.5 py-1 rounded-xl font-medium flex-shrink-0"
                >
                  {t('requestEvidence')}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {requesting && (
        <DocumentRequestDialog
          title={t('requestEvidenceTitle')}
          auditId={audit.id}
          initialDocs={t(`genericControls.${requesting}`)}
          onClose={() => setRequesting(null)}
        />
      )}
    </div>
  );
}

// ── Auditor actions panel ────────────────────────────────────────────────────

function ActionsPanel({ audit, canWrite, onStatusChange }: { audit: any; canWrite: boolean; onStatusChange: (s: string) => void }) {
  // Writing a report asks for write access to Reports: without it the button would only fail.
  const { can } = usePermissions();
  const t = useTranslations('audits');
  const tCommon = useTranslations('common');
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [showConfirmClose, setShowConfirmClose] = useState(false);
  const { generate: handleGenerateReport, isGenerating } = useAuditReport(audit.id);

  const handleExportChecklist = async () => {
    try {
      // Asked for here: the checklist section may never have been opened.
      const { data } = await evidenceApi.list({ limit: 100 });
      const rows = [
        [t('csvControl'), t('csvStatus'), t('csvEvidence')],
        ...checklistItems(data?.data ?? data ?? []).map(i => [
          t(`genericControls.${i.control}`),
          t(`evidenceStatus.${i.status}`).replace(/^[^\p{L}]+/u, ''), // without the screen's emoji
          i.evidence?.title ?? '',
        ]),
      ];
      // The BOM makes Excel read the accents.
      const blob = new Blob(['\uFEFF', rows.map(r => r.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8;' });
      saveBlobResponse({ data: blob, headers: {} } as any, `checklist-${audit.id}.csv`);
    } catch (e) {
      alert((await errorMessage(e)) ?? t('checklistFailed'));
    }
  };

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
      <h3 className="text-sm font-semibold text-gray-700 mb-4">{t('auditorActions')}</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {can('reports', 2) && (
          <button
            onClick={handleGenerateReport}
            disabled={isGenerating}
            className="flex items-center gap-3 px-4 py-3 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-xl text-sm font-medium transition-colors text-left disabled:opacity-60"
          >
            {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4 flex-shrink-0" />}
            <span>{t('generateReport')}</span>
            <span className="ml-auto text-xs text-blue-400">PDF</span>
          </button>
        )}

        <button
          onClick={handleExportChecklist}
          className="flex items-center gap-3 px-4 py-3 bg-green-50 hover:bg-green-100 text-green-700 rounded-xl text-sm font-medium transition-colors text-left"
        >
          <BarChart2 className="w-4 h-4 flex-shrink-0" />
          <span>{t('exportChecklist')}</span>
          <span className="ml-auto text-xs text-green-400">CSV</span>
        </button>

        {canWrite && (
          <button
            onClick={() => setShowRequestForm(true)}
            className="flex items-center gap-3 px-4 py-3 bg-amber-50 hover:bg-amber-100 text-amber-700 rounded-xl text-sm font-medium transition-colors text-left"
          >
            <Mail className="w-4 h-4 flex-shrink-0" />
            <span>{t('requestDocs')}</span>
          </button>
        )}

        {canWrite && audit.status !== 'COMPLETED' && audit.status !== 'CANCELLED' && (
          <button
            onClick={() => setShowConfirmClose(true)}
            className="flex items-center gap-3 px-4 py-3 bg-gray-50 hover:bg-green-50 text-gray-600 hover:text-green-700 rounded-xl text-sm font-medium transition-colors text-left"
          >
            <CheckCircle className="w-4 h-4 flex-shrink-0" />
            <span>{t('markCompleted')}</span>
          </button>
        )}
      </div>

      {showRequestForm && (
        <DocumentRequestDialog title={t('requestDocsTitle')} auditId={audit.id} onClose={() => setShowRequestForm(false)} />
      )}

      {/* Confirm close */}
      {showConfirmClose && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 text-center">
            <div className="w-14 h-14 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
              <CheckCircle className="w-7 h-7 text-green-600" />
            </div>
            <h3 className="text-base font-bold text-gray-900 mb-2">{t('markCompletedTitle')}</h3>
            <p className="text-sm text-gray-500 mb-6">
              {t.rich('confirmCloseText', { title: audit.title, b: chunks => <strong>{chunks}</strong> })}
            </p>
            <div className="flex gap-3">
              <button onClick={() => setShowConfirmClose(false)} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50">{tCommon('cancel')}</button>
              <button
                onClick={() => { onStatusChange('COMPLETED'); setShowConfirmClose(false); }}
                className="flex-1 bg-green-600 text-white py-2.5 rounded-xl text-sm font-semibold hover:bg-green-700"
              >
                {tCommon('confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Document requests sent from this audit ───────────────────────────────────

const REQUEST_STATUS_STYLES: Record<string, string> = {
  PENDING: 'bg-gray-100 text-gray-600',
  SENT: 'bg-green-50 text-green-700',
  NOT_SENT: 'bg-amber-50 text-amber-700',
  FAILED: 'bg-red-50 text-red-600',
};

function DocumentRequestsPanel({ auditId }: { auditId: string }) {
  const t = useTranslations('audits');
  const { data, isLoading, isError } = useQuery({
    queryKey: ['audit-document-requests', auditId],
    queryFn: () => auditsApi.documentRequests(auditId).then(r => r.data as any[]),
  });

  if (isLoading) return <Loader2 className="w-5 h-5 animate-spin text-primary mx-auto my-4" />;
  if (isError) return <p role="alert" className="text-sm text-red-600">{t('requestsLoadError')}</p>;
  if (!data?.length) return <p className="text-sm text-gray-400 text-center py-4">{t('requestsEmpty')}</p>;

  return (
    <ul className="divide-y divide-gray-50">
      {data.map(r => (
        <li key={r.id} className="py-3 flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-gray-800 break-words">{r.recipientEmail}</p>
            <p className="text-sm text-gray-600 whitespace-pre-line break-words">{r.documents}</p>
            <p className="text-xs text-gray-400 mt-1">
              {t('requestedBy', { name: r.requestedByName })} · {formatDate(r.createdAt)}
              {r.deadline && <> · {t('deadline')}: {formatDate(r.deadline)}</>}
            </p>
          </div>
          <span className={cn('text-xs px-2 py-0.5 rounded-full flex-shrink-0', REQUEST_STATUS_STYLES[r.status] ?? REQUEST_STATUS_STYLES.PENDING)}>
            {t.has(`requestStatus.${r.status}`) ? t(`requestStatus.${r.status}`) : r.status}
          </span>
        </li>
      ))}
    </ul>
  );
}

// ── Audit timeline / activity log ────────────────────────────────────────────

function AuditTimeline({ audit }: { audit: any }) {
  const t = useTranslations('audits');
  const typeLabel = (v: string) => (t.has(`type.${v}`) ? t(`type.${v}`) : v);
  const severityLabel = (v: string) => (t.has(`severity.${v}`) ? t(`severity.${v}`) : v);
  const events: Array<{ ts: string; icon: string; label: string; detail?: string; color: string }> = [];

  if (audit.createdAt) {
    events.push({ ts: audit.createdAt, icon: '📋', label: t('eventCreated'), detail: audit.type && typeLabel(audit.type), color: 'bg-blue-100' });
  }
  if (audit.startDate) {
    const toCome = audit.startDate.slice(0, 10) > format(new Date(), 'yyyy-MM-dd');
    events.push({ ts: audit.startDate, icon: '▶️', label: t(toCome ? 'eventScheduled' : 'eventStarted'), color: 'bg-green-100' });
  }

  (audit.findings ?? []).forEach((f: any) => {
    events.push({
      ts: f.createdAt,
      icon: f.severity === 'CRITICAL' ? '🔴' : f.severity === 'MAJOR' ? '🟠' : '🟡',
      label: t('eventFinding', { title: f.title }),
      detail: f.severity && severityLabel(f.severity),
      color: f.severity === 'CRITICAL' ? 'bg-red-100' : 'bg-orange-100',
    });
    if (f.status === 'RESOLVED') {
      events.push({ ts: f.updatedAt ?? f.createdAt, icon: '✅', label: t('eventFindingResolved', { title: f.title }), color: 'bg-green-100' });
    }
  });

  if (audit.updatedAt && audit.updatedAt !== audit.createdAt) {
    events.push({ ts: audit.updatedAt, icon: '✏️', label: t('eventUpdated'), color: 'bg-gray-100' });
  }
  if (audit.completedAt) {
    events.push({ ts: audit.completedAt, icon: '🏁', label: t('eventCompleted'), color: 'bg-green-100' });
  }

  events.sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime());

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
      <h3 className="text-sm font-semibold text-gray-700 mb-4 flex items-center gap-2">
        <Activity className="w-4 h-4 text-purple-500" />
        {t('timeline')}
      </h3>
      {events.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-6">{t('noEvents')}</p>
      ) : (
        <div className="relative">
          {/* vertical line */}
          <div className="absolute left-4 top-2 bottom-2 w-0.5 bg-gray-100" />
          <div className="space-y-4">
            {events.map((ev, idx) => (
              <div key={idx} className="flex gap-3 items-start pl-2">
                <div className={cn('w-6 h-6 rounded-full flex items-center justify-center text-xs flex-shrink-0 relative z-10', ev.color)}>
                  {ev.icon}
                </div>
                <div className="flex-1 min-w-0 pt-0.5">
                  <p className="text-sm font-medium text-gray-800 leading-tight">{ev.label}</p>
                  {ev.detail && <p className="text-xs text-gray-400">{ev.detail}</p>}
                </div>
                <time className="text-xs text-gray-400 flex-shrink-0 pt-0.5">{formatRelative(ev.ts)}</time>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── New Finding modal ────────────────────────────────────────────────────────

function NewFindingModal({ auditId, onClose }: { auditId: string; onClose: () => void }) {
  const t = useTranslations('audits');
  const tCommon = useTranslations('common');
  const qc = useQueryClient();
  const { register, handleSubmit } = useForm();

  const createMutation = useMutation({
    mutationFn: (data: any) => auditsApi.createFinding(auditId, { ...data, dueDate: data.dueDate || undefined }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['audit', auditId] }); onClose(); },
  });

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-gray-900">{t('newFinding')}</h3>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-lg"><X className="w-4 h-4 text-gray-500" /></button>
        </div>
        <form onSubmit={handleSubmit(d => createMutation.mutate(d))} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('fieldTitle')} *</label>
            <input
              {...register('title', { required: true })}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none"
              placeholder={t('findingTitlePlaceholder')}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('fieldDescription')}</label>
            <textarea
              {...register('description')}
              rows={3}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none resize-none"
              placeholder={t('findingDetailPlaceholder')}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('fieldSeverity')}</label>
              <select {...register('severity')} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none">
                <option value="OBSERVATION">{t('severity.OBSERVATION')}</option>
                <option value="MINOR">{t('severity.MINOR')}</option>
                <option value="MAJOR">{t('severity.MAJOR')}</option>
                <option value="CRITICAL">{t('severity.CRITICAL')}</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('resolutionDeadline')}</label>
              <input {...register('dueDate')} type="date" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('evidenceReference')}</label>
            <input
              {...register('evidence')}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none"
              placeholder={t('evidenceReferencePlaceholder')}
            />
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="flex-1 border border-gray-300 rounded-lg py-2 text-sm hover:bg-gray-50">{tCommon('cancel')}</button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="flex-1 bg-primary text-white rounded-lg py-2 text-sm font-medium hover:bg-primary/90 disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {createMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              {t('registerFinding')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Main page ────────────────────────────────────────────────────────────────

type SectionKey = 'progress' | 'evidence' | 'actions' | 'requests' | 'timeline';

export default function AuditDetailPage() {
  return (
    <ModuleGuard moduleKey="audits">
      <AuditDetail />
    </ModuleGuard>
  );
}

function AuditDetail() {
  const t = useTranslations('audits');
  const { can } = usePermissions();
  const canWrite = can('audits', 2);
  const { id } = useParams<{ id: string }>();
  const [showNewFinding, setShowNewFinding] = useState(false);
  const [expandedSections, setExpandedSections] = useState<Set<SectionKey>>(
    new Set(['progress']),
  );
  const qc = useQueryClient();

  const { data: audit, isLoading, error } = useQuery({
    queryKey: ['audit', id],
    queryFn: () => auditsApi.getOne(id).then(r => r.data),
  });

  const { data: evidenceData } = useQuery({
    queryKey: ['evidence'],
    queryFn: () => evidenceApi.list({ limit: 100 }).then(r => r.data),
    enabled: expandedSections.has('evidence'),
  });

  const evidenceList = (evidenceData?.data ?? evidenceData ?? []) as any[];

  const updateStatusMutation = useMutation({
    mutationFn: (status: string) => auditsApi.update(id, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['audit', id] }),
  });

  const updateFindingMutation = useMutation({
    mutationFn: ({ findingId, status }: { findingId: string; status: string }) =>
      auditsApi.updateFinding(findingId, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['audit', id] }),
  });

  const toggleSection = (key: SectionKey) => {
    setExpandedSections(prev => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!audit) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-center gap-3">
        <AlertTriangle className="w-8 h-8 text-gray-400" />
        <p className="text-gray-600">{t((error as any)?.response?.status === 404 ? 'notFound' : 'loadError')}</p>
        <Link href="/audits" className="text-sm text-primary hover:underline">{t('backToList')}</Link>
      </div>
    );
  }

  const findings = audit.findings ?? [];
  const openFindings = findings.filter((f: any) => f.status === 'OPEN').length;
  const criticalFindings = findings.filter((f: any) => f.severity === 'CRITICAL').length;

  const sections: Array<{ key: SectionKey; label: string; icon: React.ComponentType<any>; iconColor: string }> = [
    { key: 'progress', label: t('progressTitle'), icon: BarChart2, iconColor: 'text-blue-500' },
    { key: 'evidence', label: t('evidenceChecklist'), icon: FileText, iconColor: 'text-green-500' },
    { key: 'actions', label: t('auditorActions'), icon: ClipboardList, iconColor: 'text-amber-500' },
    { key: 'requests', label: t('requestsTitle'), icon: Mail, iconColor: 'text-orange-500' },
    { key: 'timeline', label: t('timeline'), icon: Activity, iconColor: 'text-purple-500' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <Link href="/audits" className="text-gray-400 hover:text-gray-600">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-xl font-bold text-gray-900">{audit.title}</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              {t.has(`type.${audit.type}`) ? t(`type.${audit.type}`) : audit.type} · {audit.project?.name ?? t('noProject')}
              {audit.startDate && <> · {formatDate(audit.startDate)}</>}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <RecordGovernanceButton variant="text" entityId={audit.id} entityName={audit.title} approvalType="AUDIT" raciType="AUDIT" />
          {canWrite ? (
            <>
              <select
                value={audit.status}
                onChange={e => updateStatusMutation.mutate(e.target.value)}
                className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none"
              >
                <option value="PLANNED">{t('status.PLANNED')}</option>
                <option value="IN_PROGRESS">{t('status.IN_PROGRESS')}</option>
                <option value="COMPLETED">{t('status.COMPLETED')}</option>
                <option value="CANCELLED">{t('status.CANCELLED')}</option>
              </select>
              <button
                onClick={() => setShowNewFinding(true)}
                className="flex items-center gap-2 bg-primary text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-primary/90"
              >
                <Plus className="w-4 h-4" /> {t('registerFinding')}
              </button>
            </>
          ) : (
            <span className="text-sm px-3 py-1 rounded-full bg-gray-100 text-gray-700">{t(`status.${audit.status}`)}</span>
          )}
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: t('totalFindings'), value: findings.length, icon: ClipboardList, color: 'text-gray-600', bg: 'bg-gray-50' },
          { label: t('openCount'), value: openFindings, icon: AlertTriangle, color: 'text-red-600', bg: 'bg-red-50' },
          { label: t('criticalCount'), value: criticalFindings, icon: AlertTriangle, color: 'text-orange-600', bg: 'bg-orange-50' },
          { label: t('resolvedCount'), value: findings.filter((f: any) => f.status === 'RESOLVED').length, icon: CheckCircle, color: 'text-green-600', bg: 'bg-green-50' },
        ].map(c => (
          <div key={c.label} className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
            <div className="flex items-center gap-3">
              <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center', c.bg)}>
                <c.icon className={cn('w-4 h-4', c.color)} />
              </div>
              <div>
                <p className="text-xl font-bold text-gray-900">{c.value}</p>
                <p className="text-xs text-gray-500">{c.label}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Scope */}
      {audit.scope && (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
          <h3 className="text-sm font-semibold text-gray-700 mb-2">{t('scope')}</h3>
          <p className="text-sm text-gray-600">{audit.scope}</p>
        </div>
      )}

      {/* ── Expandable enhancement sections ──────────────────────────────── */}
      <div className="space-y-3">
        {sections.map(({ key, label, icon: Icon, iconColor }) => (
          <div key={key} className="rounded-xl border border-gray-100 shadow-sm overflow-hidden">
            <button
              onClick={() => toggleSection(key)}
              className="w-full flex items-center justify-between px-5 py-3.5 bg-white hover:bg-gray-50 transition-colors"
            >
              <span className="flex items-center gap-2 text-sm font-semibold text-gray-700">
                <Icon className={cn('w-4 h-4', iconColor)} />
                {label}
              </span>
              {expandedSections.has(key) ? (
                <ChevronUp className="w-4 h-4 text-gray-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-gray-400" />
              )}
            </button>

            {expandedSections.has(key) && (
              <div className="border-t border-gray-100 p-4">
                {key === 'progress' && <ProgressTracker status={audit.status} />}
                {key === 'evidence' && <EvidenceChecklist audit={audit} evidenceList={evidenceList} />}
                {key === 'actions' && (
                  <ActionsPanel audit={audit} canWrite={canWrite} onStatusChange={s => updateStatusMutation.mutate(s)} />
                )}
                {key === 'requests' && <DocumentRequestsPanel auditId={audit.id} />}
                {key === 'timeline' && <AuditTimeline audit={audit} />}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Findings table */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-700">{t('findingsAndNc')}</h3>
          {findings.length > 0 && (
            <span className="text-xs text-gray-400">{t(findings.length === 1 ? 'findingCount' : 'findingCountPlural', { n: findings.length })}</span>
          )}
        </div>
        {findings.length === 0 ? (
          <div className="text-center py-12 text-gray-400">
            <CheckCircle className="w-8 h-8 mx-auto mb-2" />
            <p className="text-sm">{t('noFindingsRecorded')}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100">
                  {[t('fieldTitle'), t('fieldSeverity'), t('colStatus'), t('deadline'), t('colOwner')].map(h => (
                    <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {findings.map((f: any) => (
                  <tr key={f.id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="px-4 py-3">
                      <p className="text-sm font-medium text-gray-900">{f.title}</p>
                      {f.description && <p className="text-xs text-gray-400 mt-0.5 line-clamp-1">{f.description}</p>}
                    </td>
                    <td className="px-4 py-3">
                      <span className={cn('text-xs px-2 py-1 rounded-full font-medium', SEVERITY_COLORS[f.severity] ?? 'bg-gray-100 text-gray-600')}>
                        {t.has(`severity.${f.severity}`) ? t(`severity.${f.severity}`) : f.severity}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {canWrite ? (
                        <select
                          value={f.status}
                          onChange={e => updateFindingMutation.mutate({ findingId: f.id, status: e.target.value })}
                          className={cn('text-xs px-2 py-1 rounded-full font-medium border-0 cursor-pointer', FINDING_STATUS_COLORS[f.status])}
                        >
                          <option value="OPEN">{t('findingStatus.OPEN')}</option>
                          <option value="IN_PROGRESS">{t('status.IN_PROGRESS')}</option>
                          <option value="RESOLVED">{t('findingStatus.RESOLVED')}</option>
                          <option value="CLOSED">{t('findingStatus.CLOSED')}</option>
                        </select>
                      ) : (
                        <span className={cn('text-xs px-2 py-1 rounded-full font-medium', FINDING_STATUS_COLORS[f.status])}>
                          {t.has(`findingStatus.${f.status}`) ? t(`findingStatus.${f.status}`) : f.status}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500">
                      {f.dueDate ? formatDate(f.dueDate) : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-600">
                      {f.assignee ? `${f.assignee.firstName} ${f.assignee.lastName}` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showNewFinding && <NewFindingModal auditId={id} onClose={() => setShowNewFinding(false)} />}
    </div>
  );
}
