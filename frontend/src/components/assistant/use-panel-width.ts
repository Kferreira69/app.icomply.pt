import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

/*
 * Width of the assistant panel: dragged from its left edge (or with the arrow keys), or toggled between narrow
 * and wide with one button. Remembered in the browser. On computer screens it always sits BESIDE the page, which
 * moves left and re-centres in the space that is left: it never covers the page (the maximum width guarantees it).
 * Below the "lg" breakpoint there is no room for both and the panel opens over the page.
 */
const KEY = 'icomply_assistant_width';
export const NARROW = 352;
const MIN = 320;
const MENU = 300;      // rail + panel of the menu, which stays visible even with the widest assistant
const MIN_PAGE = 480;  // what the page always keeps beside the assistant
const LG = 1024;       // Tailwind's lg: below it the panel is an overlay

/** Never narrower than MIN; never so wide that the page has less than MIN_PAGE. */
export function clampWidth(width: number, viewport: number): number {
  const max = viewport < LG ? viewport - 80 : viewport - MENU - MIN_PAGE;
  return Math.round(Math.max(MIN, Math.min(width, Math.max(MIN, max))));
}

export function usePanelWidth() {
  const t = useTranslations('aiAssistant');
  const [width, setWidth] = useState(NARROW);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const stored = Number((() => { try { return localStorage.getItem(KEY); } catch { return null; } })());
    if (stored > 0) setWidth(clampWidth(stored, window.innerWidth));
    const onResize = () => setWidth(w => clampWidth(w, window.innerWidth));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const apply = useCallback((next: number) => {
    const value = clampWidth(next, window.innerWidth);
    setWidth(value);
    try { localStorage.setItem(KEY, String(value)); } catch { /* ignore */ }
  }, []);

  const wide = width > NARROW + 40;
  // wide: comfortable for reading; apply() keeps it within what the screen allows
  const toggleWide = () => apply(wide ? NARROW : 780);

  /** Props for the drag handle on the left edge of the panel. */
  const handle = {
    role: 'separator' as const,
    tabIndex: 0,
    'aria-orientation': 'vertical' as const,
    'aria-label': t('panel.widthLabel'),
    'aria-valuenow': width,
    'aria-valuemin': MIN,
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging(true);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) apply(window.innerWidth - e.clientX);
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      e.currentTarget.releasePointerCapture(e.pointerId);
      setDragging(false);
    },
    onPointerCancel: () => setDragging(false),
    onDoubleClick: () => toggleWide(),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); apply(width + 40); }
      if (e.key === 'ArrowRight') { e.preventDefault(); apply(width - 40); }
    },
  };

  return { width, wide, dragging, toggleWide, handle };
}
