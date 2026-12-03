'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { licensingApi } from '@/lib/api';
import { cn, formatDate } from '@/lib/utils';

/** Says that a payment is missing, or that access is restricted, and until when. Nothing otherwise. */
export function LicenceBanner() {
  const { data } = useQuery({
    queryKey: ['my-access'],
    queryFn: () => licensingApi.myAccess().then(r => r.data),
    staleTime: 60_000,
    retry: false,
  });

  if (!data?.reason) return null;
  // a suspension set by hand is only mentioned where it actually restricts something
  if (data.reason === 'STATUS' && !data.enforced) return null;

  const restricted = data.enforced && data.level !== 'FULL';
  let message = 'O último pagamento da subscrição falhou.';
  if (data.reason === 'STATUS') {
    message = 'A licença não está ativa. Contacte o suporte.';
  } else if (data.enforced && data.level === 'BLOCKED') {
    message = 'Acesso suspenso por falta de pagamento. Os seus dados são mantidos.';
  } else if (data.enforced && data.level === 'READ_ONLY') {
    message = `Modo só de leitura por falta de pagamento. O acesso é suspenso a ${formatDate(data.suspendAt)}.`;
  } else if (data.enforced && data.readOnlyAt) {
    message += ` A partir de ${formatDate(data.readOnlyAt)} a aplicação fica só de leitura.`;
  }

  return (
    <div role="alert" className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 px-6 py-2.5 text-sm border-b',
      restricted ? 'bg-red-50 border-red-100 text-red-800' : 'bg-amber-50 border-amber-100 text-amber-900')}>
      <AlertTriangle className="w-4 h-4 flex-shrink-0" />
      <span>{message}</span>
      <Link href="/settings/billing" className="font-medium underline">Ver faturação</Link>
    </div>
  );
}
