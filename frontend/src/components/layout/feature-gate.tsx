'use client';

import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { PowerOff } from 'lucide-react';
import { activeHref } from './nav-areas';
import { useNavModel } from './use-nav-model';

/** A page of a feature that was switched off says so instead of opening, however the user got there. */
export function FeatureGate({ children }: { children: React.ReactNode }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const { allNavItems, disabledHrefs } = useNavModel();
  const current = activeHref(pathname, [...allNavItems.map(i => i.href), ...disabledHrefs]);

  if (!current || !disabledHrefs.includes(current)) return <>{children}</>;

  return (
    <div className="mx-auto max-w-md py-24 text-center">
      <PowerOff className="mx-auto h-8 w-8 text-gray-400" />
      <h1 className="mt-3 text-base font-semibold text-gray-900">{t('ui.featureOffTitle')}</h1>
      <p className="mt-1 text-sm text-gray-500">{t('ui.featureOffText')}</p>
    </div>
  );
}
