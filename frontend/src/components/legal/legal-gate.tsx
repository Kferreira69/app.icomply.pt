'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, ScrollText } from 'lucide-react';
import { errorText, legalApi } from '@/lib/legal-api';
import { useAuthStore } from '@/store/auth-store';

/**
 * Asks the organisation's administrator to accept the data processing agreement before going on, and shows a
 * bar while there are legal notices to read. If the status cannot be read, nothing is blocked.
 */
export function LegalGate() {
  const { user, logoutWithServer } = useAuthStore();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ['legal-status'], queryFn: legalApi.status, enabled: !!user && user.role !== 'SUPPORT', retry: false, staleTime: 60_000 });

  const [signerName, setSignerName] = useState('');
  const [signerRole, setSignerRole] = useState('');
  const [confirm, setConfirm] = useState(false);
  const accept = useMutation({
    mutationFn: () => legalApi.accept({ version: data!.dpa.version!, signerName, signerRole, confirm: true }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['legal-status'] }),
  });

  if (!data) return null;
  const field = 'mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-violet-400 focus:outline-none';

  return (
    <>
      {data.unreadNotices > 0 && !pathname.startsWith('/settings/legal') && (
        <div role="status" className="fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 shadow-lg">
          <ScrollText className="h-4 w-4 flex-shrink-0" />
          <span>{data.unreadNotices === 1 ? 'Tem um aviso legal por ler.' : `Tem ${data.unreadNotices} avisos legais por ler.`}</span>
          <Link href="/settings/legal" className="font-semibold underline">Ver</Link>
        </div>
      )}

      {data.dpa.required && (
        <div role="dialog" aria-modal="true" aria-labelledby="dpa-title" className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-gray-900/70 p-4">
          <form onSubmit={e => { e.preventDefault(); accept.mutate(); }} className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-xl">
            <h2 id="dpa-title" className="text-lg font-semibold text-gray-900">Acordo de Tratamento de Dados (DPA)</h2>
            <p className="text-sm text-gray-600">
              Antes de continuar, leia e aceite o DPA, versão {data.dpa.version}, em nome de <strong>{data.dpa.organizationName}</strong>.
              Os avisos sobre alterações, incluindo novos subcontratantes, são feitos nesta plataforma e por email.
            </p>
            <button type="button" onClick={() => legalApi.openDpa()} className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-violet-700 hover:bg-violet-50">
              <FileText className="h-4 w-4" /> Abrir o DPA (PDF)
            </button>
            <label className="block text-xs font-semibold text-gray-600">
              O seu nome completo
              <input required maxLength={120} value={signerName} onChange={e => setSignerName(e.target.value)} className={field} autoComplete="name" />
            </label>
            <label className="block text-xs font-semibold text-gray-600">
              A sua função na organização
              <input required maxLength={120} value={signerRole} onChange={e => setSignerRole(e.target.value)} className={field} placeholder="Ex.: Gerente, Administrador, Encarregado de proteção de dados" />
            </label>
            <label className="flex items-start gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={confirm} onChange={e => setConfirm(e.target.checked)} className="mt-1" />
              <span>Li o DPA, aceito-o e tenho poderes para vincular a organização.</span>
            </label>
            {accept.error && <p role="alert" className="text-sm text-red-700">{errorText(accept.error)}</p>}
            <div className="flex items-center justify-between gap-3">
              <button type="button" onClick={() => logoutWithServer()} className="text-sm text-gray-500 underline">Sair</button>
              <button type="submit" disabled={!confirm || !signerName.trim() || !signerRole.trim() || accept.isPending}
                className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-40">
                {accept.isPending ? 'A registar…' : 'Aceitar e continuar'}
              </button>
            </div>
            <p className="text-xs text-gray-500">
              Ficam registados o seu nome, função, utilizador, data, endereço IP e a versão aceite. Se a organização precisar de assinatura formal, contacte dpo@icomply.pt.
            </p>
          </form>
        </div>
      )}
    </>
  );
}
