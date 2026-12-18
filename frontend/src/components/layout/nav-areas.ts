import { LayoutDashboard, CheckSquare, AlertTriangle, Shield, BookOpen, Wrench, Star, MoreHorizontal } from 'lucide-react';
import type { NavLeaf, NavSection } from './nav-model';

/**
 * Areas of the menu. The GOVERNANCE areas are not listed here: each governance is its own area, with its name,
 * icon, colour and pages taken from the model (nav-model.ts). What is here are the cross-cutting areas around
 * them, grouped by what the person wants to do.
 * An entry of the menu that is in no area shows up under "Other", so nothing gets lost; scripts/check-nav-parity.mjs
 * fails when that happens for any role, so a new page has to be given its place here.
 * `label` is the key of the name in the messages, under `nav.area`.
 */
export interface NavAreaDef {
  key: string;
  label: string;
  icon: React.ElementType;
  groups: { label?: string; hrefs: string[] }[];
}

/** Shown above the governances. */
export const AREAS_BEFORE: NavAreaDef[] = [
  {
    key: 'home', label: 'home', icon: LayoutDashboard,
    groups: [{ hrefs: ['/dashboard', '/diagnostic', '/approvals', '/portfolio'] }],
  },
  {
    key: 'work', label: 'work', icon: CheckSquare,
    groups: [
      { hrefs: ['/tasks', '/action-plans', '/projects', '/intake'] },
      { label: 'organisation', hrefs: ['/raci', '/itsm', '/reports/time-report'] },
    ],
  },
  {
    key: 'risk', label: 'riskControls', icon: AlertTriangle,
    groups: [
      { label: 'riskEvidence', hrefs: ['/risks', '/evidence', '/compliance-monitor'] },
      { label: 'controls', hrefs: ['/unified-controls', '/governance/controls', '/governance/framework-map', '/governance/gaps', '/governance/obligations'] },
    ],
  },
  {
    key: 'audit', label: 'audit', icon: Shield,
    groups: [
      { hrefs: ['/audits', '/capa', '/auditor-sessions'] },
      { label: 'templates', hrefs: ['/audit-templates', '/program-templates'] },
    ],
  },
];

/** Shown below the governances. */
export const AREAS_AFTER: NavAreaDef[] = [
  {
    key: 'docs', label: 'docsReports', icon: BookOpen,
    groups: [
      { label: 'documents', hrefs: ['/policies', '/quality/documents', '/signatures'] },
      { label: 'reports', hrefs: ['/reports', '/board-reports', '/management-body'] },
    ],
  },
  {
    key: 'tools', label: 'tools', icon: Wrench,
    groups: [
      { hrefs: ['/ai-assistant', '/automation', '/integrations', '/excel-import', '/iguard', '/academy', '/client-hub'] },
      { label: 'platform', hrefs: ['/backoffice/licensing', '/backoffice/feature-flags', '/backoffice/leads', '/backoffice/legal', '/backoffice/kyc-terms', '/backoffice/ai-billing', '/admin/support'] },
    ],
  },
];

/**
 * Pages that belong with a governance although the model lists them elsewhere (by the domain's key). They are
 * also in an area above ('/governance/obligations' with the controls), so they stay in place when the
 * governance itself leaves the menu (its only own page switched off).
 */
export const GOVERNANCE_EXTRAS: Record<string, string[]> = {
  ai: ['/ai-tools'],
  regulatory: ['/regulatory-feed', '/governance/obligations'],
};

/** The entry that matches the current page: the longest href wins ('/nis2/incidents' over '/nis2'). */
export function activeHref(pathname: string, hrefs: string[]): string | undefined {
  return hrefs
    .filter(h => !h.includes('?') && (pathname === h || pathname.startsWith(h + '/')))
    .sort((a, b) => b.length - a.length)[0];
}

export interface AreaView {
  key: string;
  label: string;
  icon: React.ElementType;
  groups: { label?: string; items: NavLeaf[] }[];
  /** Governances keep their colour. */
  color?: string;
  /** Areas of one block are together in the rail; a divider goes between blocks. */
  block: number;
}

/** Areas that cannot be hidden or moved by the user: Home first, and "Other" (what is in no area) last. */
export const HOME_AREA = 'home';
export const FAVOURITES_AREA = 'favs';
export const OTHER_AREA = 'other';

/**
 * Builds the areas of the menu from its model. Pure: the app, the tests and scripts/check-nav-parity.mjs run it.
 * `tr` gives the text of a message under `nav` (for instance 'area.home').
 * The Favourites area is always there: what it holds depends on the person, so the menu fills it in.
 */
export function buildAreas(sections: NavSection[], items: NavLeaf[], tr: (key: string) => string): AreaView[] {
  const byHref = new Map<string, NavLeaf>();
  for (const item of items) if (!byHref.has(item.href)) byHref.set(item.href, item); // some pages are listed twice
  const used = new Set<string>();
  const pick = (hrefs: string[]) => hrefs.flatMap(h => { const item = byHref.get(h); if (!item) return []; used.add(h); return [item]; });

  const fromDef = (a: NavAreaDef, block: number): AreaView => ({
    key: a.key, label: tr(`area.${a.label}`), icon: a.icon, block,
    groups: a.groups.map(g => ({ label: g.label ? tr(`area.${g.label}`) : undefined, items: pick(g.hrefs) })).filter(g => g.items.length),
  });
  // one area per governance (same name, icon, colour and pages as in the model)
  const governances = (sections.find(s => s.key === 'conformidade')?.domains ?? []).map((d): AreaView => ({
    key: `gov-${d.key}`, label: d.label, icon: d.icon, color: d.color, block: 1,
    groups: [{ items: pick([...d.items.map(i => i.href), ...(GOVERNANCE_EXTRAS[d.key] ?? [])]) }].filter(g => g.items.length),
  }));

  const before = AREAS_BEFORE.map(a => fromDef(a, 0)).filter(a => a.groups.length);
  const after = AREAS_AFTER.map(a => fromDef(a, 2)).filter(a => a.groups.length);
  const favourites: AreaView = { key: FAVOURITES_AREA, label: tr('ui.favourites'), icon: Star, groups: [], block: 0 };
  const home = before.filter(a => a.key === HOME_AREA);
  const built = [...home, favourites, ...before.filter(a => a.key !== HOME_AREA), ...governances.filter(a => a.groups.length), ...after];

  const rest = [...byHref.values()].filter(i => !used.has(i.href));
  if (rest.length) built.push({ key: OTHER_AREA, label: tr('area.other'), icon: MoreHorizontal, groups: [{ items: rest }], block: after.length ? 2 : 1 });
  return built;
}
