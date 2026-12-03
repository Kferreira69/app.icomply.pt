/*
 * How a customer is charged and what a late payment does to their access (decisions of 2026-12-02):
 *  - each licence has one way of charging, Stripe or bank transfer, never both;
 *  - a failed renewal leaves access as it is for 14 days, then read-only, and suspended at 30. Data is kept.
 */

export const COLLECTION_METHODS = ['STRIPE', 'BANK_TRANSFER'] as const;
export type CollectionMethod = (typeof COLLECTION_METHODS)[number];

/** Licences from before the field existed: Stripe when they have a subscription there, otherwise transfer. */
export function collectionOf(licence: { collectionMethod?: string | null; stripeSubscriptionId?: string | null }): CollectionMethod {
  if (licence.collectionMethod === 'STRIPE' || licence.collectionMethod === 'BANK_TRANSFER') return licence.collectionMethod;
  return licence.stripeSubscriptionId ? 'STRIPE' : 'BANK_TRANSFER';
}

export const READ_ONLY_AFTER_DAYS = 14;
export const SUSPEND_AFTER_DAYS = 30;
const DAY = 86_400_000;

export type AccessLevel = 'FULL' | 'READ_ONLY' | 'BLOCKED';

export interface LicenceAccess {
  level: AccessLevel;
  /** PAYMENT: a renewal failed; STATUS: the licence is suspended, cancelled or expired. */
  reason: 'PAYMENT' | 'STATUS' | null;
  readOnlyAt?: Date;
  suspendAt?: Date;
}

export function licenceAccess(
  licence: { status: string; pastDueSince?: Date | null } | null | undefined,
  now = new Date(),
): LicenceAccess {
  if (!licence) return { level: 'FULL', reason: null };

  const late = licence.pastDueSince
    ? {
        readOnlyAt: new Date(licence.pastDueSince.getTime() + READ_ONLY_AFTER_DAYS * DAY),
        suspendAt: new Date(licence.pastDueSince.getTime() + SUSPEND_AFTER_DAYS * DAY),
      }
    : null;

  if (['SUSPENDED', 'CANCELLED', 'EXPIRED'].includes(licence.status)) {
    return { level: 'BLOCKED', reason: licence.status === 'SUSPENDED' && late ? 'PAYMENT' : 'STATUS', ...late };
  }
  if (licence.status !== 'PAST_DUE') return { level: 'FULL', reason: null };
  // PAST_DUE written by hand, without a date: warn, but do not restrict
  if (!late) return { level: 'FULL', reason: 'PAYMENT' };

  const level = now >= late.suspendAt ? 'BLOCKED' : now >= late.readOnlyAt ? 'READ_ONLY' : 'FULL';
  return { level, reason: 'PAYMENT', ...late };
}

/** What stays reachable when access is restricted: signing in, paying, the legal documents and asking for help. */
const ALWAYS_ALLOWED = /^\/api\/v\d+\/(auth|licensing|legal|health|support-tickets|permissions|notifications|translations|users\/me|organizations\/me|feature-flags\/my)(\/|\?|$)/;

export function requestAllowed(level: AccessLevel, method: string, url: string): boolean {
  if (level === 'FULL' || ALWAYS_ALLOWED.test(url)) return true;
  return level === 'READ_ONLY' && ['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase());
}
