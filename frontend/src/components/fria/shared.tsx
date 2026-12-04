'use client';

// FRIA Engine: what the list and the editor share.
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Lock } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

export const AREAS = [
  'H_BIOMETRICS', 'H_CRITICAL_INFRA', 'H_EDUCATION', 'H_EMPLOYMENT', 'H_ESSENTIAL_SERVICES',
  'H_LAW_ENFORCEMENT', 'H_MIGRATION', 'H_JUSTICE_DEMOCRACY', 'NOT_ANNEX_III',
] as const;
export const DEPLOYERS = ['PUBLIC_BODY', 'PUBLIC_SERVICE', 'OTHER'] as const;
export const FREQUENCIES = ['CONTINUOUS', 'DAILY', 'WEEKLY', 'MONTHLY', 'OCCASIONAL'] as const;
export const CONCLUSIONS = ['PROCEED', 'CONDITIONS', 'DO_NOT_DEPLOY'] as const;
export const RIGHTS = [
  'DIGNITY', 'LIBERTY', 'PRIVATE_LIFE', 'DATA_PROTECTION', 'EXPRESSION', 'ASSEMBLY', 'EDUCATION', 'WORK', 'PROPERTY',
  'ASYLUM', 'EQUALITY', 'NON_DISCRIMINATION', 'GENDER_EQUALITY', 'CHILD', 'ELDERLY', 'DISABILITY', 'WORKERS',
  'SOCIAL_SECURITY', 'HEALTH', 'SERVICES', 'CONSUMER', 'GOOD_ADMINISTRATION', 'REMEDY', 'INNOCENCE',
] as const;

export const STATUS_STYLES: Record<string, string> = { DRAFT: 'bg-amber-50 text-amber-800', APPROVED: 'bg-green-50 text-green-700' };

export interface Group { id: string; name: string; description: string | null; size: string | null; vulnerable: boolean }
export interface Risk {
  id: string;
  description: string;
  rights: string[];
  groupIds: string[];
  likelihood: number;
  severity: number;
  measures: string | null;
  residualLikelihood: number | null;
  residualSeverity: number | null;
}

export interface FriaOptions {
  owners: { id: string; name: string }[];
  systems: { id: string; name: string; retiredAt: string | null }[];
  dpias: { id: string; title: string; status: string }[];
}

export const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const input = 'w-full border rounded-lg px-3 py-2 text-sm bg-white disabled:bg-gray-50 disabled:text-gray-600';
export const label = 'block text-sm font-medium text-gray-700 mb-1';
export const help = 'text-xs text-gray-500 mt-1';
export const primary = 'px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium disabled:opacity-50';
export const secondary = 'px-4 py-2 border rounded-lg bg-white text-gray-700 hover:bg-gray-50 text-sm font-medium disabled:opacity-50';

export const errorText = (e: any, fallback: string): string => e?.response?.data?.message?.toString() ?? fallback;

/** Dates are days: shown as recorded, whatever the time zone of the reader. */
export const dayText = (value: string | null | undefined, locale: string) =>
  value ? new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString(locale) : '—';

export function Badge({ className, children }: { className: string; children: React.ReactNode }) {
  return <span className={cn('inline-block px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap', className)}>{children}</span>;
}

/** Asks for the add-on with one click (a support ticket). */
export function FriaAddonNotice() {
  const t = useTranslations('fria');
  const [ticket, setTicket] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  async function request() {
    setBusy(true);
    setFailed(false);
    try {
      // written in Portuguese on purpose: it is read by our support team
      const { data } = await api.post('/support-tickets', {
        category: 'ONBOARDING', priority: 'MEDIUM',
        subject: 'Ativar o add-on FRIA Engine',
        // i18n-ignore
        description: 'Gostaríamos de ativar o add-on FRIA Engine (avaliação de impacto nos direitos fundamentais do artigo 27.º do Regulamento de IA, com aprovação, notificação, revisão e documento em PDF). Por favor contactem-nos com as condições.',
      });
      setTicket(data?.ticketNumber ?? '—');
    } catch { setFailed(true); } finally { setBusy(false); }
  }

  return (
    <div className="bg-white rounded-xl border border-amber-200 shadow-sm p-5 flex items-start gap-3">
      <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0"><Lock className="w-5 h-5" /></div>
      <div className="space-y-2">
        <p className="font-semibold text-gray-900">{t('addonTitle')}</p>
        <p className="text-sm text-gray-600">{t('addonIncludes')}</p>
        <p className="text-sm text-gray-500">{t('addonStillOpen')}</p>
        {ticket
          ? <p role="status" className="text-sm text-green-700">{t('addonSent', { ticket })}</p>
          : <button type="button" onClick={request} disabled={busy} className={primary}>{t('addonRequest')}</button>}
        {failed && <p role="alert" className="text-sm text-red-600">{t('actionError')}</p>}
      </div>
    </div>
  );
}
