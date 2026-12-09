'use client';

// What a visitor sees when a link does not open, whatever the reason.
import { useTranslations } from 'next-intl';
import { Link2Off } from 'lucide-react';

export function LinkUnavailable() {
  const t = useTranslations('publicLink');
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-10 max-w-md w-full text-center">
        <Link2Off className="w-12 h-12 text-gray-300 mx-auto mb-4" />
        <h1 className="text-lg font-bold text-gray-900 mb-2">{t('unavailableTitle')}</h1>
        <p className="text-gray-500 text-sm">{t('unavailableText')}</p>
      </div>
    </div>
  );
}
