'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Loader2, Plus, Trash2, X } from 'lucide-react';
import { automationApi } from '@/lib/api';
import { Action, ConditionDef, Draft, newAction, Options, personName, Rule, toFormAction, TriggerDef } from './types';
import { useOptionLabel } from './labels';

const FIELD = 'w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30';
const LABEL = 'text-xs font-semibold text-gray-500 block mb-1';
const MAX_ACTIONS = 10;
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const RAG = ['RED', 'AMBER', 'GREEN'];

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className={LABEL}>{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-gray-400 mt-1">{hint}</span>}
    </label>
  );
}

function CheckList({ label, items, selected, onChange }: {
  label: string; items: { id: string; name: string }[]; selected: string[]; onChange: (ids: string[]) => void;
}) {
  return (
    <fieldset>
      <legend className={LABEL}>{label}</legend>
      <div className="max-h-32 overflow-y-auto border border-gray-200 rounded-xl p-2 grid sm:grid-cols-2 gap-1 bg-white">
        {items.map(item => (
          <label key={item.id} className="flex items-center gap-2 text-xs text-gray-700">
            <input type="checkbox" checked={selected.includes(item.id)}
              onChange={e => onChange(e.target.checked ? [...selected, item.id] : selected.filter(x => x !== item.id))} />
            <span className="truncate">{item.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ConditionField({ def, value, onChange, options }: {
  def: ConditionDef; value: any; onChange: (v: any) => void; options: Options;
}) {
  const t = useTranslations('automationRules');
  const label = useOptionLabel();
  const name = t(`cond_${def.field}`);

  if (def.kind === 'multi') {
    return (
      <CheckList label={name} items={(def.options ?? []).map(v => ({ id: v, name: label(def.field, v) }))}
        selected={value ?? []} onChange={onChange} />
    );
  }
  if (def.kind === 'enum' || def.kind === 'project' || def.kind === 'form') {
    const items = def.kind === 'project' ? options.projects.map(p => ({ id: p.id, name: p.name }))
      : def.kind === 'form' ? options.forms.map(f => ({ id: f.id, name: f.title }))
      : (def.options ?? []).map(v => ({ id: v, name: label(def.field, v) }));
    return (
      <Field label={name}>
        <select className={FIELD} value={value ?? ''} onChange={e => onChange(e.target.value)}>
          <option value="">{t('any')}</option>
          {items.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
        </select>
      </Field>
    );
  }
  return (
    <Field label={name} hint={def.default !== undefined ? t('defaultValue', { value: def.default }) : undefined}>
      <input className={FIELD} type={def.kind === 'int' ? 'number' : 'text'} min={def.min} max={def.max}
        maxLength={def.kind === 'text' ? 200 : undefined}
        value={value ?? ''} onChange={e => onChange(e.target.value)} />
    </Field>
  );
}

function ActionFields({ action, def, trigger, options, onChange }: {
  action: Action; def: TriggerDef; trigger: string; options: Options; onChange: (params: Record<string, any>) => void;
}) {
  const t = useTranslations('automationRules');
  const label = useOptionLabel();
  const p = action.params;
  const set = (key: string, value: any) => onChange({ ...p, [key]: value });
  const people = options.people.map(x => ({ id: x.id, name: personName(x) }));
  const projects = options.projects.map(x => <option key={x.id} value={x.id}>{x.name}</option>);
  const ownerLabel = trigger === 'APPROVAL_RESOLVED' ? t('requester') : t('recordOwner');

  switch (action.type) {
    case 'CREATE_TASK':
      return (
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label={t('project')}>
            <select className={FIELD} value={p.projectId} onChange={e => set('projectId', e.target.value)}>
              <option value="">{t('choose')}</option>{projects}
            </select>
          </Field>
          <Field label={t('taskTitle')} hint={trigger === 'MANUAL' ? undefined : t('titleHint')}>
            <input className={FIELD} maxLength={150} value={p.title} onChange={e => set('title', e.target.value)} placeholder={t('taskPlaceholder')} />
          </Field>
          <Field label={t('priority')}>
            <select className={FIELD} value={p.priority} onChange={e => set('priority', e.target.value)}>
              {PRIORITIES.map(v => <option key={v} value={v}>{label('priority', v)}</option>)}
            </select>
          </Field>
          <Field label={t('dueInDays')}>
            <input className={FIELD} type="number" min={0} max={365} value={p.dueInDays} onChange={e => set('dueInDays', e.target.value)} />
          </Field>
          <Field label={t('assignee')}>
            <select className={FIELD} value={p.assignee ?? ''} onChange={e => set('assignee', e.target.value)}>
              <option value="">{t('nobody')}</option>
              {def.hasOwner && <option value="owner">{ownerLabel}</option>}
              {people.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </Field>
          <Field label={t('details')}>
            <input className={FIELD} maxLength={2000} value={p.description ?? ''} onChange={e => set('description', e.target.value)} />
          </Field>
        </div>
      );
    case 'SEND_NOTIFICATION':
      return (
        <div className="space-y-3">
          <Field label={t('notificationTitle')} hint={t('notificationTitleHint')}>
            <input className={FIELD} maxLength={150} value={p.title ?? ''} onChange={e => set('title', e.target.value)} />
          </Field>
          <Field label={t('notificationMessage')}>
            <textarea className={FIELD} rows={2} maxLength={1000} value={p.message} onChange={e => set('message', e.target.value)} placeholder={t('notificationPlaceholder')} />
          </Field>
          {def.hasOwner && (
            <label className="flex items-center gap-2 text-xs text-gray-700">
              <input type="checkbox" checked={!!p.recordOwner} onChange={e => set('recordOwner', e.target.checked)} />
              {ownerLabel}
            </label>
          )}
          <CheckList label={t('toRoles')} items={options.roles.map(r => ({ id: r, name: label('role', r) }))}
            selected={p.roles} onChange={v => set('roles', v)} />
          <CheckList label={t('toPeople')} items={people} selected={p.userIds} onChange={v => set('userIds', v)} />
          <p className="text-[11px] text-gray-400">{t('preferencesHint')}</p>
        </div>
      );
    case 'UPDATE_RAG_STATUS':
      return (
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label={t('ragStatus')}>
            <select className={FIELD} value={p.status} onChange={e => set('status', e.target.value)}>
              {RAG.map(v => <option key={v} value={v}>{label('rag', v)}</option>)}
            </select>
          </Field>
          <Field label={t('project')} hint={t('ragHint')}>
            <select className={FIELD} value={p.projectId ?? ''} onChange={e => set('projectId', e.target.value)}>
              <option value="">{def.hasProject ? t('recordProject') : t('choose')}</option>{projects}
            </select>
          </Field>
        </div>
      );
    case 'ASSIGN_USER':
      return (
        <div className="space-y-2">
          <Field label={t('personToAssign')}>
            <select className={FIELD} value={p.userId} onChange={e => set('userId', e.target.value)}>
              <option value="">{t('choose')}</option>
              {people.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </Field>
          <label className="flex items-center gap-2 text-xs text-gray-700">
            <input type="checkbox" checked={!!p.overwrite} onChange={e => set('overwrite', e.target.checked)} />
            {t('overwrite')}
          </label>
        </div>
      );
    case 'CREATE_APPROVAL':
      return (
        <div className="space-y-3">
          <Field label={t('approvalTitle')} hint={t('titleHint')}>
            <input className={FIELD} maxLength={150} value={p.title} onChange={e => set('title', e.target.value)} />
          </Field>
          <CheckList label={t('approvers')} items={people} selected={p.approverIds} onChange={v => set('approverIds', v)} />
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label={t('threshold')}>
              <input className={FIELD} type="number" min={1} max={20} value={p.threshold} onChange={e => set('threshold', e.target.value)} />
            </Field>
            <Field label={t('dueInDaysOptional')}>
              <input className={FIELD} type="number" min={0} max={365} value={p.dueInDays ?? ''} onChange={e => set('dueInDays', e.target.value)} />
            </Field>
          </div>
        </div>
      );
    default:
      return null;
  }
}

/** The conditions as the API takes them: empty fields are no condition. */
const toConditions = (def: TriggerDef, values: Record<string, any>) => def.conditions
  .filter(c => {
    const v = values[c.field];
    return v !== undefined && v !== '' && !(Array.isArray(v) && !v.length);
  })
  .map(c => ({ field: c.field, operator: c.operator, value: c.kind === 'int' ? Number(values[c.field]) : values[c.field] }));

/** "There are N records that already meet this" with the choice of acting on them too. */
export function ExistingRecords({ trigger, conditions, include, onInclude }: {
  trigger: string; conditions: unknown[]; include: boolean; onInclude: (v: boolean) => void;
}) {
  const t = useTranslations('automationRules');
  const { data } = useQuery({
    queryKey: ['automation-preview', trigger, JSON.stringify(conditions)],
    queryFn: () => automationApi.preview({ trigger, conditions }).then(r => r.data as { count: number | null }),
    retry: false,
  });
  if (data?.count === null || data?.count === undefined) return null;
  return (
    <div className="bg-amber-50 border border-amber-100 rounded-xl p-3 space-y-2">
      <p className="text-xs text-amber-800">{t('existingCount', { count: data.count })}</p>
      {data.count > 0 && (
        <label className="flex items-start gap-2 text-xs text-amber-900">
          <input type="checkbox" className="mt-0.5" checked={include} onChange={e => onInclude(e.target.checked)} />
          {t('includeExisting')}
        </label>
      )}
    </div>
  );
}

export function RuleForm({ rule, draft, options, onClose }: {
  rule?: Rule; draft?: Draft; options: Options; onClose: () => void;
}) {
  const qc = useQueryClient();
  const t = useTranslations('automationRules');
  const start = rule ?? draft;
  const [name, setName] = useState(start?.name ?? '');
  const [description, setDescription] = useState(start?.description ?? '');
  const [trigger, setTrigger] = useState(start?.trigger ?? 'TASK_OVERDUE');
  const def = options.triggers[trigger];
  const [values, setValues] = useState<Record<string, any>>(
    () => Object.fromEntries((start?.conditions ?? []).map(c => [c.field, c.value])),
  );
  const [actions, setActions] = useState<Action[]>(() => {
    const first = options.triggers[start?.trigger ?? 'TASK_OVERDUE'];
    const kept = (start?.actions ?? []).filter(a => first.actions.includes(a.type)).map(toFormAction);
    return kept.length ? kept : [newAction('SEND_NOTIFICATION')];
  });
  const [include, setInclude] = useState(false);

  const conditions = toConditions(def, values);
  const armed = rule?.state === 'ACTIVE';
  const scopeChanged = !!rule && (trigger !== rule.trigger
    || JSON.stringify(conditions) !== JSON.stringify(toConditions(def, Object.fromEntries((rule.conditions ?? []).map(c => [c.field, c.value])))));
  const manual = trigger === 'MANUAL';
  // the question about what already exists only matters when the rule is about to start from now
  const startsNow = !def.event && !manual && (!armed || scopeChanged);

  const changeTrigger = (next: string) => {
    setTrigger(next);
    setValues({});
    setInclude(false);
    const allowed = options.triggers[next];
    // keep what still makes sense, drop what points at a person in charge that the new record does not have
    const kept = actions
      .filter(a => allowed.actions.includes(a.type))
      .map(a => (allowed.hasOwner ? a : {
        type: a.type,
        params: {
          ...a.params,
          ...(a.type === 'SEND_NOTIFICATION' ? { recordOwner: false } : {}),
          ...(a.type === 'CREATE_TASK' && a.params.assignee === 'owner' ? { assignee: '' } : {}),
        },
      }));
    setActions(kept.length ? kept : [newAction('SEND_NOTIFICATION')]);
  };

  const save = useMutation({
    mutationFn: (activate: boolean | undefined) => {
      const data = {
        name,
        description,
        trigger,
        conditions,
        actions,
        ...(activate === undefined ? {} : { isActive: activate }),
        ...(startsNow && include ? { includeExisting: true } : {}),
      };
      return rule ? automationApi.update(rule.id, data) : automationApi.create(data);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['automation-rules'] });
      qc.invalidateQueries({ queryKey: ['automation-summary'] });
      if (rule) qc.invalidateQueries({ queryKey: ['automation-logs', rule.id] });
      onClose();
    },
  });

  const blocked = !name.trim() || save.isPending;
  const primary = 'px-4 py-2 bg-primary text-white text-sm font-semibold rounded-xl disabled:opacity-40 hover:opacity-90 flex items-center gap-1.5';
  const secondary = 'px-4 py-2 border border-gray-200 text-gray-700 text-sm font-semibold rounded-xl disabled:opacity-40 hover:bg-gray-50';

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50 p-4">
      <div role="dialog" aria-modal="true" className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h2 className="text-base font-bold text-gray-800">{rule ? t('editRuleTitle') : t('newRuleTitle')}</h2>
          <button onClick={onClose} aria-label={t('cancel')} className="p-1 hover:bg-gray-100 rounded-lg"><X className="w-4 h-4 text-gray-400" /></button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto">
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label={t('name')}>
              <input className={FIELD} maxLength={200} autoFocus value={name} onChange={e => setName(e.target.value)} placeholder={t('namePlaceholder')} />
            </Field>
            <Field label={t('description')}>
              <input className={FIELD} maxLength={2000} value={description} onChange={e => setDescription(e.target.value)} placeholder={t('descriptionPlaceholder')} />
            </Field>
          </div>

          <section className="space-y-3">
            <Field label={t('trigger')} hint={t(`hint_${trigger}`)}>
              <select className={FIELD} value={trigger} onChange={e => changeTrigger(e.target.value)}>
                {Object.keys(options.triggers).map(k => <option key={k} value={k}>{t(`trigger_${k}`)}</option>)}
              </select>
            </Field>
            {def.conditions.length > 0 && (
              <div className="grid sm:grid-cols-2 gap-3">
                {def.conditions.map(c => (
                  <ConditionField key={`${trigger}-${c.field}`} def={c} options={options} value={values[c.field]}
                    onChange={v => setValues(s => ({ ...s, [c.field]: v }))} />
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <p className="text-sm font-bold text-gray-700">{t('actionsTitle', { count: actions.length })}</p>
            {actions.map((action, i) => (
              <div key={i} className="border border-gray-100 bg-gray-50/50 rounded-xl p-3 space-y-3">
                <div className="flex items-center gap-2">
                  <select className={FIELD} aria-label={t('actionType')} value={action.type}
                    onChange={e => setActions(list => list.map((a, j) => (j === i ? newAction(e.target.value) : a)))}>
                    {def.actions.map(k => <option key={k} value={k}>{t(`action_${k}`)}</option>)}
                  </select>
                  {actions.length > 1 && (
                    <button onClick={() => setActions(list => list.filter((_, j) => j !== i))} title={t('removeAction')}
                      className="p-2 hover:bg-red-50 rounded-lg text-red-400"><Trash2 className="w-4 h-4" /></button>
                  )}
                </div>
                <ActionFields action={action} def={def} trigger={trigger} options={options}
                  onChange={params => setActions(list => list.map((a, j) => (j === i ? { ...a, params } : a)))} />
              </div>
            ))}
            {actions.length < MAX_ACTIONS && (
              <button onClick={() => setActions(list => [...list, newAction(def.actions[0])])}
                className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
                <Plus className="w-3.5 h-3.5" /> {t('addAction')}
              </button>
            )}
          </section>

          {!manual && <p className="text-[11px] text-gray-500">{armed && !scopeChanged ? t('activeSaveNote') : t('activationNote')}</p>}
          {startsNow && <ExistingRecords trigger={trigger} conditions={conditions} include={include} onInclude={setInclude} />}
        </div>

        <div className="flex flex-wrap justify-end gap-2 px-6 py-4 border-t border-gray-100">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-500 hover:text-gray-700">{t('cancel')}</button>
          {!rule && (
            <>
              <button disabled={blocked} onClick={() => save.mutate(false)} className={secondary}>{t('saveInactive')}</button>
              <button disabled={blocked} onClick={() => save.mutate(true)} className={primary}>
                {save.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}{t('createAndActivate')}
              </button>
            </>
          )}
          {rule && armed && (
            <button disabled={blocked} onClick={() => save.mutate(undefined)} className={primary}>
              {save.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}{t('saveChanges')}
            </button>
          )}
          {rule && !armed && (
            <>
              <button disabled={blocked} onClick={() => save.mutate(undefined)} className={secondary}>{t('saveChanges')}</button>
              <button disabled={blocked} onClick={() => save.mutate(true)} className={primary}>
                {save.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}{t('saveAndActivate')}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
