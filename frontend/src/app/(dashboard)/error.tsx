'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { AlertTriangle, RefreshCw, Send, Camera } from 'lucide-react';
import { intlLocale } from '@/i18n/format';

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations('appShell.error');
  const locale = useLocale();

  useEffect(() => {
    console.error('[Dashboard Error]', error.name, error.message, error.stack);
  }, [error]);

  const [capturing, setCapturing] = useState(false);
  const [screenshotUrl, setScreenshotUrl] = useState<string | null>(null);
  const screenshotRef = useRef<string | null>(null);

  const captureAndSend = async () => {
    setCapturing(true);
    let screenshotDataUrl: string | null = null;

    try {
      // Try html2canvas (loaded dynamically to avoid SSR issues)
      const html2canvas = (await import('html2canvas')).default;
      const canvas = await html2canvas(document.body, {
        useCORS: true,
        allowTaint: true,
        scale: 0.75,
        logging: false,
      });
      screenshotDataUrl = canvas.toDataURL('image/png');
      screenshotRef.current = screenshotDataUrl;
      setScreenshotUrl(screenshotDataUrl);

      // Auto-download the screenshot
      const link = document.createElement('a');
      link.href = screenshotDataUrl;
      link.download = `icomply-erro-${Date.now()}.png`;
      link.click();
    } catch {
      // html2canvas failed — continue without screenshot
    }

    const url = typeof window !== 'undefined' ? window.location.href : 'N/A';
    const ua  = typeof window !== 'undefined' ? window.navigator.userAgent : 'N/A';
    const ts  = new Date().toLocaleString(intlLocale(locale));

    const subject = encodeURIComponent(t('mailSubject'));
    const body = encodeURIComponent([
      t('mailGreeting'),
      '',
      t('mailIntro'),
      '',
      t('mailError', { message: error.message }),
      error.digest ? t('mailTrace', { id: error.digest }) : '',
      '',
      `URL: ${url}`,
      t('mailDate', { date: ts }),
      t('mailBrowser', { browser: ua }),
      '',
      screenshotDataUrl ? t('mailAttach') : t('mailNoScreenshot'),
    ].filter(Boolean).join('\n'));

    window.open(`mailto:support@icomply.pt?subject=${subject}&body=${body}`);
    setCapturing(false);
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-[500px] text-center p-8">
      <div className="bg-red-50 border border-red-200 rounded-2xl p-8 max-w-lg w-full shadow-sm">
        <AlertTriangle className="w-10 h-10 text-red-500 mx-auto mb-4" />
        <h2 className="text-lg font-bold text-red-800 mb-2">{t('title')}</h2>
        <p className="text-sm text-red-600 mb-2">{t('unexpected')}</p>
        {error.message && (
          <details className="mb-2 text-left">
            <summary className="cursor-pointer text-xs text-red-400">{t('technical')}</summary>
            <p className="mt-1 text-xs text-red-500 font-mono break-all">{error.message}</p>
          </details>
        )}
        {error.digest && (
          <p className="text-xs text-red-400 mb-2 font-mono">{t('id', { id: error.digest })}</p>
        )}
        <p className="text-xs text-red-400 mb-6">
          {t('hint')}
        </p>

        {screenshotUrl && (
          <div className="mb-4 border border-red-200 rounded-xl overflow-hidden">
            <p className="text-xs text-red-500 bg-red-100 py-1.5 px-3 text-left font-medium">
              {t('captured')}
            </p>
            <img src={screenshotUrl} alt={t('screenshotAlt')} className="w-full max-h-48 object-cover object-top" />
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            onClick={reset}
            className="flex items-center gap-2 px-5 py-2.5 bg-red-600 text-white rounded-xl text-sm font-semibold hover:bg-red-700 transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            {t('retry')}
          </button>
          <button
            onClick={captureAndSend}
            disabled={capturing}
            className="flex items-center gap-2 px-5 py-2.5 bg-white border border-red-200 text-red-600 rounded-xl text-sm font-semibold hover:bg-red-50 transition-colors disabled:opacity-60 disabled:cursor-wait"
          >
            {capturing ? (
              <>
                <Camera className="w-4 h-4 animate-pulse" />
                {t('capturing')}
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                {t('sendSupport')}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
