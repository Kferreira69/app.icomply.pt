'use client';

// Everything about one request on a page that prints (or saves as PDF) for an audit or the supervisory authority.
import { useLocale, useTranslations } from 'next-intl';
import { reference, useEventText } from './dsar-shared';

export function DsarDossier({ request }: { request: any }) {
  const t = useTranslations('dsar');
  const locale = useLocale();
  const eventText = useEventText();
  const day = (v?: string | null) => (v ? new Date(v).toLocaleDateString(locale) : '—');
  const moment = (v: string) => new Date(v).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' });

  const onTime = request.respondedAt
    ? new Date(request.respondedAt).toISOString().slice(0, 10) <= new Date(request.dueAt).toISOString().slice(0, 10)
    : null;

  const facts: Array<[string, string]> = [
    [t('requestType'), t(`type_${request.requestType}`)],
    [t('status'), t(`status_${request.status}`)],
    [t('subjectName'), request.subjectName],
    [t('subjectEmail'), request.subjectEmail],
    [t('receivedAt'), day(request.receivedAt)],
    [t('dueAt'), day(request.dueAt)],
    [t('respondedAt'), onTime === null ? '—' : `${day(request.respondedAt)} · ${onTime ? t('onTime') : t('late')}`],
    [t('colHandler'), request.handler ? `${request.handler.firstName} ${request.handler.lastName}` : '—'],
    [t('identityTitle'), request.identityVerifiedAt
      ? t('identityDone', { date: day(request.identityVerifiedAt), who: request.identityVerifiedBy ?? '—', how: t(`method_${request.identityMethod}`) })
      : t('identityPending')],
  ];
  const heading = 'text-sm font-bold text-gray-900 border-b pb-1 mb-2';

  return (
    <article className="p-6 space-y-5 text-sm text-gray-800">
      {/* not a <header>: the global print rules hide those */}
      <div>
        <h2 className="text-xl font-bold text-gray-900">{t('dossierTitle', { ref: reference(request.id) })}</h2>
        <p className="text-gray-500">{t('dossierMeta', { org: request.organization?.name ?? '', date: moment(new Date().toISOString()) })}</p>
      </div>

      <dl className="grid grid-cols-[12rem_1fr] gap-x-4 gap-y-1">
        {facts.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-gray-500">{k}</dt>
            <dd className="break-words">{v}</dd>
          </div>
        ))}
      </dl>

      {request.extendedAt && (
        <section>
          <p>{t('extendedInfo', { months: request.extensionMonths ?? 0, original: day(request.originalDueAt), informed: day(request.extensionInformedAt) })}</p>
          <p className="whitespace-pre-wrap">{request.extensionReason}</p>
        </section>
      )}

      {request.description && (
        <section>
          <h3 className={heading}>{t('description')}</h3>
          <p className="whitespace-pre-wrap break-words">{request.description}</p>
        </section>
      )}
      {request.responseNotes && (
        <section>
          <h3 className={heading}>{t('responseNotes')}</h3>
          <p className="whitespace-pre-wrap break-words">{request.responseNotes}</p>
        </section>
      )}

      {request.messages.length > 0 && (
        <section>
          <h3 className={heading}>{t('sentTitle')}</h3>
          {request.messages.map((m: any) => (
            <div key={m.id} className="mb-3">
              <p className="font-medium">{t(`kind_${m.kind}`)} · {day(m.sentAt)} · {m.channel === 'EMAIL' ? t('byEmail') : t('byOther')} · {m.recipient}</p>
              <p className="font-medium text-gray-600">{m.subject}</p>
              <p className="whitespace-pre-wrap break-words">{m.body}</p>
            </div>
          ))}
        </section>
      )}

      {request.attachments.length > 0 && (
        <section>
          <h3 className={heading}>{t('filesTitle')}</h3>
          <ul className="space-y-1">
            {request.attachments.map((f: any) => (
              <li key={f.id} className="break-inside-avoid">
                {/* i18n-ignore */}
                <p>{f.fileName} · {Math.max(1, Math.round(f.size / 1024))} KB{f.messageId ? ` · ${t('sentFile')}` : ''}</p>
                <p className="text-xs text-gray-500 break-all">{t('integrity')}: {f.sha256}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h3 className={heading}>{t('historyTitle')}</h3>
        <ul className="space-y-1">
          {request.events.map((e: any) => (
            <li key={e.id} className="flex gap-3 break-inside-avoid">
              <span className="text-gray-500 whitespace-nowrap">{moment(e.createdAt)}</span>
              <span className="min-w-0 break-words">{eventText(e)}{e.actorName ? ` · ${e.actorName}` : ''}</span>
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}
