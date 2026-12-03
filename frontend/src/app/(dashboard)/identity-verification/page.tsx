'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { UserCheck, Building2, ShieldAlert, CheckCircle2, XCircle, Clock, Cpu, Hand, Euro, Info, Link2, Copy, RefreshCw, Mail, AlertTriangle, Lock } from 'lucide-react';
import { api, identityVerificationApi } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { usePermissions } from '@/hooks/use-permissions';
import { ModuleGuard } from '@/components/module-guard';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { KYC_PRICING } from '@/lib/content/kyc-pricing';

const STATUS: Record<string, { label: string; cls: string }> = {
  PENDING:  { label: 'A processar',        cls: 'bg-blue-100 text-blue-700' },
  REVIEW:   { label: 'Aguarda decisão',    cls: 'bg-amber-100 text-amber-700' },
  APPROVED: { label: 'Aprovado',           cls: 'bg-green-100 text-green-700' },
  REJECTED: { label: 'Rejeitado',          cls: 'bg-red-100 text-red-600' },
  ERROR:    { label: 'Erro',               cls: 'bg-gray-100 text-gray-600' },
};
const KINDS = [
  { key: 'individual', label: 'Pessoa', icon: UserCheck },
  { key: 'business',   label: 'Empresa', icon: Building2 },
  { key: 'sanctions',  label: 'Sanções / PEP', icon: ShieldAlert },
] as const;
type Kind = (typeof KINDS)[number]['key'];

const errMsg = (e: any) => {
  const m = e?.response?.data?.message;
  return Array.isArray(m) ? m.join(', ') : m || e?.message || 'Erro inesperado';
};
const money = (n: number | string | null | undefined, cur = 'EUR') =>
  n == null ? '—' : new Intl.NumberFormat('pt-PT', { style: 'currency', currency: cur }).format(Number(n));

/** Why the person is verified. The privacy notice they receive takes its legal basis and retention from this. */
const PURPOSES: Record<string, { label: string; reference?: string; required?: boolean }> = {
  AML:        { label: 'Prevenção de branqueamento de capitais (Lei n.º 83/2017)' },
  CONTRACT:   { label: 'Contrato ou documento que a pessoa vai assinar', reference: 'Qual contrato ou documento' },
  STANDARD:   { label: 'Norma ou sistema de gestão (ISO e semelhantes)', reference: 'Qual norma (ex.: ISO/IEC 27001)', required: true },
  LEGAL:      { label: 'Outra obrigação legal', reference: 'Qual lei', required: true },
  LEGITIMATE: { label: 'Outro interesse legítimo', reference: 'Qual interesse', required: true },
};

const FEATURE_LABEL: Record<string, string> = { individual: 'Verificação de pessoas', business: 'Verificação de empresas', sanctions: 'Rastreio de sanções / PEP' };

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>{children}</div>;
}
const input = 'w-full border rounded-lg px-3 py-2 text-sm';

