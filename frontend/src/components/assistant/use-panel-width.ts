import { useCallback, useEffect, useState } from 'react';

/*
 * Width of the assistant panel: dragged from its left edge (or with the arrow keys), or toggled between narrow
 * and wide with one button. Remembered in the browser. It sits beside the page, which re-centres in the space that
 * is left; only when that space would be too small (narrow screens, or dragged very wide) it floats over the page.
 */
const KEY = 'icomply_assistant_width';
export const NARROW = 352;
const MIN = 320;
const MENU = 300;      // rail + panel of the menu, which stays visible even with the widest assistant
const MIN_PAGE = 560;  // what the page needs beside the assistant

/** Never narrower than MIN; never covering the menu. */
export function clampWidth(width: number, viewport: number): number {
  return Math.round(Math.max(MIN, Math.min(width, Math.max(MIN, viewport - MENU - 20))));
}

export function usePanelWidth() {
  const [width, setWidth] = useState(NARROW);
  const [viewport, setViewport] = useState(1920);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const stored = Number((() => { try { return localStorage.getItem(KEY); } catch { return null; } })());
    if (stored > 0) setWidth(clampWidth(stored, window.innerWidth));
    setViewport(window.innerWidth);
    const onResize = () => { setViewport(window.innerWidth); setWidth(w => clampWidth(w, window.innerWidth)); };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const apply = useCallback((next: number) => {
    const value = clampWidth(next, window.innerWidth);
    setWidth(value);
    try { localStorage.setItem(KEY, String(value)); } catch { /* ignore */ }
  }, []);

  const wide = width > NARROW + 40;
  const floating = wide && viewport - MENU - width < MIN_PAGE;
  // wide: as much as the screen allows while the page stays beside it (between 560 and 860)
  const toggleWide = () => apply(wide ? NARROW : Math.max(560, Math.min(860, window.innerWidth - MENU - MIN_PAGE)));

  /** Props for the drag handle on the left edge of the panel. */
  const handle = {
    role: 'separator' as const,
    tabIndex: 0,
    'aria-orientation': 'vertical' as const,
    'aria-label': 'Largura do assistente (arraste, ou use as setas)',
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

  return { width, wide, floating, dragging, toggleWide, handle };
}
