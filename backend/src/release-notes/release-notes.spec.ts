import { RELEASES } from '../releases';
import { LANGS, requestedLanguage } from '../common/i18n/language';
import { HealthController } from '../health/health.controller';
import { RELEASE_TRANSLATIONS, releasesIn } from '.';

const shape = (items: string[][]) => items.map((group) => group.length);

describe('release notes in every language', () => {
  const translated = LANGS.filter((l): l is 'en' | 'es' | 'fr' => l !== 'pt');

  it.each(translated)('%s: every release of releases.ts has a translation with the same number of items', (lang) => {
    const texts = RELEASE_TRANSLATIONS[lang];
    for (const release of RELEASES) {
      const t = texts[release.version];
      expect({ version: release.version, translated: !!t }).toEqual({ version: release.version, translated: true });
      expect({ version: release.version, items: shape(t.items) })
        .toEqual({ version: release.version, items: shape(release.changes.map((c) => c.items)) });
      expect(t.title.trim()).toBeTruthy();
      expect(t.items.flat().every((item) => item.trim())).toBe(true);
    }
    // nothing left over from a version that does not exist
    expect(Object.keys(texts).sort()).toEqual(RELEASES.map((r) => r.version).sort());
  });

  it.each(translated)('%s: keeps versions, dates and kinds and changes the texts', (lang) => {
    const result = releasesIn(lang);
    expect(result.map((r) => [r.version, r.date, r.changes.map((c) => c.kind)]))
      .toEqual(RELEASES.map((r) => [r.version, r.date, r.changes.map((c) => c.kind)]));
    result.forEach((r, i) => expect(r.title).not.toBe(RELEASES[i].title));
  });

  it('is served in the language of Accept-Language, Portuguese otherwise', () => {
    const controller = new HealthController(null as any, null as any, null);
    expect(controller.getReleases()).toBe(RELEASES);
    expect(controller.getReleases('pt')).toBe(RELEASES);
    expect(controller.getReleases('de-DE,de;q=0.9')).toBe(RELEASES);
    expect(controller.getReleases('en')).toEqual(releasesIn('en'));
    expect(controller.getReleases('es-ES,es;q=0.9,en;q=0.8')).toEqual(releasesIn('es'));
    expect(controller.getReleases('fr')).toEqual(releasesIn('fr'));
  });
});

describe('Accept-Language', () => {
  it.each([
    ['pt', 'pt'], ['en', 'en'], ['es', 'es'], ['fr', 'fr'],
    ['pt-PT,pt;q=0.9,en;q=0.8', 'pt'], ['en-GB', 'en'], ['de-DE,de;q=0.9,fr;q=0.8,en;q=0.7', 'fr'],
    ['en;q=0.5, es;q=0.9', 'es'], ['FR-fr', 'fr'], ['de', 'pt'], ['en;q=0, de', 'pt'],
  ])('%s -> %s', (header, lang) => expect(requestedLanguage(header)).toBe(lang));

  it.each([undefined, null, '', '*'])('%s: nothing asked for', (header) => expect(requestedLanguage(header)).toBeNull());
});