/** Public price list of the automated checks, and what each one includes. */
function KycPriceList() {
  const rows = [
    { label: 'Pessoa (KYC): documento, prova de vida, comparação do rosto, sanções e PEP', in: KYC_PRICING.individual, out: KYC_PRICING.outside.individual },
    { label: 'Empresa (KYB): registo comercial, documentos, pessoas-chave e sanções', in: KYC_PRICING.business, out: KYC_PRICING.outside.business },
    { label: 'Rastreio de sanções e PEP', in: KYC_PRICING.sanctions, out: KYC_PRICING.outside.sanctions },
  ];
  return (
    <div className="text-sm text-gray-700 space-y-1">
      <p className="font-medium text-gray-900">Verificação automática: {money(KYC_PRICING.monthlyFee)}/mês, com {money(KYC_PRICING.includedAmount)} de consumo incluído (o pack)</p>
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs text-gray-500 border-b"><th className="py-1 pr-3">O que é feito</th><th className="pr-3 text-right">No pack</th><th className="text-right">Fora do pack</th></tr></thead>
        <tbody>
          {rows.map(r => <tr key={r.label} className="border-b last:border-b-0"><td className="py-1 pr-3">{r.label}</td><td className="pr-3 text-right whitespace-nowrap">{money(r.in)}</td><td className="text-right whitespace-nowrap">{money(r.out)}</td></tr>)}
        </tbody>
      </table>
      <p>O pack dá, por exemplo, para {Math.floor(KYC_PRICING.includedAmount / KYC_PRICING.individual)} pessoas, ou {Math.floor(KYC_PRICING.includedAmount / KYC_PRICING.business)} empresas, ou {Math.floor(KYC_PRICING.includedAmount / KYC_PRICING.sanctions)} rastreios, ou uma mistura.</p>
      <p className="text-xs text-gray-500">O que não for usado não passa para o mês seguinte. Taxa de arranque: {money(KYC_PRICING.setupFee)}. Teto mensal: {money(KYC_PRICING.monthlyCap)}, ajustável. Valores sem IVA.</p>
    </div>
  );
}

/** The add-on is not active for this organisation: explain and offer a one-click request instead of a form that would fail. */
function AddonNotice() {
  const [ticket, setTicket] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function request() {
    setBusy(true);
    try {
      const { data } = await api.post('/support-tickets', {
        category: 'ONBOARDING', priority: 'MEDIUM',
        subject: 'Ativar a Verificação de Identidade (KYC/KYB/sanções)',
        description: 'Gostaríamos de ativar o add-on de Verificação de Identidade para a nossa organização. Por favor contactem-nos com as condições.',
      });
      setTicket(data?.ticketNumber ?? 'enviado');
    } catch (e) { alert(errMsg(e)); } finally { setBusy(false); }
  }
  return (
    <div className="bg-white rounded-xl border border-amber-200 shadow-sm p-5 flex items-start gap-3">
      <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0"><Lock className="w-5 h-5" /></div>
      <div className="space-y-2">
        <p className="font-semibold text-gray-900">Este módulo ainda não está ativo para a sua organização</p>
        <p className="text-sm text-gray-600">A Verificação de Identidade (pessoas, empresas, sanções e PEP) é um add-on. Começa em modo manual, sem custos adicionais; a verificação automática é opcional e só é cobrada depois de aceitar as condições.</p>
        <KycPriceList />
        {ticket
          ? <p className="text-sm text-green-700">Pedido enviado ({ticket}). Entraremos em contacto em breve.</p>
          : <Button size="sm" disabled={busy} onClick={request}>{busy ? 'A enviar…' : 'Pedir ativação'}</Button>}
      </div>
    </div>
  );
}

/** What a person needs in order to decide: provider alerts, name mismatch, what was typed (masked), cap notice. */
function RowDetails({ v }: { v: any }) {
  const r = v.rawResult ?? {};
  const warnings: string[] = Array.isArray(r.warnings) ? r.warnings : [];
  const typed = r.mode === 'manual' && r.input ? [r.input.documentType, r.input.documentNumber, r.input.email, r.input.vatNumber, r.input.registrationNumber].filter(Boolean).join(' · ') : '';
  return (
    <>
      {warnings.length > 0 && (
        <p className="text-xs mt-1 flex items-center gap-1 flex-wrap text-amber-700">
          <AlertTriangle className="w-3.5 h-3.5" /> Alertas do fornecedor:
          {warnings.map(w => <span key={w} className="bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5">{w.replace(/_/g, ' ').toLowerCase()}</span>)}
        </p>
      )}
      {r.nameMismatch && <p className="text-xs text-amber-700 mt-1">O nome verificado no documento não coincide com o do pedido — confirme antes de aprovar.</p>}
      {r.nameUnavailable && <p className="text-xs text-amber-700 mt-1">Não foi possível confirmar o nome no documento — confirme manualmente.</p>}
      {r.capReached && <p className="text-xs text-gray-500 mt-1">Teto mensal de consumo atingido: este pedido ficou em modo manual.</p>}
      {typed && <p className="text-xs text-gray-500 mt-1">{typed}</p>}
    </>
  );
}

