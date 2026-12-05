'use client';

// Advanced Reporting: saved reports and the builder (indicators, lists, filters, order, comparison).
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ArrowDown, ArrowUp, Edit2, Plus, Trash2, X } from 'lucide-react';
import { reportsApi } from '@/lib/api';
import { errorMessage } from '@/lib/download';
import {
  AdvancedAddonNotice, IndicatorCards, card, dayLabel, input, primary, secondary,
  type Definition, type Features, type ReportConfig, type SectionConfig,
} from './advanced';

const empty: ReportConfig = { indicators: [], sections: [], compare: 'month' };

function move<T>(list: T[], at: number, by: number): T[] {
  const to = at + by;
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[at], next[to]] = [next[to], next[at]];
  return next;
}

function OrderButtons({ name, first, last, onUp, onDown, onRemove }: {
  name: string; first: boolean; last: boolean; onUp: () => void; onDown: () => void; onRemove: () => void;
}) {
  const t = useTranslations('reportsAdvanced');
  const button = 'p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30';
  return (
    <span className="flex items-center">
      <button type="button" className={button} disabled={first} onClick={onUp} aria-label={t('moveUp', { name })}><ArrowUp className="w-3.5 h-3.5" /></button>
      <button type="button" className={button} disabled={last} onClick={onDown} aria-label={t('moveDown', { name })}><ArrowDown className="w-3.5 h-3.5" /></button>
      <button type="button" className={button} onClick={onRemove} aria-label={t('removeItem', { name })}><X className="w-3.5 h-3.5" /></button>
    </span>
  );
}

