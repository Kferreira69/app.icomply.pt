import { cookies } from 'next/headers';
import { createTranslator, type useTranslations } from 'next-intl';
import { defaultLocale, locales, type Locale } from './config';
import { loadMessages } from './overrides';

/** Translator for server components and metadata: same `locale` cookie as the root layout. */
export async function serverTranslator(namespace: string) {
  const value = (await cookies()).get('locale')?.value as Locale | undefined;
  const locale = value && locales.includes(value) ? value : defaultLocale;
  const messages = await loadMessages(locale);
  const t = createTranslator({ locale, messages, namespace: namespace as never });
  return { locale, t: t as unknown as ReturnType<typeof useTranslations> };
}
