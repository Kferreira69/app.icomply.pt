'use client';

// For who manages: create a request, and follow who signed and who is missing.
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Download, Loader2, Send, UserMinus, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { showError } from '@/components/ui/toaster';
import { day, moment } from '@/components/signatures/signing-view';
import { NewPeople, SignatureOptions, SignatureRequestDetail, signaturesApi } from '@/lib/signatures-api';

export const STATUS_LABEL = { OPEN: 'Aberto', CLOSED: 'Fechado', CANCELLED: 'Anulado' } as const;

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div role="dialog" aria-modal="true" aria-label={title} className="bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto">
        <div className="p-5 border-b flex items-center justify-between sticky top-0 bg-white z-10">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" aria-label="Fechar janela" onClick={onClose} className="text-gray-400 hover:text-gray-600 text-2xl leading-none">&times;</button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

/** One person per line: "Nome; email; função" (the role is optional). */
function parseExternal(text: string): { external: NewPeople['external']; invalid: string[] } {
  const external: NewPeople['external'] = [];
  const invalid: string[] = [];
  for (const line of text.split('\n').map(l => l.trim()).filter(Boolean)) {
    const [name, email, jobTitle] = line.split(/[;\t]/).map(p => p.trim());
    if (name && email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) external.push({ name, email, ...(jobTitle && { jobTitle }) });
    else invalid.push(line);
  }
  return { external, invalid };
}

