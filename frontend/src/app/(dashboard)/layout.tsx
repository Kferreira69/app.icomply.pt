'use client';

import { Suspense, useEffect, useState, useCallback } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useAuthStore } from '@/store/auth-store';
import { markBrowserSession } from '@/lib/browser-session';
import { Sidebar } from '@/components/layout/sidebar';
import { NavRail } from '@/components/layout/nav-rail';
import { PlanGate } from '@/components/layout/plan-gate';
import { AssistantPanel } from '@/components/assistant/assistant-panel';
import { Topbar } from '@/components/layout/topbar';
import { CommandPalette } from '@/components/ui/command-palette';
import { SearchHighlight } from '@/components/layout/search-highlight';
import { HelpProvider } from '@/components/help/HelpContext';
import { HelpSidebar } from '@/components/help/HelpSidebar';
import { LegalGate } from '@/components/legal/legal-gate';
import { FeatureGate } from '@/components/layout/feature-gate';
import { LicenceBanner } from '@/components/licence/licence-banner';

const PIN_KEY = 'icomply-nav-pinned';
// 'rail' = the new two-column menu + the side assistant, switched on by each user; anything else = classic
const NAV_STYLE_KEY = 'icomply-nav-style';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, user } = useAuthStore();
  const router = useRouter();
  const pathname = usePathname();

  // collapsed = icon-only (56px) | expanded = full labels (256px)
  const [collapsed, setCollapsed] = useState(false);
  const [pinned, setPinned]       = useState(false);
  const [rail, setRail]           = useState(false);

  useEffect(() => {
    try { setRail(localStorage.getItem(NAV_STYLE_KEY) === 'rail'); } catch { /* ignore */ }
  }, []);

  const chooseRail = useCallback((next: boolean) => {
    setRail(next);
    setCollapsed(next && window.innerWidth < 768);
    try { localStorage.setItem(NAV_STYLE_KEY, next ? 'rail' : 'classic'); } catch { /* ignore */ }
  }, []);

  // Load pin preference — pinned = always expanded
  useEffect(() => {
    const stored = typeof window !== 'undefined' ? localStorage.getItem(PIN_KEY) : null;
    if (stored === 'true') { setPinned(true); setCollapsed(false); }
  }, []);

  // Remember that this browser is signed in (matters without "remember me").
  useEffect(() => {
    if (isAuthenticated) markBrowserSession();
  }, [isAuthenticated]);

  // On a full page load, React's hydration render reports the store's empty initial
  // state, even though the persisted session is already loaded. Decide from the store
  // itself; `isAuthenticated` stays in the dependencies so a later logout still redirects.
  useEffect(() => {
    if (!useAuthStore.getState().isAuthenticated) {
      sessionStorage.setItem('redirectAfterLogin', pathname);
      router.push('/login');
    }
  }, [isAuthenticated, router, pathname]);

  // Support agents work only in the support desk: anything else goes back there.
  useEffect(() => {
    if (user?.role === 'SUPPORT' && !pathname.startsWith('/admin/support') && !pathname.startsWith('/settings/profile')) {
      router.replace('/admin/support');
    }
  }, [user?.role, pathname, router]);

  // On mobile (<768px) collapse after navigation
  useEffect(() => {
    if (!pinned && window.innerWidth < 768) setCollapsed(true);
  }, [pathname, pinned]);

  const toggleCollapsed = useCallback(() => {
    if (pinned && !rail) return; // pinned = always expanded, hamburger does nothing
    setCollapsed(c => !c);
  }, [pinned, rail]);

  const togglePin = useCallback(() => {
    const next = !pinned;
    setPinned(next);
    localStorage.setItem(PIN_KEY, String(next));
    if (next) setCollapsed(false);  // pin → expand
  }, [pinned]);

  if (!isAuthenticated) return null;

  const expanded = !collapsed;

  return (
    <HelpProvider>
      <div className="flex h-screen bg-gray-50 overflow-hidden">
        <CommandPalette />
        <Suspense fallback={null}><SearchHighlight /></Suspense>

        {/* Sidebar — ALWAYS visible, never hides */}
        {rail
          ? <NavRail panelOpen={!collapsed} onTogglePanel={toggleCollapsed} onUseClassic={() => chooseRail(false)} />
          : <Sidebar collapsed={collapsed} pinned={pinned} onTogglePin={togglePin} onTryRail={() => chooseRail(true)} />}

        {/* Main area */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <Topbar
            onMenuClick={toggleCollapsed}
            menuOpen={expanded}
            pinned={pinned && !rail}
          />
          <LicenceBanner />
          <main className="flex-1 overflow-y-auto p-6">
            <FeatureGate><PlanGate>{children}</PlanGate></FeatureGate>
          </main>
        </div>

        {rail && user?.role !== 'SUPPORT' && <AssistantPanel />}

        <HelpSidebar />
        <LegalGate />
      </div>
    </HelpProvider>
  );
}
