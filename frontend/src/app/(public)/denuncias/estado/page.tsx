'use client';

import { useState, useEffect } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { intlLocale } from '@/i18n/format';
import { whistleblowApi } from '@/lib/api';
import { Shield, Search, Clock, CheckCircle, AlertTriangle, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ReporterConversation } from './conversation';

// names of the statuses and categories are in the messages, by code
const STATUS_CONFIG: Record<string, { color: string; icon: any }> = {
  RECEIVED:            { color: 'text-amber-700 bg-amber-50 border-amber-200',    icon: Clock },
  ACKNOWLEDGED:        { color: 'text-blue-700 bg-blue-50 border-blue-200',       icon: CheckCircle },
  UNDER_INVESTIGATION: { color: 'text-purple-700 bg-purple-50 border-purple-200', icon: Search },
  CONCLUDED:           { color: 'text-green-700 bg-green-50 border-green-200',    icon: CheckCircle },
  UNFOUNDED:           { color: 'text-gray-600 bg-gray-50 border-gray-200',       icon: XCircle },
  ARCHIVED:            { color: 'text-gray-600 bg-gray-50 border-gray-200',       icon: XCircle },
};

const CATEGORIES = new Set([
  'CORRUPTION', 'FRAUD', 'BRIBERY', 'CONFLICT_OF_INTEREST', 'ABUSE_OF_POWER', 'EMBEZZLEMENT',
  'MISUSE_OF_INFORMATION', 'DATA_BREACH', 'WORKPLACE_HARASSMENT', 'SAFETY_VIOLATION', 'ENVIRONMENTAL_VIOLATION', 'OTHER',
]);