/** The person must know how their data is used: before opening the link, or when their name was searched in lists. */
function InformPerson({ url, screening }: { url: string; screening?: boolean }) {
  const [copied, setCopied] = useState(false);
  const text = screening
    ? `Consultámos o seu nome em listas de sanções e de pessoas politicamente expostas. Leia como são tratados os seus dados: ${url}`
    : `Pedimos-lhe que confirme a sua identidade. A verificação é feita pela Didit através da plataforma app.iComply.pt e trata dados biométricos (rosto e documento), só com o seu consentimento explícito. Antes de começar, leia como são usados os seus dados: ${url} Se não quiser verificar a identidade por este meio, responda-nos para saber que alternativas existem.`;
  return (
    <p className="text-xs mt-1 flex items-center gap-1.5 flex-wrap text-gray-500">
      <Info className="w-3.5 h-3.5" />
      {screening ? 'A pessoa consultada também tem de ser informada:' : 'Se enviar o link pelos seus meios, informe também a pessoa sobre os dados:'}
      <button className="text-blue-700 hover:underline" onClick={() => { navigator.clipboard?.writeText(text); setCopied(true); }}>{copied ? 'aviso copiado' : 'copiar aviso'}</button>
      <a className="text-blue-700 hover:underline" href={url} target="_blank" rel="noopener noreferrer">ver aviso</a>
    </p>
  );
}

