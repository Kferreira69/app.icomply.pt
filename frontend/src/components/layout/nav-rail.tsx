'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Lock, PanelLeftClose, PanelLeftOpen, Plus, Search, Star, History, SlidersHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LocaleSwitcher } from '@/i18n/locale-switcher';
import { APP_VERSION } from '@/lib/releases';
import { PLAN_BADGE, type NavLeaf } from './nav-model';
import { useNavModel } from './use-nav-model';
import { useStarred, useRecentPages, useAreaPrefs, orderAreas, MAX_STARRED } from './nav-prefs';
import { QuickAddModal, ProToast, CustomizePanel, useQuickCreate } from './nav-widgets';
import { buildAreas, activeHref, HOME_AREA, FAVOURITES_AREA, OTHER_AREA, type AreaView } from './nav-areas';

/*
 * The menu: a narrow rail with the areas, and a panel with the pages of one area.
 * Hovering another area shows its pages without leaving the current one. With the panel closed, it
 * floats over the content instead, so every page stays reachable. On small screens the panel is
 * always a layer over the page, closed by tapping outside it or by going to a page.
 */

const OPEN_DELAY = 120;   // ms before a hover shows another area (avoids flicker when crossing the rail)
const CLOSE_DELAY = 250;  // ms before the preview goes away after the pointer leaves the menu