export default function CheckStatusPage() {
  const t = useTranslations('whistleblow');
  const dateLocale = intlLocale(useLocale());
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [org, setOrg] = useState('');
  // The code that found the report: what is typed afterwards does not change whose conversation is shown.
  const [found, setFound] = useState('');

  // Pre-fill the token from the link: after '#' (the link of the success page) or, on links kept from before, in the
  // query. Once read it is taken out of the address bar.
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      setOrg(url.searchParams.get('org') ?? '');
      const fromUrl = new URLSearchParams(url.hash.slice(1)).get('token') ?? url.searchParams.get('token');
      if (fromUrl) {
        url.searchParams.delete('token');
        url.hash = '';
        window.history.replaceState(window.history.state, '', url.pathname + url.search);
        setToken(fromUrl);
        // Auto-search
        setTimeout(() => handleCheck(fromUrl), 100);
      }
    }
  }, []);

  const handleCheck = async (given?: string) => {
    const tokenToUse = given ?? token;
    if (!tokenToUse.trim()) {
      setError(t('public.error.tokenRequired'));
      return;
    }
    setLoading(true);
    setError('');
    setData(null);
    try {
      const res = await whistleblowApi.checkStatus(tokenToUse.trim());
      setData(res.data);
      setFound(tokenToUse.trim());
    } catch (err: any) {
      const status = err.response?.status;
      setError(t(status === 404 ? 'public.error.notFound' : status === 429 ? 'public.error.tooMany' : 'public.error.status'));
    }
    setLoading(false);
  };

  const statusKey = data && STATUS_CONFIG[data.status] ? data.status : 'RECEIVED';
  const statusCfg = data ? STATUS_CONFIG[statusKey] : null;
  const StatusIcon = statusCfg?.icon;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 to-slate-800">
      {/* Header */}
      <div className="bg-white/10 backdrop-blur border-b border-white/10 px-4 py-4">
        <div className="max-w-xl mx-auto flex items-center gap-3">
          <div className="w-10 h-10 bg-blue-500 rounded-lg flex items-center justify-center">
            <Shield className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-white font-bold text-lg">{t('public.statusPageTitle')}</h1>
            <p className="text-white/60 text-xs">
              {t('public.statusPageSubtitle')}
            </p>
          </div>
        </div>
      </div>

      <div className="max-w-xl mx-auto p-4 pt-8">
        <div className="bg-white rounded-2xl shadow-xl p-6">
          <p className="text-sm text-gray-600 mb-4">
            {t.rich('public.statusIntro', { strong: (chunks) => <strong>{chunks}</strong> })}
          </p>

          <div className="flex gap-3">
            <input
              value={token}
              onChange={e => setToken(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleCheck()}
              placeholder={t('public.tokenPlaceholder')}
              className="min-w-0 flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm font-mono"
            />
            <button
              onClick={() => handleCheck()}
              disabled={loading}
              className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2"
            >
              <Search className="w-4 h-4" />
              {t(loading ? 'public.checking' : 'public.check')}
            </button>
          </div>

          {error && (
            <div className="mt-3 flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg">
              <AlertTriangle className="w-4 h-4 text-red-500 flex-shrink-0" />
              <p className="text-sm text-red-700">{error}</p>
            </div>
          )}

          {data && (
            <div className="mt-6 space-y-4">
              {/* Status badge */}
              <div className={cn(
                'flex items-center gap-3 p-4 rounded-xl border',
                statusCfg?.color,
              )}>
                {StatusIcon && <StatusIcon className="w-5 h-5 flex-shrink-0" />}
                <div>
                  <p className="font-semibold text-sm">{t(`public.statusText.${statusKey}`)}</p>
                  <p className="text-xs opacity-70">
                    {t('public.reference')} <span className="font-mono">{data.referenceCode}</span>
                  </p>
                </div>
              </div>

              {/* Details */}
              <div className="space-y-3 text-sm">
                <div className="flex justify-between py-2 border-b border-gray-100">
                  <span className="text-gray-500">{t('public.category')}</span>
                  <span className="font-medium">
                    {CATEGORIES.has(data.category) ? t(`category.${data.category}`) : data.category}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-gray-100">
                  <span className="text-gray-500">{t('public.submittedOn')}</span>
                  <span className="font-medium">
                    {new Date(data.createdAt).toLocaleDateString(dateLocale, {
                      day: '2-digit', month: 'long', year: 'numeric',
                    })}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-gray-100">
                  <span className="text-gray-500">{t('ackDeadline')}</span>
                  <span className={cn(
                    'font-medium',
                    !data.acknowledgedAt && new Date(data.ackDeadline) < new Date()
                      ? 'text-red-600'
                      : '',
                  )}>
                    {new Date(data.ackDeadline).toLocaleDateString(dateLocale)}
                    {data.acknowledgedAt && ' ✓'}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-gray-100">
                  <span className="text-gray-500">{t('resolutionDeadline')}</span>
                  <span className="font-medium">
                    {new Date(data.resolutionDeadline).toLocaleDateString(dateLocale)}
                  </span>
                </div>
                {data.acknowledgedAt && (
                  <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-gray-500">{t('acknowledgedAt')}</span>
                    <span className="font-medium text-green-700">
                      {new Date(data.acknowledgedAt).toLocaleDateString(dateLocale)}
                    </span>
                  </div>
                )}
                {data.concludedAt && (
                  <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-gray-500">{t('concludedAt')}</span>
                    <span className="font-medium">
                      {new Date(data.concludedAt).toLocaleDateString(dateLocale)}
                    </span>
                  </div>
                )}
              </div>

              {/* Conclusion (if concluded) */}
              {data.conclusionSummary && (
                <div className="p-4 bg-green-50 border border-green-200 rounded-xl">
                  <p className="text-xs font-semibold text-green-700 uppercase tracking-wide mb-1">
                    {t('public.outcome')}
                  </p>
                  <p className="text-sm text-green-800">{data.conclusionSummary}</p>
                </div>
              )}

              <ReporterConversation key={found} token={found} />

              <div className="p-3 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-500">
                {t('public.rights')}
              </div>
            </div>
          )}
        </div>

        {/* A new report needs to know the organisation; without it the link would lead nowhere. */}
        {org && (
          <div className="mt-6 text-center">
            <a
              href={`/denuncias/submeter?org=${encodeURIComponent(org)}`}
              className="text-white/60 hover:text-white text-sm transition-colors"
            >
              {t('public.newReport')}
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
