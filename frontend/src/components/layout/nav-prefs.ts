'use client';

import { useState, useEffect, useCallback } from 'react';
import type { NavLeaf } from './nav-model';

/* What each user keeps of the menu in this browser: favourites, recent pages, hidden / reordered areas. */

/* ── Favourites ──────────────────────────────────────────────── */
const STARRED_KEY = 'icomply_starred';
export const MAX_STARRED = 10;

export function useStarred() {
  const [starred, setStarred] = useState<string[]>([]);
  const [limitReached, setLimitReached] = useState(false);
  useEffect(() => {
    try { setStarred(JSON.parse(localStorage.getItem(STARRED_KEY) || '[]')); } catch { /* ignore */ }
  }, []);
  const toggle = useCallback((href: string) => {
    setStarred(prev => {
      if (!prev.includes(href) && prev.length >= MAX_STARRED) {
        setLimitReached(true);
        setTimeout(() => setLimitReached(false), 2500);
        return prev;
      }
      const next = prev.includes(href) ? prev.filter(h => h !== href) : [...prev, href];
      try { localStorage.setItem(STARRED_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);
  return { starred, toggle, limitReached };
}

/* ── Recent pages ────────────────────────────────────────────── */
const RECENT_KEY = 'icomply_recent_pages';
const MAX_RECENT = 5;
const SKIP_PREFIXES = ['/settings', '/backoffice'];

interface RecentPage { href: string; label: string; }

export function useRecentPages(pathname: string, allItems: NavLeaf[]) {
  const [recents, setRecents] = useState<RecentPage[]>([]);
  useEffect(() => {
    try { setRecents(JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')); } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    if (SKIP_PREFIXES.some(p => pathname.startsWith(p))) return;
    const match = allItems.find(i => pathname === i.href || pathname.startsWith(i.href + '/'));
    if (!match) return;
    setRecents(prev => {
      const next = [
        { href: match.href, label: match.label },
        ...prev.filter(r => r.href !== match.href),
      ].slice(0, MAX_RECENT);
      try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);
  return recents;
}

/* ── Hidden and reordered areas ──────────────────────────────── */
// A new key on purpose: what was saved for the old menu's sections says nothing about areas.
const AREAS_KEY = 'icomply_nav_areas';

interface AreaPrefs { hidden: string[]; order: string[] }
const EMPTY_PREFS: AreaPrefs = { hidden: [], order: [] };

export function useAreaPrefs() {
  const [prefs, setPrefs] = useState<AreaPrefs>(EMPTY_PREFS);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(AREAS_KEY) || 'null');
      if (saved && Array.isArray(saved.hidden) && Array.isArray(saved.order)) setPrefs({ hidden: saved.hidden, order: saved.order });
    } catch { /* ignore */ }
  }, []);
  const save = useCallback((next: AreaPrefs) => {
    setPrefs(next);
    try { localStorage.setItem(AREAS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  }, []);
  const toggleHidden = useCallback((key: string) => {
    setPrefs(prev => {
      const next = { ...prev, hidden: prev.hidden.includes(key) ? prev.hidden.filter(k => k !== key) : [...prev.hidden, key] };
      try { localStorage.setItem(AREAS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);
  const reorder = useCallback((order: string[]) => setPrefs(prev => {
    const next = { ...prev, order };
    try { localStorage.setItem(AREAS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  }), []);
  const reset = useCallback(() => save(EMPTY_PREFS), [save]);
  return { hidden: prefs.hidden, order: prefs.order, toggleHidden, reorder, reset };
}

/**
 * Applies the saved order to the areas. Areas the user never placed (a new one) go after the placed ones,
 * in their default order; `first` / `last` stay where they are whatever was saved.
 */
export function orderAreas<A extends { key: string }>(areas: A[], order: string[], pinned: { first?: string[]; last?: string[] } = {}): A[] {
  const first = pinned.first ?? [];
  const last = pinned.last ?? [];
  const movable = areas.filter(a => !first.includes(a.key) && !last.includes(a.key));
  const rank = (key: string) => { const i = order.indexOf(key); return i === -1 ? Infinity : i; };
  // stable: areas that were never placed keep their default relative order, after the placed ones
  const sorted = movable
    .map((a, i) => ({ a, i }))
    .sort((x, y) => (rank(x.a.key) - rank(y.a.key)) || (x.i - y.i) || 0)
    .map(x => x.a);
  return [
    ...first.flatMap(k => areas.filter(a => a.key === k)),
    ...sorted,
    ...last.flatMap(k => areas.filter(a => a.key === k)),
  ];
}
