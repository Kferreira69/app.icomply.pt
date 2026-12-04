'use client';

// Advanced Reporting: what the builder, the comparison and the page share.
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Lock } from 'lucide-react';
import { api } from '@/lib/api';

export interface SectionSpec { key: string; columns: string[]; statuses: string[]; sorts: string[]; byProject: boolean }
export interface Features {
  addon: boolean;
  indicators: { key: string; unit: string }[];
  sections: SectionSpec[];
  comparisons: string[];
  maxRows: number;
  projects: { id: string; name: string }[];
}
export interface SectionConfig { key: string; statuses: string[]; projectId: string | null; sort: string; direction: 'asc' | 'desc'; limit: number }
export interface ReportConfig { indicators: string[]; sections: SectionConfig[]; compare: string }
export interface Definition { id: string; name: string; config: ReportConfig; updatedAt: string }
export interface Indicator {
  key: string;
  unit: string;
  value: number;
  change: { previous: number; difference: number; trend: 'better' | 'worse' | 'same' | 'neutral' } | null;
}

export const card = 'bg-white rounded-xl border border-gray-100 shadow-sm p-6';
export const input = 'border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none';
export const primary = 'px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90 disabled:opacity-50';
export const secondary = 'px-4 py-2 border border-gray-200 rounded-lg bg-white text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50';

/** A stored day (YYYY-MM-DD) as day/month/year. */
export const dayLabel = (day: string) => day.split('-').reverse().join('/');

const TREND: Record<string, string> = { better: 'text-green-700', worse: 'text-red-700', same: 'text-gray-500', neutral: 'text-gray-500' };

export function IndicatorCards({ indicators }: { indicators: Indicator[] }) {
  const t = useTranslations('reportsAdvanced');
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      {indicators.map((i) => (
        <div key={i.key} className="rounded-xl bg-gray-50 border border-gray-100 p-3">
          <p className="text-xl font-bold text-gray-900">{i.value}{i.unit}</p>
          <p className="text-xs text-gray-600">{t(`ind_${i.key}`)}</p>
          {i.change && (
            <p className={`text-xs mt-1 ${TREND[i.change.trend]}`}>
              {i.change.difference > 0 ? '+' : ''}{i.change.difference}
              {' '}({t('before', { value: `${i.change.previous}${i.unit}` })})
              {i.change.trend === 'better' || i.change.trend === 'worse' ? ` · ${t(`trend_${i.change.trend}`)}` : ''}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

/** What the add-on brings, and one click to ask for it (a support ticket). */
export function AdvancedAddonNotice() {
  const t = useTranslations('reportsAdvanced');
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
        subject: 'Ativar o add-on Advanced Reporting', // i18n-ignore
        description: 'Gostaríamos de ativar o add-on Advanced Reporting (relatórios à medida, comparação entre períodos, relatório consolidado de auditorias, painel executivo e envio do ficheiro por email). Por favor contactem-nos com as condições.', // i18n-ignore
      });
      setTicket(data?.ticketNumber ?? '—');
    } catch { setFailed(true); } finally { setBusy(false); }
  }

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-5" data-testid="advanced-addon-notice">
      <p className="flex items-center gap-2 font-semibold text-amber-900"><Lock className="w-4 h-4" /> {t('addonTitle')}</p>
      <p className="text-sm text-amber-900 mt-1">{t('addonIncludes')}</p>
      <p className="text-sm text-amber-800 mt-1">{t('addonStillOpen')}</p>
      {ticket ? (
        <p role="status" className="text-sm font-medium text-green-700 mt-3">{t('addonSent', { ticket })}</p>
      ) : (
        <button type="button" onClick={request} disabled={busy} className={`${primary} mt-3`}>{t('addonRequest')}</button>
      )}
      {failed && <p role="alert" className="text-sm text-red-700 mt-2">{t('actionError')}</p>}
    </div>
  );
}
