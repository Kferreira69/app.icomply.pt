'use client';

// Import of a scanner CSV: choose the file, check what will happen, confirm.
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { X } from 'lucide-react';
import { vulnerabilitiesApi } from '@/lib/api';
import { Badge, SEVERITY_STYLES, errorText, input, label, primary, secondary } from './shared';

const COLUMNS = ['title', 'asset', 'severity', 'cvss', 'cve', 'port', 'protocol', 'description', 'solution', 'externalId', 'discoveredAt'] as const;

export function ImportModal({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const t = useTranslations('vulnerabilities');
  const [file, setFile] = useState<File | null>(null);
  const [source, setSource] = useState('');
  const [includeInfo, setIncludeInfo] = useState(false);
  const [mapping, setMapping] = useState<Record<string, string> | null>(null);
  const [preview, setPreview] = useState<any>(null);
  const [result, setResult] = useState<any>(null);
  const [undone, setUndone] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try { await action(); }
    catch (e: any) { setError(errorText(e, t('actionError'))); }
    finally { setBusy(false); }
  }

  const look = (next: { file?: File; mapping?: Record<string, string> | null; includeInfo?: boolean }) => {
    const chosen = next.file ?? file;
    if (!chosen) return;
    const columns = next.mapping === undefined ? mapping : next.mapping;
    const info = next.includeInfo ?? includeInfo;
    return run(async () => {
      const { data } = await vulnerabilitiesApi.previewImport(chosen, { mapping: columns, includeInfo: info });
      setPreview(data);
      setMapping(data.mapping);
    });
  };

  const confirmImport = () => run(async () => {
    const { data } = await vulnerabilitiesApi.runImport(file!, { mapping, includeInfo, sourceName: source.trim() });
    setResult(data);
    onChanged();
  });

  const undo = () => {
    if (!window.confirm(t('undoConfirm'))) return;
    return run(async () => {
      const { data } = await vulnerabilitiesApi.undoImport(result.importId);
      setUndone(data);
      onChanged();
    });
  };

  const nothing = preview && !preview.created && !preview.existing && !preview.reopened;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div role="dialog" aria-modal="true" aria-label={t('importTitle')}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-4 p-5 border-b sticky top-0 bg-white z-10">
          <h2 className="text-lg font-bold text-gray-900">{t('importTitle')}</h2>
          <button type="button" onClick={onClose} aria-label={t('close')} className="p-2 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {result ? (
            <div className="space-y-3">
              <p role="status" className="text-sm text-green-700">
                {t('importDone', { created: result.created, existing: result.existing, reopened: result.reopened })}
              </p>
              {undone ? (
                <p role="status" className="text-sm text-gray-700">{t('undone', { deleted: undone.deleted, kept: undone.kept })}</p>
              ) : result.created > 0 && (
                <div>
                  <button type="button" onClick={undo} disabled={busy} className={secondary}>{t('undo')}</button>
                  <p className="text-xs text-gray-500 mt-1">{t('undoHelp')}</p>
                </div>
              )}
              {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
              <button type="button" onClick={onClose} className={primary}>{t('close')}</button>
            </div>
          ) : (
            <>
              <p className="text-sm text-gray-600">{t('importHelp')}</p>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="v-file" className={label}>{t('file')}</label>
                  <input id="v-file" type="file" accept=".csv,.tsv,.txt" className="block w-full text-sm"
                    onChange={(e) => {
                      const chosen = e.target.files?.[0] ?? null;
                      setFile(chosen);
                      setPreview(null);
                      setMapping(null);
                      if (chosen) look({ file: chosen, mapping: null });
                    }} />
                </div>
                <div>
                  <label htmlFor="v-source" className={label}>{t('sourceName')}</label>
                  {/* i18n-ignore */}
                  <input id="v-source" value={source} onChange={(e) => setSource(e.target.value)} maxLength={100} placeholder="Nessus, Qualys, OpenVAS…" className={input} />
                </div>
              </div>

              {preview && (
                <>
                  <fieldset className="border rounded-xl p-4">
                    <legend className="px-1 text-sm font-semibold text-gray-900">{t('columns')}</legend>
                    <div className="grid sm:grid-cols-3 gap-3">
                      {COLUMNS.map((column) => (
                        <div key={column}>
                          <label htmlFor={`v-col-${column}`} className="block text-xs font-medium text-gray-600 mb-1">{t(`column_${column}`)}</label>
                          <select id={`v-col-${column}`} className={input} value={mapping?.[column] ?? ''}
                            onChange={(e) => {
                              const next = { ...(mapping ?? {}) };
                              if (e.target.value) next[column] = e.target.value;
                              else delete next[column];
                              setMapping(next);
                              look({ mapping: next });
                            }}>
                            <option value="">—</option>
                            {preview.headers.map((h: string, i: number) => <option key={`${h}-${i}`} value={h}>{h}</option>)}
                          </select>
                        </div>
                      ))}
                    </div>
                  </fieldset>
                  <label className="flex items-center gap-2 text-sm text-gray-700">
                    <input type="checkbox" checked={includeInfo}
                      onChange={(e) => { setIncludeInfo(e.target.checked); look({ includeInfo: e.target.checked }); }} />
                    {t('includeInfo')}
                  </label>

                  {preview.problem ? (
                    <p role="alert" className="text-sm text-amber-700">{preview.problem}</p>
                  ) : (
                    <div className="space-y-3">
                      <p className="text-sm font-medium text-gray-900">
                        {t('willImport', { rows: preview.rows, created: preview.created, existing: preview.existing, reopened: preview.reopened })}
                      </p>
                      {(preview.skippedInfo > 0 || preview.repeated > 0) && (
                        <p className="text-xs text-gray-500">{t('leftOut', { info: preview.skippedInfo, repeated: preview.repeated })}</p>
                      )}
                      {preview.invalidCount > 0 && (
                        <div className="text-xs text-amber-700">
                          <p>{t('invalidRows', { count: preview.invalidCount })}</p>
                          <ul className="list-disc pl-5">
                            {preview.invalid.slice(0, 5).map((r: any) => <li key={r.line}>{t('line', { line: r.line })}: {r.reason}</li>)}
                          </ul>
                        </div>
                      )}
                      {preview.sample.length > 0 && (
                        <div className="overflow-x-auto border rounded-lg">
                          <table className="w-full text-xs">
                            <thead className="bg-gray-50 text-gray-500">
                              <tr>
                                {['titleField', 'asset', 'severity', 'cvss', 'discoveredAt'].map((k) => <th key={k} className="text-left px-3 py-2 font-medium">{t(k)}</th>)}
                              </tr>
                            </thead>
                            <tbody>
                              {preview.sample.map((f: any, i: number) => (
                                <tr key={i} className="border-t">
                                  <td className="px-3 py-2 break-words">{f.title}</td>
                                  <td className="px-3 py-2">{f.asset}{f.port ? `:${f.port}` : ''}</td>
                                  <td className="px-3 py-2"><Badge className={SEVERITY_STYLES[f.severity]}>{t(`severity_${f.severity}`)}</Badge></td>
                                  <td className="px-3 py-2">{f.cvssScore ?? '—'}</td>
                                  <td className="px-3 py-2">{String(f.discoveredAt).slice(0, 10).split('-').reverse().join('/')}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={onClose} className={secondary}>{t('cancel')}</button>
                <button type="button" onClick={confirmImport} disabled={busy || !preview || !!preview.problem || nothing} className={primary}>
                  {busy ? t('loading') : t('importNow')}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