export function ReportBuilder({ features, language, canWrite, onGenerated }: {
  features: Features;
  /** The language the files are written in. */
  language: string;
  canWrite: boolean;
  onGenerated: (report: { id: string }) => void;
}) {
  const t = useTranslations('reportsAdvanced');
  const qc = useQueryClient();
  const [editing, setEditing] = useState<{ id: string | null; name: string; config: ReportConfig } | null>(null);
  const [preview, setPreview] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { addon } = features;

  const { data: definitions = [] } = useQuery<Definition[]>({
    queryKey: ['report-definitions'],
    queryFn: () => reportsApi.definitions().then((r) => r.data),
  });

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try { await action(); }
    catch (e) { setError((await errorMessage(e)) ?? t('actionError')); }
    finally { setBusy(false); }
  }

  const close = () => { setEditing(null); setPreview(null); setError(null); };
  const open = (d: Definition | null) => {
    setEditing(d ? { id: d.id, name: d.name, config: d.config } : { id: null, name: '', config: empty });
    setPreview(null);
    setError(null);
    setMessage(null);
  };
  const change = (config: Partial<ReportConfig>) => {
    setEditing((e) => e && { ...e, config: { ...e.config, ...config } });
    setPreview(null);
  };
  const changeSection = (at: number, patch: Partial<SectionConfig>) =>
    change({ sections: editing!.config.sections.map((s, i) => (i === at ? { ...s, ...patch } : s)) });

  const save = () => run(async () => {
    const data = { name: editing!.name, config: editing!.config };
    if (editing!.id) await reportsApi.updateDefinition(editing!.id, data);
    else await reportsApi.createDefinition(data);
    await qc.invalidateQueries({ queryKey: ['report-definitions'] });
    setEditing(null);
    setPreview(null);
    setMessage(t('saved'));
  });

  const generate = (d: Definition, format: 'PDF' | 'EXCEL') => run(async () => {
    const { data } = await reportsApi.generateDefinition(d.id, format, language);
    onGenerated(data);
    setMessage(t('generating', { name: d.name }));
  });

  const remove = (d: Definition) => {
    if (!window.confirm(t('removeConfirm', { name: d.name }))) return;
    run(async () => {
      await reportsApi.removeDefinition(d.id);
      await qc.invalidateQueries({ queryKey: ['report-definitions'] });
      await qc.invalidateQueries({ queryKey: ['report-schedules'] });
    });
  };

  const config = editing?.config;
  const freeIndicators = config ? features.indicators.filter((i) => !config.indicators.includes(i.key)) : [];
  const freeSections = config ? features.sections.filter((s) => !config.sections.some((x) => x.key === s.key)) : [];
  const complete = !!editing?.name.trim() && !!config && (config.indicators.length > 0 || config.sections.length > 0);

  return (
    <div className="space-y-4">
      {!addon && <AdvancedAddonNotice />}
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700">{message}</p>}

      {!editing && (addon || definitions.length > 0) && (
        <div className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h3 className="font-semibold text-gray-900">{t('savedTitle')}</h3>
            {addon && canWrite && (
              <button type="button" onClick={() => open(null)} className={`${primary} inline-flex items-center gap-1.5`}>
                <Plus className="w-4 h-4" /> {t('newReport')}
              </button>
            )}
          </div>
          {definitions.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-6">{t('noSaved')}</p>
          ) : (
            <ul className="space-y-2">
              {definitions.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-gray-100">
                  <div>
                    <p className="text-sm font-medium text-gray-900">{d.name}</p>
                    <p className="text-xs text-gray-500">
                      {t('summary', { indicators: d.config.indicators.length, sections: d.config.sections.length })}
                      {' · '}{t(`cmp_${d.config.compare}`)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {addon && canWrite && (
                      <>
                        <button type="button" disabled={busy} onClick={() => generate(d, 'PDF')} className={secondary}>PDF</button>
                        <button type="button" disabled={busy} onClick={() => generate(d, 'EXCEL')} className={secondary}>Excel</button>
                        <button type="button" onClick={() => open(d)} aria-label={t('editItem', { name: d.name })}
                          className="p-2 rounded-lg text-gray-400 hover:bg-blue-50 hover:text-blue-600"><Edit2 className="w-4 h-4" /></button>
                      </>
                    )}
                    {canWrite && (
                      <button type="button" disabled={busy} onClick={() => remove(d)} aria-label={t('removeItem', { name: d.name })}
                        className="p-2 rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {editing && config && (
        <div className={`${card} space-y-6`}>
          <div className="grid md:grid-cols-3 gap-3">
            <label className="md:col-span-2 text-sm font-medium text-gray-700">
              {t('name')}
              <input className={`${input} w-full mt-1`} value={editing.name} maxLength={200} placeholder={t('namePlaceholder')}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
            </label>
            <label className="text-sm font-medium text-gray-700">
              {t('compare')}
              <select className={`${input} w-full mt-1`} value={config.compare} onChange={(e) => change({ compare: e.target.value })}>
                {features.comparisons.map((c) => <option key={c} value={c}>{t(`cmp_${c}`)}</option>)}
              </select>
            </label>
          </div>

          <section>
            <h4 className="text-sm font-semibold text-gray-900">{t('indicators')}</h4>
            <p className="text-xs text-gray-500 mb-2">{t('orderHelp')}</p>
            <ul className="space-y-1 mb-2">
              {config.indicators.map((key, at) => (
                <li key={key} className="flex items-center justify-between rounded-lg border border-gray-100 px-3 py-1">
                  <span className="text-sm text-gray-800">{t(`ind_${key}`)}</span>
                  <OrderButtons name={t(`ind_${key}`)} first={at === 0} last={at === config.indicators.length - 1}
                    onUp={() => change({ indicators: move(config.indicators, at, -1) })}
                    onDown={() => change({ indicators: move(config.indicators, at, 1) })}
                    onRemove={() => change({ indicators: config.indicators.filter((k) => k !== key) })} />
                </li>
              ))}
            </ul>
            {freeIndicators.length > 0 && (
              <div className="flex flex-wrap gap-2">
                <select className={input} value="" aria-label={t('addIndicator')}
                  onChange={(e) => e.target.value && change({ indicators: [...config.indicators, e.target.value] })}>
                  <option value="">{t('addIndicator')}</option>
                  {freeIndicators.map((i) => <option key={i.key} value={i.key}>{t(`ind_${i.key}`)}</option>)}
                </select>
                <button type="button" className={secondary}
                  onClick={() => change({ indicators: [...config.indicators, ...freeIndicators.map((i) => i.key)] })}>
                  {t('addAll')}
                </button>
              </div>
            )}
          </section>

          <section>
            <h4 className="text-sm font-semibold text-gray-900 mb-2">{t('lists')}</h4>
            <div className="space-y-3 mb-2">
              {config.sections.map((s, at) => {
                const spec = features.sections.find((x) => x.key === s.key)!;
                const name = t(`sec_${s.key}`);
                return (
                  <fieldset key={s.key} className="rounded-xl border border-gray-200 p-3">
                    <legend className="sr-only">{name}</legend>
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-gray-900">{name}</span>
                      <OrderButtons name={name} first={at === 0} last={at === config.sections.length - 1}
                        onUp={() => change({ sections: move(config.sections, at, -1) })}
                        onDown={() => change({ sections: move(config.sections, at, 1) })}
                        onRemove={() => change({ sections: config.sections.filter((_, i) => i !== at) })} />
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2">
                      <span className="text-xs text-gray-500">{t('states')}</span>
                      {spec.statuses.map((status) => (
                        <label key={status} className="flex items-center gap-1 text-xs text-gray-700">
                          <input type="checkbox" checked={s.statuses.includes(status)}
                            onChange={(e) => changeSection(at, { statuses: e.target.checked ? [...s.statuses, status] : s.statuses.filter((x) => x !== status) })} />
                          {t(`st_${status}`)}
                        </label>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-end gap-2 mt-3">
                      {spec.byProject && (
                        <label className="text-xs text-gray-500">
                          {t('project')}
                          <select className={`${input} block mt-1`} value={s.projectId ?? ''} onChange={(e) => changeSection(at, { projectId: e.target.value || null })}>
                            <option value="">{t('allProjects')}</option>
                            {features.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                          </select>
                        </label>
                      )}
                      <label className="text-xs text-gray-500">
                        {t('sortBy')}
                        <select className={`${input} block mt-1`} value={s.sort} onChange={(e) => changeSection(at, { sort: e.target.value })}>
                          {spec.sorts.map((sort) => <option key={sort} value={sort}>{t(`sort_${sort}`)}</option>)}
                        </select>
                      </label>
                      <label className="text-xs text-gray-500">
                        {t('direction')}
                        <select className={`${input} block mt-1`} value={s.direction} onChange={(e) => changeSection(at, { direction: e.target.value as 'asc' | 'desc' })}>
                          <option value="asc">{t('asc')}</option>
                          <option value="desc">{t('desc')}</option>
                        </select>
                      </label>
                      <label className="text-xs text-gray-500">
                        {t('maxRows')}
                        <input type="number" min={1} max={features.maxRows} className={`${input} block mt-1 w-24`} value={s.limit || ''}
                          onChange={(e) => changeSection(at, { limit: Number(e.target.value) })} />
                      </label>
                    </div>
                  </fieldset>
                );
              })}
            </div>
            {freeSections.length > 0 && (
              <select className={input} value="" aria-label={t('addList')}
                onChange={(e) => {
                  const spec = features.sections.find((x) => x.key === e.target.value);
                  if (spec) change({ sections: [...config.sections, { key: spec.key, statuses: [], projectId: null, sort: spec.sorts[0], direction: spec.sorts[0] === 'score' || spec.sorts[0] === 'severity' ? 'desc' : 'asc', limit: 100 }] });
                }}>
                <option value="">{t('addList')}</option>
                {freeSections.map((s) => <option key={s.key} value={s.key}>{t(`sec_${s.key}`)}</option>)}
              </select>
            )}
          </section>

          <div className="flex flex-wrap gap-2 border-t pt-4">
            <button type="button" className={primary} disabled={busy || !complete} onClick={save}>{t('save')}</button>
            <button type="button" className={secondary} disabled={busy || !config.indicators.length && !config.sections.length}
              onClick={() => run(async () => setPreview((await reportsApi.previewDefinition(config)).data))}>
              {t('preview')}
            </button>
            <button type="button" className={secondary} onClick={close}>{t('cancel')}</button>
          </div>
        </div>
      )}

      {editing && preview && (
        <div className={`${card} space-y-5`} aria-live="polite">
          <h3 className="font-semibold text-gray-900">{t('previewTitle')}</h3>
          {preview.compare !== 'none' && (
            <p className="text-xs text-gray-500">
              {preview.comparedWith ? t('comparedWith', { date: dayLabel(preview.comparedWith) }) : t('noHistory')}
            </p>
          )}
          <IndicatorCards indicators={preview.indicators} />
          {preview.sections.map((s: any) => (
            <section key={s.key}>
              <h4 className="text-sm font-semibold text-gray-900 mb-2">
                {t(`sec_${s.key}`)} <span className="font-normal text-gray-500">({t('rowsOf', { shown: s.rows.length, total: s.total })})</span>
              </h4>
              {s.rows.length === 0 ? (
                <p className="text-sm text-gray-400">{t('noRows')}</p>
              ) : (
                <div className="overflow-x-auto border border-gray-100 rounded-lg">
                  <table className="w-full text-xs">
                    <thead className="bg-gray-50 text-gray-600">
                      <tr>{s.columns.map((c: string) => <th key={c} className="text-left font-medium px-3 py-2">{c}</th>)}</tr>
                    </thead>
                    <tbody>
                      {s.rows.slice(0, 20).map((row: string[], i: number) => (
                        <tr key={i} className="border-t">{row.map((cell, j) => <td key={j} className="px-3 py-1.5 text-gray-800">{cell}</td>)}</tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {s.rows.length > 20 && <p className="text-xs text-gray-400 mt-1">{t('previewCut')}</p>}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