function PeoplePicker({ users, exclude, selected, setSelected, text, setText, email }: {
  users: SignatureOptions['users']; exclude: Set<string>; selected: string[]; setSelected: (ids: string[]) => void;
  text: string; setText: (v: string) => void; email: boolean;
}) {
  const available = users.filter(u => !exclude.has(u.email.toLowerCase()));
  const { invalid } = parseExternal(text);
  const all = available.length > 0 && selected.length === available.length;
  return (
    <div className="space-y-3">
      <fieldset>
        <legend className="text-sm font-medium text-gray-700 mb-1">Utilizadores da plataforma</legend>
        {available.length === 0 ? <p className="text-sm text-gray-500">Não há mais utilizadores para escolher.</p> : (
          <div className="border rounded-lg max-h-40 overflow-y-auto divide-y">
            <label className="flex items-center gap-2 px-3 py-1.5 text-sm font-medium bg-gray-50">
              <input type="checkbox" checked={all} onChange={() => setSelected(all ? [] : available.map(u => u.id))} /> Todos ({available.length})
            </label>
            {available.map(u => (
              <label key={u.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                <input
                  type="checkbox"
                  checked={selected.includes(u.id)}
                  onChange={e => setSelected(e.target.checked ? [...selected, u.id] : selected.filter(i => i !== u.id))}
                />
                <span>{u.name}</span>
                <span className="text-gray-400">{u.email}{u.active ? '' : ' · conta por ativar, recebe ligação pessoal'}</span>
              </label>
            ))}
          </div>
        )}
      </fieldset>
      <label className="block">
        <span className="block text-sm font-medium text-gray-700 mb-1">Pessoas sem conta (uma por linha: Nome; email; função)</span>
        <textarea
          className="w-full border rounded-lg px-3 py-2 text-sm font-mono"
          rows={4}
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder="Maria Santos; maria.santos@empresa.pt; Comercial"
        />
      </label>
      {invalid.length > 0 && <p className="text-sm text-red-600">Linhas que não se percebem: {invalid.slice(0, 3).join(' | ')}</p>}
      <p className="text-xs text-gray-500">
        Quem não tem conta recebe no email uma ligação pessoal para ler e assinar, sem ocupar lugar na licença. A ligação não é mostrada a mais ninguém.
      </p>
      {!email && (
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
          O envio de email não está configurado neste ambiente: as pessoas sem conta não recebem a ligação.
        </p>
      )}
    </div>
  );
}

export function NewRequestModal({ policyId, email, onClose, onCreated }: {
  policyId?: string; email: boolean; onClose: () => void; onCreated: (id: string) => void;
}) {
  const { data: options, isLoading } = useQuery({ queryKey: ['signatures', 'options'], queryFn: signaturesApi.options });
  const [chosen, setChosen] = useState(policyId ?? '');
  const [aiChoice, setAiChoice] = useState<boolean | null>(null);
  const [controls, setControls] = useState<string[] | null>(null);
  const [statement, setStatement] = useState<string | null>(null);
  const [dueDate, setDueDate] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [text, setText] = useState('');

  const policy = options?.policies.find(p => p.id === chosen);
  const isAi = aiChoice ?? policy?.suggestedKind === 'AI_POLICY';
  const parsed = useMemo(() => parseExternal(text), [text]);
  const count = selected.length + parsed.external.length;

  const create = useMutation({
    mutationFn: () => signaturesApi.create({
      policyId: chosen,
      kind: isAi ? 'AI_POLICY' : 'POLICY',
      statement: (statement ?? '').trim() || undefined,
      ...(isAi && { controlCodes: controls ?? options!.aiControls }),
      ...(dueDate && { dueDate }),
      userIds: selected,
      external: parsed.external,
    }),
    onSuccess: r => onCreated(r.id),
    onError: showError,
  });

  return (
    <Modal title="Novo pedido de assinatura" onClose={onClose}>
      {isLoading || !options ? <Loader2 className="w-6 h-6 animate-spin text-gray-400 mx-auto" /> : (
        <div className="space-y-4">
          <label className="block">
            <span className="block text-sm font-medium text-gray-700 mb-1">Política aprovada</span>
            <select className="w-full border rounded-lg px-3 py-2 text-sm" value={chosen}
              onChange={e => { setChosen(e.target.value); setAiChoice(null); setControls(null); }}>
              <option value="">Escolher…</option>
              {options.policies.map(p => <option key={p.id} value={p.id}>{p.title} (v{p.version})</option>)}
            </select>
          </label>
          {options.policies.length === 0 && <p className="text-sm text-amber-800">Ainda não há políticas aprovadas. Aprove primeiro a política em «Políticas».</p>}
          {policy && (
            <p className="text-xs text-gray-500">
              Fica guardada uma cópia fixa da versão {policy.version}{policy.attachments ? ` e dos ${policy.attachments} anexo(s)` : ''}.
              Se a política mudar, é preciso um pedido novo.
            </p>
          )}

          <div className="border rounded-lg p-3 space-y-2">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={isAi} onChange={e => setAiChoice(e.target.checked)} />
              É a política de IA (serve de evidência na ISO/IEC 42001)
            </label>
            {isAi && (
              <div className="flex flex-wrap gap-3 pl-6">
                {options.aiControls.map(code => {
                  const list = controls ?? options.aiControls;
                  return (
                    <label key={code} className="flex items-center gap-1 text-sm">
                      <input type="checkbox" checked={list.includes(code)}
                        onChange={e => setControls(e.target.checked ? [...list, code] : list.filter(c => c !== code))} />
                      {code}
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <label className="block">
            <span className="block text-sm font-medium text-gray-700 mb-1">Declaração que cada pessoa assina</span>
            <textarea className="w-full border rounded-lg px-3 py-2 text-sm" rows={2} maxLength={1000}
              value={statement ?? options.defaultStatement} onChange={e => setStatement(e.target.value)} />
          </label>

          <label className="block">
            <span className="block text-sm font-medium text-gray-700 mb-1">Prazo (opcional)</span>
            <input type="date" className="border rounded-lg px-3 py-2 text-sm" value={dueDate} onChange={e => setDueDate(e.target.value)} />
          </label>

          <PeoplePicker users={options.users} exclude={new Set()} selected={selected} setSelected={setSelected} text={text} setText={setText} email={email} />

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={onClose}>Cancelar</Button>
            <Button onClick={() => create.mutate()} disabled={!chosen || !count || parsed.invalid.length > 0 || create.isPending} className="gap-2">
              <Send className="w-4 h-4" /> {create.isPending ? 'A criar…' : `Pedir assinatura a ${count}`}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function AddPeople({ request, email, onDone }: { request: SignatureRequestDetail; email: boolean; onDone: () => void }) {
  const { data: options } = useQuery({ queryKey: ['signatures', 'options'], queryFn: signaturesApi.options });
  const [selected, setSelected] = useState<string[]>([]);
  const [text, setText] = useState('');
  const parsed = parseExternal(text);
  const add = useMutation({
    mutationFn: () => signaturesApi.addPeople(request.id, { userIds: selected, external: parsed.external }),
    onSuccess: onDone,
    onError: showError,
  });
  if (!options) return <Loader2 className="w-5 h-5 animate-spin text-gray-400" />;
  return (
    <div className="border rounded-lg p-3 space-y-3">
      <PeoplePicker users={options.users} exclude={new Set(request.recipients.map(r => r.email.toLowerCase()))}
        selected={selected} setSelected={setSelected} text={text} setText={setText} email={email} />
      <Button size="sm" onClick={() => add.mutate()} disabled={(!selected.length && !parsed.external.length) || parsed.invalid.length > 0 || add.isPending}>
        Acrescentar ao pedido
      </Button>
    </div>
  );
}

export function RequestModal({ id, addon, email, onClose }: { id: string; addon: boolean; email: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState('');
  const { data: request, isError } = useQuery({
    queryKey: ['signatures', 'detail', id],
    queryFn: () => signaturesApi.get(id),
    refetchInterval: 15_000, // invitations are sent in the background and people sign meanwhile
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['signatures'] });
  const act = useMutation({ mutationFn: (run: () => Promise<unknown>) => run(), onSuccess: refresh, onError: showError });
  const download = (run: () => Promise<void>) => run().catch(showError);
  const remind = (recipientId?: string) => act.mutate(async () => {
    const r = recipientId ? await signaturesApi.remind(id, recipientId) : await signaturesApi.remindAll(id);
    setNotice(r.email ? `Convite reenviado a ${r.invited}.` : 'Notificação criada na plataforma; o email não está configurado neste ambiente.');
  });

  const open = request?.status === 'OPEN';
  const missing = request ? request.recipients.filter(r => !r.signedAt && !r.revokedAt).length : 0;

  return (
    <Modal title={request?.title ?? 'Pedido de assinatura'} onClose={onClose}>
      {isError ? <p className="text-sm text-red-600">Não foi possível abrir o pedido.</p> : !request ? (
        <Loader2 className="w-6 h-6 animate-spin text-gray-400 mx-auto" />
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            Versão {request.version} · {STATUS_LABEL[request.status]} · pedido por {request.createdByName} em {day(request.createdAt)}
            {request.dueDate ? ` · prazo ${day(request.dueDate)}` : ''}
            {request.controlCodes.length ? ` · ISO/IEC 42001: ${request.controlCodes.join(', ')}` : ''}
          </p>
          {request.newerPolicyVersion && (
            <p className="flex items-start gap-2 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
              A política já vai na versão {request.newerPolicyVersion}. Estas assinaturas valem para a versão {request.version}; para a nova, crie outro pedido.
            </p>
          )}
          {!request.chain.ok && (
            <p role="alert" className="flex items-start gap-2 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg p-3">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
              Os registos deste pedido não conferem a partir do número {request.chain.brokenAt}. Contacte o suporte.
            </p>
          )}

          <div>
            <p className="text-sm font-semibold">{request.signed} de {request.total} assinaram{missing && open ? ` · faltam ${missing}` : ''}</p>
            <div className="w-full bg-gray-100 rounded-full h-2 mt-1">
              <div className="h-2 rounded-full bg-green-600" style={{ width: `${request.total ? (request.signed / request.total) * 100 : 0}%` }} />
            </div>
          </div>

          {open && (
            <div className="flex flex-wrap gap-2">
              {addon && missing > 0 && (
                <Button size="sm" variant="outline" className="gap-1" onClick={() => remind()} disabled={act.isPending}>
                  <Send className="w-3 h-3" /> Lembrar quem falta
                </Button>
              )}
              {addon && (
                <Button size="sm" variant="outline" className="gap-1" onClick={() => setAdding(v => !v)}>
                  <UserPlus className="w-3 h-3" /> Acrescentar pessoas
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={() => {
                if (window.confirm('Fechar o pedido? Deixa de aceitar assinaturas; as que já existem mantêm-se.')) act.mutate(() => signaturesApi.close(id));
              }}>Fechar pedido</Button>
              <Button size="sm" variant="outline" onClick={() => {
                if (window.confirm('Anular o pedido (feito por engano)? Deixa de contar como evidência.')) act.mutate(() => signaturesApi.cancel(id));
              }}>Anular</Button>
            </div>
          )}
          {notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
          {adding && open && <AddPeople request={request} email={email} onDone={() => { setAdding(false); refresh(); }} />}

          <ul className="border rounded-lg divide-y">
            {request.recipients.map(r => (
              <li key={r.id} className="px-3 py-2 flex items-center gap-3 flex-wrap">
                <div className="flex-1 min-w-[200px]">
                  <p className="text-sm font-medium text-gray-900">{r.name}{r.jobTitle ? <span className="font-normal text-gray-500"> · {r.jobTitle}</span> : null}</p>
                  <p className="text-xs text-gray-500">{r.email} · {r.hasAccount ? 'com conta' : 'ligação pessoal'}</p>
                </div>
                {r.signedAt ? (
                  <>
                    <span className="flex items-center gap-1 text-xs text-green-700"><CheckCircle2 className="w-3.5 h-3.5" /> {moment(r.signedAt)}</span>
                    <Button size="sm" variant="outline" className="gap-1" onClick={() => download(() => signaturesApi.receipt(id, r.recordId!))}>
                      <Download className="w-3 h-3" /> PDF
                    </Button>
                  </>
                ) : r.revokedAt ? (
                  <span className="text-xs text-gray-400">retirado em {day(r.revokedAt)}</span>
                ) : (
                  <>
                    <span className="text-xs text-amber-700">
                      por assinar · {r.sentAt ? `email enviado ${day(r.sentAt)}` : 'email por enviar'}
                    </span>
                    {open && addon && <Button size="sm" variant="outline" aria-label={`Reenviar a ${r.name}`} onClick={() => remind(r.id)}><Send className="w-3 h-3" /></Button>}
                    {open && (
                      <Button size="sm" variant="outline" aria-label={`Retirar ${r.name}`} onClick={() => {
                        if (window.confirm(`Retirar ${r.name} deste pedido? A ligação deixa de funcionar.`)) act.mutate(() => signaturesApi.revoke(id, r.id));
                      }}><UserMinus className="w-3 h-3" /></Button>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>

          {request.earlierAcknowledgments.length > 0 && (
            <details className="border rounded-lg p-3">
              <summary className="cursor-pointer text-sm font-medium">Confirmações de leitura anteriores ({request.earlierAcknowledgments.length}), sem impressão digital</summary>
              <ul className="mt-2 text-sm text-gray-600 space-y-1">
                {request.earlierAcknowledgments.map((a, i) => <li key={i}>{a.name} · versão {a.version ?? '—'} · {day(a.at)}</li>)}
              </ul>
            </details>
          )}

          <details className="border rounded-lg p-3">
            <summary className="cursor-pointer text-sm font-medium">Documento guardado neste pedido</summary>
            <p className="mt-2 text-sm italic text-gray-700">«{request.statement}»</p>
            <pre className="mt-2 whitespace-pre-wrap font-sans text-sm text-gray-800 max-h-64 overflow-y-auto">{request.documentText}</pre>
            {request.attachments.map(a => (
              <button key={a.id} type="button" className="block text-sm text-blue-700 hover:underline mt-1" onClick={() => download(() => signaturesApi.attachment(id, a))}>
                {a.fileName}
              </button>
            ))}
            <p className="mt-2 text-[11px] text-gray-400 break-all">SHA-256 {request.sha256}</p>
          </details>
        </div>
      )}
    </Modal>
  );
}
