'use client';

// One request, from receipt to proof: owner, identity, deadline, files, response, history and audit file.
import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowLeft, FileText, Paperclip, Printer, Trash2, X } from 'lucide-react';
import { gdprApi } from '@/lib/api';
import { DsarAddonNotice, type DsarFeatures } from './DsarAddon';
import { DsarDossier } from './DsarDossier';
import { CLOSED, STATUS_STYLES, reference, useEventText } from './dsar-shared';

const METHODS = ['DOCUMENT', 'ACCOUNT', 'CONTACT_MATCH', 'IDENTITY_VERIFICATION', 'OTHER'];
const input = 'w-full border rounded-lg px-3 py-2 text-sm';
const label = 'block text-sm font-medium text-gray-700 mb-1';
const primary = 'px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium disabled:opacity-50';
const secondary = 'px-4 py-2 border rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50';
const today = () => new Date().toISOString().slice(0, 10);

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border rounded-xl p-4 space-y-3">
      <h3 className="text-sm font-bold text-gray-900">{title}</h3>
      {children}
    </section>
  );
}

export function DsarManageModal({ id, features, onClose, onChanged }: {
  id: string;
  features?: DsarFeatures;
  onClose: () => void;
  onChanged: () => void;
}) {
  const t = useTranslations('dsar');
  const locale = useLocale();
  const qc = useQueryClient();
  const eventText = useEventText();
  const [error, setError] = useState<{ where: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [dossier, setDossier] = useState(false);
  const addon = features?.addonActive;

  const { data: request } = useQuery({ queryKey: ['dsar-file', id], queryFn: () => gdprApi.dsar.file(id).then((r) => r.data) });
  const { data: handlers = [] } = useQuery({
    queryKey: ['dsar-handlers'], enabled: !!addon,
    queryFn: () => gdprApi.dsar.handlers().then((r) => r.data),
  });
  const { data: verifications = [] } = useQuery({
    queryKey: ['dsar-verifications'], enabled: !!addon,
    queryFn: () => gdprApi.dsar.verifications().then((r) => r.data),
  });

  // identity
  const [method, setMethod] = useState('DOCUMENT');
  const [identityRef, setIdentityRef] = useState('');
  // extension
  const [extending, setExtending] = useState(false);
  const [months, setMonths] = useState(2);
  const [reason, setReason] = useState('');
  const [informByEmail, setInformByEmail] = useState(true);
  const [informedAt, setInformedAt] = useState(today());
  const [informedHow, setInformedHow] = useState('');
  // response
  const [channel, setChannel] = useState<'EMAIL' | 'OTHER'>('EMAIL');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [sentAt, setSentAt] = useState(today());
  const [sentHow, setSentHow] = useState('');
  const [complete, setComplete] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  const emailAvailable = !!features?.emailAvailable;
  const sendChannel = emailAvailable ? channel : 'OTHER';
  const informEmail = emailAvailable && informByEmail;

  async function run(where: string, action: () => Promise<unknown>, after?: () => void) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await qc.invalidateQueries({ queryKey: ['dsar-file', id] });
      onChanged();
      after?.();
    } catch (e: any) {
      setError({ where, text: e?.response?.data?.message?.toString() ?? t('actionError') });
    } finally {
      setBusy(false);
    }
  }

  const failure = (where: string) => error?.where === where && <p role="alert" className="text-sm text-red-600">{error.text}</p>;
  const day = (v?: string | null) => (v ? new Date(v).toLocaleDateString(locale) : '—');
  const moment = (v: string) => new Date(v).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' });

  const download = (fileId: string, fileName: string) =>
    run('files', async () => {
      const { data } = await gdprApi.dsar.download(id, fileId);
      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    });

  const respond = () =>
    run('response', () => gdprApi.dsar.respond(id, {
      channel: sendChannel, subject, body, attachmentIds: selected, complete,
      ...(sendChannel === 'OTHER' && { sentAt, recipient: sentHow }),
    }), () => { setSubject(''); setBody(''); setSelected([]); setConfirming(false); });

  const closed = !!request && CLOSED.includes(request.status);
  const showRecords = !!request && (addon || request.messages.length > 0 || request.attachments.length > 0);
  const ready = subject.trim() && body.trim() && (sendChannel === 'EMAIL' || (sentHow.trim() && sentAt));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 print:static print:bg-white print:p-0">
      <div role="dialog" aria-modal="true" aria-label={t('manage')}
        className="dsar-file bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto print:max-h-none print:shadow-none">
        <div className="flex items-start justify-between gap-4 p-5 border-b sticky top-0 bg-white z-10 print:hidden">
          <div>
            <h2 className="text-lg font-bold text-gray-900">{request ? `${reference(request.id)} · ${request.subjectName}` : t('loading')}</h2>
            {request && (
              <p className="text-sm text-gray-500 flex flex-wrap items-center gap-2">
                {t(`type_${request.requestType}`)}
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_STYLES[request.status]}`}>{t(`status_${request.status}`)}</span>
                {request.subjectEmail}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {dossier ? (
              <>
                <button type="button" onClick={() => setDossier(false)} className={`${secondary} inline-flex items-center gap-1.5`}><ArrowLeft className="w-4 h-4" /> {t('back')}</button>
                <button type="button" onClick={() => window.print()} className={`${primary} inline-flex items-center gap-1.5`}><Printer className="w-4 h-4" /> {t('print')}</button>
              </>
            ) : addon && request && (
              <button type="button" onClick={() => setDossier(true)} className={`${secondary} inline-flex items-center gap-1.5`}><FileText className="w-4 h-4" /> {t('dossier')}</button>
            )}
            <button type="button" onClick={onClose} aria-label={t('close')} className="p-2 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100"><X className="w-5 h-5" /></button>
          </div>
        </div>

        {!request ? null : dossier ? (
          <DsarDossier request={request} />
        ) : (
          <div className="p-5 space-y-4">
            {addon === false && <DsarAddonNotice />}

            {request.description && <p className="text-sm text-gray-700 whitespace-pre-wrap bg-gray-50 rounded-xl p-3">{request.description}</p>}

            {addon && (
              <>
                <Section title={t('handlerTitle')}>
                  <p className="text-sm text-gray-500">{t('handlerHelp')}</p>
                  <select aria-label={t('handlerTitle')} className={input} disabled={busy} value={request.handlerId ?? ''}
                    onChange={(e) => run('handler', () => gdprApi.dsar.update(id, { handlerId: e.target.value || null }))}>
                    <option value="">{t('noHandler')}</option>
                    {handlers.map((h: any) => <option key={h.id} value={h.id}>{h.firstName} {h.lastName}</option>)}
                  </select>
                  {failure('handler')}
                </Section>

                <Section title={t('identityTitle')}>
                  <p className="text-sm text-gray-600">
                    {request.identityVerifiedAt
                      ? t('identityDone', { date: day(request.identityVerifiedAt), who: request.identityVerifiedBy ?? '—', how: t(`method_${request.identityMethod}`) })
                      : t('identityPending')}
                  </p>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className={label} htmlFor="dsar-method">{t('identityMethod')}</label>
                      <select id="dsar-method" className={input} value={method} onChange={(e) => { setMethod(e.target.value); setIdentityRef(''); }}>
                        {METHODS.map((m) => <option key={m} value={m}>{t(`method_${m}`)}</option>)}
                      </select>
                    </div>
                    <div>
                      {method === 'IDENTITY_VERIFICATION' ? (
                        <>
                          <label className={label} htmlFor="dsar-verification">{t('identityPick')}</label>
                          <select id="dsar-verification" className={input} value={identityRef} onChange={(e) => setIdentityRef(e.target.value)} disabled={verifications.length === 0}>
                            <option value="">—</option>
                            {verifications.map((v: any) => <option key={v.id} value={v.id}>{v.subjectName} · {day(v.decidedAt ?? v.createdAt)}</option>)}
                          </select>
                          {verifications.length === 0 && <p className="text-xs text-gray-500 mt-1">{t('identityNone')}</p>}
                        </>
                      ) : (
                        <>
                          <label className={label} htmlFor="dsar-idnote">{t('identityNote')}</label>
                          <input id="dsar-idnote" className={input} value={identityRef} maxLength={500} onChange={(e) => setIdentityRef(e.target.value)} />
                        </>
                      )}
                    </div>
                  </div>
                  <button type="button" className={secondary}
                    disabled={busy || (['IDENTITY_VERIFICATION', 'OTHER'].includes(method) && !identityRef.trim())}
                    onClick={() => run('identity', () => gdprApi.dsar.identity(id, { method, reference: identityRef || undefined }), () => setIdentityRef(''))}>
                    {t('identityRegister')}
                  </button>
                  {failure('identity')}
                </Section>

                <Section title={t('deadlineTitle')}>
                  <p className="text-sm text-gray-700">{t('deadlineIs', { date: day(request.dueAt) })}</p>
                  {request.extendedAt ? (
                    <p className="text-sm text-gray-600">
                      {t('extendedInfo', { months: request.extensionMonths ?? 0, original: day(request.originalDueAt), informed: day(request.extensionInformedAt) })}
                    </p>
                  ) : !closed && (
                    <>
                      <p className="text-sm text-gray-500">{t('extendHelp')}</p>
                      {!extending ? (
                        <button type="button" className={secondary} onClick={() => setExtending(true)}>{t('extendStart')}</button>
                      ) : (
                        <div className="space-y-3">
                          <div>
                            <label className={label} htmlFor="dsar-months">{t('extendMonths')}</label>
                            <select id="dsar-months" className={input} value={months} onChange={(e) => setMonths(Number(e.target.value))}>
                              {[1, 2].map((m) => <option key={m} value={m}>{t('monthsOption', { count: m })}</option>)}
                            </select>
                          </div>
                          <div>
                            <label className={label} htmlFor="dsar-reason">{t('extendReason')}</label>
                            <textarea id="dsar-reason" className={input} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
                          </div>
                          <fieldset className="space-y-1 text-sm text-gray-700">
                            {emailAvailable && (
                              <label className="flex items-center gap-2">
                                <input type="radio" name="inform" checked={informEmail} onChange={() => setInformByEmail(true)} />
                                {t('informByEmail', { email: request.subjectEmail })}
                              </label>
                            )}
                            <label className="flex items-center gap-2">
                              <input type="radio" name="inform" checked={!informEmail} onChange={() => setInformByEmail(false)} />
                              {t('informedBefore')}
                            </label>
                          </fieldset>
                          {!informEmail && (
                            <div className="grid sm:grid-cols-2 gap-3">
                              <div>
                                <label className={label} htmlFor="dsar-informed">{t('informedAt')}</label>
                                <input id="dsar-informed" type="date" className={input} max={today()} value={informedAt} onChange={(e) => setInformedAt(e.target.value)} />
                              </div>
                              <div>
                                <label className={label} htmlFor="dsar-informed-how">{t('informedHow')}</label>
                                <input id="dsar-informed-how" className={input} value={informedHow} onChange={(e) => setInformedHow(e.target.value)} />
                              </div>
                            </div>
                          )}
                          <div className="flex gap-2">
                            <button type="button" className={primary} disabled={busy || !reason.trim()}
                              onClick={() => run('extend', () => gdprApi.dsar.extend(id, {
                                months, reason, sendEmail: informEmail,
                                ...(!informEmail && { informedAt, recipient: informedHow || undefined }),
                              }), () => setExtending(false))}>
                              {t('extendConfirm')}
                            </button>
                            <button type="button" className={secondary} onClick={() => setExtending(false)}>{t('cancel')}</button>
                          </div>
                        </div>
                      )}
                      {failure('extend')}
                    </>
                  )}
                </Section>
              </>
            )}

            {showRecords && (
              <Section title={t('filesTitle')}>
                {addon && <p className="text-sm text-gray-500">{t('filesHelp')}</p>}
                <ul className="space-y-1">
                  {request.attachments.map((f: any) => (
                    <li key={f.id} className="flex items-center gap-2 text-sm">
                      {addon && !f.messageId && !closed && (
                        <input type="checkbox" aria-label={t('attachToResponse', { name: f.fileName })} checked={selected.includes(f.id)}
                          onChange={(e) => setSelected((s) => (e.target.checked ? [...s, f.id] : s.filter((x) => x !== f.id)))} />
                      )}
                      <button type="button" onClick={() => download(f.id, f.fileName)} className="inline-flex items-center gap-1.5 text-blue-600 hover:underline">
                        <Paperclip className="w-3.5 h-3.5" /> {f.fileName}
                      </button>
                      {/* i18n-ignore */}
                      <span className="text-xs text-gray-400">{Math.max(1, Math.round(f.size / 1024))} KB</span>
                      {f.messageId ? (
                        <span className="text-xs text-green-700">{t('sentFile')}</span>
                      ) : (
                        <button type="button" aria-label={t('removeFile')} title={t('removeFile')} className="p-1 text-gray-400 hover:text-red-600"
                          onClick={() => run('files', () => gdprApi.dsar.removeFile(id, f.id), () => setSelected((s) => s.filter((x) => x !== f.id)))}>
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                {addon && (
                  <>
                    <input ref={picker} type="file" className="hidden" aria-label={t('addFile')}
                      accept=".pdf,.doc,.docx,.odt,.xls,.xlsx,.ods,.csv,.txt,.png,.jpg,.jpeg"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) {
                          run('files', async () => {
                            const { data } = await gdprApi.dsar.upload(id, file);
                            setSelected((s) => [...s, data.id]);
                          });
                        }
                      }} />
                    <button type="button" className={secondary} disabled={busy} onClick={() => picker.current?.click()}>{t('addFile')}</button>
                  </>
                )}
                {failure('files')}
              </Section>
            )}

            {addon && (
              <Section title={t('responseTitle')}>
                {closed ? (
                  <p className="text-sm text-gray-500">{t('closedNote')}</p>
                ) : (
                  <>
                    {!emailAvailable && <p className="text-sm text-amber-700">{t('emailUnavailable')}</p>}
                    <fieldset className="space-y-1 text-sm text-gray-700">
                      {emailAvailable && (
                        <label className="flex items-center gap-2">
                          <input type="radio" name="channel" checked={sendChannel === 'EMAIL'} onChange={() => { setChannel('EMAIL'); setConfirming(false); }} />
                          {t('channelEmail', { email: request.subjectEmail })}
                        </label>
                      )}
                      <label className="flex items-center gap-2">
                        <input type="radio" name="channel" checked={sendChannel === 'OTHER'} onChange={() => { setChannel('OTHER'); setConfirming(false); }} />
                        {t('channelOther')}
                      </label>
                    </fieldset>
                    <div>
                      <label className={label} htmlFor="dsar-subject">{t('subject')}</label>
                      <input id="dsar-subject" className={input} value={subject} maxLength={200} onChange={(e) => { setSubject(e.target.value); setConfirming(false); }} />
                    </div>
                    <div>
                      <label className={label} htmlFor="dsar-body">{t('message')}</label>
                      <textarea id="dsar-body" className={input} rows={6} value={body} onChange={(e) => { setBody(e.target.value); setConfirming(false); }} />
                    </div>
                    {sendChannel === 'OTHER' && (
                      <div className="grid sm:grid-cols-2 gap-3">
                        <div>
                          <label className={label} htmlFor="dsar-sentat">{t('sentAt')}</label>
                          <input id="dsar-sentat" type="date" className={input} max={today()} value={sentAt} onChange={(e) => setSentAt(e.target.value)} />
                        </div>
                        <div>
                          <label className={label} htmlFor="dsar-senthow">{t('sentHow')}</label>
                          <input id="dsar-senthow" className={input} value={sentHow} onChange={(e) => setSentHow(e.target.value)} />
                        </div>
                      </div>
                    )}
                    <label className="flex items-center gap-2 text-sm text-gray-700">
                      <input type="checkbox" checked={complete} onChange={(e) => setComplete(e.target.checked)} /> {t('completeAfter')}
                    </label>
                    {confirming ? (
                      <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-2">
                        <p className="text-sm text-amber-900">{t('confirmSend', { email: request.subjectEmail, count: selected.length })}</p>
                        <div className="flex gap-2">
                          <button type="button" className={primary} disabled={busy} onClick={respond}>{t('confirmSendButton')}</button>
                          <button type="button" className={secondary} onClick={() => setConfirming(false)}>{t('cancel')}</button>
                        </div>
                      </div>
                    ) : (
                      <button type="button" className={primary} disabled={busy || !ready}
                        onClick={() => (sendChannel === 'EMAIL' ? setConfirming(true) : respond())}>
                        {sendChannel === 'EMAIL' ? t('review') : t('recordSend')}
                      </button>
                    )}
                  </>
                )}
                {failure('response')}
              </Section>
            )}

            {showRecords && request.messages.length > 0 && (
              <Section title={t('sentTitle')}>
                <ul className="space-y-3">
                  {request.messages.map((m: any) => (
                    <li key={m.id} className="text-sm border-l-4 border-blue-200 pl-3">
                      <p className="font-medium text-gray-900">{t(`kind_${m.kind}`)} · {day(m.sentAt)} · {m.channel === 'EMAIL' ? t('byEmail') : t('byOther')}</p>
                      <p className="text-gray-500">{m.recipient}{m.sentByName ? ` · ${m.sentByName}` : ''}</p>
                      <p className="text-gray-700 font-medium mt-1">{m.subject}</p>
                      <p className="text-gray-600 whitespace-pre-wrap break-words">{m.body}</p>
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            {showRecords && (
              <Section title={t('historyTitle')}>
                {request.events.length === 0 ? (
                  <p className="text-sm text-gray-400">{t('historyEmpty')}</p>
                ) : (
                  <ul className="space-y-1">
                    {request.events.map((e: any) => (
                      <li key={e.id} className="text-sm flex gap-3">
                        <span className="text-gray-400 whitespace-nowrap">{moment(e.createdAt)}</span>
                        <span className="text-gray-700 break-words min-w-0">{eventText(e)}{e.actorName ? ` · ${e.actorName}` : ''}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>
            )}
          </div>
        )}
      </div>
      {dossier && (
        <style>{`@media print {
          body * { visibility: hidden; }
          .dsar-file, .dsar-file * { visibility: visible; }
          .dsar-file { position: absolute; left: 0; top: 0; width: 100%; max-width: none; overflow: visible; }
        }`}</style>
      )}
    </div>
  );
}
