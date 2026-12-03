'use client';

// «Assinaturas»: what I have to sign (any role) and, for who manages policies, the requests and who is missing.
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FileSignature, Loader2, Lock, Plus } from 'lucide-react';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { showError } from '@/components/ui/toaster';
import { usePermissions } from '@/hooks/use-permissions';
import { SigningView, day } from '@/components/signatures/signing-view';
import { Modal, NewRequestModal, RequestModal, STATUS_LABEL } from '@/components/signatures/request-modals';
import { signaturesApi } from '@/lib/signatures-api';

function SignModal({ recipientId, onClose }: { recipientId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: doc, isError } = useQuery({
    queryKey: ['signatures', 'mine', recipientId],
    queryFn: () => signaturesApi.myDocument(recipientId),
  });
  const sign = useMutation({
    mutationFn: (jobTitle: string) => signaturesApi.sign(recipientId, jobTitle),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['signatures'] }),
    onError: () => {},
  });
  const message = (sign.error as any)?.response?.data?.message;
  const download = (run: () => Promise<void>) => run().catch(showError);

  return (
    <Modal title="Ler e assinar" onClose={onClose}>
      {isError ? <p className="text-sm text-red-600">Não foi possível abrir o documento.</p> : !doc ? (
        <Loader2 className="w-6 h-6 animate-spin text-gray-400 mx-auto" />
      ) : (
        <SigningView
          doc={doc}
          askName={false}
          busy={sign.isPending}
          error={sign.isError ? (typeof message === 'string' ? message : 'Não foi possível registar a assinatura.') : null}
          onSign={(_name, jobTitle) => sign.mutate(jobTitle)}
          onAttachment={a => download(() => signaturesApi.myAttachment(recipientId, a))}
          onReceipt={() => download(() => signaturesApi.myReceipt(recipientId))}
        />
      )}
    </Modal>
  );
}

/** Asks for the add-on with one click (a support ticket). */
function AddonNotice() {
  const [ticket, setTicket] = useState<string | null>(null);
  const request = useMutation({
    mutationFn: () => api.post('/support-tickets', {
      category: 'ONBOARDING', priority: 'MEDIUM',
      subject: 'Ativar o add-on Evidência Assinada',
      description: 'Gostaríamos de ativar o add-on Evidência Assinada (pedidos de assinatura de políticas, assinatura por ligação pessoal, comprovativos em PDF e ligação aos controlos ISO/IEC 42001). Por favor contactem-nos com as condições.',
    }),
    onSuccess: r => setTicket(r.data?.ticketNumber ?? '—'),
    onError: showError,
  });
  return (
    <div className="bg-white rounded-xl border border-amber-200 shadow-sm p-5 flex items-start gap-3">
      <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0"><Lock className="w-5 h-5" /></div>
      <div className="space-y-2">
        <p className="font-semibold text-gray-900">Add-on Evidência Assinada</p>
        <p className="text-sm text-gray-600">
          Peça a assinatura de uma política a quem tem e a quem não tem conta, guarde a prova de cada pessoa e veja quem falta.
        </p>
        <p className="text-sm text-gray-500">Sem o add-on continua a poder assinar o que lhe pedirem e consultar o que já foi recolhido.</p>
        {ticket
          ? <p role="status" className="text-sm text-green-700">Pedido enviado ({ticket}). Entraremos em contacto.</p>
          : <Button size="sm" onClick={() => request.mutate()} disabled={request.isPending}>Pedir a ativação</Button>}
      </div>
    </div>
  );
}

