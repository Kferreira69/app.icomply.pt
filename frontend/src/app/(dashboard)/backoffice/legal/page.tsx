'use client';

import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle } from 'lucide-react';
import { errorText, KIND_LABEL, legalApi, ptDate } from '@/lib/legal-api';

const field = 'mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm';
const label = 'block text-xs font-semibold text-gray-600';
const button = 'rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-40';
const card = 'space-y-3 rounded-xl border border-gray-100 bg-white p-5 shadow-sm';

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

export default function LegalBackofficePage() {
  const queryClient = useQueryClient();
  const { data, error } = useQuery<any>({ queryKey: ['legal-overview'], queryFn: legalApi.overview, retry: false });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['legal-overview'] });

  const [kind, setKind] = useState('SUBPROCESSOR');
  const [notice, setNotice] = useState({ titlePt: '', bodyPt: '', titleEn: '', bodyEn: '', effectiveAt: inDays(31) });
  const publish = useMutation({
    mutationFn: () => legalApi.publishNotice({ kind, ...notice, titleEn: notice.titleEn || undefined, bodyEn: notice.bodyEn || undefined }),
    onSuccess: () => { setNotice({ titlePt: '', bodyPt: '', titleEn: '', bodyEn: '', effectiveAt: inDays(31) }); refresh(); },
  });
  const publishDpa = useMutation({ mutationFn: (form: FormData) => legalApi.publishDpa(form), onSuccess: refresh });
  const signed = useMutation({ mutationFn: (body: Record<string, unknown>) => legalApi.recordSigned(body), onSuccess: refresh });

  const values = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return new FormData(e.currentTarget); };

  if (error) {
    return (
      <div className="mx-auto max-w-xl p-8 text-center text-gray-600">
        <AlertCircle className="mx-auto mb-2 h-8 w-8 text-amber-500" />
        Sem acesso: esta página é exclusiva do backoffice da Contemporary Constellation.
      </div>
    );
  }
  if (!data) return <p className="text-sm text-gray-500">A carregar…</p>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-gray-900">Avisos legais e DPA</h1>
        <p className="text-sm text-gray-500">Um subcontratante novo só pode ser ativado {data.noticeDays} dias depois de o aviso ser publicado aqui.</p>
      </div>

      <form onSubmit={e => {
        e.preventDefault();
        if (window.confirm(`Publicar e enviar por email a ${data.recipients} administradores de clientes? Não é possível anular.`)) publish.mutate();
      }} className={card}>
        <h2 className="text-base font-semibold text-gray-900">Publicar aviso</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <label className={label}>Tipo
            <select value={kind} onChange={e => setKind(e.target.value)} className={field}>
              {Object.entries(KIND_LABEL).map(([id, text]) => <option key={id} value={id}>{text}</option>)}
            </select>
          </label>
          <label className={label}>Produz efeitos a
            <input type="date" required value={notice.effectiveAt} onChange={e => setNotice({ ...notice, effectiveAt: e.target.value })} className={field} />
          </label>
        </div>
        <label className={label}>Título
          <input required maxLength={160} value={notice.titlePt} onChange={e => setNotice({ ...notice, titlePt: e.target.value })} className={field} />
        </label>
        <label className={label}>Texto (o que muda, que dados, onde, e o que o cliente pode fazer)
          <textarea required rows={6} maxLength={5000} value={notice.bodyPt} onChange={e => setNotice({ ...notice, bodyPt: e.target.value })} className={field} />
        </label>
        <details>
          <summary className="cursor-pointer text-sm text-violet-700">Versão em inglês (opcional)</summary>
          <label className={label}>Title<input maxLength={160} value={notice.titleEn} onChange={e => setNotice({ ...notice, titleEn: e.target.value })} className={field} /></label>
          <label className={label}>Text<textarea rows={5} maxLength={5000} value={notice.bodyEn} onChange={e => setNotice({ ...notice, bodyEn: e.target.value })} className={field} /></label>
        </details>
        {publish.error && <p role="alert" className="text-sm text-red-700">{errorText(publish.error)}</p>}
        {publish.data && <p role="status" className="text-sm text-green-700">Publicado para {publish.data.recipients} administradores; {publish.data.emailsSent} emails enviados, {publish.data.emailsFailed} falhados.</p>}
        <button type="submit" disabled={publish.isPending} className={button}>{publish.isPending ? 'A publicar…' : 'Publicar aviso'}</button>
      </form>

      <section className={card}>
        <h2 className="text-base font-semibold text-gray-900">Avisos publicados</h2>
        {data.notices.length === 0 && <p className="text-sm text-gray-500">Ainda nenhum.</p>}
        {data.notices.map((n: any) => (
          <div key={n.id} className="border-t border-gray-100 pt-2 text-sm">
            <p className="font-medium text-gray-900">{n.titlePt}</p>
            <p className="text-xs text-gray-500">
              {ptDate(n.publishedAt)} · efeitos a {ptDate(n.effectiveAt)} · {n.recipients} destinatários · {n.emailed} emails · {n.read} leram · {n.objections.length} oposições
            </p>
            {n.objections.map((o: any) => (
              <p key={o.email} className="mt-1 rounded bg-red-50 px-2 py-1 text-xs text-red-800">{o.organization} ({o.email}), {ptDate(o.at)}: {o.reason}</p>
            ))}
          </div>
        ))}
      </section>

      <form onSubmit={e => {
        const form = values(e);
        form.set('requiresAcceptance', form.get('requiresAcceptance') ? 'true' : 'false');
        if (window.confirm('Publicar esta versão do DPA?')) publishDpa.mutate(form);
      }} className={card}>
        <h2 className="text-base font-semibold text-gray-900">Versões do DPA</h2>
        <ul className="text-sm text-gray-700">
          {data.versions.map((v: any) => <li key={v.version}>v{v.version} · {ptDate(v.publishedAt)}{v.requiresAcceptance ? ' · pede aceitação' : ''}</li>)}
          {data.versions.length === 0 && <li className="text-gray-500">Nenhuma publicada.</li>}
        </ul>
        <div className="grid gap-3 md:grid-cols-2">
          <label className={label}>Número da versão<input name="version" required pattern="\d{1,2}\.\d{1,3}" placeholder="1.3" className={field} /></label>
          <label className={label}>PDF<input name="file" type="file" accept="application/pdf" required className={field} /></label>
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input name="requiresAcceptance" type="checkbox" defaultChecked /> Pedir aceitação aos administradores dos clientes
        </label>
        {publishDpa.error && <p role="alert" className="text-sm text-red-700">{errorText(publishDpa.error)}</p>}
        <button type="submit" disabled={publishDpa.isPending} className={button}>Publicar versão</button>
      </form>

      <form onSubmit={e => {
        const form = values(e);
        signed.mutate(Object.fromEntries(form.entries()));
      }} className={card}>
        <h2 className="text-base font-semibold text-gray-900">Registar DPA assinado fora da plataforma</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <label className={label}>Cliente
            <select name="organizationId" required className={field}>
              {data.organizations.map((o: any) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </label>
          <label className={label}>Versão assinada
            <select name="version" required className={field}>
              {data.versions.map((v: any) => <option key={v.version} value={v.version}>{v.version}</option>)}
            </select>
          </label>
          <label className={label}>Quem assinou<input name="signerName" required maxLength={120} className={field} /></label>
          <label className={label}>Função<input name="signerRole" required maxLength={120} className={field} /></label>
          <label className={label}>Data da assinatura<input name="signedAt" type="date" required max={inDays(0)} className={field} /></label>
          <label className={label}>Onde está o PDF assinado<input name="reference" required maxLength={300} className={field} placeholder="Pasta, ficheiro ou ligação" /></label>
        </div>
        {signed.error && <p role="alert" className="text-sm text-red-700">{errorText(signed.error)}</p>}
        {signed.isSuccess && <p role="status" className="text-sm text-green-700">Registado.</p>}
        <button type="submit" disabled={signed.isPending || data.versions.length === 0} className={button}>Registar</button>
      </form>

      <section className={card}>
        <h2 className="text-base font-semibold text-gray-900">Estado por cliente</h2>
        {data.organizations.map((o: any) => (
          <p key={o.id} className="border-t border-gray-100 pt-2 text-sm text-gray-700">
            <span className="font-medium">{o.name}</span>: {o.dpa
              ? `v${o.dpa.version}, ${o.dpa.method === 'IN_APP' ? 'aceite na plataforma' : 'assinado'} por ${o.dpa.signerName} a ${ptDate(o.dpa.signedAt)}`
              : 'sem DPA registado'}
          </p>
        ))}
      </section>
    </div>
  );
}
