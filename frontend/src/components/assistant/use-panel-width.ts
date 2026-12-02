import { useCallback, useEffect, useState } from 'react';

/*
 * Width of the assistant panel: dragged from its left edge (or with the arrow keys), or toggled between narrow
 * and wide with one button. Remembered in the browser. Up to DOCKED_MAX it sits beside the page; wider than that
 * it floats over it, so the page is not squeezed.
 */
const KEY = 'icomply_assistant_width';
export const NARROW = 352;
const MIN = 320;
const DOCKED_MAX = 480;
const MENU_KEEPS = 320; // the menu stays visible even with the widest panel

/** Never narrower than MIN; never covering the menu. */
export function clampWidth(width: number, viewport: number): number {
  return Math.round(Math.max(MIN, Math.min(width, Math.max(MIN, viewport - MENU_KEEPS))));
}

export function usePanelWidth() {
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

  const wide = width > DOCKED_MAX;
  const toggleWide = () => apply(wide ? NARROW : Math.max(DOCKED_MAX + 40, Math.min(900, window.innerWidth * 0.62)));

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

  return { width, wide, dragging, toggleWide, handle };
}