/** Emails the hosted link to the person (a few sends per verification). */
function SendLink({ v, onDone }: { v: any; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState('');
  const mut = useMutation({
    mutationFn: () => identityVerificationApi.sendLink(v.id, email.trim()),
    onSuccess: r => { setMsg(`Enviado. Restam ${r.data.remaining} envio(s).`); setOpen(false); setEmail(''); onDone(); },
    onError: e => setMsg(errMsg(e)),
  });
  if ((v.linkSentCount ?? 0) >= 3) return <span className="text-gray-400">limite de envios por email atingido</span>;
  return (
    <>
      {open ? (
        <span className="inline-flex items-center gap-1">
          <input type="email" autoFocus placeholder="email da pessoa" className="border rounded px-2 py-0.5 text-xs w-44" value={email} onChange={e => setEmail(e.target.value)} />
          <button className="text-blue-700 hover:underline disabled:opacity-40" disabled={!email.includes('@') || mut.isPending} onClick={() => mut.mutate()}>{mut.isPending ? 'a enviar…' : 'enviar'}</button>
          <button className="text-gray-400 hover:underline" onClick={() => setOpen(false)}>cancelar</button>
        </span>
      ) : (
        <button className="inline-flex items-center gap-1 text-blue-700 hover:underline" onClick={() => { setOpen(true); setMsg(''); }}><Mail className="w-3 h-3" /> enviar por email</button>
      )}
      {msg && <span className="text-gray-500">{msg}</span>}
    </>
  );
}

function ModeCard({ settings, canAccept, onAccept, busy }: { settings: any; canAccept: boolean; onAccept: (v: number) => void; busy: boolean }) {
  const c = settings.commercial;
  const auto = settings.mode === 'AUTOMATED';
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 space-y-3">
      <div className="flex items-start gap-3">
        <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0', auto ? 'bg-green-50 text-green-600' : 'bg-amber-50 text-amber-600')}>
          {auto ? <Cpu className="w-5 h-5" /> : <Hand className="w-5 h-5" />}
        </div>
        <div>
          <p className="font-semibold text-gray-900">{auto ? 'Modo automático' : 'Modo manual'}</p>
          <p className="text-sm text-gray-600">
            {auto
              ? `As verificações são feitas pelo fornecedor ${settings.effective}, ao preço acordado por verificação.`
              : 'Os pedidos ficam registados e uma pessoa decide (aprova ou rejeita) com base nas suas diligências. Sem custos adicionais.'}
          </p>
        </div>
      </div>

      {!auto && !c.terms && (
        <p className="text-xs text-gray-500 flex gap-1.5"><Info className="w-4 h-4 flex-shrink-0" />
          A verificação automática por um fornecedor especializado exige condições comerciais (preço por verificação e mensalidade). Contacte-nos para a ativar; o modo manual continua sempre disponível.</p>
      )}
      {!auto && c.terms && !c.providerReady && c.accepted && (
        <p className="text-xs text-gray-500 flex gap-1.5"><Info className="w-4 h-4 flex-shrink-0" />
          Condições aceites. A ligação ao fornecedor está em curso; até lá os pedidos continuam em modo manual.</p>
      )}

      {c.terms && (
        <div className={cn('rounded-lg border p-4 text-sm space-y-2', c.awaitingAcceptance ? 'border-amber-200 bg-amber-50/50' : 'border-gray-200 bg-gray-50')}>
          <p className="font-medium text-gray-900 flex items-center gap-1.5"><Euro className="w-4 h-4" /> Condições comerciais — verificação automática (v{c.terms.version})</p>
          <ul className="text-gray-700 space-y-0.5">
            <li>Taxa de arranque (única): <b>{money(c.terms.setupFee, c.terms.currency)}</b></li>
            {c.terms.monthlyFee > 0 && (
              <li>Mensalidade: <b>{money(c.terms.monthlyFee, c.terms.currency)}</b>, com <b>{money(c.terms.includedAmount, c.terms.currency)}</b> de consumo incluído por mês (o pack); o que já não couber no pack é cobrado ao preço fora do pack. O que não usar não passa para o mês seguinte e o primeiro mês é cobrado por inteiro.</li>
            )}
            {Object.entries(c.terms.prices).map(([k, v]) => (
              <li key={k}>{FEATURE_LABEL[k] ?? k}: <b>{money(v as number, c.terms.currency)}</b> por verificação{c.terms.overagePrices?.[k] != null && <> no pack; <b>{money(c.terms.overagePrices[k], c.terms.currency)}</b> fora do pack</>}</li>
            ))}
          </ul>
          {c.terms.note && <p className="text-xs text-gray-500">{c.terms.note}</p>}
          <p className="text-xs text-gray-500">Valores sem IVA. As verificações manuais não têm custo.</p>
          {c.current && c.current.version !== c.terms.version && (
            <p className="text-xs text-amber-800">
              {c.scheduledFrom ? <>Estas condições aplicam-se a partir de <b>{format(new Date(c.scheduledFrom), 'dd/MM/yyyy')}</b>. </>
                : c.wouldApplyFrom ? <>Se aceitar, aplicam-se a partir de <b>{format(new Date(c.wouldApplyFrom), 'dd/MM/yyyy')}</b>. </> : null}
              Até lá mantêm-se as atuais (v{c.current.version}{c.current.monthlyFee ? `, mensalidade ${money(c.current.monthlyFee, c.current.currency)}` : ''}).
            </p>
          )}
          {c.accepted ? (
            <p className="text-xs text-green-700">Aceites em {format(new Date(c.acceptance.acceptedAt), 'dd/MM/yyyy')}.</p>
          ) : canAccept ? (
            <Button size="sm" disabled={busy} onClick={() => { if (confirm('Aceita as condições comerciais acima? A taxa de arranque, a mensalidade (se houver) e o consumo serão faturados.')) onAccept(c.terms.version); }}>
              {busy ? 'A guardar…' : 'Aceitar condições'}
            </Button>
          ) : (
            <p className="text-xs text-amber-700">Aguarda aceitação por um administrador da organização.</p>
          )}
        </div>
      )}

      {auto && settings.routing && (
        <p className="text-xs text-gray-500">
          Quem faz o quê hoje:{' '}
          {(['individual', 'business', 'sanctions'] as const).map(k => (
            <span key={k} className="mr-3">{FEATURE_LABEL[k]}: <b>{settings.routing[k]?.effective ?? 'manual'}</b></span>
          ))}
        </p>
      )}

      {(settings.usage?.automatedChecks > 0 || settings.usage?.cap != null) && (
        <p className="text-xs text-gray-500">
          Este mês ({settings.usage.month}): {settings.usage.automatedChecks} verificações automáticas · {money(settings.usage.amount, settings.usage.currency)}
          {settings.usage.cap != null && <> de um teto de {money(settings.usage.cap, settings.usage.currency)}</>}
          {settings.usage.bill && <> · valor do mês até agora: {money(settings.usage.bill.total, settings.usage.currency)} (com a mensalidade)</>}
        </p>
      )}
      {settings.usage?.capReached && (
        <p className="text-xs text-amber-700 flex gap-1.5"><AlertTriangle className="w-4 h-4 flex-shrink-0" /> Teto mensal de consumo atingido: os novos pedidos ficam em modo manual até ao próximo mês.</p>
      )}
    </div>
  );
}

