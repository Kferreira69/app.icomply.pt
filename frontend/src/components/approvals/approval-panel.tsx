'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { intlLocale } from '@/i18n/format';
import { useQuery, useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { approvalsApi, type ApprovalEntityType } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { cn } from '@/lib/utils';
import {
  CheckCircle2, XCircle, Clock, MinusCircle, Plus, Loader2,
  ChevronDown, MessageSquare, Users, AlertCircle,
} from 'lucide-react';

const DECISION_META = {
  APPROVED: { color: 'text-green-700', bg: 'bg-green-100', icon: <CheckCircle2 className="w-4 h-4" /> },
  REJECTED: { color: 'text-red-700',   bg: 'bg-red-100',   icon: <XCircle className="w-4 h-4" /> },
  ABSTAIN:  { color: 'text-gray-500',  bg: 'bg-gray-100',  icon: <MinusCircle className="w-4 h-4" /> },
};

const STATUS_META = {
  PENDING:   { color: 'text-amber-700', bg: 'bg-amber-100',  icon: <Clock className="w-3.5 h-3.5" /> },
  APPROVED:  { color: 'text-green-700', bg: 'bg-green-100',  icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
  REJECTED:  { color: 'text-red-700',   bg: 'bg-red-100',    icon: <XCircle className="w-3.5 h-3.5" /> },
  CANCELLED: { color: 'text-gray-500',  bg: 'bg-gray-100',   icon: <MinusCircle className="w-3.5 h-3.5" /> },
};

function UserAvatar({ user, size = 'sm' }: { user: any; size?: 'xs' | 'sm' }) {
  const initials = `${user?.firstName?.[0] ?? ''}${user?.lastName?.[0] ?? ''}`;
  const sz = size === 'xs' ? 'w-6 h-6 text-[10px]' : 'w-7 h-7 text-xs';
  if (user?.avatarUrl) return <img src={user.avatarUrl} alt={initials} className={cn(sz, 'rounded-full object-cover flex-shrink-0')} />;
  return <div className={cn(sz, 'rounded-full bg-primary flex items-center justify-center font-bold text-white flex-shrink-0')}>{initials}</div>;
}

/** The panel, the Approvals screen and its counters all read approval requests. */
export const refreshApprovals = (qc: QueryClient) =>
  qc.invalidateQueries({ predicate: q => String(q.queryKey[0]).startsWith('approvals') });

function ActionError({ error }: { error: any }) {
  const t = useTranslations('approvals');
  if (!error) return null;
  return <p role="alert" className="text-xs text-red-600">{error?.response?.data?.message?.toString() ?? t('actionError')}</p>;
}

// ── Create approval request form ──────────────────────────────────────────────
function CreateApprovalForm({ entityType, entityId, entityName, onClose }: { entityType: ApprovalEntityType; entityId: string; entityName?: string; onClose: () => void }) {
  const t = useTranslations('approvals');
  const tc = useTranslations('common');
  const qc = useQueryClient();
  const [title, setTitle] = useState(entityName ?? '');
  const [description, setDescription] = useState('');
  const [selectedApprovers, setSelectedApprovers] = useState<any[]>([]);
  const [threshold, setThreshold] = useState(1);
  const [dueDate, setDueDate] = useState('');

  const { data: usersData } = useQuery({
    queryKey: ['approvals-people'],
    queryFn: () => approvalsApi.people().then(r => r.data ?? []),
  });
  // removing an approver can leave the minimum above the number chosen
  const minimum = Math.min(Math.max(threshold, 1), Math.max(selectedApprovers.length, 1));

  const mutation = useMutation({
    mutationFn: () => approvalsApi.create({
      entityType, entityId, title, description,
      approverIds: selectedApprovers.map(u => u.id),
      threshold: minimum,
      dueDate: dueDate || undefined,
    }),
    onSuccess: () => {
      refreshApprovals(qc);
      onClose();
    },
  });

  const toggleApprover = (user: any) => {
    setSelectedApprovers(prev =>
      prev.find(u => u.id === user.id) ? prev.filter(u => u.id !== user.id) : [...prev, user],
    );
  };

  return (
    <div className="space-y-4 p-4 bg-gray-50 rounded-xl border border-gray-200">
      <p className="text-xs font-semibold text-gray-700">{t('newRequest')}</p>

      <input
        value={title} onChange={e => setTitle(e.target.value)}
        placeholder={t('requestTitlePlaceholder')}
        className="w-full text-sm border border-gray-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary/30"
      />
      <textarea
        value={description} onChange={e => setDescription(e.target.value)}
        placeholder={t('requestDescriptionPlaceholder')}
        rows={2}
        className="w-full text-sm border border-gray-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
      />

      <div>
        <p className="text-xs text-gray-500 mb-2">{t('approvers')}</p>
        <div className="max-h-36 overflow-y-auto border border-gray-100 rounded-xl divide-y divide-gray-50">
          {(usersData ?? []).map((u: any) => (
            <button key={u.id} onClick={() => toggleApprover(u)}
              className={cn('flex items-center gap-2 w-full px-3 py-2 text-xs text-left transition-colors',
                selectedApprovers.find(a => a.id === u.id) ? 'bg-primary/5 text-primary' : 'hover:bg-gray-50 text-gray-700',
              )}>
              <UserAvatar user={u} size="xs" />
              {u.firstName} {u.lastName}
              {selectedApprovers.find(a => a.id === u.id) && <CheckCircle2 className="w-3 h-3 ml-auto text-primary" />}
            </button>
          ))}
        </div>
      </div>

      {selectedApprovers.length > 1 && (
        <div className="flex items-center gap-2">
          <label className="text-xs text-gray-500 whitespace-nowrap">{t('minApprovals')}</label>
          <input type="number" min={1} max={selectedApprovers.length} value={minimum}
            onChange={e => setThreshold(Number(e.target.value))}
            className="w-16 text-sm border border-gray-200 rounded-lg px-2 py-1 text-center"
          />
          <span className="text-xs text-gray-400">{t('ofTotal', { total: selectedApprovers.length })}</span>
        </div>
      )}

      <label className="block text-xs text-gray-500">
        {t('dueDateOptional')}
        <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)}
          className="mt-1 w-full text-sm border border-gray-200 rounded-xl px-3 py-2 text-gray-600"
        />
      </label>

      <ActionError error={mutation.error} />

      <div className="flex gap-2">
        <button
          onClick={() => mutation.mutate()}
          disabled={!title || selectedApprovers.length === 0 || mutation.isPending}
          className="flex-1 bg-primary text-white rounded-xl py-2 text-xs font-semibold hover:bg-primary/90 disabled:opacity-40 flex items-center justify-center gap-1"
        >
          {mutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
          {t('sendRequest')}
        </button>
        <button onClick={onClose} className="px-4 py-2 text-xs text-gray-500 hover:text-gray-700 rounded-xl hover:bg-gray-100">
          {tc('cancel')}
        </button>
      </div>
    </div>
  );
}

// ── Single approval request card ──────────────────────────────────────────────
function ApprovalCard({ request }: { request: any }) {
  const t = useTranslations('approvals');
  const locale = useLocale();
  const { user } = useAuthStore();
  const qc = useQueryClient();
  const [comment, setComment] = useState('');
  const [expanded, setExpanded] = useState(false);

  const myVote = request.votes?.find((v: any) => v.approverId === user?.id);
  const statusMeta = STATUS_META[request.status as keyof typeof STATUS_META];
  const approvedCount = request.votes?.filter((v: any) => v.decision === 'APPROVED').length ?? 0;
  const totalVoters = request.votes?.length ?? 0;

  const voteMutation = useMutation({
    mutationFn: ({ decision, comment }: { decision: string; comment?: string }) =>
      approvalsApi.vote(request.id, decision as any, comment),
    onSuccess: () => refreshApprovals(qc),
  });

  const cancelMutation = useMutation({
    mutationFn: () => approvalsApi.cancel(request.id),
    onSuccess: () => refreshApprovals(qc),
  });

  return (
    <div className="border border-gray-100 rounded-xl overflow-hidden">
      <div className="p-4">
        <div className="flex items-start gap-3">
          <UserAvatar user={request.requestedBy} size="xs" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-gray-800 truncate">{request.title}</p>
            <p className="text-xs text-gray-400 mt-0.5">
              {request.requestedBy?.firstName} {request.requestedBy?.lastName}
              {request.dueDate && <> · {t('dueShort', { date: new Date(request.dueDate).toLocaleDateString(intlLocale(locale)) })}</>}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <span className={cn('inline-flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-full', statusMeta.color, statusMeta.bg)}>
              {statusMeta.icon} {t(`status.${request.status}`)}
            </span>
            <button onClick={() => setExpanded(e => !e)} className="p-1 hover:bg-gray-100 rounded-lg">
              <ChevronDown className={cn('w-3.5 h-3.5 text-gray-400 transition-transform', expanded && 'rotate-180')} />
            </button>
          </div>
        </div>

        {/* Progress bar */}
        <div className="mt-3 flex items-center gap-2">
          <div className="flex-1 bg-gray-100 rounded-full h-1.5">
            <div className={cn('h-1.5 rounded-full transition-all', approvedCount >= request.threshold ? 'bg-green-500' : 'bg-primary')}
              style={{ width: `${totalVoters ? (approvedCount / totalVoters) * 100 : 0}%` }} />
          </div>
          <span className="text-[10px] text-gray-400">{t('required', { approved: approvedCount, threshold: request.threshold })}</span>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-gray-50 p-4 space-y-3 bg-gray-50/50">
          {request.description && <p className="text-xs text-gray-600 italic">"{request.description}"</p>}

          {/* Voters */}
          <div className="space-y-2">
            {request.votes?.map((v: any) => {
              const dm = v.decision ? DECISION_META[v.decision as keyof typeof DECISION_META] : null;
              return (
                <div key={v.id} className="flex items-center gap-2">
                  <UserAvatar user={v.approver} size="xs" />
                  <span className="text-xs text-gray-700 flex-1">{v.approver?.firstName} {v.approver?.lastName}</span>
                  {dm ? (
                    <span className={cn('inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full', dm.color, dm.bg)}>
                      {dm.icon} {t(`decision.${v.decision}`)}
                    </span>
                  ) : (
                    <span className="text-[10px] text-gray-400">{t('waitingEllipsis')}</span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Vote buttons — only if I'm a voter and haven't voted yet */}
          {myVote && !myVote.decision && request.status === 'PENDING' && (
            <div className="space-y-2 pt-2 border-t border-gray-100">
              <textarea
                value={comment} onChange={e => setComment(e.target.value)}
                placeholder={t('commentOptional')}
                rows={2}
                className="w-full text-xs border border-gray-200 rounded-lg px-2 py-1.5 resize-none focus:outline-none focus:ring-1 focus:ring-primary/30"
              />
              <div className="flex gap-2">
                {(['APPROVED', 'REJECTED', 'ABSTAIN'] as const).map(d => {
                  const dm = DECISION_META[d];
                  return (
                    <button key={d}
                      onClick={() => voteMutation.mutate({ decision: d, comment })}
                      disabled={voteMutation.isPending}
                      className={cn('flex-1 flex items-center justify-center gap-1 py-2 rounded-xl text-xs font-semibold border-2 transition-colors', dm.bg, dm.color, 'hover:opacity-80 disabled:opacity-40')}>
                      {dm.icon} {t(`decision.${d}`)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <ActionError error={voteMutation.error ?? cancelMutation.error} />

          {/* Cancel — only requester */}
          {request.requestedBy?.id === user?.id && request.status === 'PENDING' && (
            <button onClick={() => cancelMutation.mutate()}
              className="text-xs text-gray-400 hover:text-red-500 transition-colors">
              {t('cancelRequest')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ── Main panel ────────────────────────────────────────────────────────────────
interface ApprovalPanelProps {
  entityType: ApprovalEntityType;
  entityId: string;
  /** Offered as the title of a new request. */
  entityName?: string;
  readonly?: boolean;
}

export function ApprovalPanel({ entityType, entityId, entityName, readonly = false }: ApprovalPanelProps) {
  const t = useTranslations('approvals');
  const [creating, setCreating] = useState(false);
  const qKey = ['approvals', entityType, entityId];

  const { data, isLoading } = useQuery({
    queryKey: qKey,
    queryFn: () => approvalsApi.getForEntity(entityType, entityId).then(r => r.data),
  });

  const requests = data ?? [];
  const pending = requests.filter((r: any) => r.status === 'PENDING');

  if (isLoading) return <div className="flex justify-center py-4"><Loader2 className="w-5 h-5 animate-spin text-gray-300" /></div>;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-gray-400" />
          <h4 className="text-sm font-semibold text-gray-700">{t('title')}</h4>
          {pending.length > 0 && (
            <span className="w-5 h-5 bg-amber-500 text-white rounded-full text-[10px] font-bold flex items-center justify-center">{pending.length}</span>
          )}
        </div>
        {!readonly && !creating && (
          <button onClick={() => setCreating(true)}
            className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 font-medium px-2 py-1 rounded-lg hover:bg-primary/5">
            <Plus className="w-3.5 h-3.5" /> {t('requestApproval')}
          </button>
        )}
      </div>

      {creating && <CreateApprovalForm entityType={entityType} entityId={entityId} entityName={entityName} onClose={() => setCreating(false)} />}

      {requests.length === 0 && !creating && (
        <p className="text-xs text-gray-400 italic text-center py-3">{t('noRequests')}</p>
      )}

      <div className="space-y-2">
        {requests.map((r: any) => <ApprovalCard key={r.id} request={r} />)}
      </div>
    </div>
  );
}
