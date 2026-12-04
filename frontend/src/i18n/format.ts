// BCP 47 tag used to format dates and numbers in each language of the app.
// A bare 'pt' or 'en' would give the Brazilian and American formats.
const TAGS: Record<string, string> = { pt: 'pt-PT', en: 'en-GB', es: 'es-ES', fr: 'fr-FR' };

export const intlLocale = (locale: string): string => TAGS[locale] ?? TAGS.pt;

/** The language the user chose, for code outside React (the same cookie the locale switcher writes). */
export function cookieLocale(): string {
  if (typeof document === 'undefined') return 'pt';
  const value = document.cookie.split('; ').find(c => c.startsWith('locale='))?.split('=')[1];
  return value && value in TAGS ? value : 'pt';
}
