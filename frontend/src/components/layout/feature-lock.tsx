'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Loader2, Lock } from 'lucide-react';
import { requiredPlanOf } from '@/lib/entitlements';
import { useEntitlements } from '@/hooks/use-entitlements';
import { PLAN_LABEL, PLAN_BADGE } from './nav-model';

/** What a page may say in its own words when what it needs is sold apart (an add-on) and not as a plan. */
export type LockedText = { title: string; body: string };

/** The card a page shows instead of itself when the plan, the modules and the add-ons do not include it. */
export function PlanLocked({ required, text }: { required: string; text?: LockedText }) {
  const t = useTranslations('nav');
  const plan = PLAN_LABEL[required] ?? required;
  return (
    <div className="max-w-md mx-auto mt-16 bg-white border border-gray-100 rounded-2xl shadow-sm p-8 text-center">
      <Lock className="w-8 h-8 mx-auto text-amber-500" />
      {!text && <span className="inline-block mt-3 text-xs bg-amber-100 text-amber-700 font-bold px-2 py-0.5 rounded-md">{PLAN_BADGE[required]}</span>}
      <h1 className="mt-3 text-lg font-bold text-gray-900">{text?.title ?? t('ui.planRequiredTitle', { plan })}</h1>
      <p className="mt-2 text-sm text-gray-600">{text?.body ?? t('ui.planRequiredBody', { plan })}</p>
      <a href="mailto:info@icomply.pt" className="mt-2 block text-sm text-blue-600 hover:underline">
        {t('ui.contactSales', { email: 'info@icomply.pt' })}
      </a>
      <Link href="/dashboard" className="mt-6 inline-block text-sm font-semibold text-gray-700 hover:underline">
        {t('dashboard')}
      </Link>
    </div>
  );
}

/**
 * For pages the menu does not list (settings tabs): the same rule the API applies. The page is not mounted while it
 * is locked, so it does not call an API that would refuse it.
 */
export function FeatureLock({ feature, children, text }: { feature: string; children: React.ReactNode; text?: LockedText }) {
  const { flags, flagsPending, entitlements, entitlementsPending, locked } = useEntitlements();
  if (flagsPending || entitlementsPending) {
    return <div className="flex justify-center py-24"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>;
  }
  if (!locked(feature)) return <>{children}</>;
  return <PlanLocked required={requiredPlanOf(feature, entitlements, flags)} text={text} />;
}
