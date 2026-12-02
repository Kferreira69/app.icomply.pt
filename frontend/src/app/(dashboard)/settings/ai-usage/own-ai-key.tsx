'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, KeyRound, Loader2 } from 'lucide-react';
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

const SOURCE_TEXT: Record<KeyStatus['source'], string> = {
  OWN: 'A usar a chave da sua organização: o consumo é faturado na sua conta do fornecedor.',
  PLATFORM: 'A usar a IA da plataforma iComply.',
  NONE: 'Sem IA configurada: o assistente não consegue responder até guardar uma chave.',
};

export function OwnAiKeyCard() {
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
          <h2 className="text-base font-semibold text-gray-900">Chave de IA da organização</h2>
          <p className="text-xs text-gray-500">Use a sua própria conta de IA no assistente e nas ferramentas de IA</p>
        </div>
      </div>

      {!isAdmin && <p className="text-sm text-gray-600">Só o administrador da organização pode configurar a chave.</p>}
      {isAdmin && isLoading && <Loader2 className="h-5 w-5 animate-spin text-violet-600" />}
      {isAdmin && isError && <p role="alert" className="text-sm text-red-700">Não foi possível ler a configuração.</p>}

      {isAdmin && status && (
        <div className="space-y-4">
          <p className="rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-700">{SOURCE_TEXT[status.source]}</p>

          {status.source === 'OWN' && status.provider && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-green-100 bg-green-50 px-3 py-2">
              <p className="flex items-center gap-2 text-sm text-green-800">
                <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
                {PROVIDERS[status.provider].name} · termina em {status.last4} · modelo {status.model || PROVIDERS[status.provider].defaultModel}
              </p>
              <button onClick={() => { if (window.confirm('Remover a chave da organização?')) remove.mutate(); }} disabled={remove.isPending}
                className="text-sm font-medium text-red-600 hover:underline">Remover</button>
            </div>
          )}

          {!status.canStore ? (
            <p className="text-sm text-amber-700">Este servidor ainda não está preparado para guardar chaves. Contacte o suporte.</p>
          ) : (
            <form onSubmit={e => { e.preventDefault(); save.mutate(); }} className="space-y-3" autoComplete="off">
              <label className="block text-xs font-semibold text-gray-600">
                Fornecedor
                <select value={provider} onChange={e => setProvider(e.target.value as keyof typeof PROVIDERS)} className={field + ' mt-1'}>
                  {Object.entries(PROVIDERS).map(([id, p]) => <option key={id} value={id}>{p.name}</option>)}
                </select>
              </label>
              <label className="block text-xs font-semibold text-gray-600">
                Chave de API {status.source === 'OWN' && '(para substituir a atual)'}
                <input type="password" value={apiKey} onChange={e => setApiKey(e.target.value)} className={field + ' mt-1'}
                  autoComplete="new-password" spellCheck={false} placeholder="Cole aqui a chave" />
              </label>
              <label className="block text-xs font-semibold text-gray-600">
                Modelo (opcional)
                <input value={model} onChange={e => setModel(e.target.value)} className={field + ' mt-1'} placeholder={PROVIDERS[provider].defaultModel} />
              </label>
              {message && <p role="alert" className="text-sm text-red-700">{Array.isArray(message) ? message.join(' ') : message}</p>}
              <button type="submit" disabled={apiKey.trim().length < 20 || save.isPending}
                className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-40">
                {save.isPending ? 'A validar…' : 'Validar e guardar'}
              </button>
            </form>
          )}

          <ul className="space-y-1 text-xs text-gray-500">
            <li>
              Crie a chave na <a href={PROVIDERS[provider].console} target="_blank" rel="noreferrer" className="text-violet-600 underline">consola do fornecedor</a>.
              Uma assinatura do Claude ou do ChatGPT não é uma chave de API.
            </li>
            <li>O add-on AI Copilot custa 99 €/mês com a IA da plataforma e 49 €/mês com a chave da sua organização (valores sem IVA).</li>
            <li>A chave é guardada cifrada, nunca volta a ser mostrada e pode removê-la quando quiser.</li>
            <li>Com a sua chave, um resumo dos dados de conformidade da organização é enviado ao fornecedor que escolher.</li>
          </ul>
        </div>
      )}
    </div>
  );
}
