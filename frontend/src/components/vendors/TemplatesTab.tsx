'use client';

// The organisation's questionnaire templates: start from the standard one or from scratch.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Copy, Edit2, Eye, Plus, Trash2, X } from 'lucide-react';
import { vendorQuestionnaireApi } from '@/lib/api';
import { useVendorAddon, VendorAddonNotice } from './VendorAddon';
import { usePermissions } from '@/hooks/use-permissions';

type QType = 'yesno' | 'select' | 'multiselect' | 'text' | 'textarea';
interface DraftQuestion {
  key?: string;
  label: string;
  type: QType;
  // i18n-ignore
  favourable?: '' | 'Sim' | 'Não';
  weight?: number;
  options?: string[];
  points?: Record<string, number>;
  /** one option per line, "Option = points" */
  optionsText?: string;
}
interface DraftSection { key?: string; label: string; questions: DraftQuestion[] }
interface Draft { id?: string; name: string; description: string; sections: DraftSection[]; readOnly?: boolean }

const TYPES: QType[] = ['yesno', 'select', 'multiselect', 'text', 'textarea'];
const emptyQuestion = (): DraftQuestion => ({ label: '', type: 'yesno', favourable: 'Sim', weight: 1 });
const emptySection = (): DraftSection => ({ label: '', questions: [emptyQuestion()] });
const input = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-50';

const optionsToText = (q: DraftQuestion) =>
  (q.options ?? []).map((o) => (q.points?.[o] === undefined ? o : `${o} = ${q.points[o]}`)).join('\n');

function textToOptions(value: string) {
  const options: string[] = [];
  const points: Record<string, number> = {};
  for (const line of value.split('\n')) {
    const match = /^(.*?)\s*=\s*(\d{1,3})\s*$/.exec(line);
    const option = (match ? match[1] : line).trim();
    if (!option) continue;
    options.push(option);
    if (match) points[option] = Number(match[2]);
  }
  return { options, points };
}

const toDraft = (tpl: any, copy: boolean, copyName: (n: string) => string): Draft => ({
  id: copy ? undefined : tpl.id,
  name: copy ? copyName(tpl.name) : tpl.name,
  description: tpl.description ?? '',
  readOnly: !copy && tpl.readOnly,
  sections: tpl.sections.map((s: any) => ({
    ...s,
    questions: s.questions.map((q: any) => ({ ...q, favourable: q.favourable ?? '', weight: q.weight ?? 1, optionsText: optionsToText(q) })),
  })),
});

