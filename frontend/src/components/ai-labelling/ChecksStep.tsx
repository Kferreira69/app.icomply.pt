'use client';

// Sample checks, reported failures and their correction.
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { aiLabellingApi } from '@/lib/api';
import { Badge, CHECK_RESULTS, CHECK_SOURCES, dayText, help, input, label, primary, secondary } from './shared';

const todayValue = () => new Date().toLocaleDateString('sv-SE');
const empty = () => ({ source: 'SAMPLE', result: 'OK', checkedAt: todayValue(), findings: '', impact: '', cause: '', correction: '' });

type Run = (action: () => Promise<unknown>) => Promise<boolean>;

export function ChecksStep({ record, editable, busy, run }: { record: any; editable: boolean; busy: boolean; run: Run }) {
  const t = useTranslations('aiLabelling');
  const [form, setForm] = useState(empty);
  const set = (key: keyof ReturnType<typeof empty>, value: string) => setForm((f) => ({ ...f, [key]: value }));
  const failed = form.result === 'NONCONFORMITY';

  const area = (key: 'findings' | 'impact' | 'cause' | 'correction') => (
    <div>
      <label htmlFor={`ai-c-${key}`} className={label}>{t(key)}</label>
      <textarea id={`ai-c-${key}`} rows={2} maxLength={4000} className={input} value={form[key]} onChange={(e) => set(key, e.target.value)} />
    </div>
  );

  return (
    <div className="space-y-5">
      <p className={help}>{t('checksIntro')}</p>

      {!record.versions.length ? (
        <p className="text-sm text-amber-700">{t('approveFirst')}</p>
      ) : editable && (
        <form className="space-y-3 rounded-xl border p-4"
          onSubmit={async (e) => { e.preventDefault(); if (await run(() => aiLabellingApi.addCheck(record.id, form))) setForm(empty()); }}>
          <h3 className="font-semibold text-gray-900">{t('addCheck')}</h3>
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="ai-c-source" className={label}>{t('checkSource')}</label>
              <select id="ai-c-source" className={input} value={form.source} onChange={(e) => set('source', e.target.value)}>
                {CHECK_SOURCES.map((s) => <option key={s} value={s}>{t(`source_${s}`)}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="ai-c-result" className={label}>{t('checkResult')}</label>
              <select id="ai-c-result" className={input} value={form.result} onChange={(e) => set('result', e.target.value)}>
                {CHECK_RESULTS.map((r) => <option key={r} value={r}>{t(`result_${r}`)}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="ai-c-date" className={label}>{t('checkDate')}</label>
              <input id="ai-c-date" type="date" max={todayValue()} className={input} value={form.checkedAt} onChange={(e) => set('checkedAt', e.target.value)} />
            </div>
          </div>
          {area('findings')}
          {failed && <>{area('impact')}{area('cause')}{area('correction')}</>}
          <button type="submit" disabled={busy || (failed && !form.findings.trim())} className={primary}>{t('record')}</button>
        </form>
      )}

      <ul className="space-y-3">
        {record.checks.map((c: any) => <CheckRow key={c.id} recordId={record.id} check={c} editable={editable} busy={busy} run={run} />)}
      </ul>
      {!record.checks.length && record.versions.length > 0 && <p className="text-sm text-gray-400">{t('noChecks')}</p>}
    </div>
  );
}

function CheckRow({ recordId, check: c, editable, busy, run }: {
  recordId: string;
  check: any;
  editable: boolean;
  busy: boolean;
  run: Run;
}) {
  const t = useTranslations('aiLabelling');
  const locale = useLocale();
  const [correction, setCorrection] = useState<string>(c.correction ?? '');
  const open = c.result === 'NONCONFORMITY' && !c.closedAt;

  return (
    <li className="rounded-xl border p-4 text-sm space-y-1.5">
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{dayText(c.checkedAt, locale)}</span>
        <span className="text-gray-500">{t(`source_${c.source}`)} · {t('versionNumber', { version: c.version })} · {c.checkedByName}</span>
        <Badge className={c.result === 'OK' ? 'bg-green-50 text-green-700' : open ? 'bg-red-50 text-red-700' : 'bg-gray-100 text-gray-700'}>
          {c.result === 'OK' ? t('result_OK') : open ? t('issueOpen') : t('issueClosed')}
        </Badge>
      </p>
      {c.findings && <p className="whitespace-pre-wrap">{c.findings}</p>}
      {c.impact && <p><span className="text-gray-500">{t('impact')}:</span> {c.impact}</p>}
      {c.cause && <p><span className="text-gray-500">{t('cause')}:</span> {c.cause}</p>}
      {c.correction && !open && <p><span className="text-gray-500">{t('correction')}:</span> {c.correction}</p>}
      {c.closedAt && <p className="text-xs text-gray-500">{t('closedBy', { name: c.closedByName, date: dayText(c.closedAt, locale) })}</p>}
      {open && editable && (
        <div className="space-y-2 pt-1">
          <label htmlFor={`ai-c-fix-${c.id}`} className={label}>{t('correction')}</label>
          <textarea id={`ai-c-fix-${c.id}`} rows={2} maxLength={4000} className={input} value={correction} onChange={(e) => setCorrection(e.target.value)} />
          <div className="flex gap-2">
            <button type="button" className={secondary} disabled={busy || correction === (c.correction ?? '')}
              onClick={() => run(() => aiLabellingApi.updateCheck(recordId, c.id, { correction }))}>
              {t('save')}
            </button>
            <button type="button" className={primary} disabled={busy || !correction.trim()}
              onClick={() => run(() => aiLabellingApi.updateCheck(recordId, c.id, { correction, close: true }))}>
              {t('closeIssue')}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
