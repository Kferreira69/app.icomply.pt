'use client';

import { useEffect } from 'react';

/**
 * Opens a page's creation form when the page is reached with `?new=1`
 * (the shortcuts of the main dashboard). Only for who may write: until the
 * permissions are known nothing happens. The parameter is removed once used,
 * so reloading the page does not open the form again.
 */
export function useOpenOnNew(allowed: boolean, open: () => void) {
  useEffect(() => {
    if (!allowed) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('new') !== '1') return;
    open();
    params.delete('new');
    const rest = params.toString();
    // null, not history.state: with Next's own state the router ignores the change and can bring ?new=1 back
    window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : ''));
    // `open` is a new function on every render; only the permission matters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed]);
}
