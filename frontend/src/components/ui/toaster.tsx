'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AlertCircle, X } from 'lucide-react';

const EVENT = 'icomply:error';

/** Shows why the server refused a change. Used by mutations that have no error handling of their own. */
export function showError(error: unknown) {
  if (typeof window === 'undefined') return;
  const response = (error as any)?.response;
  const data = response?.data;
  // The server's own sentence is only useful for refusals (4xx); anything else gets the generic one.
  const refused = response?.status >= 400 && response?.status < 500;
  const detail = Array.isArray(data?.errors) ? data.errors.join(' · ') : data?.message;
  window.dispatchEvent(new CustomEvent(EVENT, { detail: refused && typeof detail === 'string' ? detail : '' }));
}

export function Toaster() {
  const t = useTranslations('appShell');
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const onError = (event: Event) => {
      setMessage((event as CustomEvent<string>).detail);
      clearTimeout(timer);
      timer = setTimeout(() => setMessage(null), 8000);
    };
    window.addEventListener(EVENT, onError);
    return () => {
      window.removeEventListener(EVENT, onError);
      clearTimeout(timer);
    };
  }, []);

  // '' stands for the generic sentence, written here in the chosen language
  if (message === null) return null;
  return (
    <div
      role="alert"
      className="fixed bottom-4 left-1/2 z-[100] flex w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 shadow-lg"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <p className="flex-1 break-words">{message || t('genericError')}</p>
      <button type="button" onClick={() => setMessage(null)} aria-label={t('close')} className="shrink-0 text-red-500 hover:text-red-700">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
