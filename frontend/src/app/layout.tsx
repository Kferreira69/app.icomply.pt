import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { cookies } from 'next/headers';
import './globals.css';
import { Providers } from './providers';
import { I18nProvider } from '@/i18n/provider';
import type { Locale } from '@/i18n/config';
import { defaultLocale, locales } from '@/i18n/config';
import { serverTranslator } from '@/i18n/server-translator';
import { loadMessages } from '@/i18n/overrides';

const inter = Inter({ subsets: ['latin'] });

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await serverTranslator('appShell');
  return {
    title: 'iComply — Governance Operating System', // i18n-ignore (product name)
    description: t('metaDescription'),
    icons: {
      icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }],
      shortcut: '/favicon.svg',
    },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const cookie = cookieStore.get('locale')?.value as Locale | undefined;
  const locale = cookie && locales.includes(cookie) ? cookie : defaultLocale;

  // The bundled JSON of the language, plus the corrections made in the back office
  const messages = await loadMessages(locale);

  return (
    <html lang={locale} suppressHydrationWarning>
      <body className={inter.className}>
        <I18nProvider locale={locale} messages={messages}>
          <Providers>{children}</Providers>
        </I18nProvider>
      </body>
    </html>
  );
}
