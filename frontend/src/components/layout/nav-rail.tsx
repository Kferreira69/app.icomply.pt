'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Columns2, PanelLeftClose, PanelLeftOpen, Plus, Search, Star, MoreHorizontal, History } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LocaleSwitcher } from '@/i18n/locale-switcher';
import { APP_VERSION } from '@/lib/releases';
import {
  useNavModel, useStarred, useRecentPages, QuickAddModal, ProToast, PLAN_RANK, PLAN_BADGE, MAX_STARRED,
  type NavLeaf,
} from './sidebar';
import { AREAS_BEFORE, AREAS_AFTER, GOVERNANCE_EXTRAS, activeHref, type NavAreaDef } from './nav-areas';

/*
 * Two-column menu (opt-in): a narrow rail with the areas, and a panel with the pages of one area.
 * Hovering another area shows its pages without leaving the current one. With the panel closed, it
 * floats over the content instead, so every page stays reachable (unlike the classic collapsed menu).
 */

interface Area {
  key: string; label: string; icon: React.ElementType; groups: { label?: string; items: NavLeaf[] }[];
  color?: string;        // governances keep the colour of the classic menu
  startsBlock?: boolean; // a divider goes above it in the rail
}

const OPEN_DELAY = 120;   // ms before a hover shows another area (avoids flicker when crossing the rail)
const CLOSE_DELAY = 250;  // ms before the preview goes away after the pointer leaves the menu

