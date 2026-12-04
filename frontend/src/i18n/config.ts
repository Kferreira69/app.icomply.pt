export const locales = ['pt', 'en', 'fr', 'es'] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = 'pt';

// each language is listed by its own name
export const localeNames: Record<Locale, string> = {
  pt: 'Português', // i18n-ignore
  en: 'English',
  fr: 'Français', // i18n-ignore
  es: 'Español', // i18n-ignore
};

export const localeFlags: Record<Locale, string> = {
  pt: '🇵🇹',
  en: '🇬🇧',
  fr: '🇫🇷',
  es: '🇪🇸',
};

// DeepL language codes (source is always EN)
export const deeplTargetCode: Record<Locale, string> = {
  pt: 'PT-PT',
  en: 'EN-GB',
  fr: 'FR',
  es: 'ES',
};
