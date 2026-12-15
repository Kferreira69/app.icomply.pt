'use client';

import { useState, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { evidenceApi, projectsApi } from '@/lib/api';
import { Upload, FileText, X, CheckCircle, Clock, XCircle, Loader2, CheckCheck, Square, CheckSquare, Database, Download } from 'lucide-react';
import { EmptyState } from '@/components/ui/empty-state';
import { TableSkeleton } from '@/components/ui/table-skeleton';
import { HelpButton } from '@/components/help/HelpButton';
import { cn, formatDate, formatBytes, formatRelative, getStatusColor } from '@/lib/utils';
import { ModuleGuard } from '@/components/module-guard';
import { saveBlobResponse } from '@/lib/download';
import { usePermissions } from '@/hooks/use-permissions';
import { useOpenOnNew } from '@/hooks/use-open-on-new';
import { RecordGovernanceButton } from '@/components/governance/record-governance';

function StatusIcon({ status }: { status: string }) {
  if (status === 'APPROVED') return <CheckCircle className="w-4 h-4 text-green-500" />;
  if (status === 'REJECTED') return <XCircle className="w-4 h-4 text-red-500" />;
  return <Clock className="w-4 h-4 text-yellow-500" />;
}

function UploadModal({ onClose }: { onClose: () => void }) {
  const t = useTranslations('evidence');
  const tCommon = useTranslations('common');
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [projectId, setProjectId] = useState('');

  const { data: projectsData } = useQuery({
    queryKey: ['projects'],
    queryFn: () => projectsApi.list({ limit: 100 }).then(r => r.data),
  });
  const projects = projectsData?.data || [];

  const uploadMutation = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.append('file', file!);
      form.append('title', title);
      form.append('description', description);
      if (projectId) form.append('projectId', projectId);
      return evidenceApi.upload(form);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['evidence'] }); onClose(); },
  });

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-gray-900">{t('uploadEvidence')}</h3>
          <button onClick={onClose} aria-label={tCommon('close')} className="text-gray-400 hover:text-gray-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div
          onClick={() => fileRef.current?.click()}
          className={cn(
            'border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors mb-4',
            file ? 'border-primary bg-primary/5' : 'border-gray-300 hover:border-primary hover:bg-gray-50',
          )}
        >
          <input ref={fileRef} type="file" className="hidden" onChange={e => { if (e.target.files?.[0]) { setFile(e.target.files[0]); setTitle(prev => prev || e.target.files![0].name); }}} />
          {file ? (
            <>
              <FileText className="w-8 h-8 text-primary mx-auto mb-2" />
              <p className="text-sm font-medium text-gray-900">{file.name}</p>
              <p className="text-xs text-gray-500">{formatBytes(file.size)}</p>
            </>
          ) : (
            <>
              <Upload className="w-8 h-8 text-gray-400 mx-auto mb-2" />
              <p className="text-sm text-gray-600">{t('clickToSelect')}</p>
              <p className="text-xs text-gray-400">{t('fileTypes')}</p>
            </>
          )}
        </div>

        <div className="space-y-3 mb-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{tCommon('name')} *</label>
            <input value={title} onChange={e => setTitle(e.target.value)} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none" placeholder={t('titlePlaceholder')} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{tCommon('description')}</label>
            <textarea value={description} onChange={e => setDescription(e.target.value)} rows={2} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none resize-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('project')}</label>
            <select value={projectId} onChange={e => setProjectId(e.target.value)} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none">
              <option value="">{t('noProject')}</option>
              {projects.map((p: any) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex gap-3">
          <button onClick={onClose} className="flex-1 border border-gray-300 rounded-lg py-2 text-sm hover:bg-gray-50">{tCommon('cancel')}</button>
          <button
            onClick={() => uploadMutation.mutate()}
            disabled={!file || !title || uploadMutation.isPending}
            className="flex-1 bg-primary text-white rounded-lg py-2 text-sm font-medium hover:bg-primary/90 disabled:opacity-60 flex items-center justify-center gap-2"
          >
            {uploadMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
            {t('upload')}
          </button>
        </div>
      </div>
    </div>
  );
}

const STATUS_KEYS = ['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED'] as const;

export default function EvidencePage() {
  const t = useTranslations('evidence');
  const tCommon = useTranslations('common');
  const qc = useQueryClient();
  const [downloadFailed, setDownloadFailed] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulking, setBulking] = useState(false);
  const [bulkFailed, setBulkFailed] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['evidence', statusFilter],
    queryFn: () => evidenceApi.list({ status: statusFilter || undefined, limit: 50 }).then(r => r.data),
  });

  const evidences = data?.data || [];

  const { can } = usePermissions();
  const canWrite = can('evidence', 2);
  useOpenOnNew(canWrite, () => setShowUpload(true));

  // The counters are of every evidence, whatever the filter and the page of the list.
  const { data: counts } = useQuery({
    queryKey: ['evidence', 'counts'],
    queryFn: async () => Object.fromEntries(await Promise.all(
      STATUS_KEYS.map(async s => [s, (await evidenceApi.list({ status: s, limit: 1 })).data.total as number] as const),
    )),
  });

  const handleBulkStatus = async (status: string) => {
    if (!selected.size) return;
    setBulking(true);
    setBulkFailed(false);
    try {
      await evidenceApi.bulkStatus(Array.from(selected), status);
      qc.invalidateQueries({ queryKey: ['evidence'] });
      setSelected(new Set());
    } catch {
      setBulkFailed(true);
    } finally { setBulking(false); }
  };

  const download = async (id: string, fileName: string) => {
    setDownloadFailed(false);
    try {
      saveBlobResponse(await evidenceApi.download(id), fileName);
    } catch {
      setDownloadFailed(true);
    }
  };

  const toggleSelect = (id: string) => setSelected(p => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const selectAll = () => setSelected(new Set(evidences.map((e: any) => e.id)));
  const clearSelection = () => setSelected(new Set());

  return (
    <ModuleGuard moduleKey="evidence">
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
          className="border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-primary outline-none"
        >
          <option value="">{t('allStatuses')}</option>
          {STATUS_KEYS.map(s => (
            <option key={s} value={s}>{t(`status.${s}`)}</option>
          ))}
        </select>
        {canWrite && (
          <button
            onClick={() => setShowUpload(true)}
            className="flex items-center gap-2 bg-primary text-white px-4 py-2.5 rounded-lg text-sm font-medium hover:bg-primary/90"
          >
            <Upload className="w-4 h-4" /> {t('uploadEvidence')}
          </button>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {STATUS_KEYS.map(s => (
          <div key={s} className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 text-center">
            <p className="text-2xl font-bold text-gray-900">
              {counts?.[s] ?? '—'}
            </p>
            <p className="text-xs text-gray-500 mt-0.5">{t(`status.${s}`)}</p>
          </div>
        ))}
      </div>

      {/* Bulk action toolbar */}
      {canWrite && evidences.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 bg-white border border-gray-100 rounded-xl px-4 py-2.5 shadow-sm">
          <button onClick={selected.size === evidences.length ? clearSelection : selectAll} className="flex items-center gap-2 text-xs text-gray-500 hover:text-gray-700">
            {selected.size === evidences.length ? <CheckCheck className="w-4 h-4 text-primary" /> : <Square className="w-4 h-4" />}
            {selected.size === evidences.length ? t('deselect') : t('selectAll')}
          </button>
          {selected.size > 0 && (
            <>
              <span className="text-gray-300">|</span>
              <span className="text-xs text-primary font-medium">{t('selectedCount', { count: selected.size })}</span>
              <button onClick={() => handleBulkStatus('APPROVED')} disabled={bulking} className="flex items-center gap-1.5 text-xs bg-green-100 text-green-700 hover:bg-green-200 px-3 py-1.5 rounded-lg font-medium transition-colors disabled:opacity-50">
                {bulking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle className="w-3.5 h-3.5" />} {t('approve')}
              </button>
              <button onClick={() => handleBulkStatus('REJECTED')} disabled={bulking} className="flex items-center gap-1.5 text-xs bg-red-100 text-red-700 hover:bg-red-200 px-3 py-1.5 rounded-lg font-medium transition-colors disabled:opacity-50">
                <XCircle className="w-3.5 h-3.5" /> {t('reject')}
              </button>
              <button onClick={clearSelection} className="text-xs text-gray-400 hover:text-gray-600 ml-auto">{t('clear')}</button>
            </>
          )}
        </div>
      )}

      {downloadFailed && <p role="alert" className="text-sm text-red-600">{tCommon('downloadFailed')}</p>}
      {bulkFailed && <p role="alert" className="text-sm text-red-600">{t('bulkFailed')}</p>}

      {isLoading ? (
        <TableSkeleton rows={6} cols={7} />
      ) : evidences.length === 0 ? (
        <EmptyState
          icon={Database}
          title={t('emptyTitle')}
          description={t('emptyDesc')}
          actionLabel={t('uploadEvidence') as string}
          onAction={canWrite ? () => setShowUpload(true) : undefined}
        />
      ) : (
        <div className="relative bg-white rounded-xl border border-gray-100 shadow-sm overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100">
                <th className="px-4 py-3 w-8" />
                {[t('colFile'), t('colLinkedTo'), t('colStatus'), t('colUploadedBy'), t('colDate'), t('colSize')].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">{h}</th>
                ))}
                <th className="px-4 py-3 w-12"><span className="sr-only">{tCommon('download')}</span></th>
              </tr>
            </thead>
            <tbody>
              {evidences.map((e: any) => (
                <tr key={e.id} className={cn('border-b border-gray-100 hover:bg-gray-50 transition-colors', selected.has(e.id) && 'bg-blue-50')}>
                  <td className="px-4 py-3">
                    {canWrite && (
                      <button onClick={() => toggleSelect(e.id)} className="p-0.5">
                        {selected.has(e.id) ? <CheckSquare className="w-4 h-4 text-primary" /> : <Square className="w-4 h-4 text-gray-300" />}
                      </button>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <FileText className="w-4 h-4 text-gray-400 flex-shrink-0" />
                      <div>
                        <p className="text-sm font-medium text-gray-900">{e.title}</p>
                        <p className="text-xs text-gray-400">{e.fileName}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-500">
                    {e.project?.name || e.task?.title || e.control?.code || '—'}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <StatusIcon status={e.status} />
                      <span className={cn('text-xs px-2 py-0.5 rounded-full', getStatusColor(e.status))}>{t(`status.${e.status}`)}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-500">
                    {e.uploadedBy?.firstName} {e.uploadedBy?.lastName}
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-500">{formatRelative(e.createdAt)}</td>
                  <td className="px-4 py-3 text-xs text-gray-500">{formatBytes(e.fileSize)}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <RecordGovernanceButton entityId={e.id} entityName={e.title} approvalType="EVIDENCE" />
                    <button type="button" onClick={() => download(e.id, e.fileName)} title={tCommon('download')} aria-label={`${tCommon('download')}: ${e.fileName}`} className="p-1.5 rounded text-gray-500 hover:text-primary hover:bg-gray-100">
                      <Download className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showUpload && <UploadModal onClose={() => setShowUpload(false)} />}
      <HelpButton page="evidence" />
    </div>
    </ModuleGuard>
  );
}
