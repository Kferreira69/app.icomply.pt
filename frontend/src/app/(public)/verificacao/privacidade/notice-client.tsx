'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { cookieLocale } from '@/i18n/format';
import { AlertTriangle, Loader2, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/utils';

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

type Lang = 'pt' | 'en';
interface Section { heading: string; paragraphs?: string[]; items?: string[] }
interface Text { title: string; draftBanner: string; intro: string; sections: Section[] }
interface Notice { draft: boolean; providerLinks: string[]; pt: Text; en: Text }

/** Public page, no account: what happens to the data of a person asked to verify their identity. */
export default function NoticeClient() {
  const tr = useTranslations('identityNotice');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [failed, setFailed] = useState(false);
  const [lang, setLang] = useState<Lang>('pt');

  useEffect(() => {
    if (!navigator.language?.toLowerCase().startsWith('pt')) setLang('en');
    // ?v=<verification> fills in who asks, why and on what legal basis
    const v = new URLSearchParams(window.location.search).get('v');
    fetch(`${BASE_URL}/identity-verification/privacy-notice${v ? `?v=${encodeURIComponent(v)}` : ''}`, {
      headers: { 'Accept-Language': cookieLocale() },
    })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(setNotice)
      .catch(() => setFailed(true));
  }, []);

  if (failed) return (
    <p className="min-h-screen flex items-center justify-center p-6 text-center text-sm text-gray-600">
      {/* both languages of the notice on purpose */}
      Esta página não está disponível. This page is not available. dpo@icomply.pt {/* i18n-ignore */}
    </p>
  );

  if (!notice) return (
    <div className="min-h-screen flex items-center justify-center">
      <Loader2 className="w-8 h-8 animate-spin text-blue-600" aria-label={tr('loading')} />
    </div>
  );

  const t = notice[lang];
  return (
    <main lang={lang} className="max-w-2xl mx-auto px-4 py-8 space-y-6">
      <div className="flex justify-end gap-1">
        {(['pt', 'en'] as Lang[]).map(l => (
          <button key={l} onClick={() => setLang(l)} aria-pressed={lang === l}
            className={cn('px-3 py-1 rounded-md text-sm font-medium', lang === l ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100')}>
            {l.toUpperCase()}
          </button>
        ))}
      </div>
      {notice.draft && (
        <p className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" /> {t.draftBanner}
        </p>
      )}
      <header className="space-y-3">
        <ShieldCheck className="w-8 h-8 text-blue-600" />
        <h1 className="text-2xl font-bold text-gray-900">{t.title}</h1>
        <p className="text-sm text-gray-700 leading-relaxed">{t.intro}</p>
      </header>
      {t.sections.map(s => (
        <section key={s.heading} className="space-y-2">
          <h2 className="text-base font-semibold text-gray-900">{s.heading}</h2>
          {s.items && (
            <ul className="list-disc pl-5 space-y-1 text-sm text-gray-700 leading-relaxed">
              {s.items.map(i => <li key={i}>{i}</li>)}
            </ul>
          )}
          {s.paragraphs?.map(p => <p key={p} className="text-sm text-gray-700 leading-relaxed">{p}</p>)}
        </section>
      ))}
      <section className="space-y-2 border-t pt-4">
        <h2 className="text-base font-semibold text-gray-900">Didit</h2>{/* i18n-ignore */}
        {notice.providerLinks.map(url => (
          <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="block text-sm text-blue-700 hover:underline break-all">{url}</a>
        ))}
      </section>
    </main>
  );
}
