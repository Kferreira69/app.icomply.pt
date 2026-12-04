'use client';

// DSAR Workflows add-on: owner and reminders, extension, identity record, response with proof and audit file.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Check, Copy, ExternalLink, Lock } from 'lucide-react';
import { api, gdprApi } from '@/lib/api';

export interface DsarFeatures {
  addonActive: boolean;
  publicFormPath: string | null;
  emailAvailable: boolean;
}

export function useDsarFeatures(): DsarFeatures | undefined {
  const { data } = useQuery({
    queryKey: ['dsar-features'],
    queryFn: () => gdprApi.dsar.features().then((r) => r.data as DsarFeatures),
  });
  return data;
}

/** Explains what the add-on brings and asks for it with one click (a support ticket). */
export function DsarAddonNotice() {
  const t = useTranslations('dsar');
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
        subject: 'Ativar o add-on DSAR Workflows',
        // i18n-ignore
        description: 'Gostaríamos de ativar o add-on DSAR Workflows (responsável e lembretes, prorrogação, verificação de identidade, resposta com comprovativo e dossiê). Por favor contactem-nos com as condições.',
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

/** Address of the organisation's public form, to publish in its privacy policy. */
export function PublicFormCard({ path }: { path: string }) {
  const t = useTranslations('dsar');
  const [copied, setCopied] = useState(false);
  const url = typeof window === 'undefined' ? path : `${window.location.origin}${path}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* the address stays selectable */ }
  }

  return (
    <div className="bg-white rounded-xl border p-4 space-y-2">
      <p className="text-sm font-semibold text-gray-900">{t('portalTitle')}</p>
      <p className="text-sm text-gray-500">{t('portalHelp')}</p>
      <div className="flex flex-wrap items-center gap-2">
        <code className="text-sm bg-gray-50 border rounded-lg px-3 py-1.5 break-all select-all">{url}</code>
        <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 text-sm text-blue-600 hover:underline">
          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />} {copied ? t('copied') : t('copy')}
        </button>
        <a href={path} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm text-blue-600 hover:underline">
          <ExternalLink className="w-4 h-4" /> {t('open')}
        </a>
      </div>
    </div>
  );
}
