'use client';

// Vulnerability Tracking: what the list and the modals share.
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Lock } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

export const SEVERITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'] as const;
export const STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'RISK_ACCEPTED', 'FALSE_POSITIVE'] as const;
export const ACTIVE = ['OPEN', 'IN_PROGRESS'];

export const SEVERITY_STYLES: Record<string, string> = {
  CRITICAL: 'bg-red-100 text-red-800', HIGH: 'bg-orange-100 text-orange-800', MEDIUM: 'bg-amber-100 text-amber-800',
  LOW: 'bg-sky-100 text-sky-800', INFO: 'bg-gray-100 text-gray-600',
};
export const STATUS_STYLES: Record<string, string> = {
  OPEN: 'bg-red-50 text-red-700', IN_PROGRESS: 'bg-blue-50 text-blue-700', RESOLVED: 'bg-green-50 text-green-700',
  RISK_ACCEPTED: 'bg-purple-50 text-purple-700', FALSE_POSITIVE: 'bg-gray-100 text-gray-600',
};

export const input = 'w-full border rounded-lg px-3 py-2 text-sm bg-white disabled:bg-gray-50 disabled:text-gray-500';
export const label = 'block text-sm font-medium text-gray-700 mb-1';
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
export function VulnerabilityAddonNotice() {
  const t = useTranslations('vulnerabilities');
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
        subject: 'Ativar o add-on Vulnerability Tracking',
        // i18n-ignore
        description: 'Gostaríamos de ativar o add-on Vulnerability Tracking (registo de vulnerabilidades com prazos por gravidade, alertas, importação CSV, ligação a riscos e evidências e relatório). Por favor contactem-nos com as condições.',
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
