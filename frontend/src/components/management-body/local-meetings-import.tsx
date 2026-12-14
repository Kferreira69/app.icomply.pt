'use client';

import { useEffect, useState } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { Download, HardDrive, Loader2, Upload } from 'lucide-react';
import { intlLocale } from '@/i18n/format';
import { managementBodyApi } from '@/lib/api';
import { saveBlobResponse } from '@/lib/download';
import { LocalMeeting, markImported, readLocalMeetings } from '@/lib/management-body-local';
import { useAuthStore } from '@/store/auth-store';

/** The API limits requests per second and per minute, which a browser with many meetings reaches. */
const THROTTLE_WAITS_MS = [1_500, 15_000, 30_000, 30_000];
const PAUSE_BETWEEN_MS = 150;
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function importPatiently(meeting: LocalMeeting) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await managementBodyApi.importBrowserMeeting(meeting);
    } catch (e: any) {
      if (e?.response?.status !== 429 || attempt >= THROTTLE_WAITS_MS.length) throw e;
      await sleep(THROTTLE_WAITS_MS[attempt]);
    }
  }
}

/**
 * Shown while this browser still holds meetings that never reached the database. The browser does not know which
 * organisation they belong to, and may be shared: only someone who can write sees anything of their content, and only
 * after stating that they are this organisation's. The import is asked for, never automatic.
 */
export function LocalMeetingsImport({ canWrite }: { canWrite: boolean }) {
  const t = useTranslations('managementBody.localImport');
  const intl = intlLocale(useLocale());
  const qc = useQueryClient();
  const user = useAuthStore(s => s.user);
  const [pending, setPending] = useState<LocalMeeting[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirmedFor, setConfirmedFor] = useState('');
  const [result, setResult] = useState<{ imported: number; existing: number; failed: { title: string; reason: string }[] } | null>(null);

  useEffect(() => {
    setPending(readLocalMeetings());
  }, []);

  if (!user || (pending.length === 0 && !result)) return null;

  const organization = user.organization?.name ?? '';
  const confirmed = canWrite && confirmedFor === user.organizationId;
  const dateLabel = (value?: string) => {
    const d = new Date(value ?? '');
    return isNaN(d.getTime()) ? '' : d.toLocaleDateString(intl);
  };

  const download = () => {
    const data = new Blob([JSON.stringify(pending, null, 2)], { type: 'application/json' });
    saveBlobResponse({ data, headers: {} } as any, 'management-body-meetings.json');
  };

  const run = async () => {
    if (!confirm(t('confirm', { count: pending.length, organization }))) return;
    setBusy(true);
    setResult(null);
    let imported = 0;
    let existing = 0;
    const failed: { title: string; reason: string }[] = [];
    for (const meeting of readLocalMeetings()) {
      try {
        await sleep(PAUSE_BETWEEN_MS);
        const { data } = await importPatiently(meeting);
        markImported(meeting, user.organizationId);
        if (data.imported) imported += 1;
        else existing += 1;
      } catch (e: any) {
        const message = e?.response?.data?.message ?? e?.message;
        failed.push({ title: meeting.title || meeting.id, reason: Array.isArray(message) ? message.join('; ') : String(message ?? '') });
      }
    }
    setPending(readLocalMeetings());
    setResult({ imported, existing, failed });
    setBusy(false);
    qc.invalidateQueries({ queryKey: ['management-body'] });
  };

  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 space-y-3" data-testid="local-meetings-import">
      {pending.length > 0 && (
        <>
          <div className="flex items-start gap-3">
            <HardDrive className="w-5 h-5 text-amber-700 flex-shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-amber-900">{t('title', { count: pending.length })}</p>
              <p className="text-sm text-amber-800">{canWrite ? t('explanation', { organization }) : t('readOnly')}</p>
            </div>
          </div>
          {canWrite && (
            <label className="flex items-start gap-2 pl-8 text-sm text-amber-900 cursor-pointer">
              <input type="checkbox" className="mt-0.5 rounded" checked={confirmed}
                onChange={e => setConfirmedFor(e.target.checked ? user.organizationId : '')} />
              {t('statement', { organization })}
            </label>
          )}
          {confirmed && (
            <>
              <ul className="text-xs text-amber-900 space-y-0.5 max-h-32 overflow-y-auto pl-12 list-disc">
                {pending.map(m => (
                  <li key={m.id}>
                    {m.title || m.id} {dateLabel(m.date) && `· ${dateLabel(m.date)}`} · {t('decisions', { count: m.decisions?.length ?? 0 })}
                  </li>
                ))}
              </ul>
              <div className="flex gap-2 flex-wrap pl-8">
                <button onClick={run} disabled={busy}
                  className="flex items-center gap-2 bg-amber-600 text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-amber-700 disabled:opacity-60">
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}{t('import')}
                </button>
                <button onClick={download}
                  className="flex items-center gap-2 border border-amber-300 text-amber-800 px-4 py-2 rounded-xl text-sm font-medium hover:bg-amber-100">
                  <Download className="w-4 h-4" />{t('download')}
                </button>
              </div>
            </>
          )}
        </>
      )}
      {result && (
        <div className="text-sm text-amber-900 space-y-1">
          <p className="font-semibold">{t('done', { imported: result.imported })}</p>
          {result.existing > 0 && <p>{t('existing', { count: result.existing })}</p>}
          {result.failed.length > 0 && (
            <>
              <p className="text-red-700 font-semibold">{t('failed', { count: result.failed.length })}</p>
              <ul className="text-xs text-red-700 list-disc pl-5">
                {result.failed.map((f, i) => <li key={i}>{f.title}: {f.reason}</li>)}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
