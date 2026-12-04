'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, KeyRound, Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';

interface KeyStatus {
  source: 'OWN' | 'PLATFORM' | 'NONE';
  provider: 'ANTHROPIC' | 'OPENAI' | null;
  last4: string | null;
  model: string | null;
  updatedAt: string | null;
  canStore: boolean;
  platformAvailable: boolean;
}

const PROVIDERS = {
  ANTHROPIC: { name: 'Anthropic (Claude)', console: 'https://platform.claude.com/settings/keys', defaultModel: 'claude-sonnet-4-5' },
  OPENAI: { name: 'OpenAI (GPT)', console: 'https://platform.openai.com/api-keys', defaultModel: 'gpt-4o-mini' },
} as const;

export function OwnAiKeyCard() {
  const t = useTranslations('aiUsage.key');
  const { user } = useAuthStore();
  const isAdmin = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN';
  const queryClient = useQueryClient();
  const [provider, setProvider] = useState<keyof typeof PROVIDERS>('ANTHROPIC');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('');

  const { data: status, isLoading, isError } = useQuery<KeyStatus>({
    queryKey: ['ai-own-key'],
    enabled: isAdmin,
    queryFn: () => api.get('/ai-assistant/key').then(r => r.data),
  });

  const save = useMutation({
    mutationFn: () => api.put('/ai-assistant/key', { provider, apiKey: apiKey.trim(), model: model.trim() || undefined }).then(r => r.data),
    onSuccess: data => { queryClient.setQueryData(['ai-own-key'], data); setApiKey(''); setModel(''); },
  });
  const remove = useMutation({
    mutationFn: () => api.delete('/ai-assistant/key').then(r => r.data),
    onSuccess: data => queryClient.setQueryData(['ai-own-key'], data),
  });

  const failure = (save.error ?? remove.error) as any;
  const message = failure?.response?.data?.message;
  const field = 'w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-violet-400 focus:outline-none';

  return (
    <div className="rounded-xl border border-gray-100 bg-white p-6 shadow-sm">
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50"><KeyRound className="h-5 w-5 text-violet-600" /></div>
        <div>
          <h2 className="text-base font-semibold text-gray-900">{t('title')}</h2>
          <p className="text-xs text-gray-500">{t('subtitle')}</p>
        </div>
      </div>

      {!isAdmin && <p className="text-sm text-gray-600">{t('adminOnly')}</p>}
      {isAdmin && isLoading && <Loader2 className="h-5 w-5 animate-spin text-violet-600" />}
      {isAdmin && isError && <p role="alert" className="text-sm text-red-700">{t('loadError')}</p>}

      {isAdmin && status && (
        <div className="space-y-4">
          <p className="rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-700">{t(`source${status.source}`)}</p>

          {status.source === 'OWN' && status.provider && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-green-100 bg-green-50 px-3 py-2">
              <p className="flex items-center gap-2 text-sm text-green-800">
                <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
                {t('current', { provider: PROVIDERS[status.provider].name, last4: status.last4 ?? '', model: status.model || PROVIDERS[status.provider].defaultModel })}
              </p>
              <button onClick={() => { if (window.confirm(t('removeConfirm'))) remove.mutate(); }} disabled={remove.isPending}
                className="text-sm font-medium text-red-600 hover:underline">{t('remove')}</button>
            </div>
          )}

          {!status.canStore ? (
            <p className="text-sm text-amber-700">{t('cannotStore')}</p>
          ) : (
            <form onSubmit={e => { e.preventDefault(); save.mutate(); }} className="space-y-3" autoComplete="off">
              <label className="block text-xs font-semibold text-gray-600">
                {t('provider')}
                <select value={provider} onChange={e => setProvider(e.target.value as keyof typeof PROVIDERS)} className={field + ' mt-1'}>
                  {Object.entries(PROVIDERS).map(([id, p]) => <option key={id} value={id}>{p.name}</option>)}
                </select>
              </label>
              <label className="block text-xs font-semibold text-gray-600">
                {t('apiKey')} {status.source === 'OWN' && t('replaceHint')}
                <input type="password" value={apiKey} onChange={e => setApiKey(e.target.value)} className={field + ' mt-1'}
                  autoComplete="new-password" spellCheck={false} placeholder={t('pasteHere')} />
              </label>
              <label className="block text-xs font-semibold text-gray-600">
                {t('model')}
                <input value={model} onChange={e => setModel(e.target.value)} className={field + ' mt-1'} placeholder={PROVIDERS[provider].defaultModel} />
              </label>
              {message && <p role="alert" className="text-sm text-red-700">{Array.isArray(message) ? message.join(' ') : message}</p>}
              <button type="submit" disabled={apiKey.trim().length < 20 || save.isPending}
                className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-40">
                {save.isPending ? t('validating') : t('save')}
              </button>
            </form>
          )}

          <ul className="space-y-1 text-xs text-gray-500">
            <li>
              {t.rich('createAt', {
                link: chunks => <a href={PROVIDERS[provider].console} target="_blank" rel="noreferrer" className="text-violet-600 underline">{chunks}</a>,
              })}
            </li>
            <li>{t('pricing')}</li>
            <li>{t('encrypted')}</li>
            <li>{t('dataSent')}</li>
          </ul>
        </div>
      )}
    </div>
  );
}
