'use client';

// Regulatory Monitoring: what the feed, the follow panel and the task dialog share.
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Lock } from 'lucide-react';
import { api } from '@/lib/api';

export interface Source { key: string; label: string; jurisdiction: string; lastSuccessAt: string | null; failing: boolean }
export interface Watch { topics: string[]; sources: string[]; emailAlerts: boolean; configured: boolean }
export interface Features { addon: boolean; watch: Watch; topics: string[]; sources: Source[]; minMinutesBetweenRuns: number }

export const primary = 'px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 text-sm font-medium disabled:opacity-50';
export const secondary = 'px-4 py-2 border rounded-lg bg-white text-gray-700 hover:bg-gray-50 text-sm font-medium disabled:opacity-50';
export const input = 'w-full border rounded-lg px-3 py-2 text-sm bg-white';

export const errorText = (e: any, fallback: string): string => e?.response?.data?.message?.toString() ?? fallback;

/** Some source names are descriptive and have a translation; proper names stay as the server sends them. */
export function useSourceName() {
  const t = useTranslations('regulatoryFeed');
  return (key: string, fallback: string) => {
    if (key === 'OTHER') return t('sourceOther');
    return t.has(`source_${key}`) ? t(`source_${key}`) : fallback;
  };
}

/** Asks for the add-on with one click (a support ticket). */
export function RegulatoryAddonNotice() {
  const t = useTranslations('regulatoryFeed');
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
        subject: 'Ativar o add-on Regulatory Monitoring',
        // i18n-ignore
        description: 'Gostaríamos de ativar o add-on Regulatory Monitoring (recolha das fontes oficiais, filtro por temas, alertas por email e passagem de uma publicação a alteração ou tarefa). Por favor contactem-nos com as condições.',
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
