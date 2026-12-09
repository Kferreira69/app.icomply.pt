'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Building2, Users, Lock, CreditCard, Plug, ScrollText, KeyRound, Webhook } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/auth-store';
import { canOpenSettings } from '@/lib/settings-access';
import { usePermissions } from '@/hooks/use-permissions';
import { FeatureLock } from '@/components/layout/feature-lock';
import { BILLING_PATH, seesBilling } from '@/lib/billing-access';

const SETTINGS_TABS = [
  { href: '/settings/organization',  key: 'organization', icon: Building2  },
  { href: '/settings/users',         key: 'users',        icon: Users       },
  { href: '/settings/security',      key: 'security',     icon: Lock        },
  { href: '/settings/billing',       key: 'billing',      icon: CreditCard  },
  { href: '/settings/integrations',  key: 'integrations', icon: Plug        },
  { href: '/settings/api',           key: 'api',          icon: KeyRound    },
  { href: '/settings/webhooks',      key: 'webhooks',     icon: Webhook     },
  { href: '/settings/audit-log',     key: 'auditLog',     icon: ScrollText },
  { href: '/settings/legal',         key: 'legal',        icon: ScrollText },
];

// Sub-pages that belong to a feature the plan, a module or an add-on must include.
const FEATURE_OF: Record<string, string> = { '/settings/integrations': 'evidence', '/settings/trust-center': 'trust_center' };

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  const t = useTranslations('settingsNav');
  const tc = useTranslations('trustCenter');
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuthStore();
  const { can, isLoading: loadingPermissions } = usePermissions();
  const editsTrustCenter = can('trustCenter', 2);
  const billing = seesBilling(user?.role);
  // typed address: say why instead of sending the person elsewhere without a word
  const billingClosed = Boolean(user) && !billing && Boolean(pathname?.startsWith(BILLING_PATH));

  useEffect(() => {
    if (!user) return;
    // The permissions arrive after the user: wait for them before sending anyone away from the Trust Center.
    if (loadingPermissions && pathname?.includes('/settings/trust-center')) return;
    // the billing address stays, to say who may see it
    if (!canOpenSettings(user.role, pathname ?? '', editsTrustCenter) && !pathname?.startsWith(BILLING_PATH)) router.push('/dashboard');
  }, [user, pathname, router, loadingPermissions, editsTrustCenter]);

  const feature = Object.entries(FEATURE_OF).find(([href]) => pathname?.includes(href))?.[1];
  // The Trust Center is sold as an add-on: say so, instead of asking for a plan.
  const lockedText = feature === 'trust_center' ? { title: tc('addonTitle'), body: tc('addonBody') } : undefined;

  return (
    <div className="flex flex-col lg:flex-row gap-6">
      {/* Sidebar nav */}
      <nav className="w-full lg:w-48 flex-shrink-0">
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          {SETTINGS_TABS.filter(tab => canOpenSettings(user?.role, tab.href)).map(tab => {
            const active = pathname?.includes(tab.href) ?? false;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={cn(
                  'flex items-center gap-3 px-4 py-3 text-sm border-b border-gray-100 last:border-0 transition-colors',
                  active
                    ? 'text-primary bg-primary/5 font-medium'
                    : 'text-gray-600 hover:bg-gray-50 hover:text-primary',
                )}
              >
                <tab.icon className={cn('w-4 h-4', active ? 'text-primary' : 'text-gray-400')} />
                {t(tab.key)}
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Page content */}
      <div className="flex-1 min-w-0">
        {billingClosed ? (
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-8 text-center">
            <Lock className="w-8 h-8 mx-auto text-gray-300" />
            <h2 className="mt-3 text-lg font-semibold text-gray-900">{t('billingOnly.title')}</h2>
            <p className="mt-1 text-sm text-gray-600 max-w-md mx-auto">{t('billingOnly.body')}</p>
          </div>
        ) : feature ? <FeatureLock feature={feature} text={lockedText}>{children}</FeatureLock> : children}
      </div>
    </div>
  );
}
