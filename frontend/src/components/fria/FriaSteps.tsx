'use client';

// The questions of art. 27(1), one step at a time.
import { useTranslations } from 'next-intl';
import { Plus, Trash2 } from 'lucide-react';
import {
  AREAS, CONCLUSIONS, DEPLOYERS, FREQUENCIES, FriaOptions, Group, RIGHTS, Risk, help, input, label, newId, secondary,
} from './shared';

export type Form = Record<string, any>;
export interface StepProps {
  form: Form;
  set: (key: string, value: unknown) => void;
  locked: boolean;
}

function Text({ id, name, hint, rows = 4, form, set, locked }: StepProps & { id: string; name: string; hint?: string; rows?: number }) {
  return (
    <div>
      <label htmlFor={`f-${id}`} className={label}>{name}</label>
      <textarea id={`f-${id}`} rows={rows} maxLength={8000} disabled={locked} className={input}
        value={form[id] ?? ''} onChange={(e) => set(id, e.target.value)} />
      {hint && <p className={help}>{hint}</p>}
    </div>
  );
}

function Select({ id, name, values, prefix, form, set, locked }: StepProps & {
  id: string; name: string; values: readonly string[]; prefix: string;
}) {
  const t = useTranslations('fria');
  return (
    <div>
      <label htmlFor={`f-${id}`} className={label}>{name}</label>
      <select id={`f-${id}`} disabled={locked} className={input} value={form[id] ?? ''} onChange={(e) => set(id, e.target.value)}>
        <option value="">{t('none')}</option>
        {values.map((v) => <option key={v} value={v}>{t(`${prefix}_${v}`)}</option>)}
      </select>
    </div>
  );
}

/** The same rule the server applies, to show the answer while the person is still choosing. */
export function applicabilityOf(form: Form): 'REQUIRED' | 'NOT_REQUIRED' | 'UNDETERMINED' {
  if (!form.area) return 'UNDETERMINED';
  if (form.area === 'NOT_ANNEX_III' || form.area === 'H_CRITICAL_INFRA') return 'NOT_REQUIRED';
  if (form.area === 'H_ESSENTIAL_SERVICES' && (form.point5b || form.point5c)) return 'REQUIRED';
  if (!form.deployer) return 'UNDETERMINED';
  return form.deployer === 'OTHER' ? 'NOT_REQUIRED' : 'REQUIRED';
}

