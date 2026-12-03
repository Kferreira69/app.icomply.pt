'use client';

// The document to be signed and the form: the same for who signs with an account and by personal link.
import { useState } from 'react';
import { CheckCircle2, Download, Paperclip } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { SignatureAttachment, SigningDocument } from '@/lib/signatures-api';

export const day = (iso: string) => new Date(iso).toLocaleDateString('pt-PT');
export const moment = (iso: string) => new Date(iso).toLocaleString('pt-PT', { dateStyle: 'medium', timeStyle: 'short' });

interface Props {
  doc: SigningDocument;
  /** With a link the person writes their own name; with an account it is the account's. */
  askName: boolean;
  busy: boolean;
  error: string | null;
  onSign: (name: string, jobTitle: string) => void;
  onAttachment: (a: SignatureAttachment) => void;
  onReceipt: () => void;
}

export function SigningView({ doc, askName, busy, error, onSign, onAttachment, onReceipt }: Props) {
  const [name, setName] = useState(askName ? doc.person.name : '');
  const [jobTitle, setJobTitle] = useState(doc.person.jobTitle ?? '');
  const [accepted, setAccepted] = useState(false);
  const ready = accepted && jobTitle.trim() && (!askName || name.trim()) && !busy;

  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs text-gray-500">{doc.organizationName}</p>
        <h2 className="text-xl font-semibold text-gray-900">{doc.title}</h2>
        <p className="text-sm text-gray-500">
          Versão {doc.version}{doc.dueDate ? ` · assinar até ${day(doc.dueDate)}` : ''}
        </p>
      </div>

      <div className="bg-gray-50 border rounded-lg p-4 max-h-[45vh] overflow-y-auto" tabIndex={0}>
        <pre className="whitespace-pre-wrap font-sans text-sm text-gray-800 leading-relaxed">{doc.documentText}</pre>
      </div>

      {doc.attachments.length > 0 && (
        <div>
          <p className="text-sm font-medium text-gray-700 mb-1">Anexos que fazem parte do documento</p>
          <ul className="space-y-1">
            {doc.attachments.map(a => (
              <li key={a.id}>
                <button type="button" onClick={() => onAttachment(a)} className="inline-flex items-center gap-2 text-sm text-blue-700 hover:underline">
                  <Paperclip className="w-3.5 h-3.5" /> {a.fileName}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-[11px] text-gray-400 break-all">Impressão digital do documento (SHA-256): {doc.sha256}</p>

      {doc.signed ? (
        <div className="bg-green-50 border border-green-200 rounded-lg p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-green-800">
            <CheckCircle2 className="w-4 h-4" /> Assinado em {moment(doc.signed.at)}
          </p>
          <p className="text-sm text-green-800 mt-1">{doc.signed.name} · {doc.signed.role}</p>
          <Button size="sm" variant="outline" onClick={onReceipt} className="mt-3 gap-2">
            <Download className="w-3.5 h-3.5" /> Descarregar comprovativo (PDF)
          </Button>
        </div>
      ) : !doc.open ? (
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">Este pedido está fechado e já não aceita assinaturas.</p>
      ) : (
        <form
          className="border rounded-lg p-4 space-y-3"
          onSubmit={e => { e.preventDefault(); if (ready) onSign(name.trim(), jobTitle.trim()); }}
        >
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="block text-sm">
              <span className="block font-medium text-gray-700 mb-1">Nome completo</span>
              <input
                className="w-full border rounded-lg px-3 py-2 text-sm disabled:bg-gray-50"
                value={askName ? name : doc.person.name}
                onChange={e => setName(e.target.value)}
                disabled={!askName}
                maxLength={120}
                autoComplete="name"
              />
            </label>
            <label className="block text-sm">
              <span className="block font-medium text-gray-700 mb-1">Função na organização</span>
              <input
                className="w-full border rounded-lg px-3 py-2 text-sm"
                value={jobTitle}
                onChange={e => setJobTitle(e.target.value)}
                maxLength={120}
                autoComplete="organization-title"
              />
            </label>
          </div>
          <label className="flex items-start gap-2 text-sm text-gray-800">
            <input type="checkbox" className="mt-1" checked={accepted} onChange={e => setAccepted(e.target.checked)} />
            <span>{doc.statement}</span>
          </label>
          <p className="text-xs text-gray-500">
            Ao assinar ficam registados o seu nome, função, email ({doc.person.email}), a data e hora, o endereço IP e o navegador,
            para {doc.organizationName} demonstrar quem aceitou este documento. É uma assinatura eletrónica simples.
          </p>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <Button type="submit" disabled={!ready} className="w-full sm:w-auto">{busy ? 'A registar…' : 'Assinar'}</Button>
        </form>
      )}
    </div>
  );
}
