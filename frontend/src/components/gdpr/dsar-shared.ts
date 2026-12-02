'use client';

import { useTranslations } from 'next-intl';

export const DSAR_TYPES = ['ACCESS', 'RECTIFICATION', 'ERASURE', 'RESTRICTION', 'PORTABILITY', 'OBJECTION', 'AUTOMATED'];
export const DSAR_STATUSES = ['RECEIVED', 'IN_REVIEW', 'PENDING_VERIFICATION', 'IN_PROGRESS', 'COMPLETED', 'REJECTED', 'ESCALATED'];
export const CLOSED = ['COMPLETED', 'REJECTED'];

export const TYPE_STYLES: Record<string, string> = {
  ACCESS: 'bg-blue-100 text-blue-800',
  RECTIFICATION: 'bg-yellow-100 text-yellow-800',
  ERASURE: 'bg-red-100 text-red-800',
  RESTRICTION: 'bg-orange-100 text-orange-800',
  PORTABILITY: 'bg-green-100 text-green-800',
  OBJECTION: 'bg-orange-100 text-orange-800',
  AUTOMATED: 'bg-purple-100 text-purple-800',
};
export const STATUS_STYLES: Record<string, string> = {
  RECEIVED: 'bg-blue-100 text-blue-800',
  IN_REVIEW: 'bg-yellow-100 text-yellow-800',
  PENDING_VERIFICATION: 'bg-orange-100 text-orange-800',
  IN_PROGRESS: 'bg-purple-100 text-purple-800',
  COMPLETED: 'bg-green-100 text-green-800',
  REJECTED: 'bg-red-100 text-red-800',
  ESCALATED: 'bg-pink-100 text-pink-800',
};

export const reference = (id: string) => id.slice(0, 8).toUpperCase();

/** What each history line says, with codes turned into the words used on screen. */
export function useEventText() {
  const t = useTranslations('dsar');
  return (event: { type: string; detail?: string | null }) => {
    let detail = event.detail ?? '';
    if (event.type === 'STATUS_CHANGED') detail = detail.split(' → ').map((s) => t(`status_${s}`)).join(' → ');
    if (event.type === 'IDENTITY_VERIFIED') {
      const [method, ...rest] = detail.split(' · ');
      detail = [t(`method_${method}`), ...rest].join(' · ');
    }
    return detail ? `${t(`event_${event.type}`)}: ${detail}` : t(`event_${event.type}`);
  };
}
