'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowLeft, FileQuestion, HelpCircle, LayoutDashboard, Search } from 'lucide-react';
import { useAuthStore } from '@/store/auth-store';

/**
 * A page that does not exist (a mistyped address, an old bookmark, a page that was removed): says so in plain words
 * and offers where to go next. Inside the app (with the menu) and, for visitors without a session, on its own.
 */
export function NotFoundCard({ standalone = false }: { standalone?: boolean }) {
  const t = useTranslations('access.notFound');
  const router = useRouter();
  const signedIn = useAuthStore((s) => s.isAuthenticated);

  const links = signedIn
    ? [
        { href: '/dashboard', label: t('dashboard'), icon: LayoutDashboard },
        { href: '/search', label: t('search'), icon: Search },
        { href: '/help', label: t('help'), icon: HelpCircle },
      ]
    : [{ href: '/login', label: t('login'), icon: LayoutDashboard }];

  const card = (
    <div role="alert" data-access="not-found" className="mx-auto mt-10 max-w-md rounded-2xl border border-gray-100 bg-white p-8 text-center shadow-sm sm:mt-16">
      <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50">
        <FileQuestion className="h-7 w-7 text-blue-500" />
      </div>
      <h1 className="text-lg font-bold text-gray-900">{t('title')}</h1>
      <p className="mt-2 text-sm text-gray-600">{t('body')}</p>
      <ul className="mt-6 space-y-2">
        {links.map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Link href={href} className="flex items-center justify-center gap-2 rounded-lg border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">
              <Icon className="h-4 w-4 text-gray-400" /> {label}
            </Link>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => router.back()} className="mt-4 inline-flex items-center gap-1.5 text-sm text-blue-600 hover:underline">
        <ArrowLeft className="h-4 w-4" /> {t('back')}
      </button>
    </div>
  );

  return standalone ? <main className="min-h-screen bg-gray-50 p-6">{card}</main> : card;
}
