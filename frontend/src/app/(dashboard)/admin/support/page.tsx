'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { intlLocale } from '@/i18n/format';
import {
  Headphones, RefreshCw, Send,
  Building2, User, Tag, Flag, Lock, X,
  Paperclip, FileSpreadsheet,
} from 'lucide-react';
import { api } from '@/lib/api';
import { AttachmentDownload } from '@/components/support/AttachmentDownload';
import { useAuthStore } from '@/store/auth-store';

// ── Labels & colours ──────────────────────────────────────────

// labels are in the messages (namespace `adminSupport`)
const STATUS_COLORS: Record<string, string> = {
  OPEN: 'bg-blue-100 text-blue-700',
  IN_PROGRESS: 'bg-amber-100 text-amber-700',
  WAITING_USER: 'bg-purple-100 text-purple-700',
  RESOLVED: 'bg-green-100 text-green-700',
  CLOSED: 'bg-gray-100 text-gray-500',
};
const PRIORITY_COLORS: Record<string, string> = {
  LOW: 'text-gray-500',
  MEDIUM: 'text-blue-600',
  HIGH: 'text-orange-600',
  URGENT: 'text-red-600',
};
const CATEGORIES = ['ONBOARDING', 'TECHNICAL_ISSUE', 'BILLING', 'FEATURE_REQUEST', 'BUG_REPORT', 'SECURITY', 'OTHER'];

const STATUS_TABS = ['', 'OPEN', 'IN_PROGRESS', 'WAITING_USER', 'RESOLVED', 'CLOSED'];

// ── Types ─────────────────────────────────────────────────────

type TicketAttachment = {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
};

type Reply = {
  id: string;
  body: string;
  isInternal: boolean;
  createdAt: string;
  author: { firstName: string; lastName: string; role: string };
  attachments?: TicketAttachment[];
};

type Ticket = {
  id: string;
  ticketNumber: string;
  subject: string;
  description: string;
  status: string;
  priority: string;
  category: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
  user: { firstName: string; lastName: string; email: string };
  organization: { name: string };
  assignedTo?: { firstName: string; lastName: string };
  _count: { replies: number };
  replies?: Reply[];
  attachments?: TicketAttachment[];
};

type Stats = {
  open: number;
  inProgress: number;
  waitingUser: number;
  resolved: number;
  total: number;
};

// ── Helpers ───────────────────────────────────────────────────

function useFmtDate() {
  const locale = intlLocale(useLocale());
  return (d: string) => new Intl.DateTimeFormat(locale, {
    day: '2-digit', month: 'short',
    hour: '2-digit', minute: '2-digit',
  }).format(new Date(d));
}

// ── Attachment helpers ────────────────────────────────────────

