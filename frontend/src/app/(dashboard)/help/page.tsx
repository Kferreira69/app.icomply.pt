'use client';

import Link from 'next/link';
import { useState, useMemo, useEffect } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  Mail, BookOpen, MessageCircle, FileText,
  ChevronRight, ExternalLink, Phone, Clock,
  Play, CheckCircle2, ArrowRight, Shield,
  Users, BarChart3, AlertTriangle, Target,
  Search, X, Laptop, Settings, Key, Database,
  Lock, HelpCircle, Layers, Globe,
  Headphones, Send, RefreshCw, ArrowLeft,
  AlertCircle, Paperclip, FileSpreadsheet,
} from 'lucide-react';
import { api } from '@/lib/api';
import { AttachmentDownload } from '@/components/support/AttachmentDownload';
import { getFaq, getKbCategories } from '@/lib/content/help-kb';
import { intlLocale } from '@/i18n/format';


// Titles and texts come from the `helpPage` messages; only keys, links and styles live here.

// ── Getting Started steps ─────────────────────────────────────
const STEPS = [
  { key: 'diagnostic', icon: Target, color: 'bg-blue-100 text-blue-700', href: '/diagnostic' },
  { key: 'risks', icon: AlertTriangle, color: 'bg-orange-100 text-orange-700', href: '/risks' },
  { key: 'policies', icon: FileText, color: 'bg-green-100 text-green-700', href: '/policies' },
  { key: 'iguard', icon: Shield, color: 'bg-purple-100 text-purple-700', href: '/iguard/install' },
  { key: 'team', icon: Users, color: 'bg-pink-100 text-pink-700', href: '/settings/users' },
  { key: 'reports', icon: BarChart3, color: 'bg-indigo-100 text-indigo-700', href: '/reports' },
];

// ── Video guides ──────────────────────────────────────────────
// A guide only offers play and its duration once it has the address of a recording.
const VIDEOS: { duration: string; id: number; url?: string }[] = [
  { duration: '3:42', id: 1 },
  { duration: '5:15', id: 2 },
  { duration: '6:30', id: 3 },
  { duration: '2:50', id: 4 },
  { duration: '3:10', id: 5 },
  { duration: '4:20', id: 6 },
];

const RESOURCES = [
  { key: 'iguardDocs', href: '/docs/iguard', icon: FileText, external: false },
  { key: 'apiDocs', href: '/docs/api', icon: BookOpen, external: false },
  { key: 'academy', href: '/academy', icon: BookOpen, external: false },
  { key: 'trust', href: '/trust', icon: Shield, external: false },
];

// ── Support Tickets ───────────────────────────────────────────

// Values sent to / received from the API; labels are `helpPage.ticket*.<value>`.
const TICKET_CATEGORIES = [
  'ONBOARDING', 'TECHNICAL_ISSUE', 'BILLING', 'FEATURE_REQUEST', 'BUG_REPORT', 'SECURITY', 'OTHER',
];
const TICKET_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
const TICKET_STATUS_COLORS: Record<string, string> = {
  OPEN: 'bg-blue-100 text-blue-700',
  IN_PROGRESS: 'bg-amber-100 text-amber-700',
  WAITING_USER: 'bg-orange-100 text-orange-700',
  RESOLVED: 'bg-green-100 text-green-700',
  CLOSED: 'bg-gray-100 text-gray-600',
};

/** Label of a ticket code; an unknown code is shown as it is. */
function useTicketLabels() {
  const t = useTranslations('helpPage');
  return {
    category: (v: string) => (TICKET_CATEGORIES.includes(v) ? t(`ticketCategory.${v}`) : v),
    priority: (v: string) => (TICKET_PRIORITIES.includes(v) ? t(`ticketPriority.${v}`) : v),
    status: (v: string) => (v in TICKET_STATUS_COLORS ? t(`ticketStatus.${v}`) : v),
  };
}

type TicketAttachment = {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
};

