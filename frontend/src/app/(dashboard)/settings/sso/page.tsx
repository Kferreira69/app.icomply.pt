'use client';

import { useTranslations } from 'next-intl';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ssoApi } from '@/lib/api';
import { Shield, Info } from 'lucide-react';

// Signing in through an identity provider is not available yet, so the page says so and configures nothing.
export default function SsoPage() {
  const t = useTranslations('ssoPage');
  const qc = useQueryClient();
  const { data: config } = useQuery({ queryKey: ['sso-config'], queryFn: () => ssoApi.getConfig().then(r => r.data) });
  const disableMutation = useMutation({
    mutationFn: () => ssoApi.disable(),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['sso-config'] }); },
  });

  return (
    <div className="max-w-2xl">
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center">
            <Shield className="w-5 h-5 text-blue-600" />
          </div>
          {/* i18n-ignore */}
          <h2 className="text-base font-semibold text-gray-900">Single Sign-On (SSO)</h2>
        </div>
        <div className="flex items-start gap-3 bg-blue-50 border border-blue-100 rounded-xl p-4 text-sm text-blue-800">
          <Info className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <div className="space-y-2">
            <p className="font-semibold">{t('unavailableTitle')}</p>
            <p>{t('unavailableBody')}</p>
          </div>
        </div>
        {config?.isActive && (
          <div className="flex items-center justify-between gap-3 border border-gray-200 rounded-xl p-4 text-sm text-gray-600">
            <p>{t('savedNotUsed')}</p>
            <button type="button" onClick={() => disableMutation.mutate()} disabled={disableMutation.isPending}
              className="text-red-600 border border-red-200 px-4 py-2 rounded-xl font-medium hover:bg-red-50 flex-shrink-0">
              {t('disable')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