export function ScopeStep(props: StepProps & { options: FriaOptions | undefined; record: any; canOwn: boolean }) {
  const { form, set, locked, options, record, canOwn } = props;
  const t = useTranslations('fria');
  const verdict = applicabilityOf(form);
  const systems = options?.systems ?? (record.aiSystem ? [{ ...record.aiSystem, retiredAt: null }] : []);
  const owners = options?.owners ?? (record.owner ? [record.owner] : []);

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="f-title" className={label}>{t('titleField')}</label>
        <input id="f-title" maxLength={300} disabled={locked} className={input} value={form.title} onChange={(e) => set('title', e.target.value)} />
      </div>
      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="f-system" className={label}>{t('aiSystem')}</label>
          <select id="f-system" disabled={locked} className={input} value={form.aiSystemId} onChange={(e) => set('aiSystemId', e.target.value)}>
            <option value="">{t('none')}</option>
            {systems.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="f-owner" className={label}>{t('owner')}</label>
          <select id="f-owner" disabled={!canOwn} className={input} value={form.ownerId} onChange={(e) => set('ownerId', e.target.value)}>
            <option value="">{t('none')}</option>
            {owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </div>
        <Select {...props} id="area" name={t('area')} values={AREAS} prefix="area" />
        <Select {...props} id="deployer" name={t('deployer')} values={DEPLOYERS} prefix="deployer" />
      </div>
      {form.area === 'H_ESSENTIAL_SERVICES' && (
        <fieldset className="space-y-1.5">
          {(['point5b', 'point5c'] as const).map((k) => (
            <label key={k} className="flex items-start gap-2 text-sm text-gray-700">
              <input type="checkbox" className="mt-1" disabled={locked} checked={!!form[k]} onChange={(e) => set(k, e.target.checked)} />
              {t(k)}
            </label>
          ))}
        </fieldset>
      )}
      <p role="status" className={`rounded-lg border px-3 py-2 text-sm ${verdict === 'REQUIRED' ? 'border-blue-200 bg-blue-50 text-blue-800' : 'bg-gray-50 text-gray-700'}`}>
        <span className="font-semibold">{t(`applicability_${verdict}`)}.</span> {t(`applicabilityHelp_${verdict}`)}
      </p>
      <Text {...props} id="reusedAssessments" name={t('reused')} rows={2} />
      {record.version > 1 && <Text {...props} id="reviewReason" name={t('reviewReason')} rows={2} />}
    </div>
  );
}

export function UseStep(props: StepProps) {
  const { form, set, locked } = props;
  const t = useTranslations('fria');
  return (
    <div className="space-y-4">
      <Text {...props} id="process" name={t('process')} hint={t('processHelp')} rows={6} />
      <div className="grid sm:grid-cols-3 gap-4">
        {(['periodStart', 'periodEnd'] as const).map((k) => (
          <div key={k}>
            <label htmlFor={`f-${k}`} className={label}>{t(k)}</label>
            <input id={`f-${k}`} type="date" disabled={locked} className={input} value={form[k] ?? ''} onChange={(e) => set(k, e.target.value)} />
          </div>
        ))}
        <Select {...props} id="frequency" name={t('frequency')} values={FREQUENCIES} prefix="frequency" />
      </div>
      <Text {...props} id="periodNotes" name={t('periodNotes')} rows={2} />
    </div>
  );
}

export function PeopleStep({ form, set, locked }: StepProps) {
  const t = useTranslations('fria');
  const groups: Group[] = form.groups;
  const change = (id: string, patch: Partial<Group>) => set('groups', groups.map((g) => (g.id === id ? { ...g, ...patch } : g)));

  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-600">{t('groupsHelp')}</p>
      {groups.map((g, i) => (
        <fieldset key={g.id} className="border rounded-xl p-4 space-y-3">
          <legend className="px-1 text-sm font-semibold text-gray-900">{t('groupNumber', { n: i + 1 })}</legend>
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor={`f-gn-${g.id}`} className={label}>{t('groupName')}</label>
              <input id={`f-gn-${g.id}`} maxLength={200} disabled={locked} className={input} value={g.name} onChange={(e) => change(g.id, { name: e.target.value })} />
            </div>
            <div>
              <label htmlFor={`f-gs-${g.id}`} className={label}>{t('groupSize')}</label>
              <input id={`f-gs-${g.id}`} maxLength={100} disabled={locked} className={input} value={g.size ?? ''} onChange={(e) => change(g.id, { size: e.target.value })} />
            </div>
          </div>
          <div>
            <label htmlFor={`f-gd-${g.id}`} className={label}>{t('groupDescription')}</label>
            <textarea id={`f-gd-${g.id}`} rows={2} maxLength={2000} disabled={locked} className={input} value={g.description ?? ''} onChange={(e) => change(g.id, { description: e.target.value })} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" disabled={locked} checked={g.vulnerable} onChange={(e) => change(g.id, { vulnerable: e.target.checked })} />
              {t('groupVulnerable')}
            </label>
            {!locked && (
              <button type="button" onClick={() => set('groups', groups.filter((x) => x.id !== g.id))} className="inline-flex items-center gap-1 text-sm text-red-600 hover:underline">
                <Trash2 className="w-4 h-4" /> {t('remove')}
              </button>
            )}
          </div>
        </fieldset>
      ))}
      {!locked && (
        <button type="button" className={`${secondary} inline-flex items-center gap-1.5`}
          onClick={() => set('groups', [...groups, { id: newId('g'), name: '', description: '', size: '', vulnerable: false }])}>
          <Plus className="w-4 h-4" /> {t('addGroup')}
        </button>
      )}
    </div>
  );
}

