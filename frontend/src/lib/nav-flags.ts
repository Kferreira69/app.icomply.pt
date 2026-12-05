/**
 * A feature switched off in the backoffice is answered by /feature-flags/public as DISABLED.
 * It leaves the menu for everyone; a key the server does not know about stays as it was.
 */
export const DISABLED = 'DISABLED';

interface Leaf { href: string; flagKey?: string }
interface Section { items?: Leaf[]; domains?: { items: Leaf[] }[] }

export function splitDisabled<S extends Section>(sections: S[], flags: Record<string, string>) {
  const disabledHrefs: string[] = [];
  const keep = <L extends Leaf>(items: L[]) => items.filter(item => {
    if (!item.flagKey || flags[item.flagKey] !== DISABLED) return true;
    disabledHrefs.push(item.href);
    return false;
  });
  const shown = sections
    .map(section => ({
      ...section,
      items: section.items && keep(section.items),
      domains: section.domains && section.domains
        .map(domain => ({ ...domain, items: keep(domain.items) }))
        .filter(domain => domain.items.length > 0),
    }) as S)
    .filter(section => (section.items?.length ?? 0) + (section.domains?.length ?? 0) > 0);
  return { sections: shown, disabledHrefs };
}
