'use client';

// Signing by personal link. The token is after # in the address: it reaches neither servers' logs nor other sites.
import { useEffect, useState } from 'react';
import { Loader2, ShieldAlert } from 'lucide-react';
import { SigningView } from '@/components/signatures/signing-view';
import { SigningDocument, signatureLinkApi } from '@/lib/signatures-api';

const message = (error: any) => {
  const text = error?.response?.data?.message;
  if (error?.response?.status === 429) return 'Demasiados pedidos seguidos. Aguarde um minuto e tente de novo.';
  return typeof text === 'string' ? text : 'Não foi possível concluir. Verifique a ligação à Internet e tente de novo.';
};

export default function SignByLinkPage() {
  const [token, setToken] = useState<string | null>(null);
  const [doc, setDoc] = useState<SigningDocument | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const read = () => {
      const value = window.location.hash.slice(1);
      setToken(value);
      setDoc(null);
      setError(null);
      if (!value) { setError('Falta a chave na ligação. Abra a ligação completa que recebeu por email.'); return; }
      signatureLinkApi.view(value).then(setDoc).catch(e => setError(message(e)));
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  async function sign(name: string, jobTitle: string) {
    setBusy(true);
    setError(null);
    try { setDoc(await signatureLinkApi.sign(token!, name, jobTitle)); }
    catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  }

  const download = (run: () => Promise<void>) => run().catch(() => setError('Não foi possível descarregar o ficheiro.'));

  return (
    <main className="max-w-3xl mx-auto p-4 sm:p-8">
      <p className="text-sm font-semibold text-blue-700 mb-4">iComply · assinatura de documentos</p>
      <div className="bg-white rounded-xl border shadow-sm p-4 sm:p-6">
        {doc ? (
          <>
            <SigningView
              doc={doc}
              askName
              busy={busy}
              error={error}
              onSign={sign}
              onAttachment={a => download(() => signatureLinkApi.attachment(token!, a))}
              onReceipt={() => download(() => signatureLinkApi.receipt(token!))}
            />
            {doc.signed && error && <p role="alert" className="text-sm text-red-600 mt-2">{error}</p>}
          </>
        ) : error ? (
          <div className="text-center py-10">
            <ShieldAlert className="w-8 h-8 text-amber-500 mx-auto mb-3" />
            <p role="alert" className="text-sm text-gray-700">{error}</p>
          </div>
        ) : (
          <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>
        )}
      </div>
      <p className="text-xs text-gray-400 mt-4">
        Os dados desta assinatura são tratados pela iComply em nome da organização que lhe fez o pedido.{' '}
        <a href="https://icomply.pt/politica-de-privacidade/" className="underline" target="_blank" rel="noreferrer">Política de privacidade</a>
      </p>
    </main>
  );
}
