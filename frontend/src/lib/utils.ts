import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { format, formatDistanceToNow, isPast } from 'date-fns';
import { enGB, es, fr, pt } from 'date-fns/locale';
import { cookieLocale } from '@/i18n/format';

const DATE_FNS_LOCALES = { pt, en: enGB, es, fr };

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(date: string | Date | null | undefined): string {
  if (!date) return '—';
  return format(new Date(date), 'dd/MM/yyyy');
}

/** The value of a datetime-local field is the local time of the browser, not UTC. */
export function localDateTime(value?: string | null): string {
  const d = value ? new Date(value) : new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/** The instant to send for what such a field holds; an empty field stays empty. */
export function instantOf(value: string): string {
  return value ? new Date(value).toISOString() : '';
}

export function formatDateTime(date: string | Date | null | undefined): string {
  if (!date) return '—';
  return format(new Date(date), 'dd/MM/yyyy HH:mm');
}

export function formatRelative(date: string | Date | null | undefined): string {
  if (!date) return '—';
  const locale = DATE_FNS_LOCALES[cookieLocale() as keyof typeof DATE_FNS_LOCALES] ?? pt;
  return formatDistanceToNow(new Date(date), { addSuffix: true, locale });
}

export function isOverdue(date: string | Date | null | undefined): boolean {
  if (!date) return false;
  return isPast(new Date(date));
}

export function getRiskColor(score: number): string {
  if (score >= 20) return 'text-red-700 bg-red-100';
  if (score >= 12) return 'text-orange-700 bg-orange-100';
  if (score >= 6) return 'text-yellow-700 bg-yellow-100';
  return 'text-green-700 bg-green-100';
}

export function getRiskLabel(score: number): string {
  if (score >= 20) return 'Critical';
  if (score >= 12) return 'High';
  if (score >= 6) return 'Medium';
  return 'Low';
}

export function getStatusColor(status: string): string {
  const map: Record<string, string> = {
    ACTIVE: 'bg-green-100 text-green-800',
    DRAFT: 'bg-gray-100 text-gray-800',
    PAUSED: 'bg-yellow-100 text-yellow-800',
    COMPLETED: 'bg-blue-100 text-blue-800',
    ARCHIVED: 'bg-gray-100 text-gray-600',
    TODO: 'bg-gray-100 text-gray-800',
    IN_PROGRESS: 'bg-blue-100 text-blue-800',
    IN_REVIEW: 'bg-purple-100 text-purple-800',
    DONE: 'bg-green-100 text-green-800',
    CANCELLED: 'bg-gray-100 text-gray-500',
    OPEN: 'bg-red-100 text-red-800',
    PENDING: 'bg-yellow-100 text-yellow-800',
    APPROVED: 'bg-green-100 text-green-800',
    REJECTED: 'bg-red-100 text-red-800',
    IDENTIFIED: 'bg-blue-100 text-blue-800',
    ASSESSED: 'bg-yellow-100 text-yellow-800',
    MITIGATED: 'bg-green-100 text-green-800',
    ACCEPTED: 'bg-gray-100 text-gray-800',
    CLOSED: 'bg-gray-100 text-gray-600',
  };
  return map[status] || 'bg-gray-100 text-gray-800';
}

export function getPriorityColor(priority: string): string {
  const map: Record<string, string> = {
    CRITICAL: 'bg-red-100 text-red-800',
    HIGH: 'bg-orange-100 text-orange-800',
    MEDIUM: 'bg-yellow-100 text-yellow-800',
    LOW: 'bg-green-100 text-green-800',
  };
  return map[priority] || 'bg-gray-100 text-gray-800';
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export function truncate(str: string, length = 60): string {
  return str.length > length ? `${str.substring(0, length)}...` : str;
}

export function getInitials(firstName: string, lastName: string): string {
  return `${firstName?.[0] || ''}${lastName?.[0] || ''}`.toUpperCase();
}

/**
 * Strips empty strings, null and undefined from form data before sending to API.
 * Prevents class-validator failures on optional date/UUID fields when left blank.
 */
export function cleanFormData<T extends Record<string, any>>(data: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(data).filter(([, v]) => v !== '' && v !== null && v !== undefined),
  ) as Partial<T>;
}
