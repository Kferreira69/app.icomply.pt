'use client';

// Vendor Security add-on: own templates, periodic reassessment and evidence uploads. The rest is open to everyone.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Lock } from 'lucide-react';
import { api, vendorQuestionnaireApi } from '@/lib/api';

/** undefined while loading, so that neither the notice nor the paid controls flash on screen. */
export function useVendorAddon(): boolean | undefined {
  const { data } = useQuery({
    queryKey: ['vendor-addon'],
    queryFn: () => vendorQuestionnaireApi.features().then((r) => r.data as { addonActive: boolean }),
  });
  return data?.addonActive;
}

/** Explains what the add-on brings and asks for it with one click (a support ticket). */
export function VendorAddonNotice() {
  const t = useTranslations('vendors.q');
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
        subject: 'Ativar o add-on Vendor Security Assessments',
        // i18n-ignore
        description: 'Gostaríamos de ativar o add-on Vendor Security Assessments (modelos próprios, reavaliação periódica e anexos de prova). Por favor contactem-nos com as condições.',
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
        {ticket ? (
          <p role="status" className="text-sm text-green-700">{t('addonSent', { ticket })}</p>
        ) : (
          <button type="button" onClick={request} disabled={busy}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium disabled:opacity-50">
            {t('addonRequest')}
          </button>
        )}
        {failed && <p role="alert" className="text-sm text-red-600">{t('actionError')}</p>}
      </div>
    </div>
  );
}
