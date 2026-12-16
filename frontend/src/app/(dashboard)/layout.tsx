'use client';

import { Suspense, useEffect, useState, useCallback } from 'react';
import { useParams, useRouter, usePathname } from 'next/navigation';
import { useAuthStore } from '@/store/auth-store';
import { markBrowserSession } from '@/lib/browser-session';
import { NavRail } from '@/components/layout/nav-rail';
import { PlanGate } from '@/components/layout/plan-gate';
import { RoleGate } from '@/components/layout/access-denied';
import { NotFoundCard } from '@/components/layout/not-found-card';
import { RequestIssuesBanner } from '@/components/ui/request-error';
import { AssistantPanel } from '@/components/assistant/assistant-panel';
import { Topbar } from '@/components/layout/topbar';
import { CommandPalette } from '@/components/ui/command-palette';
import { SearchHighlight } from '@/components/layout/search-highlight';
import { HelpProvider } from '@/components/help/HelpContext';
import { HelpSidebar } from '@/components/help/HelpSidebar';
import { LegalGate } from '@/components/legal/legal-gate';
import { FeatureGate } from '@/components/layout/feature-gate';
import { LicenceBanner } from '@/components/licence/licence-banner';

// The menu panel: open (pages next to the rail) or closed (only the rail; the pages float over the content on demand).
// It is remembered per browser; on small screens it is always closed after going to a page.
const PANEL_KEY = 'icomply-nav-panel';
// Keys of the menus that existed before this one: nothing reads them any more, so they are cleaned up.
const LEGACY_KEYS = ['icomply-nav-style', 'icomply-nav-pinned'];
const isSmallScreen = () => window.innerWidth < 768;

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, user } = useAuthStore();
  const router = useRouter();
  const pathname = usePathname();
  // An address no page answers (the catch-all route). Without a session it may well be a public address typed wrong
  // (the reporting channel, a data subject request): it gets the public "not found", never the sign-in screen.
  const unknownAddress = Boolean(useParams()?.unknownPath);
  // Until the browser has taken over, the session is not known (see below): nothing is drawn for such an address.
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  const [panelOpen, setPanelOpen] = useState(true);

  useEffect(() => {
    try {
      LEGACY_KEYS.forEach(k => localStorage.removeItem(k));
      setPanelOpen(!isSmallScreen() && localStorage.getItem(PANEL_KEY) !== 'closed');
    } catch { setPanelOpen(!isSmallScreen()); }
  }, []);

  // Remember that this browser is signed in (matters without "remember me").
  useEffect(() => {
    if (isAuthenticated) markBrowserSession();
  }, [isAuthenticated]);

  // On a full page load, React's hydration render reports the store's empty initial
  // state, even though the persisted session is already loaded. Decide from the store
  // itself; `isAuthenticated` stays in the dependencies so a later logout still redirects.
  useEffect(() => {
    if (!unknownAddress && !useAuthStore.getState().isAuthenticated) {
      sessionStorage.setItem('redirectAfterLogin', pathname);
      router.push('/login');
    }
  }, [isAuthenticated, router, pathname, unknownAddress]);

  // Support agents work only in the support desk: anything else goes back there.
  useEffect(() => {
    if (user?.role === 'SUPPORT' && !pathname.startsWith('/admin/support') && !pathname.startsWith('/settings/profile')) {
      router.replace('/admin/support');
    }
  }, [user?.role, pathname, router]);

  // On small screens the panel closes after going to a page
  useEffect(() => {
    if (isSmallScreen()) setPanelOpen(false);
  }, [pathname]);

  const togglePanel = useCallback(() => {
    const next = !panelOpen;
    setPanelOpen(next);
    if (!isSmallScreen()) {
      try { localStorage.setItem(PANEL_KEY, next ? 'open' : 'closed'); } catch { /* ignore */ }
    }
  }, [panelOpen]);

  if (!isAuthenticated) return unknownAddress && mounted ? <NotFoundCard standalone /> : null;

  return (
    <HelpProvider>
      <div className="flex h-screen bg-gray-50 overflow-hidden">
        <CommandPalette />
        <Suspense fallback={null}><SearchHighlight /></Suspense>

        {/* Menu — the rail is always visible, never hides */}
        <NavRail panelOpen={panelOpen} onTogglePanel={togglePanel} />

        {/* Main area */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <Topbar onMenuClick={togglePanel} menuOpen={panelOpen} />
          <LicenceBanner />
          <main className="flex-1 overflow-y-auto p-6">
            <FeatureGate>
              <RoleGate>
                <PlanGate>
                  <RequestIssuesBanner />
                  {children}
                </PlanGate>
              </RoleGate>
            </FeatureGate>
          </main>
        </div>

        {user?.role !== 'SUPPORT' && <AssistantPanel />}

        <HelpSidebar />
        <LegalGate />
      </div>
    </HelpProvider>
  );
}
