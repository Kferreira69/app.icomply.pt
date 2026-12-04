/**
 * The release notes in the language of the person reading them. releases.ts (Portuguese) is the source of truth:
 * each translation only carries the texts, aligned with it; versions, dates and kinds always come from the source.
 */
import { Lang } from '../common/i18n/language';
import { Release, RELEASES } from '../releases';
import { RELEASES_EN } from './en';
import { RELEASES_ES } from './es';
import { RELEASES_FR } from './fr';

/** By version: the title and, for each group of changes of the source (same order), its items. */
export type ReleaseTexts = Record<string, { title: string; items: string[][] }>;

export const RELEASE_TRANSLATIONS: Record<Exclude<Lang, 'pt'>, ReleaseTexts> = {
  en: RELEASES_EN,
  es: RELEASES_ES,
  fr: RELEASES_FR,
};

/** A release without a translation is shown as written (release-notes.spec.ts keeps that from shipping). */
export function releasesIn(lang: Lang): Release[] {
  if (lang === 'pt') return RELEASES;
  const texts = RELEASE_TRANSLATIONS[lang];
  return RELEASES.map((release) => {
    const t = texts[release.version];
    if (!t) return release;
    return {
      ...release,
      title: t.title,
      changes: release.changes.map((change, i) => ({ kind: change.kind, items: t.items[i] ?? change.items })),
    };
  });
}