export function NavRail({ panelOpen, onTogglePanel }: {
  panelOpen: boolean;
  onTogglePanel: () => void;
}) {
  const pathname = usePathname();
  const t = useTranslations('nav');
  const { sections, allNavItems, access } = useNavModel();
  const canCreate = useQuickCreate().length > 0;
  const { starred, toggle: toggleStar, limitReached } = useStarred();
  const recents = useRecentPages(pathname, allNavItems);
  const prefs = useAreaPrefs();
  const [quickAdd, setQuickAdd] = useState(false);
  const [customize, setCustomize] = useState(false);
  const [gatedPlan, setGatedPlan] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null); // area the user clicked
  const [preview, setPreview] = useState<string | null>(null);   // area being hovered / focused
  const [floating, setFloating] = useState(false);               // panel closed, but shown on demand
  const [focusRequest, setFocusRequest] = useState(0);             // an area opened with the keyboard: move into the panel
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);

  const byHref = useMemo(() => {
    const map = new Map<string, NavLeaf>();
    for (const item of allNavItems) if (!map.has(item.href)) map.set(item.href, item);
    return map;
  }, [allNavItems]);

  const tr = useCallback((key: string) => t(key as never), [t]);
  const allAreas = useMemo(() => buildAreas(sections, allNavItems, tr), [sections, allNavItems, tr]);

  // the areas in the person's order; Home stays first and Other (what is in no area) last
  const ordered = useMemo(
    () => orderAreas(allAreas, prefs.order, { first: [HOME_AREA], last: [OTHER_AREA] }),
    [allAreas, prefs.order],
  );
  // ... without the ones they hid (Home and Other cannot be hidden)
  const areas: AreaView[] = useMemo(
    () => ordered.filter(a => a.key === HOME_AREA || a.key === OTHER_AREA || !prefs.hidden.includes(a.key)),
    [ordered, prefs.hidden],
  );

  const current = activeHref(pathname, [...byHref.keys()]);
  const currentArea = areas.find(a => a.key !== FAVOURITES_AREA && a.groups.some(g => g.items.some(i => i.href === current)));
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

  const panelVisible = panelOpen || floating || preview !== null;

  // an area opened with the keyboard: the focus goes to its first page, so Tab does not walk all the areas
  useEffect(() => {
    if (focusRequest) panelRef.current?.querySelector<HTMLElement>('a[href]')?.focus();
  }, [focusRequest]);

  // arrows move between the areas, as in any list of tabs
  const onRailKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const buttons = [...(railRef.current?.querySelectorAll<HTMLElement>('button[data-area]') ?? [])];
    const i = buttons.indexOf(document.activeElement as HTMLElement);
    if (i === -1) return;
    e.preventDefault();
    buttons[(i + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus();
  };

  const row = (item: NavLeaf, keyPrefix = '') => {
    const Icon = item.icon;
    const plan = access.planOf(item);
    const gated = access.isLocked(item);
    const active = item.href === current;
    const isStarred = starred.includes(item.href);
    const label = item.label.replace(/^↳\s*/, '');
    return (
      <div key={keyPrefix + item.href} className="group/row relative">
        <Link
          href={item.href}
          onClick={e => { if (gated) { e.preventDefault(); setGatedPlan(plan); } else dismiss(); }}
          aria-current={active ? 'page' : undefined}
          className={cn('flex items-center gap-2.5 rounded-lg py-1.5 pl-2.5 pr-8 text-[13px] transition-colors',
            active ? 'bg-blue-50 font-semibold text-blue-700' : 'text-gray-700 hover:bg-gray-100',
            gated && 'text-gray-500')}
        >
          <Icon className="h-4 w-4 flex-shrink-0 opacity-70" />
          {/* sub-pages were written with an arrow in the label: here the indent is real */}
          <span className={cn('truncate', item.label.startsWith('↳') && 'pl-3')} title={label}>{label}</span>
          {item.badge && <span className="ml-auto rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white">{item.badge}</span>}
          {plan !== 'FREE' && (
            <span className={cn('ml-auto inline-flex items-center gap-0.5 rounded px-1 text-[9px] font-bold',
              gated ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800')}>
              {gated && <Lock className="h-2.5 w-2.5" aria-hidden="true" />}
              {PLAN_BADGE[plan] ?? 'PRO'}
            </span>
          )}
        </Link>
        <button
          onClick={() => toggleStar(item.href)}
          aria-label={t(isStarred ? 'ui.favRemoveItem' : 'ui.favAddItem', { item: label })}
          aria-pressed={isStarred}
          className={cn('absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 focus-visible:opacity-100',
            isStarred ? 'text-yellow-500' : 'text-gray-500 opacity-0 hover:text-yellow-500 group-hover/row:opacity-100')}
        >
          <Star className={cn('h-3.5 w-3.5', isStarred && 'fill-yellow-400')} />
        </button>
      </div>
    );
  };

  const heading = (text: string) => (
    <p className="px-2.5 pb-1 pt-3 text-[10px] font-bold uppercase tracking-widest text-gray-500">{text}</p>
  );

  // Favourites and recents belong to the person, not to the model: the menu fills the area in
  const starredItems = starred.flatMap(h => byHref.get(h) ?? []);
  const recentItems = recents.flatMap(r => byHref.get(r.href) ?? []).filter(i => !starred.includes(i.href));

  // shorter screens get smaller buttons so that all areas stay in sight
  const railButton = 'flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg transition-colors [@media(max-height:800px)]:h-8 [@media(max-height:800px)]:w-8 [@media(max-height:660px)]:h-7';
  const railIdle = 'text-gray-400 hover:bg-gray-800 hover:text-white';

  const metaOf = (key: string) => ordered.filter(a => a.key === key).map(a => ({ key: a.key, label: a.label }));

  const panelBody = shown?.key === FAVOURITES_AREA ? (
    <>
      {starredItems.length > 0 && <div>{heading(t('ui.favourites'))}<div className="space-y-0.5">{starredItems.map(i => row(i, 'fav'))}</div></div>}
      {recentItems.length > 0 && <div>{heading(t('ui.recents'))}<div className="space-y-0.5">{recentItems.map(i => row(i, 'rec'))}</div></div>}
      {starredItems.length === 0 && <p className="px-2.5 pt-3 text-xs leading-relaxed text-gray-600">{t('ui.favEmpty')}</p>}
    </>
  ) : shown?.groups.map((g, i) => (
    <div key={g.label ?? i}>
      {g.label && heading(g.label)}
      <div className="space-y-0.5">{g.items.map(item => row(item))}</div>
    </div>
  ));

  return (
    <>
      {quickAdd && <QuickAddModal onClose={() => setQuickAdd(false)} />}
      {gatedPlan && <ProToast plan={gatedPlan} onDismiss={() => setGatedPlan(null)} />}
      {customize && (
        <CustomizePanel
          fixedFirst={metaOf(HOME_AREA)}
          movable={ordered.filter(a => a.key !== HOME_AREA && a.key !== OTHER_AREA).map(a => ({ key: a.key, label: a.label }))}
          fixedLast={metaOf(OTHER_AREA)}
          hidden={prefs.hidden}
          onToggle={prefs.toggleHidden}
          onReorder={prefs.reorder}
          onReset={prefs.reset}
          onClose={() => setCustomize(false)}
        />
      )}
      {limitReached && (
        <div role="status" className="fixed bottom-6 left-1/2 z-[9999] -translate-x-1/2 rounded-xl bg-gray-900 px-4 py-2.5 text-xs text-white shadow-2xl">
          {t('ui.favLimit', { max: MAX_STARRED })}
        </div>
      )}

      <div
        className="relative z-30 flex h-full flex-shrink-0"
        onMouseEnter={stopTimer}
        onMouseLeave={() => later(CLOSE_DELAY, () => { setPreview(null); setFloating(false); })}
      >
        {/* small screens: tapping outside the panel closes it */}
        {panelVisible && (
          <button aria-hidden="true" tabIndex={-1}
            onClick={() => { dismiss(); if (panelOpen) onTogglePanel(); }}
            className="fixed inset-0 -z-10 bg-black/30 md:hidden" />
        )}

        {/* ── rail ─────────────────────────────────────────────── */}
        {/* only the area list scrolls: the footer stays outside so the language menu is not clipped */}
        <nav aria-label={t('ui.areas')} className="flex w-14 flex-col items-center bg-gray-900 py-2" onKeyDown={onRailKeyDown}>
          <div ref={railRef} className="flex min-h-0 flex-1 flex-col items-center gap-0.5 overflow-y-auto overflow-x-hidden [scrollbar-width:thin] [scrollbar-color:#374151_transparent] [@media(max-height:800px)]:gap-0">
          {canCreate && (
            <button onClick={() => setQuickAdd(true)} title={t('quick.title')} aria-label={t('quick.button')}
              className={cn(railButton, 'mb-1 bg-blue-600 text-white hover:bg-blue-500 [@media(max-height:800px)]:mb-0')}>
              <Plus className="h-5 w-5" />
            </button>
          )}
          {areas.map((area, idx) => {
            const Icon = area.icon;
            const isCurrent = area.key === currentArea?.key;
            const isShown = area.key === shown?.key && panelVisible;
            return (
              <Fragment key={area.key}>
                {idx > 0 && area.block !== areas[idx - 1].block && <span aria-hidden="true" className="my-1 h-px w-6 flex-shrink-0 bg-gray-700 [@media(max-height:800px)]:my-0.5" />}
                <button
                  data-area={area.key}
                  title={area.label}
                  aria-label={area.label}
                  aria-expanded={isShown}
                  aria-current={isCurrent ? 'true' : undefined}
                  onMouseEnter={() => later(OPEN_DELAY, () => setPreview(area.key))}
                  onFocus={() => setPreview(area.key)}
                  onClick={e => {
                    stopTimer(); setSelected(area.key); setPreview(null); if (!panelOpen) setFloating(true);
                    if (e.detail === 0) setFocusRequest(n => n + 1); // opened with the keyboard
                  }}
                  className={cn(railButton, isCurrent ? 'bg-blue-600 text-white' : isShown ? 'bg-gray-800 text-white' : railIdle)}
                >
                  {area.color && !isCurrent
                    ? <span className={cn('flex h-6 w-6 items-center justify-center rounded-md [@media(max-height:660px)]:h-5 [@media(max-height:660px)]:w-5', area.color)}><Icon className="h-3.5 w-3.5" /></span>
                    : <Icon className={cn('h-[18px] w-[18px]', area.key === FAVOURITES_AREA && starredItems.length > 0 && !isCurrent && 'fill-yellow-400 text-yellow-400')} />}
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
            <button onClick={() => setCustomize(v => !v)} title={t('ui.customize')} aria-label={t('ui.customize')}
              aria-haspopup="dialog" className={cn(railButton, customize ? 'bg-gray-800 text-blue-400' : railIdle)}>
              <SlidersHorizontal className="h-4 w-4" />
            </button>
          </div>
        </nav>

        {/* ── panel: docked when open, floating over the page otherwise ── */}
        {panelVisible && shown && (
          <nav ref={panelRef} aria-label={shown.label}
            className={cn('flex w-64 flex-col border-r border-gray-200 bg-white',
              panelOpen ? 'max-md:absolute max-md:left-14 max-md:top-0 max-md:h-full max-md:shadow-2xl'
                : 'absolute left-14 top-0 h-full shadow-2xl')}>
            <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-3 py-3">
              <div className="min-w-0">
                {shown.color && <p className="text-[10px] font-bold uppercase tracking-widest text-gray-500">{t('ui.governance')}</p>}
                <h2 className="truncate text-sm font-bold text-gray-900" title={shown.label}>{shown.label}</h2>
              </div>
              <button onClick={() => { dismiss(); onTogglePanel(); }}
                title={t(panelOpen ? 'ui.collapsePanel' : 'ui.pinPanel')} aria-label={t(panelOpen ? 'ui.collapsePanel' : 'ui.pinPanel')}
                className="rounded-lg p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-800">
                {panelOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-2 py-2">{panelBody}</div>
            <div className="border-t border-gray-100 px-3 py-2">
              <div className="flex items-center justify-between gap-2 text-xs text-gray-600">
                <Link href="/changelog" className="flex items-center gap-1 hover:text-gray-900">
                  <History className="h-3.5 w-3.5" /> {t('ui.version', { version: APP_VERSION })}
                </Link>
              </div>
              {/* the language switcher is drawn for a dark background */}
              <div className="mt-1.5 rounded-lg bg-gray-900"><LocaleSwitcher /></div>
            </div>
          </nav>
        )}
      </div>
    </>
  );
}
