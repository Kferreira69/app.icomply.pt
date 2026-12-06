'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { Download, HardDrive, Loader2, Upload } from 'lucide-react';
import { iso27701Api, Iso27701Register } from '@/lib/api';
import { saveBlobResponse } from '@/lib/download';
import { LocalRecord, markImported, readLocalRecords } from '@/lib/iso27701-local';
import { useAuthStore } from '@/store/auth-store';

/** The API limits requests per second and per minute, which a browser with many records reaches. */
const THROTTLE_WAITS_MS = [1_500, 15_000, 30_000, 30_000];
const PAUSE_BETWEEN_MS = 150;
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function createPatiently(register: Iso27701Register, record: LocalRecord) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const { id, ...fields } = record;
      return await iso27701Api.create(register, { ...fields, importKey: id });
    } catch (e: any) {
      if (e?.response?.status !== 429 || attempt >= THROTTLE_WAITS_MS.length) throw e;
      await sleep(THROTTLE_WAITS_MS[attempt]);
    }
  }
}

const nameOf = (r: LocalRecord) =>
  String(r.destinationOrg || r.subProcessorName || r.id) + (r.destinationCountry || r.country ? ` · ${r.destinationCountry || r.country}` : '');

/**
 * Shown while this browser still holds records that never reached the database. The browser does not say which
 * organisation they belong to, and may be shared: nothing of their content appears until the person states that
 * they are this organisation's, and nothing is imported on its own.
 */
export function LocalRecordsImport({ register, canWrite }: { register: Iso27701Register; canWrite: boolean }) {
  const t = useTranslations('iso27701.localImport');
  const qc = useQueryClient();
  const user = useAuthStore(s => s.user);
  const [pending, setPending] = useState<LocalRecord[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ imported: number; failed: { name: string; reason: string }[] } | null>(null);

  useEffect(() => {
    setPending(readLocalRecords(register));
  }, [register]);

  if (!user || (pending.length === 0 && !result)) return null;

  const organization = user.organization?.name ?? '';

  const download = () => {
    const data = new Blob([JSON.stringify(pending, null, 2)], { type: 'application/json' });
    saveBlobResponse({ data, headers: {} } as any, `iso27701-${register}.json`);
  };

  const run = async () => {
    if (!confirm(t('confirm', { count: pending.length, organization }))) return;
    setBusy(true);
    setResult(null);
    let imported = 0;
    const failed: { name: string; reason: string }[] = [];
    for (const record of readLocalRecords(register)) {
      try {
        await sleep(PAUSE_BETWEEN_MS);
        await createPatiently(register, record);
        markImported(register, record, user.organizationId);
        imported += 1;
      } catch (e: any) {
        const message = e?.response?.data?.message ?? e?.message;
        failed.push({ name: nameOf(record), reason: Array.isArray(message) ? message.join('; ') : String(message ?? '') });
      }
    }
    setPending(readLocalRecords(register));
    setResult({ imported, failed });
    setBusy(false);
    qc.invalidateQueries({ queryKey: ['iso27701', register] });
  };

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3" data-testid="local-records-import">
      {pending.length > 0 && (
        <>
          <div className="flex items-start gap-3">
            <HardDrive className="w-5 h-5 text-amber-700 flex-shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-amber-900">{t('title', { count: pending.length })}</p>
              <p className="text-sm text-amber-800">{canWrite ? t('explanation') : t('readOnly')}</p>
            </div>
          </div>
          {canWrite && (
            <label className="flex items-start gap-2 pl-8 text-sm text-amber-900 cursor-pointer">
              <input type="checkbox" className="mt-0.5 rounded" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
              {t('statement', { organization })}
            </label>
          )}
          {canWrite && confirmed && (
            <>
              <ul className="text-xs text-amber-900 space-y-0.5 max-h-32 overflow-y-auto pl-12 list-disc">
                {pending.map(r => <li key={r.id}>{nameOf(r)}</li>)}
              </ul>
              <div className="flex gap-2 flex-wrap pl-8">
                <button onClick={run} disabled={busy}
                  className="flex items-center gap-2 bg-amber-600 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-amber-700 disabled:opacity-60">
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}{t('import')}
                </button>
                <button onClick={download}
                  className="flex items-center gap-2 border border-amber-300 text-amber-800 px-4 py-2 rounded-lg text-sm font-medium hover:bg-amber-100">
                  <Download className="w-4 h-4" />{t('download')}
                </button>
              </div>
            </>
          )}
        </>
      )}
      {result && (
        <div className="text-sm text-amber-900 space-y-1" role="status">
          <p className="font-semibold">{t('done', { imported: result.imported })}</p>
          {result.failed.length > 0 && (
            <>
              <p className="text-red-700 font-semibold">{t('failed', { count: result.failed.length })}</p>
              <ul className="text-xs text-red-700 list-disc pl-5">
                {result.failed.map((f, i) => <li key={i}>{f.name}: {f.reason}</li>)}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
