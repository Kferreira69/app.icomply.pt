'use client';

import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { errorText, legalApi, legalDate, NOTICE_KINDS } from '@/lib/legal-api';

const field = 'mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm';
const label = 'block text-xs font-semibold text-gray-600';
const button = 'rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-40';
const card = 'space-y-3 rounded-xl border border-gray-100 bg-white p-5 shadow-sm';

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

export default function LegalBackofficePage() {
  const t = useTranslations('backofficeLegal');
  const tn = useTranslations('legalNotices');
  const tg = useTranslations('legalGate');
  const locale = useLocale();
  const date = (iso: string) => legalDate(iso, locale);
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
        {t('noAccess')}
      </div>
    );
  }
  if (!data) return <p className="text-sm text-gray-500">{t('loading')}</p>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-gray-900">{t('title')}</h1>
        <p className="text-sm text-gray-500">{t('subtitle', { days: data.noticeDays })}</p>
      </div>

      <form onSubmit={e => {
        e.preventDefault();
        if (window.confirm(t('confirmPublish', { count: data.recipients }))) publish.mutate();
      }} className={card}>
        <h2 className="text-base font-semibold text-gray-900">{t('publishTitle')}</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <label className={label}>{t('type')}
            <select value={kind} onChange={e => setKind(e.target.value)} className={field}>
              {NOTICE_KINDS.map(id => <option key={id} value={id}>{tn(`kind.${id}`)}</option>)}
            </select>
          </label>
          <label className={label}>{t('effectiveAt')}
            <input type="date" required value={notice.effectiveAt} onChange={e => setNotice({ ...notice, effectiveAt: e.target.value })} className={field} />
          </label>
        </div>
        <label className={label}>{t('noticeTitle')}
          <input required maxLength={160} value={notice.titlePt} onChange={e => setNotice({ ...notice, titlePt: e.target.value })} className={field} />
        </label>
        <label className={label}>{t('noticeBody')}
          <textarea required rows={6} maxLength={5000} value={notice.bodyPt} onChange={e => setNotice({ ...notice, bodyPt: e.target.value })} className={field} />
        </label>
        <details>
          <summary className="cursor-pointer text-sm text-violet-700">{t('englishVersion')}</summary>
          <label className={label}>{t('noticeTitle')}<input maxLength={160} value={notice.titleEn} onChange={e => setNotice({ ...notice, titleEn: e.target.value })} className={field} /></label>
          <label className={label}>{t('englishText')}<textarea rows={5} maxLength={5000} value={notice.bodyEn} onChange={e => setNotice({ ...notice, bodyEn: e.target.value })} className={field} /></label>
        </details>
        {publish.error && <p role="alert" className="text-sm text-red-700">{errorText(publish.error, tg('genericError'))}</p>}
        {publish.data && <p role="status" className="text-sm text-green-700">{t('published', { recipients: publish.data.recipients, sent: publish.data.emailsSent, failed: publish.data.emailsFailed })}</p>}
        <button type="submit" disabled={publish.isPending} className={button}>{publish.isPending ? t('publishing') : t('publishTitle')}</button>
      </form>

      <section className={card}>
        <h2 className="text-base font-semibold text-gray-900">{t('publishedTitle')}</h2>
        {data.notices.length === 0 && <p className="text-sm text-gray-500">{t('noneYet')}</p>}
        {data.notices.map((n: any) => (
          <div key={n.id} className="border-t border-gray-100 pt-2 text-sm">
            <p className="font-medium text-gray-900">{locale !== 'pt' && n.titleEn ? n.titleEn : n.titlePt}</p>
            <p className="text-xs text-gray-500">
              {t('noticeStats', { published: date(n.publishedAt), effective: date(n.effectiveAt), recipients: n.recipients, emailed: n.emailed, read: n.read, objections: n.objections.length })}
            </p>
            {n.objections.map((o: any) => (
              <p key={o.email} className="mt-1 rounded bg-red-50 px-2 py-1 text-xs text-red-800">{o.organization} ({o.email}), {date(o.at)}: {o.reason}</p>
            ))}
          </div>
        ))}
      </section>

      <form onSubmit={e => {
        const form = values(e);
        form.set('requiresAcceptance', form.get('requiresAcceptance') ? 'true' : 'false');
        if (window.confirm(t('confirmDpa'))) publishDpa.mutate(form);
      }} className={card}>
        <h2 className="text-base font-semibold text-gray-900">{t('versionsTitle')}</h2>
        <ul className="text-sm text-gray-700">
          {data.versions.map((v: any) => <li key={v.version}>v{v.version} · {date(v.publishedAt)}{v.requiresAcceptance ? ` · ${t('asksAcceptance')}` : ''}</li>)}
          {data.versions.length === 0 && <li className="text-gray-500">{t('noVersions')}</li>}
        </ul>
        <div className="grid gap-3 md:grid-cols-2">
          <label className={label}>{t('versionNumber')}<input name="version" required pattern="\d{1,2}\.\d{1,3}" placeholder="1.3" className={field} /></label>
          <label className={label}>{t('pdf')}<input name="file" type="file" accept="application/pdf" required className={field} /></label>
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input name="requiresAcceptance" type="checkbox" defaultChecked /> {t('askAcceptance')}
        </label>
        {publishDpa.error && <p role="alert" className="text-sm text-red-700">{errorText(publishDpa.error, tg('genericError'))}</p>}
        <button type="submit" disabled={publishDpa.isPending} className={button}>{t('publishVersion')}</button>
      </form>

      <form onSubmit={e => {
        const form = values(e);
        signed.mutate(Object.fromEntries(form.entries()));
      }} className={card}>
        <h2 className="text-base font-semibold text-gray-900">{t('recordTitle')}</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <label className={label}>{t('customer')}
            <select name="organizationId" required className={field}>
              {data.organizations.map((o: any) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </label>
          <label className={label}>{t('signedVersion')}
            <select name="version" required className={field}>
              {data.versions.map((v: any) => <option key={v.version} value={v.version}>{v.version}</option>)}
            </select>
          </label>
          <label className={label}>{t('signer')}<input name="signerName" required maxLength={120} className={field} /></label>
          <label className={label}>{t('role')}<input name="signerRole" required maxLength={120} className={field} /></label>
          <label className={label}>{t('signedAt')}<input name="signedAt" type="date" required max={inDays(0)} className={field} /></label>
          <label className={label}>{t('reference')}<input name="reference" required maxLength={300} className={field} placeholder={t('referencePlaceholder')} /></label>
        </div>
        {signed.error && <p role="alert" className="text-sm text-red-700">{errorText(signed.error, tg('genericError'))}</p>}
        {signed.isSuccess && <p role="status" className="text-sm text-green-700">{t('recorded')}</p>}
        <button type="submit" disabled={signed.isPending || data.versions.length === 0} className={button}>{t('record')}</button>
      </form>

      <section className={card}>
        <h2 className="text-base font-semibold text-gray-900">{t('statusTitle')}</h2>
        {data.organizations.map((o: any) => (
          <p key={o.id} className="border-t border-gray-100 pt-2 text-sm text-gray-700">
            <span className="font-medium">{o.name}</span>: {o.dpa
              ? t(o.dpa.method === 'IN_APP' ? 'dpaInApp' : 'dpaSigned', { version: o.dpa.version, name: o.dpa.signerName, date: date(o.dpa.signedAt) })
              : t('noDpa')}
          </p>
        ))}
      </section>
    </div>
  );
}
