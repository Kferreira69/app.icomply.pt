'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { AlertCircle, CreditCard, FileQuestion, Lock, ShieldOff, WifiOff, X } from 'lucide-react';
import { ACCESS_KINDS, classifyError, type AccessIssueKind } from '@/lib/access-errors';
import { useRequestIssues } from '@/store/request-issues';

const ICON: Record<AccessIssueKind, React.ElementType> = {
  forbidden: ShieldOff, plan: Lock, licence: CreditCard, suspended: CreditCard, notFound: FileQuestion, expired: Lock, offline: WifiOff,
};

/**
 * The block that could not be filled because the request was refused, said in its place: the reason in plain words
 * and what to do, never the code. For an error that is not about access it says nothing (null), so the page keeps
 * its own wording for it.
 *
 *   {query.error ? <RequestError error={query.error} onRetry={query.refetch} /> : …}
 */
export function RequestError({ error, onRetry, subject, compact = false }: {
  error: unknown;
  onRetry?: () => void;
  /** What could not be shown, for "You cannot see {subject}" (e.g. the name of the block). */
  subject?: string;
  compact?: boolean;
}) {
  const t = useTranslations('access.request');
  const kind = classifyError(error);
  if (!kind) return null;
  const Icon = ICON[kind];
  const values = { subject: subject ?? t('thisInformation') };
  const hint = kind === 'forbidden' ? t('forbiddenHint') : kind === 'plan' ? t('planHint') : kind === 'licence' || kind === 'suspended' ? t('licenceHint') : '';
  return (
    <div role="alert" data-access={`request-${kind}`}
      className={`rounded-xl border border-amber-100 bg-amber-50/60 text-center ${compact ? 'p-3' : 'p-6'}`}>
      <Icon className={`mx-auto text-amber-500 ${compact ? 'h-5 w-5' : 'h-7 w-7'}`} />
      <p className="mt-2 text-sm font-semibold text-gray-800">{t(`${kind}.title`, values)}</p>
      <p className="mt-1 text-xs text-gray-600">{t(`${kind}.body`, values)}</p>
      {hint && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
      {(kind === 'offline' || kind === 'notFound') && onRetry && (
        <button type="button" onClick={onRetry} className="mt-3 text-xs font-semibold text-blue-600 hover:underline">{t('retry')}</button>
      )}
    </div>
  );
}

/**
 * The note at the top of the page when part of what it asks for is closed to this person: collected from every request
 * of the page by the request cache (providers.tsx). Pages that say it themselves (RequestError) mark the query
 * `meta: { quiet: true }` so it is not said twice.
 */
export function RequestIssuesBanner() {
  const t = useTranslations('access.banner');
  const pathname = usePathname();
  const issues = useRequestIssues((s) => s.issues);
  const dismiss = useRequestIssues((s) => s.dismiss);

  const here = Object.values(issues).filter((i) => i.pathname === pathname && ACCESS_KINDS.includes(i.kind));
  if (!here.length) return null;
  // the kinds, from the most to the least useful to say: one sentence each, the first kind leads
  const kinds = ACCESS_KINDS.filter((k) => here.some((i) => i.kind === k));
  const lead = kinds[0];

  return (
    <div role="status" data-access="banner" data-kinds={kinds.join(',')}
      className="mb-4 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{t(`${lead}.title`)}</p>
        <p className="mt-0.5 text-xs text-amber-800">{t(`${lead}.body`)}</p>
        {lead !== 'notFound' && lead !== 'suspended' && <Link href="/dashboard" className="mt-1 inline-block text-xs font-semibold text-amber-900 underline">{t('toDashboard')}</Link>}
      </div>
      <button type="button" onClick={() => dismiss(pathname)} aria-label={t('close')} className="shrink-0 text-amber-500 hover:text-amber-700">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