function Signatures() {
  const query = useSearchParams();
  const qc = useQueryClient();
  const { can, isLoading: loadingPermissions } = usePermissions();
  const manages = can('policies', 2);
  const [signing, setSigning] = useState<string | null>(null);
  // /signatures?policy=<id> (from a policy) or ?request=<id> (from an ISO 42001 control)
  const [viewing, setViewing] = useState<string | null>(() => query.get('request'));
  const [creating, setCreating] = useState<{ policyId?: string } | null>(() => {
    const policyId = query.get('policy');
    return policyId ? { policyId } : null;
  });

  const { data: features } = useQuery({ queryKey: ['signatures', 'features'], queryFn: signaturesApi.features });
  const { data: mine = [], isLoading, isError: mineFailed } = useQuery({ queryKey: ['signatures', 'mine'], queryFn: signaturesApi.mine });
  const { data: requests = [], isError: listFailed } = useQuery({ queryKey: ['signatures', 'list'], queryFn: signaturesApi.list, enabled: manages });

  const pending = mine.filter(m => !m.signedAt);
  const done = mine.filter(m => m.signedAt);

  return (
    <>
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <FileSignature className="w-6 h-6 text-blue-600" /> Assinaturas
          </h1>
          <p className="text-gray-500 text-sm mt-1">Quem leu e aceitou cada documento, com a prova de cada assinatura.</p>
        </div>
        {manages && features?.addon && (
          <Button onClick={() => setCreating({})} className="gap-2"><Plus className="w-4 h-4" /> Novo pedido</Button>
        )}
      </div>

      <section className="bg-white rounded-xl border shadow-sm">
        <h2 className="px-4 py-3 border-b text-sm font-semibold">Os meus documentos</h2>
        {isLoading ? <div className="p-6 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-gray-400" /></div> : mineFailed ? (
          <p role="alert" className="p-4 text-sm text-red-600">Não foi possível carregar os seus documentos. Recarregue a página.</p>
        ) : mine.length === 0 ? (
          <p className="p-4 text-sm text-gray-500">Não tem documentos para assinar.</p>
        ) : (
          <ul className="divide-y">
            {[...pending, ...done].map(m => (
              <li key={m.id} className="px-4 py-3 flex items-center gap-3 flex-wrap">
                <div className="flex-1 min-w-[200px]">
                  <p className="text-sm font-medium text-gray-900">{m.title}</p>
                  <p className="text-xs text-gray-500">Versão {m.version}{!m.signedAt && m.dueDate ? ` · assinar até ${day(m.dueDate)}` : ''}</p>
                </div>
                {m.signedAt ? (
                  <>
                    <span className="flex items-center gap-1 text-xs text-green-700"><CheckCircle2 className="w-3.5 h-3.5" /> assinado em {day(m.signedAt)}</span>
                    <Button size="sm" variant="outline" onClick={() => setSigning(m.id)}>Ver</Button>
                  </>
                ) : <Button size="sm" onClick={() => setSigning(m.id)}>Ler e assinar</Button>}
              </li>
            ))}
          </ul>
        )}
      </section>

      {!loadingPermissions && manages && (
        <>
          {features && !features.addon && <AddonNotice />}
          {(features?.addon || requests.length > 0) && (
            <section className="bg-white rounded-xl border shadow-sm">
              <h2 className="px-4 py-3 border-b text-sm font-semibold">Pedidos da organização</h2>
              {listFailed ? (
                <p role="alert" className="p-4 text-sm text-red-600">Não foi possível carregar os pedidos. Recarregue a página.</p>
              ) : requests.length === 0 ? (
                <p className="p-4 text-sm text-gray-500">Ainda não há pedidos. Comece pela política de IA: aprove-a em «Políticas» e crie o pedido aqui.</p>
              ) : (
                <ul className="divide-y">
                  {requests.map(r => (
                    <li key={r.id}>
                      <button type="button" className="w-full text-left px-4 py-3 hover:bg-gray-50 flex items-center gap-4 flex-wrap" onClick={() => setViewing(r.id)}>
                        <div className="flex-1 min-w-[200px]">
                          <p className="text-sm font-medium text-gray-900">{r.title}</p>
                          <p className="text-xs text-gray-500">
                            Versão {r.version} · {STATUS_LABEL[r.status]} · {day(r.createdAt)}
                            {r.newerPolicyVersion ? ` · há uma versão mais recente (${r.newerPolicyVersion})` : ''}
                          </p>
                        </div>
                        <div className="w-40">
                          <p className="text-xs text-gray-600 text-right">{r.signed} de {r.total}</p>
                          <div className="w-full bg-gray-100 rounded-full h-1.5">
                            <div className="h-1.5 rounded-full bg-green-600" style={{ width: `${r.total ? (r.signed / r.total) * 100 : 0}%` }} />
                          </div>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}
    </div>

      {/* outside the spaced column, whose margin would shift the overlay */}
      {signing && <SignModal recipientId={signing} onClose={() => setSigning(null)} />}
      {viewing && features && manages && <RequestModal id={viewing} addon={features.addon} email={features.email} onClose={() => setViewing(null)} />}
      {creating && features?.addon && manages && (
        <NewRequestModal
          policyId={creating.policyId}
          email={features.email}
          onClose={() => setCreating(null)}
          onCreated={id => { setCreating(null); setViewing(id); qc.invalidateQueries({ queryKey: ['signatures'] }); }}
        />
      )}
    </>
  );
}

// useSearchParams needs a boundary for the page to be prerendered
export default function SignaturesPage() {
  return (
    <Suspense fallback={null}>
      <Signatures />
    </Suspense>
  );
}