type TicketReply = {
  id: string;
  body: string;
  isInternal: boolean;
  createdAt: string;
  author: { firstName: string; lastName: string; role: string };
  attachments?: TicketAttachment[];
};

type TicketDetail = {
  id: string;
  ticketNumber: string;
  subject: string;
  description: string;
  status: string;
  priority: string;
  category: string;
  createdAt: string;
  replies?: TicketReply[];
  attachments?: TicketAttachment[];
};

function fmtDate(d: string, locale: string) {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: '2-digit', month: 'short',
    hour: '2-digit', minute: '2-digit',
  }).format(new Date(d));
}

function StatusBadge({ status }: { status: string }) {
  const labels = useTicketLabels();
  return (
    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${TICKET_STATUS_COLORS[status] ?? 'bg-gray-100 text-gray-600'}`}>
      {labels.status(status)}
    </span>
  );
}

function AttachmentZone({ attachments, onAdd, onRemove }: {
  attachments: File[];
  onAdd: (files: File[]) => void;
  onRemove: (index: number) => void;
}) {
  const t = useTranslations('helpPage');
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
        className={`border-2 border-dashed rounded-lg p-3 text-center text-xs text-gray-400 cursor-pointer transition-colors ${isDragging ? 'border-blue-400 bg-blue-50' : 'border-gray-200 hover:border-gray-300'}`}
        onClick={() => document.getElementById('attachment-input')?.click()}
      >
        <Paperclip className="w-4 h-4 mx-auto mb-1" />
        {t('dropzone')}
        <input
          id="attachment-input"
          type="file"
          multiple
          accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,.doc,.docx,.odt,.xls,.xlsx,.ods,.csv,.ppt,.pptx,.txt,.log,.zip"
          className="hidden"
          onChange={e => { const f = Array.from(e.target.files || []); if (f.length) onAdd(f); e.target.value = ''; }}
        />
      </div>
      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-2 mt-2">
          {attachments.map((f, i) => (
            <div key={i} className="flex items-center gap-1 bg-gray-100 rounded px-2 py-1 text-xs">
              {f.type.startsWith('image/') ? (
                <img src={URL.createObjectURL(f)} className="w-8 h-8 object-cover rounded" alt="" />
              ) : (
                <FileSpreadsheet className="w-3 h-3 text-gray-500" />
              )}
              <span className="max-w-[100px] truncate">{f.name}</span>
              <button onClick={() => onRemove(i)} className="text-gray-400 hover:text-red-500 ml-1">×</button>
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
    <div className="flex flex-wrap gap-1 mt-2">
      {attachments.map(att => (
        <AttachmentDownload key={att.id} id={att.id} fileName={att.fileName} className="py-1" />
      ))}
    </div>
  );
}

// One file refused (type, size) must not lose the request that was already sent: returns the names that did not go.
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

function TicketDetailView({
  ticket,
  onBack,
}: {
  ticket: TicketDetail;
  onBack: () => void;
}) {
  const t = useTranslations('helpPage');
  const locale = useLocale();
  const labels = useTicketLabels();
  const [replyBody, setReplyBody] = useState('');
  const [replyAttachments, setReplyAttachments] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<TicketDetail>(ticket);

  const sendReply = async () => {
    if (!replyBody.trim()) return;
    setSending(true);
    setError(null);
    try {
      const { data: reply } = await api.post(`/support-tickets/${detail.id}/replies`, {
        body: replyBody,
        isInternal: false,
      });
      const failed = replyAttachments.length > 0 ? await uploadAttachments(detail.id, replyAttachments, reply.id) : [];
      const { data } = await api.get(`/support-tickets/${detail.id}`);
      setDetail(data);
      setReplyBody('');
      setReplyAttachments([]);
      if (failed.length > 0) setError(t('attachmentsFailed', { files: failed.join(', ') }));
    } catch (e: any) {
      // the text typed stays in the box
      setError(apiMessage(e) ?? t('sendError'));
    } finally {
      setSending(false);
    }
  };

  const visibleReplies = (detail.replies ?? []).filter(r => !r.isInternal);

  return (
    <div className="space-y-5">
      {/* Back button */}
      <button
        onClick={onBack}
        className="flex items-center gap-1.5 text-sm text-indigo-600 hover:text-indigo-800 font-medium transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        {t('backToTickets')}
      </button>

      {/* Ticket header */}
      <div className="border border-gray-100 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-gray-400">{t('ticketNumber', { number: detail.ticketNumber })}</span>
            <StatusBadge status={detail.status} />
          </div>
          <span className="text-xs text-gray-400">{fmtDate(detail.createdAt, locale)}</span>
        </div>

        <div className="border-t border-gray-100 pt-3">
          <h3 className="text-sm font-semibold text-gray-900 mb-2">{detail.subject}</h3>
          <div className="flex items-center gap-4 text-xs text-gray-500 mb-3 flex-wrap">
            <span>{t('categoryInline')} <span className="font-medium text-gray-700">{labels.category(detail.category)}</span></span>
            <span>{t('priorityInline')} <span className="font-medium text-gray-700">{labels.priority(detail.priority)}</span></span>
          </div>
          <p className="text-xs font-medium text-gray-500 mb-1.5">{t('description')}</p>
          <p className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed bg-gray-50 rounded-lg p-3">
            {detail.description}
          </p>
          <AttachmentList attachments={detail.attachments} />
        </div>
      </div>

      {/* Conversation thread */}
      {visibleReplies.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <div className="flex-1 h-px bg-gray-100" />
            <span className="text-xs font-medium text-gray-400 px-2">{t('conversation')}</span>
            <div className="flex-1 h-px bg-gray-100" />
          </div>

          {visibleReplies.map(r => {
            const isSupport = ['SUPER_ADMIN', 'SUPPORT'].includes(r.author.role);
            return (
              <div
                key={r.id}
                className={`rounded-xl p-3.5 border-l-4 ${
                  isSupport
                    ? 'bg-blue-50 border-l-blue-400'
                    : 'bg-gray-50 border-l-gray-300'
                }`}
              >
                <div className="flex items-center gap-2 mb-2 flex-wrap">
                  <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0 ${isSupport ? 'bg-blue-500' : 'bg-gray-400'}`}>
                    {r.author.firstName[0]}
                  </div>
                  <span className="text-xs font-semibold text-gray-800">
                    {isSupport ? t('supportAuthor') : `${r.author.firstName} ${r.author.lastName}`}
                  </span>
                  <span className="text-xs text-gray-400 ml-auto">{fmtDate(r.createdAt, locale)}</span>
                </div>
                <p className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed">{r.body}</p>
                <AttachmentList attachments={r.attachments} />
              </div>
            );
          })}
        </div>
      )}

      {/* Reply form */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="flex-1 h-px bg-gray-100" />
          <span className="text-xs font-medium text-gray-400 px-2">{t('reply')}</span>
          <div className="flex-1 h-px bg-gray-100" />
        </div>
        <textarea
          value={replyBody}
          onChange={e => setReplyBody(e.target.value)}
          onPaste={e => handlePaste(e, files => setReplyAttachments(prev => [...prev, ...files]))}
          placeholder={t('replyPlaceholder')}
          rows={4}
          className="w-full text-sm border border-gray-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
        />
        <AttachmentZone
          attachments={replyAttachments}
          onAdd={files => setReplyAttachments(prev => [...prev, ...files])}
          onRemove={i => setReplyAttachments(prev => prev.filter((_, idx) => idx !== i))}
        />
        {error && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
        <button
          onClick={sendReply}
          disabled={sending || !replyBody.trim()}
          className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 text-white text-sm font-medium rounded-xl hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          <Send className="w-4 h-4" />
          {sending ? t('sending') : t('sendReply')}
        </button>
      </div>
    </div>
  );
}

