'use client';

import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, History, Loader2 } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { APP_VERSION, type ChangeKind, type Release } from '@/lib/releases';

const KINDS: Record<ChangeKind, { label: string; style: string }> = {
  novo:      { label: 'Novo',      style: 'bg-green-100 text-green-800' },
  melhorado: { label: 'Melhorado', style: 'bg-blue-100 text-blue-800' },
  corrigido: { label: 'Corrigido', style: 'bg-amber-100 text-amber-800' },
  seguranca: { label: 'Segurança', style: 'bg-violet-100 text-violet-800' },
};

const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long', year: 'numeric' });

export default function ChangelogPage() {
  const { data: releases, isLoading, isError } = useQuery<Release[]>({
    queryKey: ['releases'],
    queryFn: () => api.get<Release[]>('/health/releases').then(r => r.data),
    staleTime: 60 * 60 * 1000,
  });

  return (
    <div className="mx-auto max-w-3xl p-6">
      <div className="mb-8 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100">
          <History className="h-5 w-5 text-blue-800" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Novidades</h1>
          <p className="text-sm text-gray-500">O que cada versão da iComply trouxe. Versão atual: {APP_VERSION}.</p>
        </div>
      </div>

      {isLoading && <Loader2 className="h-6 w-6 animate-spin text-blue-800" />}
      {isError && <p role="alert" className="text-sm text-red-700">Não foi possível carregar as novidades.</p>}

      <div className="space-y-6">
        {(Array.isArray(releases) ? releases : []).map((release, index) => (
          <section key={release.version} aria-labelledby={`v${release.version}`} className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
            <div className="border-b border-gray-100 bg-gray-50 px-6 py-4">
              <div className="flex flex-wrap items-center gap-3">
                <h2 id={`v${release.version}`} className="rounded-full bg-blue-900 px-3 py-1 text-sm font-bold text-white">{release.version}</h2>
                <span className="text-sm text-gray-500">{day(release.date)}</span>
                {index === 0 && (
                  <span className="ml-auto flex items-center gap-1.5 rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-700">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Atual
                  </span>
                )}
              </div>
              <p className="mt-2 text-base font-semibold text-gray-900">{release.title}</p>
            </div>
            <div className="space-y-4 px-6 py-4">
              {release.changes.map(group => (
                <div key={group.kind}>
                  <span className={cn('rounded-md px-2 py-0.5 text-xs font-semibold', KINDS[group.kind].style)}>{KINDS[group.kind].label}</span>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-gray-700">
                    {group.items.map(item => <li key={item}>{item}</li>)}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