function TemplateEditor({ initial, onClose }: { initial: Draft; onClose: () => void }) {
  const t = useTranslations('vendors.q');
  const qc = useQueryClient();
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const ro = !!draft.readOnly;

  const setSection = (i: number, patch: Partial<DraftSection>) =>
    setDraft((d) => ({ ...d, sections: d.sections.map((s, n) => (n === i ? { ...s, ...patch } : s)) }));
  const setQuestion = (i: number, j: number, patch: Partial<DraftQuestion>) =>
    setSection(i, { questions: draft.sections[i].questions.map((q, n) => (n === j ? { ...q, ...patch } : q)) });

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        name: draft.name,
        description: draft.description,
        sections: draft.sections.map((s) => ({
          key: s.key,
          label: s.label,
          questions: s.questions.map((q) => {
            const choice = q.type === 'select' || q.type === 'multiselect';
            return {
              key: q.key,
              label: q.label,
              type: q.type,
              weight: q.weight,
              ...(q.type === 'yesno' && q.favourable && { favourable: q.favourable }),
              ...(choice && textToOptions(q.optionsText ?? '')),
            };
          }),
        })),
      };
      if (draft.id) await vendorQuestionnaireApi.updateTemplate(draft.id, payload);
      else await vendorQuestionnaireApi.createTemplate(payload);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['vendor-templates'] });
      onClose();
    },
    onError: (e: any) => {
      const message = e?.response?.data?.message;
      setError(Array.isArray(message) ? message.join('; ') : message ?? t('actionError'));
    },
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <form onSubmit={(e) => { e.preventDefault(); setError(null); save.mutate(); }} role="dialog" aria-modal="true"
        className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b">
          <h2 className="text-lg font-bold text-gray-900">{ro ? draft.name : draft.id ? t('editTemplate') : t('newTemplate')}</h2>
          <button type="button" onClick={onClose} aria-label={t('close')}><X className="w-5 h-5 text-gray-400" /></button>
        </div>

        <fieldset disabled={ro} className="p-5 space-y-4 overflow-y-auto">
          <label className="block text-sm font-medium text-gray-700">{t('templateName')}
            <input required value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={`${input} mt-1`} />
          </label>
          <label className="block text-sm font-medium text-gray-700">{t('templateDescription')}
            <input value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} className={`${input} mt-1`} />
          </label>
          <p className="text-xs text-gray-500">{t('scoringHelp')}</p>

          {draft.sections.map((s, i) => (
            <div key={i} className="border border-gray-200 rounded-xl p-4 space-y-3">
              <div className="flex gap-2">
                <input required aria-label={t('sectionTitle')} placeholder={t('sectionTitle')} value={s.label}
                  onChange={(e) => setSection(i, { label: e.target.value })} className={`${input} font-semibold`} />
                {!ro && draft.sections.length > 1 && (
                  <button type="button" aria-label={t('removeSection')} title={t('removeSection')}
                    onClick={() => setDraft({ ...draft, sections: draft.sections.filter((_, n) => n !== i) })}
                    className="p-2 text-gray-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
                )}
              </div>

              {s.questions.map((q, j) => (
                <div key={j} className="bg-gray-50 rounded-lg p-3 space-y-2">
                  <div className="flex gap-2">
                    <input required aria-label={t('questionText')} placeholder={t('questionText')} value={q.label}
                      onChange={(e) => setQuestion(i, j, { label: e.target.value })} className={input} />
                    {!ro && s.questions.length > 1 && (
                      <button type="button" aria-label={t('removeQuestion')} title={t('removeQuestion')}
                        onClick={() => setSection(i, { questions: s.questions.filter((_, n) => n !== j) })}
                        className="p-2 text-gray-400 hover:text-red-600"><X className="w-4 h-4" /></button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <select aria-label={t('answerType')} value={q.type} onChange={(e) => setQuestion(i, j, { type: e.target.value as QType })}
                      className="border border-gray-300 rounded-lg px-2 py-1.5 text-sm">
                      {TYPES.map((type) => <option key={type} value={type}>{t(`type.${type}`)}</option>)}
                    </select>
                    {q.type === 'yesno' && (
                      <select aria-label={t('favourable')} value={q.favourable ?? ''} onChange={(e) => setQuestion(i, j, { favourable: e.target.value as any })}
                        className="border border-gray-300 rounded-lg px-2 py-1.5 text-sm">
                        <option value="Sim">{t('goodYes')}</option>
                        {/* i18n-ignore */}
                        <option value="Não">{t('goodNo')}</option>
                        <option value="">{t('noScore')}</option>
                      </select>
                    )}
                    {(q.type === 'yesno' ? !!q.favourable : q.type === 'select' || q.type === 'multiselect') && (
                      <select aria-label={t('weight')} value={q.weight ?? 1} onChange={(e) => setQuestion(i, j, { weight: Number(e.target.value) })}
                        className="border border-gray-300 rounded-lg px-2 py-1.5 text-sm">
                        <option value={1}>{t('weightNormal')}</option>
                        <option value={2}>{t('weightHigh')}</option>
                        <option value={3}>{t('weightCritical')}</option>
                      </select>
                    )}
                  </div>
                  {(q.type === 'select' || q.type === 'multiselect') && (
                    <label className="block text-xs text-gray-500">{t('optionsHelp')}
                      <textarea required rows={4} value={q.optionsText ?? ''} onChange={(e) => setQuestion(i, j, { optionsText: e.target.value })}
                        className={`${input} mt-1 font-mono`} />
                    </label>
                  )}
                </div>
              ))}
              {!ro && (
                <button type="button" onClick={() => setSection(i, { questions: [...s.questions, emptyQuestion()] })}
                  className="text-sm text-blue-600 hover:underline inline-flex items-center gap-1">
                  <Plus className="w-3.5 h-3.5" /> {t('addQuestion')}
                </button>
              )}
            </div>
          ))}
          {!ro && (
            <button type="button" onClick={() => setDraft({ ...draft, sections: [...draft.sections, emptySection()] })}
              className="text-sm text-blue-600 hover:underline inline-flex items-center gap-1">
              <Plus className="w-3.5 h-3.5" /> {t('addSection')}
            </button>
          )}
        </fieldset>

        <div className="p-4 border-t flex items-center justify-end gap-3">
          {error && <p role="alert" className="mr-auto text-sm text-red-600">{error}</p>}
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">{t('close')}</button>
          {!ro && (
            <button type="submit" disabled={save.isPending} className="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">
              {t('saveTemplate')}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

export function TemplatesTab() {
  const t = useTranslations('vendors.q');
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Draft | null>(null);
  const { data: templates = [], isLoading } = useQuery<any[]>({
    queryKey: ['vendor-templates'],
    queryFn: () => vendorQuestionnaireApi.templates().then((r) => r.data),
  });
  const remove = useMutation({
    mutationFn: (id: string) => vendorQuestionnaireApi.removeTemplate(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['vendor-templates'] }),
  });
  const copyName = (name: string) => t('copyOf', { name });
  const addon = useVendorAddon();
  const canWrite = usePermissions().can('vendors', 2);
  // Without the add-on, or without permission to write, templates are only for reading.
  const canEdit = !!addon && canWrite;

  return (
    <div className="space-y-4">
      {addon === false && <VendorAddonNotice />}

      {canEdit && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-gray-500">{t('templatesIntro')}</p>
          <button type="button" onClick={() => setEditing({ name: '', description: '', sections: [emptySection()] })}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium">
            <Plus className="w-4 h-4" /> {t('newTemplate')}
          </button>
        </div>
      )}

      {isLoading && <p className="text-sm text-gray-400">…</p>}

      <div className="grid gap-3 md:grid-cols-2">
        {templates.map((tpl) => (
          <div key={tpl.id} className="bg-white border border-gray-100 shadow-sm rounded-xl p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-gray-900 truncate">{tpl.name}</p>
                <p className="text-xs text-gray-500">
                  {t('templateSize', { sections: tpl.sections.length, questions: tpl.sections.reduce((n: number, s: any) => n + s.questions.length, 0) })}
                </p>
                {tpl.description && <p className="text-sm text-gray-600 mt-1">{tpl.description}</p>}
              </div>
              <div className="flex gap-1">
                <button type="button" aria-label={tpl.readOnly || !canEdit ? t('view') : t('editTemplate')} title={tpl.readOnly || !canEdit ? t('view') : t('editTemplate')}
                  onClick={() => setEditing(toDraft({ ...tpl, readOnly: tpl.readOnly || !canEdit }, false, copyName))} className="p-1.5 text-gray-400 hover:text-blue-600">
                  {tpl.readOnly || !canEdit ? <Eye className="w-4 h-4" /> : <Edit2 className="w-4 h-4" />}
                </button>
                {canEdit && (
                  <button type="button" aria-label={t('duplicate')} title={t('duplicate')} onClick={() => setEditing(toDraft(tpl, true, copyName))}
                    className="p-1.5 text-gray-400 hover:text-blue-600"><Copy className="w-4 h-4" /></button>
                )}
                {canWrite && !tpl.readOnly && (
                  <button type="button" aria-label={t('deleteTemplate')} title={t('deleteTemplate')}
                    onClick={() => { if (confirm(t('deleteTemplateConfirm', { name: tpl.name }))) remove.mutate(tpl.id); }}
                    className="p-1.5 text-gray-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {editing && <TemplateEditor initial={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