function SupportSection() {
  const t = useTranslations('helpPage');
  const labels = useTicketLabels();
  const [tab, setTab] = useState<'form' | 'tickets'>('form');
  const [category, setCategory] = useState('OTHER');
  const [priority, setPriority] = useState('MEDIUM');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [ticketAttachments, setTicketAttachments] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<{ ticketNumber: string } | null>(null);
  const [tickets, setTickets] = useState<any[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState<TicketDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const submitTicket = async () => {
    if (!subject.trim() || !description.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const { data } = await api.post('/support-tickets', { category, priority, subject, description });
      if (data?.id) {
        const failed = ticketAttachments.length > 0 ? await uploadAttachments(data.id, ticketAttachments) : [];
        setSubmitted({ ticketNumber: data.ticketNumber });
        setSubject(''); setDescription(''); setCategory('OTHER'); setPriority('MEDIUM');
        setTicketAttachments([]);
        if (failed.length > 0) setError(t('attachmentsFailed', { files: failed.join(', ') }));
      }
    } catch (e: any) {
      // nothing was sent: what was typed stays in the form
      setError(apiMessage(e) ?? t('sendError'));
    } finally {
      setSubmitting(false);
    }
  };

  const loadTickets = async () => {
    setLoadingTickets(true);
    try {
      const { data } = await api.get('/support-tickets');
      setTickets(data.data ?? []);
    } finally {
      setLoadingTickets(false);
    }
  };

  const switchToTickets = () => {
    setTab('tickets');
    setSelectedTicket(null);
    loadTickets();
  };

  const openTicketDetail = async (ticket: any) => {
    setLoadingDetail(true);
    try {
      const { data } = await api.get(`/support-tickets/${ticket.id}`);
      setSelectedTicket(data);
    } finally {
      setLoadingDetail(false);
    }
  };

  // Link in the notification emails: /help?ticket=<id> opens the ticket.
  useEffect(() => {
    const id = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('ticket') : null;
    if (!id) return;
    setTab('tickets');
    loadTickets();
    openTicketDetail({ id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
      <div className="flex items-center gap-3 mb-5">
        <div className="w-9 h-9 bg-indigo-50 rounded-xl flex items-center justify-center">
          <Headphones className="w-5 h-5 text-indigo-600" />
        </div>
        <div>
          <h2 className="text-base font-semibold text-gray-900">{t('supportTitle')}</h2>
          <p className="text-xs text-gray-500">{t('supportSubtitle')}</p>
        </div>
      </div>

      {/* Tab switcher — hidden when viewing ticket detail */}
      {!selectedTicket && (
        <div className="flex gap-1 p-1 bg-gray-100 rounded-xl mb-5 w-fit">
          <button
            onClick={() => setTab('form')}
            className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${tab === 'form' ? 'bg-white shadow-sm text-gray-900' : 'text-gray-600 hover:text-gray-800'}`}
          >
            {t('openTicketTab')}
          </button>
          <button
            onClick={switchToTickets}
            className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${tab === 'tickets' ? 'bg-white shadow-sm text-gray-900' : 'text-gray-600 hover:text-gray-800'}`}
          >
            {t('myTicketsTab')}
          </button>
        </div>
      )}

      {/* Ticket detail view */}
      {selectedTicket && (
        <TicketDetailView
          ticket={selectedTicket}
          onBack={() => setSelectedTicket(null)}
        />
      )}

      {/* Form tab */}
      {!selectedTicket && tab === 'form' && (
        <div className="space-y-4 max-w-2xl">
          {submitted ? (
            <div className="flex flex-col items-center gap-3 py-8 text-center">
              <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6 text-green-600" />
              </div>
              <div>
                <p className="font-semibold text-gray-900">{t('sentTitle')}</p>
                <p className="text-sm text-gray-500 mt-1">
                  {t.rich('sentText', {
                    number: submitted.ticketNumber,
                    strong: chunks => <span className="font-mono font-semibold text-indigo-600">{chunks}</span>,
                  })}
                </p>
              </div>
              {error && <p role="alert" className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 max-w-md">{error}</p>}
              <div className="flex gap-4 mt-2">
                <button onClick={() => { setSubmitted(null); setError(null); }} className="text-sm text-indigo-600 hover:underline">
                  {t('openAnother')}
                </button>
                <button onClick={switchToTickets} className="text-sm text-gray-500 hover:underline">
                  {t('seeMyTickets')}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1.5">{t('category')}</label>
                  <select
                    value={category}
                    onChange={e => setCategory(e.target.value)}
                    className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {TICKET_CATEGORIES.map(k => (
                      <option key={k} value={k}>{labels.category(k)}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1.5">{t('priority')}</label>
                  <select
                    value={priority}
                    onChange={e => setPriority(e.target.value)}
                    className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {TICKET_PRIORITIES.map(k => (
                      <option key={k} value={k}>{labels.priority(k)}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1.5">{t('subject')}</label>
                <input
                  type="text"
                  value={subject}
                  onChange={e => setSubject(e.target.value)}
                  placeholder={t('subjectPlaceholder')}
                  maxLength={200}
                  className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1.5">{t('detailedDescription')}</label>
                <textarea
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  onPaste={e => handlePaste(e, files => setTicketAttachments(prev => [...prev, ...files]))}
                  placeholder={t('detailedPlaceholder')}
                  rows={5}
                  maxLength={5000}
                  className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                />
                <p className="text-xs text-gray-400 text-right mt-1">{description.length}/5000</p>
              </div>
              <AttachmentZone
                attachments={ticketAttachments}
                onAdd={files => setTicketAttachments(prev => [...prev, ...files])}
                onRemove={i => setTicketAttachments(prev => prev.filter((_, idx) => idx !== i))}
              />
              {error && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
              <button
                onClick={submitTicket}
                disabled={submitting || !subject.trim() || !description.trim()}
                className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 text-white text-sm font-medium rounded-xl hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <Send className="w-4 h-4" />
                {submitting ? t('sending') : t('sendTicket')}
              </button>
            </>
          )}
        </div>
      )}

      {/* Tickets tab */}
      {!selectedTicket && tab === 'tickets' && (
        <div>
          <div className="flex justify-end mb-3">
            <button onClick={loadTickets} className="flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-700">
              <RefreshCw className={`w-3.5 h-3.5 ${loadingTickets ? 'animate-spin' : ''}`} />
              {t('refresh')}
            </button>
          </div>
          {loadingTickets ? (
            <div className="py-8 text-center text-sm text-gray-400">{t('loadingTickets')}</div>
          ) : tickets.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-gray-500">{t('noTickets')}</p>
              <button onClick={() => setTab('form')} className="mt-3 text-sm text-indigo-600 hover:underline">
                {t('openFirst')}
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {tickets.map((ticket: any) => (
                <button
                  key={ticket.id}
                  onClick={() => openTicketDetail(ticket)}
                  disabled={loadingDetail}
                  className="w-full flex items-center gap-4 p-3 border border-gray-100 rounded-xl hover:bg-gray-50 hover:border-indigo-100 transition-colors text-left cursor-pointer disabled:opacity-60"
                >
                  <span className="font-mono text-xs text-gray-400 w-12 shrink-0">{ticket.ticketNumber}</span>
                  <span className="text-sm text-gray-800 flex-1 truncate">{ticket.subject}</span>
                  <span className="text-xs text-gray-500 shrink-0 hidden sm:block">{labels.category(ticket.category)}</span>
                  <StatusBadge status={ticket.status} />
                  <span className="text-xs text-gray-400 shrink-0">{t('repliesShort', { count: ticket._count?.replies ?? 0 })}</span>
                  <ChevronRight className="w-4 h-4 text-gray-300 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}


// ── Article Accordion ──────────────────────────────────────────
function ArticleItem({ title, body }: { title: string; body: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b border-gray-100 last:border-0">
      <button
        onClick={() => setOpen(v => !v)}
        className="w-full flex items-center justify-between py-3.5 text-left gap-4"
      >
        <span className="text-sm text-gray-700 leading-snug">{title}</span>
        <ChevronRight className={`w-4 h-4 text-gray-400 shrink-0 transition-transform ${open ? 'rotate-90' : ''}`} />
      </button>
      {open && (
        <div className="pb-4 pr-4">
          {body.split('\n').map((line, i) => (
            <p key={i} className={`text-sm text-gray-600 leading-relaxed ${line === '' ? 'mt-2' : ''}`}>
              {line}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Knowledge Base Section ─────────────────────────────────────
function KnowledgeBase() {
  const t = useTranslations('helpPage');
  const locale = useLocale();
  const categories = useMemo(() => getKbCategories(locale), [locale]);
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q && !activeCategory) return categories;
    return categories
      .filter(cat => !activeCategory || cat.id === activeCategory)
      .map(cat => ({
        ...cat,
        articles: q
          ? cat.articles.filter(a =>
              a.title.toLowerCase().includes(q) || a.body.toLowerCase().includes(q)
            )
          : cat.articles,
      }))
      .filter(cat => cat.articles.length > 0);
  }, [search, activeCategory, categories]);

  const totalResults = filtered.reduce((n, c) => n + c.articles.length, 0);

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-5">
      <div>
        <h2 className="text-base font-semibold text-gray-900">{t('articlesTitle')}</h2>
        <p className="text-sm text-gray-500 mt-0.5">{t('articlesSubtitle')}</p>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
        <input
          type="text"
          placeholder={t('articlesSearchPlaceholder')}
          value={search}
          onChange={e => { setSearch(e.target.value); setActiveCategory(null); }}
          className="w-full pl-9 pr-9 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-gray-50"
        />
        {search && (
          <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Category pills */}
      {!search && (
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setActiveCategory(null)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
              !activeCategory ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {t('allCategories')}
          </button>
          {categories.map(cat => {
            const Icon = cat.icon;
            return (
              <button
                key={cat.id}
                onClick={() => setActiveCategory(activeCategory === cat.id ? null : cat.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                  activeCategory === cat.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                <Icon className="w-3 h-3" />
                {cat.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Results */}
      {search && (
        <p className="text-xs text-gray-500">
          {totalResults === 0 ? t('noArticles') : t('articlesFound', { count: totalResults })}
        </p>
      )}

      {/* Articles */}
      <div className="space-y-4">
        {filtered.map(cat => {
          const Icon = cat.icon;
          return (
            <div key={cat.id}>
              <div className="flex items-center gap-2 mb-2">
                <div className={`w-6 h-6 rounded-md flex items-center justify-center ${cat.color}`}>
                  <Icon className="w-3.5 h-3.5" />
                </div>
                <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{cat.label}</span>
                <span className="text-xs text-gray-400">· {t('articleCount', { count: cat.articles.length })}</span>
              </div>
              <div className="ml-8 border border-gray-100 rounded-xl px-4 divide-y divide-gray-100">
                {cat.articles.map((a, i) => <ArticleItem key={i} title={a.title} body={a.body} />)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── FAQ Accordion ─────────────────────────────────────────────
function FaqItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b border-gray-100 last:border-0">
      <button
        onClick={() => setOpen(v => !v)}
        className="w-full flex items-center justify-between py-4 text-left gap-4"
      >
        <span className="text-sm font-medium text-gray-800">{q}</span>
        <ChevronRight className={`w-4 h-4 text-gray-400 shrink-0 transition-transform ${open ? 'rotate-90' : ''}`} />
      </button>
      {open && <p className="pb-4 text-sm text-gray-600 leading-relaxed">{a}</p>}
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────
export default function HelpPage() {
  const t = useTranslations('helpPage');
  const locale = useLocale();
  const faq = useMemo(() => getFaq(locale), [locale]);

  return (
    <div className="max-w-5xl mx-auto space-y-8 py-2">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">{t('title')}</h1>
        <p className="text-gray-500 mt-1">{t('subtitle')}</p>
      </div>

      {/* Contact cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <a href="mailto:support@icomply.pt"
          className="flex flex-col gap-3 p-5 bg-blue-50 border border-blue-100 rounded-2xl hover:bg-blue-100 transition-colors">
          <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center">
            <Mail className="w-5 h-5 text-white" />
          </div>
          <div>
            <p className="font-semibold text-blue-900">{t('supportEmail')}</p>
            <p className="text-xs text-blue-700 mt-0.5">support@icomply.pt</p>{/* i18n-ignore */}
            <p className="text-xs text-blue-500 mt-1 flex items-center gap-1">
              <Clock className="w-3 h-3" /> {t('replyTime')}
            </p>
          </div>
        </a>
        <a href="https://wa.me/351917599852" target="_blank" rel="noopener noreferrer"
          className="flex flex-col gap-3 p-5 bg-green-50 border border-green-100 rounded-2xl hover:bg-green-100 transition-colors">
          <div className="w-10 h-10 bg-green-600 rounded-xl flex items-center justify-center">
            <MessageCircle className="w-5 h-5 text-white" />
          </div>
          <div>
            <p className="font-semibold text-green-900">WhatsApp / Chat</p>{/* i18n-ignore */}
            <p className="text-xs text-green-700 mt-0.5">+351 917 599 852</p>
            <p className="text-xs text-green-500 mt-1 flex items-center gap-1">
              <Clock className="w-3 h-3" /> {t('officeHours')}
            </p>
          </div>
        </a>
        <a href="tel:+351210210039"
          className="flex flex-col gap-3 p-5 bg-purple-50 border border-purple-100 rounded-2xl hover:bg-purple-100 transition-colors">
          <div className="w-10 h-10 bg-purple-600 rounded-xl flex items-center justify-center">
            <Phone className="w-5 h-5 text-white" />
          </div>
          <div>
            <p className="font-semibold text-purple-900">{t('phone')}</p>
            <p className="text-xs text-purple-700 mt-0.5">+351 210 210 039</p>
            <p className="text-xs text-purple-500 mt-1 flex items-center gap-1">
              <Clock className="w-3 h-3" /> {t('officeHours')}
            </p>
          </div>
        </a>
      </div>

      {/* Getting started */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
        <h2 className="text-base font-semibold text-gray-900 mb-1">{t('gettingStarted')}</h2>
        <p className="text-sm text-gray-500 mb-5">{t('gettingStartedText', { count: STEPS.length })}</p>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {STEPS.map((step, i) => {
            const Icon = step.icon;
            return (
              <Link key={step.href} href={step.href}
                className="flex flex-col gap-3 p-4 rounded-xl border border-gray-100 hover:border-gray-200 hover:shadow-sm transition-all group">
                <div className="flex items-center gap-3">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${step.color}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="text-[10px] font-medium text-gray-400">{t('step', { number: i + 1 })}</span>
                </div>
                <div>
                  <p className="text-sm font-semibold text-gray-800 group-hover:text-blue-700 transition-colors">{t(`steps.${step.key}.title`)}</p>
                  <p className="text-xs text-gray-500 mt-1 leading-relaxed">{t(`steps.${step.key}.desc`)}</p>
                </div>
                <span className="text-xs text-blue-600 flex items-center gap-1 mt-auto font-medium">
                  {t(`steps.${step.key}.cta`)} <ArrowRight className="w-3 h-3" />
                </span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Video guides */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-base font-semibold text-gray-900">{t('videoGuides')}</h2>
            <p className="text-sm text-gray-500">{VIDEOS.some(v => v.url) ? t('videoGuidesText') : t('videoGuidesSoonText')}</p>
          </div>
          <Link href="/academy" className="text-xs text-blue-600 hover:underline flex items-center gap-1">
            {t('seeAll')} <ChevronRight className="w-3 h-3" />
          </Link>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {VIDEOS.map(v => (
            <Link key={v.id} href={v.url ?? '/academy'} target={v.url ? '_blank' : undefined}
              className="group flex flex-col gap-2 rounded-xl overflow-hidden border border-gray-100 hover:shadow-sm transition-all">
              <div className="bg-gradient-to-br from-blue-600 to-indigo-700 aspect-video flex items-center justify-center relative">
                {v.url ? (
                  <>
                    <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center group-hover:bg-white/30 transition-colors">
                      <Play className="w-5 h-5 text-white fill-white" />
                    </div>
                    <span className="absolute bottom-2 right-2 text-[10px] bg-black/60 text-white px-1.5 py-0.5 rounded font-mono">{v.duration}</span>
                  </>
                ) : (
                  <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-semibold text-white">{t('videoSoon')}</span>
                )}
              </div>
              <div className="p-3">
                <p className="text-xs font-medium text-gray-800 leading-snug group-hover:text-blue-700 transition-colors">{t(`videos.v${v.id}`)}</p>
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* FAQ */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
        <h2 className="text-base font-semibold text-gray-900 mb-2">{t('faqTitle')}</h2>
        <div>
          {faq.map((item, i) => <FaqItem key={i} q={item.q} a={item.a} />)}
        </div>
      </div>

      {/* Knowledge Base */}
      <KnowledgeBase />

      {/* Bridge banner — KB → Support */}
      <div className="flex items-center gap-4 px-5 py-4 bg-amber-50 border border-amber-200 rounded-2xl">
        <div className="w-9 h-9 bg-amber-100 rounded-xl flex items-center justify-center shrink-0">
          <AlertCircle className="w-5 h-5 text-amber-600" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-amber-900">{t('notFoundTitle')}</p>
          <p className="text-xs text-amber-700 mt-0.5">{t('notFoundText')}</p>
        </div>
      </div>

      {/* Support Tickets */}
      <SupportSection />

      {/* Resources */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
        <h2 className="text-base font-semibold text-gray-900 mb-4">{t('resourcesTitle')}</h2>
        <div className="space-y-2">
          {RESOURCES.map((r) => {
            const Icon = r.icon;
            const content = (
              <div className="flex items-center gap-3 p-3 rounded-xl hover:bg-gray-50 transition-colors">
                <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4 text-gray-600" />
                </div>
                <span className="text-sm text-gray-700 flex-1">{t(`resources.${r.key}`)}</span>
                <ExternalLink className="w-3.5 h-3.5 text-gray-400" />
              </div>
            );
            return r.external
              ? <a key={r.key} href={r.href} target="_blank" rel="noopener noreferrer">{content}</a>
              : <Link key={r.key} href={r.href}>{content}</Link>;
          })}
        </div>
      </div>

      {/* Checklist CTA */}
      <div className="bg-gradient-to-r from-blue-600 to-indigo-700 rounded-2xl p-6 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="text-white">
          <p className="font-semibold text-lg">{t('personalHelpTitle')}</p>
          <p className="text-blue-100 text-sm mt-1">{t('personalHelpText')}</p>
        </div>
        <a href={`mailto:support@icomply.pt?subject=${encodeURIComponent(t('onboardingSubject'))}`}
          className="shrink-0 inline-flex items-center gap-2 bg-white text-blue-700 font-semibold text-sm px-5 py-2.5 rounded-xl hover:bg-blue-50 transition-colors">
          <CheckCircle2 className="w-4 h-4" /> {t('bookOnboarding')}
        </a>
      </div>
    </div>
  );
}
