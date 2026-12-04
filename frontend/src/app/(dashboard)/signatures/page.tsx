'use client';

// «Assinaturas»: what I have to sign (any role) and, for who manages policies, the requests and who is missing.
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { CheckCircle2, FileSignature, Loader2, Lock, Plus } from 'lucide-react';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { showError } from '@/components/ui/toaster';
import { usePermissions } from '@/hooks/use-permissions';
import { SigningView, day } from '@/components/signatures/signing-view';
import { Modal, NewRequestModal, RequestModal } from '@/components/signatures/request-modals';
import { signaturesApi } from '@/lib/signatures-api';

function SignModal({ recipientId, onClose }: { recipientId: string; onClose: () => void }) {
  const t = useTranslations('signatures');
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
    <Modal title={t('readAndSign')} onClose={onClose}>
      {isError ? <p className="text-sm text-red-600">{t('documentOpenFailed')}</p> : !doc ? (
        <Loader2 className="w-6 h-6 animate-spin text-gray-400 mx-auto" />
      ) : (
        <SigningView
          doc={doc}
          askName={false}
          busy={sign.isPending}
          error={sign.isError ? (typeof message === 'string' ? message : t('signFailed')) : null}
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
  const t = useTranslations('signatures');
  const [ticket, setTicket] = useState<string | null>(null);
  const request = useMutation({
    mutationFn: () => api.post('/support-tickets', {
      category: 'ONBOARDING', priority: 'MEDIUM',
      subject: 'Ativar o add-on Evidência Assinada', // i18n-ignore (stored in the ticket, read by support)
      // i18n-ignore
      description: 'Gostaríamos de ativar o add-on Evidência Assinada (pedidos de assinatura de políticas, assinatura por ligação pessoal, comprovativos em PDF e ligação aos controlos ISO/IEC 42001). Por favor contactem-nos com as condições.',
    }),
    onSuccess: r => setTicket(r.data?.ticketNumber ?? '—'),
    onError: showError,
  });
  return (
    <div className="bg-white rounded-xl border border-amber-200 shadow-sm p-5 flex items-start gap-3">
      <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0"><Lock className="w-5 h-5" /></div>
      <div className="space-y-2">
        <p className="font-semibold text-gray-900">{t('addonTitle')}</p>
        <p className="text-sm text-gray-600">
          {t('addonDescription')}
        </p>
        <p className="text-sm text-gray-500">{t('addonStillAvailable')}</p>
        {ticket
          ? <p role="status" className="text-sm text-green-700">{t('addonRequestSent', { ticket })}</p>
          : <Button size="sm" onClick={() => request.mutate()} disabled={request.isPending}>{t('requestActivation')}</Button>}
      </div>
    </div>
  );
}

function Signatures() {
  const t = useTranslations('signatures');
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
            <FileSignature className="w-6 h-6 text-blue-600" /> {t('title')}
          </h1>
          <p className="text-gray-500 text-sm mt-1">{t('subtitle')}</p>
        </div>
        {manages && features?.addon && (
          <Button onClick={() => setCreating({})} className="gap-2"><Plus className="w-4 h-4" /> {t('newRequest')}</Button>
        )}
      </div>

      <section className="bg-white rounded-xl border shadow-sm">
        <h2 className="px-4 py-3 border-b text-sm font-semibold">{t('myDocuments')}</h2>
        {isLoading ? <div className="p-6 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-gray-400" /></div> : mineFailed ? (
          <p role="alert" className="p-4 text-sm text-red-600">{t('mineFailed')}</p>
        ) : mine.length === 0 ? (
          <p className="p-4 text-sm text-gray-500">{t('nothingToSign')}</p>
        ) : (
          <ul className="divide-y">
            {[...pending, ...done].map(m => (
              <li key={m.id} className="px-4 py-3 flex items-center gap-3 flex-wrap">
                <div className="flex-1 min-w-[200px]">
                  <p className="text-sm font-medium text-gray-900">{m.title}</p>
                  <p className="text-xs text-gray-500">{t('version', { version: m.version })}{!m.signedAt && m.dueDate ? ` · ${t('signBy', { date: day(m.dueDate) })}` : ''}</p>
                </div>
                {m.signedAt ? (
                  <>
                    <span className="flex items-center gap-1 text-xs text-green-700"><CheckCircle2 className="w-3.5 h-3.5" /> {t('signedOnShort', { date: day(m.signedAt) })}</span>
                    <Button size="sm" variant="outline" onClick={() => setSigning(m.id)}>{t('view')}</Button>
                  </>
                ) : <Button size="sm" onClick={() => setSigning(m.id)}>{t('readAndSign')}</Button>}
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
              <h2 className="px-4 py-3 border-b text-sm font-semibold">{t('organisationRequests')}</h2>
              {listFailed ? (
                <p role="alert" className="p-4 text-sm text-red-600">{t('listFailed')}</p>
              ) : requests.length === 0 ? (
                <p className="p-4 text-sm text-gray-500">{t('noRequests')}</p>
              ) : (
                <ul className="divide-y">
                  {requests.map(r => (
                    <li key={r.id}>
                      <button type="button" className="w-full text-left px-4 py-3 hover:bg-gray-50 flex items-center gap-4 flex-wrap" onClick={() => setViewing(r.id)}>
                        <div className="flex-1 min-w-[200px]">
                          <p className="text-sm font-medium text-gray-900">{r.title}</p>
                          <p className="text-xs text-gray-500">
                            {t('version', { version: r.version })} · {t(`status.${r.status}`)} · {day(r.createdAt)}
                            {r.newerPolicyVersion ? ` · ${t('newerExists', { version: r.newerPolicyVersion })}` : ''}
                          </p>
                        </div>
                        <div className="w-40">
                          <p className="text-xs text-gray-600 text-right">{t('countOfTotal', { signed: r.signed, total: r.total })}</p>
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