function NewVerification({ canWrite, mode, askPurpose, onDone }: { canWrite: boolean; mode: string; askPurpose: boolean; onDone: () => void }) {
  const [kind, setKind] = useState<Kind>('individual');
  const [f, setF] = useState<Record<string, string>>({ country: 'PT' });
  const set = (k: string, v: string) => setF(p => ({ ...p, [k]: v }));
  const clean = () => Object.fromEntries(Object.entries(f).filter(([, v]) => v.trim() !== ''));
  const mut = useMutation({
    mutationFn: () => {
      const d = clean();
      return kind === 'individual' ? identityVerificationApi.individual(d)
        : kind === 'business' ? identityVerificationApi.business(d) : identityVerificationApi.sanctions(d);
    },
    onSuccess: () => { setF({ country: 'PT' }); onDone(); },
    onError: e => alert(errMsg(e)),
  });
  const purpose = PURPOSES[f.purpose ?? ''];
  const filled = kind === 'individual' ? !!f.fullName?.trim() && !!f.country?.trim()
    : kind === 'business' ? !!f.legalName?.trim() && !!f.country?.trim() : !!f.name?.trim();
  const valid = filled && (!askPurpose || (!!purpose && (!purpose.required || !!f.purposeReference?.trim())));

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h2 className="font-semibold text-gray-900">Novo pedido</h2>
        <div className="flex gap-1 bg-gray-100 p-1 rounded-lg">
          {KINDS.map(k => (
            <button key={k.key} onClick={() => { setKind(k.key); setF({ country: 'PT' }); }}
              className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium', kind === k.key ? 'bg-white shadow-sm text-blue-700' : 'text-gray-600')}>
              <k.icon className="w-4 h-4" /> {k.label}
            </button>
          ))}
        </div>
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        {kind === 'individual' && <>
          <Field label="Nome completo *"><input className={input} value={f.fullName ?? ''} onChange={e => set('fullName', e.target.value)} /></Field>
          <Field label="País (ISO-2) *"><input className={input} maxLength={2} value={f.country ?? ''} onChange={e => set('country', e.target.value.toUpperCase())} /></Field>
          <Field label="Tipo de documento"><input className={input} placeholder="Cartão de Cidadão, Passaporte…" value={f.documentType ?? ''} onChange={e => set('documentType', e.target.value)} /></Field>
          <Field label="Nº do documento"><input className={input} value={f.documentNumber ?? ''} onChange={e => set('documentNumber', e.target.value)} /></Field>
          <Field label="Email"><input className={input} type="email" value={f.email ?? ''} onChange={e => set('email', e.target.value)} /></Field>
        </>}
        {kind === 'business' && <>
          <Field label="Denominação legal *"><input className={input} value={f.legalName ?? ''} onChange={e => set('legalName', e.target.value)} /></Field>
          <Field label="País (ISO-2) *"><input className={input} maxLength={2} value={f.country ?? ''} onChange={e => set('country', e.target.value.toUpperCase())} /></Field>
          <Field label="NIF / VAT"><input className={input} value={f.vatNumber ?? ''} onChange={e => set('vatNumber', e.target.value)} /></Field>
          <Field label="Nº de registo comercial"><input className={input} value={f.registrationNumber ?? ''} onChange={e => set('registrationNumber', e.target.value)} /></Field>
        </>}
        {kind === 'sanctions' && <>
          <Field label="Nome *"><input className={input} value={f.name ?? ''} onChange={e => set('name', e.target.value)} /></Field>
          <Field label="País (ISO-2)"><input className={input} maxLength={2} value={f.country ?? ''} onChange={e => set('country', e.target.value.toUpperCase())} /></Field>
          <Field label="Data de nascimento"><input className={input} type="date" value={f.dateOfBirth ?? ''} onChange={e => set('dateOfBirth', e.target.value)} /></Field>
        </>}
        {askPurpose && <>
          <Field label="Motivo do pedido *">
            <select className={input} value={f.purpose ?? ''} onChange={e => setF(p => ({ ...p, purpose: e.target.value, purposeReference: '' }))}>
              <option value="">Escolher…</option>
              {Object.entries(PURPOSES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </Field>
          {purpose?.reference && (
            <Field label={purpose.reference + (purpose.required ? ' *' : '')}>
              <input className={input} maxLength={200} value={f.purposeReference ?? ''} onChange={e => set('purposeReference', e.target.value)} />
            </Field>
          )}
        </>}
      </div>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-xs text-gray-500">{mode === 'AUTOMATED' ? 'Será processado pelo fornecedor (cobrado ao preço acordado).' : 'Fica registado para decisão manual. O nº do documento é guardado mascarado.'}</p>
        <Button size="sm" disabled={!canWrite || !valid || mut.isPending} onClick={() => mut.mutate()}>{mut.isPending ? 'A enviar…' : 'Registar pedido'}</Button>
      </div>
      {!canWrite && <p className="text-xs text-amber-700">O seu perfil só tem acesso de leitura a este módulo.</p>}
    </div>
  );
}

function DecisionModal({ v, onClose, onSave, busy }: { v: any; onClose: () => void; onSave: (d: any) => void; busy: boolean }) {
  const [decision, setDecision] = useState<'APPROVED' | 'REJECTED'>('APPROVED');
  const [note, setNote] = useState('');
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md">
        <div className="p-5 border-b flex justify-between items-center">
          <h3 className="font-semibold">Decisão — {v.subjectName}</h3>
          <button className="text-gray-400 text-2xl leading-none" onClick={onClose}>&times;</button>
        </div>
        <div className="p-5 space-y-3">
          <div className="flex gap-2">
            {(['APPROVED', 'REJECTED'] as const).map(d => (
              <button key={d} onClick={() => setDecision(d)}
                className={cn('flex-1 py-2 rounded-lg border text-sm font-medium', decision === d ? (d === 'APPROVED' ? 'bg-green-600 text-white border-green-600' : 'bg-red-600 text-white border-red-600') : 'bg-white text-gray-600')}>
                {d === 'APPROVED' ? 'Aprovar' : 'Rejeitar'}
              </button>
            ))}
          </div>
          <Field label="Fundamentação (diligências feitas, listas consultadas…)">
            <textarea className={input + ' resize-none'} rows={4} value={note} onChange={e => setNote(e.target.value)} />
          </Field>
        </div>
        <div className="p-5 border-t flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>Cancelar</Button>
          <Button size="sm" disabled={busy} onClick={() => onSave({ decision, note: note.trim() || undefined })}>{busy ? 'A guardar…' : 'Guardar decisão'}</Button>
        </div>
      </div>
    </div>
  );
}