export function RisksStep(props: StepProps) {
  const { form, set, locked } = props;
  const t = useTranslations('fria');
  const risks: Risk[] = form.risks;
  const groups: Group[] = form.groups;
  const change = (id: string, patch: Partial<Risk>) => set('risks', risks.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const toggle = (list: string[], value: string, on: boolean) => (on ? [...list, value] : list.filter((v) => v !== value));

  const scale = (r: Risk, key: 'likelihood' | 'severity' | 'residualLikelihood' | 'residualSeverity', optional = false) => (
    <div>
      <label htmlFor={`f-${key}-${r.id}`} className="block text-xs font-medium text-gray-600 mb-1">{t(key)}</label>
      <select id={`f-${key}-${r.id}`} disabled={locked} className={input} value={r[key] ?? ''}
        onChange={(e) => change(r.id, { [key]: e.target.value === '' ? null : Number(e.target.value) } as Partial<Risk>)}>
        {optional && <option value="">{t('none')}</option>}
        {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
    </div>
  );

  return (
    <div className="space-y-4">
      <Text {...props} id="providerInfo" name={t('providerInfo')} hint={t('providerInfoHelp')} rows={3} />
      {risks.map((r, i) => (
        <fieldset key={r.id} className="border rounded-xl p-4 space-y-3">
          <legend className="px-1 text-sm font-semibold text-gray-900">{t('riskNumber', { n: i + 1 })}</legend>
          <div>
            <label htmlFor={`f-rd-${r.id}`} className={label}>{t('riskDescription')}</label>
            <textarea id={`f-rd-${r.id}`} rows={2} maxLength={2000} disabled={locked} className={input} value={r.description} onChange={(e) => change(r.id, { description: e.target.value })} />
          </div>
          <details open={!locked && r.rights.length === 0} className="border rounded-lg px-3 py-2">
            <summary className="cursor-pointer text-sm font-medium text-gray-700">
              {t('riskRights')} ({r.rights.length})
              {r.rights.length > 0 && <span className="font-normal text-gray-500"> · {r.rights.map((x) => t(`rights_${x}`)).join(', ')}</span>}
            </summary>
            <div className="grid sm:grid-cols-2 gap-1.5 pt-2">
              {RIGHTS.map((x) => (
                <label key={x} className="flex items-start gap-2 text-sm text-gray-700">
                  <input type="checkbox" className="mt-1" disabled={locked} checked={r.rights.includes(x)}
                    onChange={(e) => change(r.id, { rights: toggle(r.rights, x, e.target.checked) })} />
                  {t(`rights_${x}`)}
                </label>
              ))}
            </div>
          </details>
          <div>
            <span className={label}>{t('riskGroups')}</span>
            {groups.length === 0 ? <p className="text-sm text-amber-700">{t('noGroups')}</p> : (
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {groups.map((g) => (
                  <label key={g.id} className="flex items-center gap-2 text-sm text-gray-700">
                    <input type="checkbox" disabled={locked} checked={r.groupIds.includes(g.id)}
                      onChange={(e) => change(r.id, { groupIds: toggle(r.groupIds, g.id, e.target.checked) })} />
                    {g.name || '—'}
                  </label>
                ))}
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {scale(r, 'likelihood')}
            {scale(r, 'severity')}
            {scale(r, 'residualLikelihood', true)}
            {scale(r, 'residualSeverity', true)}
          </div>
          <div>
            <label htmlFor={`f-rm-${r.id}`} className={label}>{t('measures')}</label>
            <textarea id={`f-rm-${r.id}`} rows={2} maxLength={4000} disabled={locked} className={input} value={r.measures ?? ''} onChange={(e) => change(r.id, { measures: e.target.value })} />
          </div>
          {!locked && (
            <button type="button" onClick={() => set('risks', risks.filter((x) => x.id !== r.id))} className="inline-flex items-center gap-1 text-sm text-red-600 hover:underline">
              <Trash2 className="w-4 h-4" /> {t('remove')}
            </button>
          )}
        </fieldset>
      ))}
      {!locked && (
        <button type="button" className={`${secondary} inline-flex items-center gap-1.5`}
          onClick={() => set('risks', [...risks, {
            id: newId('r'), description: '', rights: [], groupIds: [], likelihood: 3, severity: 3, measures: '',
            residualLikelihood: null, residualSeverity: null,
          }])}>
          <Plus className="w-4 h-4" /> {t('addRisk')}
        </button>
      )}
    </div>
  );
}

export function OversightStep(props: StepProps) {
  const t = useTranslations('fria');
  return (
    <div className="space-y-4">
      <Text {...props} id="oversight" name={t('oversight')} hint={t('oversightHelp')} />
      <div className="grid sm:grid-cols-2 gap-4">
        <Text {...props} id="oversightPeople" name={t('oversightPeople')} rows={2} />
        <Text {...props} id="oversightTraining" name={t('oversightTraining')} rows={2} />
      </div>
      <Text {...props} id="response" name={t('response')} />
      <Text {...props} id="governance" name={t('governance')} rows={3} />
      <Text {...props} id="complaints" name={t('complaints')} rows={3} />
    </div>
  );
}

export function ConclusionStep(props: StepProps & {
  options: FriaOptions | undefined; record: any; canDpia: boolean; canReview: boolean;
}) {
  const { form, set, locked, options, record, canDpia, canReview } = props;
  const t = useTranslations('fria');
  const dpias = options?.dpias ?? (record.dpia ? [record.dpia] : []);
  return (
    <div className="space-y-4">
      {canDpia ? (
        <>
          <div>
            <label htmlFor="f-dpia" className={label}>{t('dpia')}</label>
            <select id="f-dpia" disabled={locked} className={input} value={form.dpiaId} onChange={(e) => set('dpiaId', e.target.value)}>
              <option value="">{t('none')}</option>
              {dpias.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
            </select>
          </div>
          <Text {...props} id="dpiaSections" name={t('dpiaSections')} hint={t('dpiaSectionsHelp')} rows={2} />
        </>
      ) : (
        <p className="text-sm text-gray-500">{t('dpiaNoAccess')}</p>
      )}
      <Text {...props} id="consultation" name={t('consultation')} rows={2} />
      <div className="grid sm:grid-cols-2 gap-4">
        <Select {...props} id="conclusion" name={t('conclusion')} values={CONCLUSIONS} prefix="conclusion" />
        <div>
          <label htmlFor="f-nextReviewAt" className={label}>{t('nextReview')}</label>
          <input id="f-nextReviewAt" type="date" disabled={!canReview} className={input} value={form.nextReviewAt} onChange={(e) => set('nextReviewAt', e.target.value)} />
        </div>
      </div>
      <Text {...props} id="conclusionNotes" name={t('conclusionNotes')} rows={3} />
    </div>
  );
}
