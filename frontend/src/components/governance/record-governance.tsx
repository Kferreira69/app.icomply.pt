'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Users, X } from 'lucide-react';
import { ApprovalPanel } from '@/components/approvals/approval-panel';
import { RaciPanel } from '@/components/raci/raci-panel';
import { PLAN_RANK } from '@/components/layout/nav-model';
import { usePermissions } from '@/hooks/use-permissions';
import { useAuthStore } from '@/store/auth-store';
import { featureFlagsApi, type ApprovalEntityType, type RaciEntityType } from '@/lib/api';
import { cn } from '@/lib/utils';

/** Who may give RACI roles (the server decides; this only hides what it would refuse). */
const RACI_ASSIGNERS = ['SUPER_ADMIN', 'ADMIN', 'CISO', 'COMPLIANCE_MANAGER', 'LEGAL'];

interface RecordProps {
  entityId: string;
  entityName?: string;
  /** Leave out for records that cannot be sent for approval. */
  approvalType?: ApprovalEntityType;
  raciType?: RaciEntityType;
}

function useGovernance({ approvalType, raciType }: RecordProps) {
  const { user } = useAuthStore();
  const { can } = usePermissions();
  const { data: flags } = useQuery<Record<string, string>>({
    queryKey: ['feature-flags-public'],
    queryFn: () => featureFlagsApi.getPublic().then(r => r.data),
    staleTime: 5 * 60 * 1000,
  });
  const organization = user?.organization as any;
  const plan: string = organization?.isDemoMode ? 'ENTERPRISE' : (organization?.plan ?? 'FREE');

  return {
    approvals: !!approvalType && can('approvals', 1),
    canRequest: can('approvals', 2),
    raci: !!raciType && !!flags && PLAN_RANK[plan] >= PLAN_RANK[flags.raci ?? 'FREE'],
    canAssign: RACI_ASSIGNERS.includes(user?.role ?? ''),
  };
}

/** Approvals and RACI roles of one record, to place inside the screen that shows it. */
export function RecordGovernance(props: RecordProps) {
  const { entityId, entityName, approvalType, raciType } = props;
  const access = useGovernance(props);
  if (!access.approvals && !access.raci) return null;

  return (
    <div className="space-y-6">
      {access.approvals && (
        <ApprovalPanel entityType={approvalType!} entityId={entityId} entityName={entityName} readonly={!access.canRequest} />
      )}
      {access.raci && <RaciPanel entityType={raciType!} entityId={entityId} readonly={!access.canAssign} />}
    </div>
  );
}

/** The same, behind a button: for lists and headers. */
export function RecordGovernanceButton({ variant = 'icon', ...props }: RecordProps & { variant?: 'icon' | 'text' }) {
  const t = useTranslations('approvals');
  const tRaci = useTranslations('raci');
  const tc = useTranslations('common');
  const access = useGovernance(props);
  const [open, setOpen] = useState(false);
  if (!access.approvals && !access.raci) return null;

  const label = !access.raci ? t('title') : !access.approvals ? tRaci('matrixTitle') : t('recordTitle');

  return (
    // the list around the button may react to clicks of its own
    <span onClick={e => e.stopPropagation()}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={label}
        aria-label={label}
        className={cn(
          'inline-flex items-center gap-2 rounded-lg transition-colors',
          variant === 'icon'
            ? 'p-1.5 text-gray-400 hover:text-primary hover:bg-gray-100'
            : 'border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50',
        )}
      >
        <Users className={variant === 'icon' ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
        {variant === 'text' && label}
      </button>
      {open && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div role="dialog" aria-modal="true" aria-label={label} className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] min-h-[28rem] overflow-y-auto text-left">
            <div className="flex items-start justify-between gap-3 p-5 border-b border-gray-100">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-gray-900">{label}</h2>
                {props.entityName && <p className="text-sm text-gray-500 truncate">{props.entityName}</p>}
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label={tc('close')} className="p-1.5 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5">
              <RecordGovernance {...props} />
            </div>
          </div>
        </div>,
        document.body,
      )}
    </span>
  );
}