function IdentityInner() {
  const qc = useQueryClient();
  const { user } = useAuthStore();
  const [status, setStatus] = useState('');
  const [deciding, setDeciding] = useState<any>(null);
  const isAdmin = ['ADMIN', 'SUPER_ADMIN'].includes(user?.role ?? '');
  const { can } = usePermissions();
  const canWrite = can('aml', 2); // the server enforces it too: read-only roles must not be offered the buttons

  const { data: settings, error: settingsError } = useQuery({
    queryKey: ['identity-settings'], queryFn: () => identityVerificationApi.settings().then(r => r.data),
  });
  const { data: items = [], isLoading } = useQuery<any[]>({
    queryKey: ['identity-verifications', status], queryFn: () => identityVerificationApi.list(status || undefined).then(r => r.data),
  });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['identity-settings'] }); qc.invalidateQueries({ queryKey: ['identity-verifications'] }); };
  const acceptMut = useMutation({ mutationFn: (v: number) => identityVerificationApi.acceptTerms(v), onSuccess: refresh, onError: e => alert(errMsg(e)) });
  const [notice, setNotice] = useState<{ id: string; text: string } | null>(null);
  const refreshMut = useMutation({
    mutationFn: (v: any) => identityVerificationApi.refresh(v.id).then(r => ({ before: v.status, after: r.data?.status as string })),
    onSuccess: (r, v) => { refresh(); setNotice({ id: v.id, text: r.after === r.before ? 'O fornecedor ainda não tem resultado.' : `Estado atualizado: ${STATUS[r.after]?.label ?? r.after}.` }); },
    onError: (e, v) => setNotice({ id: v.id, text: errMsg(e) }),
  });
  const decideMut = useMutation({
    mutationFn: ({ id, d }: { id: string; d: any }) => identityVerificationApi.decide(id, d),
    onSuccess: () => { refresh(); setDeciding(null); }, onError: e => alert(errMsg(e)),
  });

  if (settingsError) {
    return <div className="p-8 text-center text-gray-600">Este módulo não está disponível para a sua organização ou perfil. Se precisa dele, contacte-nos para ativar o add-on de Verificação de Identidade.</div>;
  }

  return (
    <div className="space-y-5 max-w-5xl">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Verificação de Identidade</h1>
        <p className="text-sm text-gray-500">KYC · KYB · rastreio de sanções e PEP. Funciona em modo manual desde o primeiro dia; a verificação automática por um fornecedor especializado liga-se quando for contratada.</p>
      </div>

      {settings && settings.addonActive === false && <AddonNotice />}
      {settings && settings.addonActive !== false && <ModeCard settings={settings} canAccept={isAdmin} busy={acceptMut.isPending} onAccept={v => acceptMut.mutate(v)} />}
      {settings?.addonActive !== false && <NewVerification canWrite={canWrite} mode={settings?.mode ?? 'MANUAL'} askPurpose={!!settings?.privacyNoticeUrl} onDone={refresh} />}

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-5 py-3 border-b flex items-center justify-between flex-wrap gap-2">
          <h2 className="font-semibold text-gray-900">Pedidos</h2>
          <select className="border rounded-lg px-3 py-1.5 text-sm" value={status} onChange={e => setStatus(e.target.value)}>
            <option value="">Todos os estados</option>
            {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </div>
        {isLoading ? <p className="p-5 text-sm text-gray-400">A carregar…</p> : items.length === 0 ? (
          <p className="p-8 text-center text-sm text-gray-500">Ainda não há pedidos.</p>
        ) : items.map(v => {
          const st = STATUS[v.status] ?? STATUS.ERROR;
          return (
            <div key={v.id} className="px-5 py-3 border-b last:border-b-0 flex flex-wrap items-center gap-3">
              <div className="flex-1 min-w-[200px]">
                <p className="text-sm font-medium text-gray-900">{v.subjectName} <span className="text-xs text-gray-400">· {v.subjectType === 'BUSINESS' ? 'Empresa' : 'Pessoa'}{v.country ? ` · ${v.country}` : ''}</span></p>
                <p className="text-xs text-gray-500">
                  {format(new Date(v.createdAt), 'dd/MM/yyyy HH:mm')} · {v.automated ? `Automático (${v.provider})` : 'Manual'}
                  {v.automated && v.unitPrice != null ? ` · ${money(v.unitPrice, v.currency ?? 'EUR')}` : ''}
                  {v.riskScore != null ? ` · risco ${v.riskScore}` : ''}
                </p>
                {PURPOSES[v.purpose] && <p className="text-xs text-gray-500 mt-0.5">Motivo: {PURPOSES[v.purpose].label}{v.purposeReference ? ` · ${v.purposeReference}` : ''}</p>}
                <RowDetails v={v} />
                {v.decisionNote && <p className="text-xs text-gray-600 mt-0.5">“{v.decisionNote}”</p>}
                {v.actionUrl && v.status === 'PENDING' && (
                  <p className="text-xs mt-1 flex items-center gap-1.5 flex-wrap">
                    <Link2 className="w-3.5 h-3.5 text-blue-600" />
                    <span className="text-gray-600">Envie este link à pessoa para concluir a verificação:</span>
                    <button className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                      onClick={() => { navigator.clipboard?.writeText(v.actionUrl); }}>
                      <Copy className="w-3 h-3" /> copiar link
                    </button>
                    <a className="text-blue-700 hover:underline" href={v.actionUrl} target="_blank" rel="noopener noreferrer">abrir</a>
                    {canWrite && <SendLink v={v} onDone={refresh} />}
                  </p>
                )}
                {v.actionUrl && v.status === 'PENDING' && v.provider === 'DIDIT' && settings?.privacyNoticeUrl && <InformPerson url={`${settings.privacyNoticeUrl}?v=${v.id}`} />}
                {v.feature === 'sanctions' && v.provider === 'DIDIT' && settings?.privacyNoticeUrl && <InformPerson screening url={`${settings.privacyNoticeUrl}?v=${v.id}`} />}
                {notice && notice.id === v.id && <p className="text-xs text-gray-500 mt-1">{notice.text}</p>}
              </div>
              <span className={cn('text-xs font-medium rounded-full px-2.5 py-0.5 flex items-center gap-1', st.cls)}>
                {v.status === 'APPROVED' ? <CheckCircle2 className="w-3 h-3" /> : v.status === 'REJECTED' ? <XCircle className="w-3 h-3" /> : <Clock className="w-3 h-3" />}{st.label}
              </span>
              {canWrite && v.automated && v.status === 'PENDING' && v.providerRefId && (
                <Button size="sm" variant="outline" disabled={refreshMut.isPending} onClick={() => refreshMut.mutate(v)}>
                  <RefreshCw className={cn('w-3.5 h-3.5 mr-1', refreshMut.isPending && refreshMut.variables?.id === v.id && 'animate-spin')} /> Atualizar estado
                </Button>
              )}
              {canWrite && (['REVIEW', 'ERROR'].includes(v.status) || (v.status === 'REJECTED' && !v.decidedAt)) && (
                <Button size="sm" variant="outline" onClick={() => setDeciding(v)}>{v.status === 'REJECTED' ? 'Rever decisão' : 'Decidir'}</Button>
              )}
            </div>
          );
        })}
      </div>

      {deciding && <DecisionModal v={deciding} busy={decideMut.isPending} onClose={() => setDeciding(null)} onSave={d => decideMut.mutate({ id: deciding.id, d })} />}
    </div>
  );
}

export default function IdentityVerificationPage() {
  return (
    <ModuleGuard moduleKey="aml">
      <IdentityInner />
    </ModuleGuard>
  );
}