export function NavRail({ panelOpen, onTogglePanel, onUseClassic }: {
  panelOpen: boolean;
  onTogglePanel: () => void;
  onUseClassic: () => void;
}) {
  const pathname = usePathname();
  const t = useTranslations('nav');
  const { sections, allNavItems, flagsMap, userPlan } = useNavModel();
  const { starred, toggle: toggleStar, limitReached } = useStarred();
  const recents = useRecentPages(pathname, allNavItems);
  const [quickAdd, setQuickAdd] = useState(false);
  const [gatedPlan, setGatedPlan] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null); // area the user clicked
  const [preview, setPreview] = useState<string | null>(null);   // area being hovered / focused
  const [floating, setFloating] = useState(false);               // panel closed, but shown on demand
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const byHref = useMemo(() => {
    const map = new Map<string, NavLeaf>();
    for (const item of allNavItems) if (!map.has(item.href)) map.set(item.href, item); // some pages are listed twice
    return map;
  }, [allNavItems]);

  const areas: Area[] = useMemo(() => {
    const used = new Set<string>();
    const pick = (hrefs: string[]) => hrefs.flatMap(h => { const item = byHref.get(h); if (!item) return []; used.add(h); return [item]; });
    const fromDef = (a: NavAreaDef): Area => ({
      key: a.key, label: t(`area.${a.label}`), icon: a.icon,
      groups: a.groups.map(g => ({ label: g.label && t(`area.${g.label}`), items: pick(g.hrefs) })).filter(g => g.items.length),
    });
    // one area per governance of the classic menu (same name, icon, colour and pages)
    const governances: Area[] = (sections.find(s => s.key === 'conformidade')?.domains ?? []).map(d => ({
      key: `gov-${d.key}`, label: d.label, icon: d.icon, color: d.color,
      groups: [{ items: pick([...d.items.map(i => i.href), ...(GOVERNANCE_EXTRAS[d.key] ?? [])]) }].filter(g => g.items.length),
    }));
    const blocks = [AREAS_BEFORE.map(fromDef), governances, AREAS_AFTER.map(fromDef)]
      .map(block => block.filter(a => a.groups.length))
      .filter(block => block.length);
    const built = blocks.flatMap((block, i) => block.map((a, j) => ({ ...a, startsBlock: i > 0 && j === 0 })));
    const rest = [...byHref.values()].filter(i => !used.has(i.href));
    if (rest.length) built.push({ key: 'other', label: t('area.other'), icon: MoreHorizontal, groups: [{ items: rest }], startsBlock: false });
    return built;
  }, [byHref, sections, t]);

  const current = activeHref(pathname, [...byHref.keys()]);
  const currentArea = areas.find(a => a.groups.some(g => g.items.some(i => i.href === current)));
  const shownKey = preview ?? selected ?? currentArea?.key ?? areas[0]?.key;
  const shown = areas.find(a => a.key === shownKey) ?? areas[0];

  const stopTimer = () => { if (timer.current) { clearTimeout(timer.current); timer.current = null; } };
  const later = (ms: number, fn: () => void) => { stopTimer(); timer.current = setTimeout(fn, ms); };
  const dismiss = useCallback(() => { stopTimer(); setPreview(null); setFloating(false); }, []);

  // a new page: the menu goes back to showing where the user is
  useEffect(() => { stopTimer(); setPreview(null); setSelected(null); setFloating(false); }, [pathname]);
  useEffect(() => () => stopTimer(), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') dismiss(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [dismiss]);

  const requiredPlanOf = (item: NavLeaf) =>
    item.flagKey ? (flagsMap[item.flagKey] ?? 'FREE') : (item.pro ? 'PROFESSIONAL' : 'FREE');

  const row = (item: NavLeaf, keyPrefix = '') => {
    const Icon = item.icon;
    const plan = requiredPlanOf(item);
    const gated = PLAN_RANK[userPlan] < PLAN_RANK[plan];
    const active = item.href === current;
    const isStarred = starred.includes(item.href);
    return (
      <div key={keyPrefix + item.href} className="group/row relative">
        <Link
          href={item.href}
          onClick={e => { if (gated) { e.preventDefault(); setGatedPlan(plan); } else dismiss(); }}
          aria-current={active ? 'page' : undefined}
          className={cn('flex items-center gap-2.5 rounded-lg py-1.5 pl-2.5 pr-8 text-[13px] transition-colors',
            active ? 'bg-blue-50 font-semibold text-blue-700' : 'text-gray-700 hover:bg-gray-100',
            gated && 'text-gray-400')}
        >
          <Icon className="h-4 w-4 flex-shrink-0 opacity-70" />
          {/* the classic menu indents sub-pages with an arrow in the label: here the indent is real */}
          <span className={cn('truncate', item.label.startsWith('↳') && 'pl-3')} title={item.label}>
            {item.label.replace(/^↳\s*/, '')}
          </span>
          {item.badge && <span className="ml-auto rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white">{item.badge}</span>}
          {plan !== 'FREE' && gated && <span className="ml-auto rounded bg-amber-100 px-1 text-[9px] font-bold text-amber-700">{PLAN_BADGE[plan]}</span>}
        </Link>
        <button
          onClick={() => toggleStar(item.href)}
          aria-label={t(isStarred ? 'ui.favRemoveItem' : 'ui.favAddItem', { item: item.label.replace(/^↳\s*/, '') })}
          className={cn('absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 focus-visible:opacity-100',
            isStarred ? 'text-yellow-500' : 'text-gray-300 opacity-0 hover:text-yellow-500 group-hover/row:opacity-100')}
        >
          <Star className={cn('h-3.5 w-3.5', isStarred && 'fill-yellow-400')} />
        </button>
      </div>
    );
  };

  const heading = (text: string) => (
    <p className="px-2.5 pb-1 pt-3 text-[10px] font-bold uppercase tracking-widest text-gray-400">{text}</p>
  );

  const panelVisible = panelOpen || floating || preview !== null;
  const starredItems = starred.flatMap(h => byHref.get(h) ?? []);
  const recentItems = recents.flatMap(r => byHref.get(r.href) ?? []).filter(i => !starred.includes(i.href));

  // shorter screens get smaller buttons so that all areas stay in sight
  const railButton = 'flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg transition-colors [@media(max-height:800px)]:h-8 [@media(max-height:800px)]:w-8 [@media(max-height:660px)]:h-7';
  const railIdle = 'text-gray-400 hover:bg-gray-800 hover:text-white';

  return (
    <>
      {quickAdd && <QuickAddModal onClose={() => setQuickAdd(false)} />}
      {gatedPlan && <ProToast plan={gatedPlan} onDismiss={() => setGatedPlan(null)} />}
      {limitReached && (
        <div className="fixed bottom-6 left-1/2 z-[9999] -translate-x-1/2 rounded-xl bg-gray-900 px-4 py-2.5 text-xs text-white shadow-2xl">
          {t('ui.favLimit', { max: MAX_STARRED })}
        </div>
      )}

      <div
        className="relative z-30 flex h-full flex-shrink-0"
        onMouseEnter={stopTimer}
        onMouseLeave={() => later(CLOSE_DELAY, () => { setPreview(null); setFloating(false); })}
      >
        {/* ── rail ─────────────────────────────────────────────── */}
        {/* only the area list scrolls: the footer stays outside so the language menu is not clipped */}
        <nav aria-label={t('ui.areas')} className="flex w-14 flex-col items-center bg-gray-900 py-2">
          <div className="flex min-h-0 flex-1 flex-col items-center gap-0.5 overflow-y-auto overflow-x-hidden [scrollbar-width:thin] [scrollbar-color:#374151_transparent] [@media(max-height:800px)]:gap-0">
          <button onClick={() => setQuickAdd(true)} title={t('quick.title')} aria-label={t('quick.button')}
            className={cn(railButton, 'mb-1 bg-blue-600 text-white hover:bg-blue-500 [@media(max-height:800px)]:mb-0')}>
            <Plus className="h-5 w-5" />
          </button>
          {areas.map(area => {
            const Icon = area.icon;
            const isCurrent = area.key === currentArea?.key;
            const isShown = area.key === shown?.key && panelVisible;
            return (
              <Fragment key={area.key}>
                {area.startsBlock && <span aria-hidden="true" className="my-1 h-px w-6 flex-shrink-0 bg-gray-700 [@media(max-height:800px)]:my-0.5" />}
                <button
                  title={area.label}
                  aria-label={area.label}
                  aria-expanded={isShown}
                  onMouseEnter={() => later(OPEN_DELAY, () => setPreview(area.key))}
                  onFocus={() => setPreview(area.key)}
                  onClick={() => { stopTimer(); setSelected(area.key); setPreview(null); if (!panelOpen) setFloating(true); }}
                  className={cn(railButton, isCurrent ? 'bg-blue-600 text-white' : isShown ? 'bg-gray-800 text-white' : railIdle)}
                >
                  {area.color && !isCurrent
                    ? <span className={cn('flex h-6 w-6 items-center justify-center rounded-md [@media(max-height:660px)]:h-5 [@media(max-height:660px)]:w-5', area.color)}><Icon className="h-3.5 w-3.5" /></span>
                    : <Icon className="h-[18px] w-[18px]" />}
                </button>
              </Fragment>
            );
          })}
          </div>
          <div className="flex flex-col items-center gap-1 pt-1">
            <button
              onClick={() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, metaKey: true, bubbles: true }))}
              title={t('ui.searchShortcut')} aria-label={t('ui.search')} className={cn(railButton, railIdle)}>
              <Search className="h-[18px] w-[18px]" />
            </button>
          </div>
        </nav>

        {/* ── panel: docked when open, floating over the page otherwise ── */}
        {panelVisible && shown && (
          <div className={cn('flex w-60 flex-col border-r border-gray-200 bg-white',
            panelOpen ? 'max-md:absolute max-md:left-14 max-md:top-0 max-md:h-full max-md:shadow-2xl'
              : 'absolute left-14 top-0 h-full shadow-2xl')}>
            <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-3 py-3">
              <div className="min-w-0">
                {shown.color && <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400">{t('ui.governance')}</p>}
                <h2 className="truncate text-sm font-bold text-gray-900" title={shown.label}>{shown.label}</h2>
              </div>
              <button onClick={() => { dismiss(); onTogglePanel(); }}
                title={t(panelOpen ? 'ui.collapsePanel' : 'ui.pinPanel')} aria-label={t(panelOpen ? 'ui.collapsePanel' : 'ui.pinPanel')}
                className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700">
                {panelOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-2 py-2">
              {shown.groups.map((g, i) => (
                <div key={g.label ?? i}>
                  {g.label && heading(g.label)}
                  <div className="space-y-0.5">{g.items.map(item => row(item))}</div>
                </div>
              ))}
              {shown.key === 'home' && starredItems.length > 0 && (
                <div>{heading(t('ui.favourites'))}<div className="space-y-0.5">{starredItems.map(i => row(i, 'fav'))}</div></div>
              )}
              {shown.key === 'home' && recentItems.length > 0 && (
                <div>{heading(t('ui.recents'))}<div className="space-y-0.5">{recentItems.map(i => row(i, 'rec'))}</div></div>
              )}
            </div>
            <div className="border-t border-gray-100 px-3 py-2">
              <div className="flex items-center justify-between gap-2 text-xs text-gray-500">
                <Link href="/changelog" className="flex items-center gap-1 hover:text-gray-900">
                  <History className="h-3.5 w-3.5" /> {t('ui.version', { version: APP_VERSION })}
                </Link>
                <button onClick={onUseClassic} className="flex items-center gap-1 hover:text-gray-900">
                  <Columns2 className="h-3.5 w-3.5" /> {t('ui.classicMenu')}
                </button>
              </div>
              {/* the language switcher is drawn for a dark background */}
              <div className="mt-1.5 rounded-lg bg-gray-900"><LocaleSwitcher /></div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