function AttachmentZone({ attachments, onAdd, onRemove, inputId }: {
  attachments: File[];
  onAdd: (files: File[]) => void;
  onRemove: (index: number) => void;
  inputId: string;
}) {
  const tr = useTranslations('adminSupport');
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length) onAdd(files);
  };

  return (
    <div>
      <div
        onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`border-2 border-dashed rounded-lg p-2 text-center text-xs text-gray-400 cursor-pointer transition-colors ${isDragging ? 'border-blue-400 bg-blue-50' : 'border-gray-200 hover:border-gray-300'}`}
        onClick={() => document.getElementById(inputId)?.click()}
      >
        <Paperclip className="w-3.5 h-3.5 mx-auto mb-0.5" />
        {tr('attach')}
        <input
          id={inputId}
          type="file"
          multiple
          accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.zip"
          className="hidden"
          onChange={e => { const f = Array.from(e.target.files || []); if (f.length) onAdd(f); e.target.value = ''; }}
        />
      </div>
      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-1.5">
          {attachments.map((f, i) => (
            <div key={i} className="flex items-center gap-1 bg-gray-100 rounded px-1.5 py-0.5 text-xs">
              {f.type.startsWith('image/') ? (
                <img src={URL.createObjectURL(f)} className="w-6 h-6 object-cover rounded" alt="" />
              ) : (
                <FileSpreadsheet className="w-3 h-3 text-gray-500" />
              )}
              <span className="max-w-[80px] truncate">{f.name}</span>
              <button onClick={() => onRemove(i)} aria-label={tr('removeFile', { name: f.name })} className="text-gray-400 hover:text-red-500 ml-0.5">×</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AttachmentList({ attachments }: { attachments?: TicketAttachment[] }) {
  if (!attachments || attachments.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1 mt-1.5">
      {attachments.map(att => (
        <AttachmentDownload key={att.id} id={att.id} fileName={att.fileName} className="py-0.5" />
      ))}
    </div>
  );
}

// A refused file must not lose the reply that was already sent: returns the names that did not go.
const uploadAttachments = async (ticketId: string, files: File[], replyId?: string): Promise<string[]> => {
  const failed: string[] = [];
  for (const file of files) {
    const formData = new FormData();
    formData.append('file', file);
    try {
      await api.post(
        `/support-tickets/${ticketId}/attachments${replyId ? `?replyId=${replyId}` : ''}`,
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      );
    } catch {
      failed.push(file.name);
    }
  }
  return failed;
};

const apiMessage = (e: any): string | null => {
  const m = e?.response?.data?.message;
  return (Array.isArray(m) ? m.join('. ') : m) || null;
};

const handlePaste = (e: React.ClipboardEvent, onAdd: (files: File[]) => void) => {
  const items = Array.from(e.clipboardData.items);
  const imageItems = items.filter(item => item.type.startsWith('image/'));
  if (imageItems.length > 0) {
    e.preventDefault();
    const files = imageItems.map(item => item.getAsFile()).filter(Boolean) as File[];
    onAdd(files);
  }
};

// ── Page ──────────────────────────────────────────────────────

export default function AdminSupportPage() {
  const tr = useTranslations('adminSupport');
  const fmtDate = useFmtDate();
  const statusName = (v: string) => (STATUS_COLORS[v] ? tr(`status.${v}`) : v);
  const priorityName = (v: string) => (PRIORITY_COLORS[v] ? tr(`priority.${v}`) : v);
  const categoryName = (v: string) => (CATEGORIES.includes(v) ? tr(`category.${v}`) : v);
  const router = useRouter();
  const { user } = useAuthStore();

  const [stats, setStats] = useState<Stats | null>(null);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [page] = useState(1);
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [replyAttachments, setReplyAttachments] = useState<File[]>([]);
  const [isInternal, setIsInternal] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (statusFilter) params.set('status', statusFilter);
      const [statsRes, ticketsRes] = await Promise.all([
        api.get('/support-tickets/stats'),
        api.get(`/support-tickets?${params}`),
      ]);
      setStats(statsRes.data);
      setTickets(ticketsRes.data.data ?? []);
    } catch {
      router.push('/dashboard');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, page, router]);

  useEffect(() => {
    if (user && user.role !== 'SUPER_ADMIN' && user.role !== 'SUPPORT') router.push('/dashboard');
    else load();
  }, [user, load, router]);

  // Link in the new-ticket email: /admin/support?ticket=<id> opens that ticket straight away.
  useEffect(() => {
    if (!user || typeof window === 'undefined') return;
    const id = new URLSearchParams(window.location.search).get('ticket');
    if (id) api.get(`/support-tickets/${id}`).then(r => setSelectedTicket(r.data)).catch(() => undefined);
  }, [user]);

  const openTicket = async (ticket: Ticket) => {
    setActionError(null);
    try {
      const { data } = await api.get(`/support-tickets/${ticket.id}`);
      setSelectedTicket(data);
      setReplyBody('');
      setReplyAttachments([]);
      setIsInternal(false);
    } catch (e: any) {
      setActionError(apiMessage(e) ?? tr('actionError'));
    }
  };

  const sendReply = async () => {
    if (!selectedTicket || !replyBody.trim()) return;
    setSendingReply(true);
    setActionError(null);
    try {
      const { data: reply } = await api.post(`/support-tickets/${selectedTicket.id}/replies`, {
        body: replyBody,
        isInternal,
      });
      const failed = replyAttachments.length > 0 ? await uploadAttachments(selectedTicket.id, replyAttachments, reply.id) : [];
      const { data } = await api.get(`/support-tickets/${selectedTicket.id}`);
      setSelectedTicket(data);
      setReplyBody('');
      setReplyAttachments([]);
      load();
      if (failed.length > 0) setActionError(tr('attachmentsFailed', { files: failed.join(', ') }));
    } catch (e: any) {
      // what was typed stays in the box
      setActionError(apiMessage(e) ?? tr('actionError'));
    } finally {
      setSendingReply(false);
    }
  };

  // Tickets opened by the automated-test accounts can be cleaned up from here; real customers' tickets cannot be deleted.
  const isTestTicket = !!selectedTicket && /@icomply-test.pt$/i.test((selectedTicket as any).user?.email ?? '');
  const deleteTestTicket = async () => {
    if (!selectedTicket || !confirm(tr('confirmDeleteTest'))) return;
    setActionError(null);
    try {
      await api.delete(`/support-tickets/${selectedTicket.id}`);
      setSelectedTicket(null);
      load();
    } catch (e: any) {
      setActionError(apiMessage(e) ?? tr('actionError'));
    }
  };

  const updateStatus = async (status: string) => {
    if (!selectedTicket) return;
    setUpdatingStatus(true);
    setActionError(null);
    try {
      await api.patch(`/support-tickets/${selectedTicket.id}`, { status });
      const { data } = await api.get(`/support-tickets/${selectedTicket.id}`);
      setSelectedTicket(data);
      load();
    } catch (e: any) {
      setActionError(apiMessage(e) ?? tr('actionError'));
    } finally {
      setUpdatingStatus(false);
    }
  };

  // ── Render ─────────────────────────────────────────────────

  return (
    <div className="flex h-[calc(100vh-4rem)] overflow-hidden">
      {/* Left: ticket list */}
      <div className={`flex flex-col ${selectedTicket ? 'w-1/2 border-r border-gray-100' : 'w-full'} overflow-hidden`}>

        {/* Header */}
        <div className="p-6 border-b border-gray-100 shrink-0">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 bg-indigo-50 rounded-xl flex items-center justify-center">
                <Headphones className="w-5 h-5 text-indigo-600" />
              </div>
              <div>
                <h1 className="text-lg font-semibold text-gray-900">{tr('title')}</h1>
                <p className="text-xs text-gray-500">{tr('subtitle')}</p>
              </div>
            </div>
            <button
              onClick={load}
              className="flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-700 px-3 py-1.5 border border-gray-200 rounded-lg"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              {tr('refresh')}
            </button>
          </div>

          {/* Stats */}
          {stats && (
            <div className="grid grid-cols-4 gap-3 mb-4">
              {[
                { label: tr('tab.OPEN'), value: stats.open, color: 'text-blue-600', bg: 'bg-blue-50' },
                { label: tr('tab.IN_PROGRESS'), value: stats.inProgress, color: 'text-amber-600', bg: 'bg-amber-50' },
                { label: tr('tab.WAITING_USER'), value: stats.waitingUser, color: 'text-purple-600', bg: 'bg-purple-50' },
                { label: tr('tab.RESOLVED'), value: stats.resolved, color: 'text-green-600', bg: 'bg-green-50' },
              ].map(s => (
                <div key={s.label} className={`rounded-xl p-3 ${s.bg}`}>
                  <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
                  <p className="text-xs text-gray-500 mt-0.5">{s.label}</p>
                </div>
              ))}
            </div>
          )}

          {/* Filter tabs */}
          <div className="flex gap-1 flex-wrap">
            {STATUS_TABS.map(key => (
              <button
                key={key}
                onClick={() => setStatusFilter(key)}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                  statusFilter === key
                    ? 'bg-indigo-600 text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {tr(`tab.${key || 'ALL'}`)}
              </button>
            ))}
          </div>
        </div>

        {/* Table */}
        <div className="flex-1 overflow-auto">
          {loading ? (
            <div className="py-16 text-center text-sm text-gray-400">{tr('loading')}</div>
          ) : tickets.length === 0 ? (
            <div className="py-16 text-center text-sm text-gray-400">{tr('empty')}</div>
          ) : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-gray-50 border-b border-gray-100 z-10">
                <tr>
                  {[tr('colNumber'), tr('colOrgUser'), tr('colSubject'), tr('colPriority'), tr('colStatus'), tr('colReplies'), tr('colDate')].map(h => (
                    <th key={h} className="text-left text-xs font-medium text-gray-500 px-4 py-2.5">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {tickets.map(t => (
                  <tr
                    key={t.id}
                    onClick={() => openTicket(t)}
                    className={`cursor-pointer hover:bg-gray-50 transition-colors ${selectedTicket?.id === t.id ? 'bg-indigo-50' : ''}`}
                  >
                    <td className="px-4 py-3 font-mono text-xs text-gray-400">{t.ticketNumber}</td>
                    <td className="px-4 py-3">
                      <p className="text-xs font-medium text-gray-700">{t.organization?.name ?? '—'}</p>
                      <p className="text-xs text-gray-400">{t.user?.email}</p>
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      <p className="truncate text-gray-800">{t.subject}</p>
                      <p className="text-xs text-gray-400">{categoryName(t.category)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs font-semibold ${PRIORITY_COLORS[t.priority] ?? 'text-gray-500'}`}>
                        {priorityName(t.priority)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLORS[t.status] ?? 'bg-gray-100 text-gray-500'}`}>
                        {statusName(t.status)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500">{t._count?.replies ?? 0}</td>
                    <td className="px-4 py-3 text-xs text-gray-400">{fmtDate(t.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Right: ticket detail panel */}
      {selectedTicket && (
        <div className="w-1/2 flex flex-col overflow-hidden border-l border-gray-100">

          {/* Panel header */}
          <div className="p-4 border-b border-gray-100 shrink-0">
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-mono text-xs text-gray-400">{selectedTicket.ticketNumber}</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLORS[selectedTicket.status] ?? ''}`}>
                    {statusName(selectedTicket.status)}
                  </span>
                </div>
                <h2 className="text-sm font-semibold text-gray-900 truncate">{selectedTicket.subject}</h2>
                <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                  <span className="flex items-center gap-1 text-xs text-gray-500">
                    <Building2 className="w-3 h-3" />{selectedTicket.organization?.name}
                  </span>
                  <span className="flex items-center gap-1 text-xs text-gray-500">
                    <User className="w-3 h-3" />{selectedTicket.user?.firstName} {selectedTicket.user?.lastName}
                  </span>
                  <span className="flex items-center gap-1 text-xs text-gray-500">
                    <Tag className="w-3 h-3" />{categoryName(selectedTicket.category)}
                  </span>
                  <span className={`flex items-center gap-1 text-xs font-semibold ${PRIORITY_COLORS[selectedTicket.priority]}`}>
                    <Flag className="w-3 h-3" />{priorityName(selectedTicket.priority)}
                  </span>
                </div>
              </div>
              <button onClick={() => setSelectedTicket(null)} aria-label={tr('close')} className="text-gray-400 hover:text-gray-600 p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Status actions */}
          <div className="px-4 py-2.5 border-b border-gray-100 flex items-center gap-2 flex-wrap shrink-0 bg-gray-50">
            <span className="text-xs text-gray-500 mr-1">{tr('change')}</span>
            {isTestTicket && (
              <button onClick={deleteTestTicket} className="text-xs px-2.5 py-1 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 order-last ml-auto">
                {tr('deleteTest')}
              </button>
            )}
            {(['IN_PROGRESS', 'WAITING_USER', 'RESOLVED', 'CLOSED'] as const).map(s => (
              <button
                key={s}
                onClick={() => updateStatus(s)}
                disabled={updatingStatus || selectedTicket.status === s}
                className={`text-xs px-2.5 py-1 rounded-lg border transition-colors disabled:opacity-40 ${
                  selectedTicket.status === s
                    ? STATUS_COLORS[s] + ' border-transparent font-medium'
                    : 'border-gray-200 hover:bg-white bg-transparent'
                }`}
              >
                {statusName(s)}
              </button>
            ))}
          </div>

          {/* Description */}
          <div className="px-4 py-3 border-b border-gray-100 bg-gray-50 shrink-0">
            <p className="text-xs font-medium text-gray-500 mb-1.5">{tr('originalDescription')}</p>
            <p className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed">{selectedTicket.description}</p>
            <AttachmentList attachments={selectedTicket.attachments} />
            <p className="text-xs text-gray-400 mt-2">{fmtDate(selectedTicket.createdAt)}</p>
          </div>

          {/* Reply thread */}
          <div className="flex-1 overflow-auto p-4 space-y-3">
            {(selectedTicket.replies ?? []).length === 0 ? (
              <p className="text-xs text-gray-400 text-center py-4">{tr('noReplies')}</p>
            ) : (
              (selectedTicket.replies ?? []).map(r => (
                <div
                  key={r.id}
                  className={`rounded-xl p-3 text-sm ${
                    r.isInternal
                      ? 'bg-yellow-50 border border-yellow-200'
                      : ['SUPER_ADMIN', 'SUPPORT'].includes(r.author.role)
                      ? 'bg-indigo-50 border border-indigo-100'
                      : 'bg-white border border-gray-100'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                    <span className="font-semibold text-xs text-gray-700">
                      {r.author.firstName} {r.author.lastName}
                    </span>
                    {['SUPER_ADMIN', 'SUPPORT'].includes(r.author.role) && (
                      <span className="text-xs bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded font-medium">
                        {tr('supportBadge')}
                      </span>
                    )}
                    {r.isInternal && (
                      <span className="text-xs bg-yellow-100 text-yellow-700 px-1.5 py-0.5 rounded font-medium flex items-center gap-1">
                        <Lock className="w-2.5 h-2.5" /> {tr('internalNote')}
                      </span>
                    )}
                    <span className="text-xs text-gray-400 ml-auto">{fmtDate(r.createdAt)}</span>
                  </div>
                  <p className="text-gray-700 whitespace-pre-wrap leading-relaxed">{r.body}</p>
                  <AttachmentList attachments={r.attachments} />
                </div>
              ))
            )}
          </div>

          {/* Reply form */}
          <div className="p-4 border-t border-gray-100 shrink-0 space-y-2">
            <textarea
              value={replyBody}
              onChange={e => setReplyBody(e.target.value)}
              onPaste={e => handlePaste(e, files => setReplyAttachments(prev => [...prev, ...files]))}
              placeholder={isInternal ? tr('internalPlaceholder') : tr('replyPlaceholder')}
              rows={3}
              className={`w-full text-sm border rounded-xl px-3 py-2 resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                isInternal ? 'border-yellow-300 bg-yellow-50' : 'border-gray-200 bg-white'
              }`}
            />
            <AttachmentZone
              attachments={replyAttachments}
              onAdd={files => setReplyAttachments(prev => [...prev, ...files])}
              onRemove={i => setReplyAttachments(prev => prev.filter((_, idx) => idx !== i))}
              inputId="admin-reply-attachment-input"
            />
            {actionError && <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{actionError}</p>}
            <div className="flex items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs text-gray-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isInternal}
                  onChange={e => setIsInternal(e.target.checked)}
                  className="rounded border-gray-300"
                />
                <Lock className="w-3.5 h-3.5 text-yellow-600" />
                {tr('internalCheckbox')}
              </label>
              <button
                onClick={sendReply}
                disabled={sendingReply || !replyBody.trim()}
                className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-xs font-medium rounded-xl hover:bg-indigo-700 disabled:opacity-50 transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
                {sendingReply ? tr('sending') : isInternal ? tr('saveNote') : tr('sendReply')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
