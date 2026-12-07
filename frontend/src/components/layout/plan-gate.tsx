'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Lock } from 'lucide-react';
import { licensingApi } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { useNavModel } from './use-nav-model';
import { PLAN_RANK, PLAN_LABEL, PLAN_BADGE } from './nav-model';

/**
 * Pages that a licence opens on top of the plan: a module bought on its own or a paid add-on.
 * The plan alone must never close one of these to an organisation that pays for it.
 */
const LICENSED: Record<string, { modules?: string[]; addons?: string[] }> = {
  '/projects': { modules: ['projects'] },
  '/risks': { modules: ['risks'] },
  '/evidence': { modules: ['evidence'] },
  '/audits': { modules: ['audits'] },
  '/capa': { modules: ['capa'] },
  '/reports': { modules: ['reports'], addons: ['advanced_reporting'] },
  '/nis2': { modules: ['nis2'] },
  '/dora': { modules: ['dora'] },
  '/soa': { modules: ['soa'] },
  '/vendors': { modules: ['vendors'], addons: ['vendor_security'] },
  '/hr-compliance': { modules: ['hr_compliance'] },
  '/ai-governance': { modules: ['ai_governance'], addons: ['ai_inventory', 'model_monitoring', 'fria_engine'] },
  '/fria': { modules: ['ai_governance'], addons: ['fria_engine'] },
  '/identity-verification': { addons: ['identity_verification'] },
  '/regulatory-feed': { addons: ['regulatory_monitoring'] },
  '/regulatory-change': { addons: ['regulatory_monitoring'] },
  '/client-hub': { addons: ['multi_entity'] },
  '/portfolio': { addons: ['multi_entity'] },
};

const under = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

/**
 * The menu locks the pages of a higher plan only on click; this applies the same rule to the page
 * itself, so that typing the address does not open it. The page is not mounted while locked.
 */
export function PlanGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const t = useTranslations('nav');
  const knownPlan = useAuthStore((s) => Boolean((s.user?.organization as { plan?: string } | undefined)?.plan));
  const { allNavItems, flagsMap, flagsPending, userPlan } = useNavModel();

  // The most specific menu entry for this address (the menu is the single list of pages and plans).
  const item = allNavItems
    .filter((i) => under(pathname, i.href))
    .sort((a, b) => b.href.length - a.href.length)[0];
  const required = !item ? 'FREE' : item.flagKey ? (flagsMap[item.flagKey] ?? 'FREE') : item.pro ? 'PROFESSIONAL' : 'FREE';
  const waitingForPlans = knownPlan && Boolean(item?.flagKey) && flagsPending;
  // A plan the table does not know (CUSTOM) is never locked, as in the menu.
  const abovePlan = knownPlan && PLAN_RANK[userPlan] < PLAN_RANK[required];

  const licensedKey = Object.keys(LICENSED).find((href) => under(pathname, href));
  const licence = useQuery({
    queryKey: ['my-license'],
    queryFn: () => licensingApi.myLicense().then((r) => r.data),
    enabled: abovePlan && Boolean(licensedKey),
    staleTime: 5 * 60 * 1000,
  });

  if (waitingForPlans || (abovePlan && licence.isLoading)) {
    return <div className="flex justify-center py-24"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>;
  }
  if (!abovePlan) return <>{children}</>;

  const rule = licensedKey ? LICENSED[licensedKey] : undefined;
  const paid = Boolean(rule && (
    licence.data?.modules?.some((m: { module: string; enabled?: boolean }) => m.enabled && rule.modules?.includes(m.module))
    || licence.data?.addons?.some((a: { addonKey: string; enabled?: boolean }) => a.enabled && rule.addons?.includes(a.addonKey))
  ));
  if (paid) return <>{children}</>;

  const plan = PLAN_LABEL[required] ?? required;
  return (
    <div className="max-w-md mx-auto mt-16 bg-white border border-gray-100 rounded-2xl shadow-sm p-8 text-center">
      <Lock className="w-8 h-8 mx-auto text-amber-500" />
      <span className="inline-block mt-3 text-xs bg-amber-100 text-amber-700 font-bold px-2 py-0.5 rounded-md">{PLAN_BADGE[required]}</span>
      <h1 className="mt-3 text-lg font-bold text-gray-900">{t('ui.planRequiredTitle', { plan })}</h1>
      <p className="mt-2 text-sm text-gray-600">{t('ui.planRequiredBody', { plan })}</p>
      <a href="mailto:info@icomply.pt" className="mt-2 block text-sm text-blue-600 hover:underline">
        {t('ui.contactSales', { email: 'info@icomply.pt' })}
      </a>
      <Link href="/dashboard" className="mt-6 inline-block text-sm font-semibold text-gray-700 hover:underline">
        {t('dashboard')}
      </Link>
    </div>
  );
}
