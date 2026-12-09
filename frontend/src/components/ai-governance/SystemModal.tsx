'use client';

// The file of one AI system: data, AI Act questions and links (AI Inventory add-on).
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations, useLocale } from 'next-intl';
import { Lock, X } from 'lucide-react';
import { aiGovernanceApi, api } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  ANNEX_III, LEVEL_STYLES, PROFILING, QUESTION_GROUPS, RISK_LEVELS, SYSTEM_STATUSES, notes, suggestLevel, usesDerogation,
} from './inventory-shared';

const input = 'w-full border rounded-lg px-3 py-2 text-sm bg-white';
const label = 'block text-sm font-medium text-gray-700 mb-1';
const primary = 'px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium disabled:opacity-50';
const secondary = 'px-4 py-2 border rounded-lg text-gray-700 hover:bg-gray-50 text-sm font-medium disabled:opacity-50';
const TABS = ['data', 'classification', 'links'] as const;

type Run = (action: () => Promise<unknown>) => Promise<boolean>;
type Message = { ok: boolean; text: string } | null;

/** Runs a change, reloads the file and says how it went. */
function useRun(onSaved: () => Promise<void>) {
  const t = useTranslations('aiInventory');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const run: Run = async (action) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      await onSaved();
      setMessage({ ok: true, text: t('saved') });
      return true;
    } catch (e: any) {
      setMessage({ ok: false, text: e?.response?.data?.message?.toString() ?? t('actionError') });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, message, run };
}

function Result({ message }: { message: Message }) {
  if (!message) return null;
  return <p role={message.ok ? 'status' : 'alert'} className={cn('text-sm', message.ok ? 'text-green-700' : 'text-red-600')}>{message.text}</p>;
}

function LevelBadge({ level }: { level: string }) {
  const t = useTranslations('aiInventory');
  return <span className={cn('px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap', LEVEL_STYLES[level])}>{t(`level_${level}`)}</span>;
}

/** Asks for the add-on with one click (a support ticket). */
function AddonNotice() {
  const t = useTranslations('aiInventory');
  const [ticket, setTicket] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  async function request() {
    setBusy(true);
    setFailed(false);
    try {
      // written in Portuguese on purpose: it is read by our support team
      const { data } = await api.post('/support-tickets', {
        category: 'ONBOARDING', priority: 'MEDIUM',
        subject: 'Ativar o add-on AI Inventory',
        // i18n-ignore
        description: 'Gostaríamos de ativar o add-on AI Inventory (editar e retirar sistemas, perguntas guiadas do Regulamento de IA, ligações à ISO/IEC 42001 e às avaliações de impacto, exportação). Por favor contactem-nos com as condições.',
      });
      setTicket(data?.ticketNumber ?? '—');
    } catch { setFailed(true); } finally { setBusy(false); }
  }

  return (
    <div className="bg-white rounded-xl border border-amber-200 shadow-sm p-5 flex items-start gap-3">
      <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0"><Lock className="w-5 h-5" /></div>
      <div className="space-y-2">
        <p className="font-semibold text-gray-900">{t('addonTitle')}</p>
        <p className="text-sm text-gray-600">{t('addonIncludes')}</p>
        <p className="text-sm text-gray-500">{t('addonStillOpen')}</p>
        {ticket
          ? <p role="status" className="text-sm text-green-700">{t('addonSent', { ticket })}</p>
          : <button type="button" onClick={request} disabled={busy} className={primary}>{t('addonRequest')}</button>}
        {failed && <p role="alert" className="text-sm text-red-600">{t('actionError')}</p>}
      </div>
    </div>
  );
}

// ── What is recorded, read-only ───────────────────────────────
function Summary({ system }: { system: any }) {
  const t = useTranslations('aiInventory');
  const locale = useLocale();
  // shown only when filled in: whatever was recorded stays readable
  const filled = (name: string, value?: string | null): Array<[string, string]> => (value ? [[name, value]] : []);
  const rows: Array<[string, string]> = [
    [t('vendor'), system.vendor || '—'],
    ...filled(t('version'), system.version),
    ...filled(t('departmentOwner'), [system.department, system.owner].filter(Boolean).join(' · ')),
    [t('purpose'), system.purpose || '—'],
    ...filled(t('useCase'), system.useCase),
    ...filled(t('description'), system.description),
    ...filled(t('inputData'), system.inputData),
    ...filled(t('affected'), system.affectedPersons?.join(', ')),
    [t('status'), t(`status_${system.status}`)],
    [t('level'), t(`level_${system.aiActRiskLevel}`)],
    [t('justification'), system.classification?.rationale || '—'],
    [t('oversight'), system.humanOversight ? t('yes') : t('no')],
    ...filled(t('oversightDescription'), system.oversightDescription),
    ...filled(t('documentationUrl'), system.documentationUrl),
    ...filled(t('nextReview'), system.nextReviewAt ? new Date(system.nextReviewAt).toLocaleDateString(locale) : ''),
    [t('controls'), system.iso42001Controls?.join(', ') || '—'],
    [t('assessments'), system.impactAssessments?.map((a: any) => a.title).join('; ') || '—'],
    ...(system.retiredAt ? [[t('retired'), system.retiredReason ?? ''] as [string, string]] : []),
  ];
  return (
    <dl className="grid grid-cols-1 sm:grid-cols-[10rem_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-gray-500">{k}</dt>
          <dd className="break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

// ── Data and retirement ───────────────────────────────────────
const toForm = (s: any) => ({
  name: s.name ?? '', vendor: s.vendor ?? '', version: s.version ?? '', department: s.department ?? '', owner: s.owner ?? '',
  purpose: s.purpose ?? '', useCase: s.useCase ?? '', description: s.description ?? '', status: s.status,
  aiActRiskLevel: s.aiActRiskLevel, isThirdParty: !!s.isThirdParty, humanOversight: !!s.humanOversight,
  oversightDescription: s.oversightDescription ?? '', inputData: s.inputData ?? '',
  affectedPersons: ((s.affectedPersons ?? []) as string[]).join(', '), documentationUrl: s.documentationUrl ?? '',
  nextReviewAt: s.nextReviewAt ? String(s.nextReviewAt).slice(0, 10) : '',
});

function DataTab({ system, onSaved, onDirty }: TabProps) {
  const t = useTranslations('aiInventory');
  const locale = useLocale();
  const [form, setForm] = useState(() => toForm(system));
  const [reason, setReason] = useState('');
  const { busy, message, run } = useRun(onSaved);
  type Form = ReturnType<typeof toForm>;
  const set = <K extends keyof Form>(key: K, value: Form[K]) => { setForm((p) => ({ ...p, [key]: value })); onDirty(true); };

  type TextKey = 'name' | 'vendor' | 'version' | 'department' | 'owner' | 'affectedPersons' | 'documentationUrl' | 'nextReviewAt';
  const field = (key: TextKey, title: string, type = 'text') => (
    <div>
      <label className={label} htmlFor={`ai-${key}`}>{title}</label>
      <input id={`ai-${key}`} type={type} className={input} value={form[key]} onChange={(e) => set(key, e.target.value)} />
    </div>
  );
  const area = (key: 'purpose' | 'useCase' | 'description' | 'oversightDescription' | 'inputData', title: string) => (
    <div>
      <label className={label} htmlFor={`ai-${key}`}>{title}</label>
      <textarea id={`ai-${key}`} rows={2} className={input} value={form[key]} onChange={(e) => set(key, e.target.value)} />
    </div>
  );
  const check = (key: 'isThirdParty' | 'humanOversight', title: string) => (
    <label className="flex items-center gap-2 text-sm cursor-pointer">
      <input type="checkbox" checked={form[key]} onChange={(e) => set(key, e.target.checked)} /> {title}
    </label>
  );

  const save = async () => {
    const ok = await run(() => aiGovernanceApi.updateSystem(system.id, {
      ...form,
      affectedPersons: form.affectedPersons.split(',').map((v: string) => v.trim()).filter(Boolean),
    }));
    if (ok) onDirty(false);
  };

  return (
    <div className="space-y-4">
      <div className="grid sm:grid-cols-2 gap-3">
        {field('name', `${t('name')} *`)}
        {field('vendor', t('vendor'))}
        {field('version', t('version'))}
        {field('department', t('department'))}
        {field('owner', t('owner'))}
        <div>
          <label className={label} htmlFor="ai-status">{t('status')}</label>
          <select id="ai-status" className={input} value={form.status} onChange={(e) => set('status', e.target.value)}>
            {SYSTEM_STATUSES.map((s) => <option key={s} value={s}>{t(`status_${s}`)}</option>)}
          </select>
        </div>
      </div>
      {area('purpose', t('purpose'))}
      {area('useCase', t('useCase'))}
      {area('description', t('description'))}
      {area('inputData', t('inputData'))}
      {field('affectedPersons', t('affectedPersons'))}
      <div>
        <label className={label} htmlFor="ai-level">{t('level')}</label>
        <select id="ai-level" className={input} value={form.aiActRiskLevel} onChange={(e) => set('aiActRiskLevel', e.target.value)}>
          {RISK_LEVELS.map((l) => <option key={l} value={l}>{t(`level_${l}`)}</option>)}
        </select>
        {system.classification && system.classification.level !== form.aiActRiskLevel && (
          <p className="mt-1 text-sm text-amber-700">{t('levelDiffers')}</p>
        )}
      </div>
      <div className="flex flex-wrap gap-4">
        {check('isThirdParty', t('thirdParty'))}
        {check('humanOversight', t('oversight'))}
      </div>
      {area('oversightDescription', t('oversightDescription'))}
      <div className="grid sm:grid-cols-2 gap-3">
        {field('documentationUrl', t('documentationUrl'), 'url')}
        {field('nextReviewAt', t('nextReview'), 'date')}
      </div>
      <div className="flex items-center justify-end gap-3">
        <Result message={message} />
        <button type="button" onClick={save} disabled={busy || !form.name.trim()} className={primary}>{t('save')}</button>
      </div>

      <div className="border-t pt-4 space-y-2">
        {system.retiredAt ? (
          <>
            <p className="text-sm text-gray-700">
              {t('retiredOn', { date: new Date(system.retiredAt).toLocaleDateString(locale) })} {system.retiredReason}
            </p>
            <button type="button" disabled={busy} className={secondary}
              onClick={() => run(() => aiGovernanceApi.setRetirement(system.id, { retired: false }))}>{t('restore')}</button>
          </>
        ) : (
          <>
            <label className={label} htmlFor="ai-retire-reason">{t('retireTitle')}</label>
            <p className="text-xs text-gray-500">{t('retireHelp')}</p>
            <div className="flex flex-wrap gap-2">
              <input id="ai-retire-reason" className={cn(input, 'flex-1 min-w-[14rem] w-auto')} placeholder={t('retireReason')}
                value={reason} onChange={(e) => setReason(e.target.value)} />
              <button type="button" disabled={busy || !reason.trim()} className={secondary}
                onClick={async () => { if (await run(() => aiGovernanceApi.setRetirement(system.id, { retired: true, reason }))) setReason(''); }}>
                {t('retire')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── AI Act questions ──────────────────────────────────────────
function ClassificationTab({ system, onSaved, onDirty }: TabProps) {
  const t = useTranslations('aiInventory');
  const locale = useLocale();
  const recorded = system.classification;
  const [criteria, setCriteria] = useState<string[]>(recorded?.criteria ?? []);
  // empty means "follow the suggestion"
  const [chosen, setChosen] = useState<string>(recorded && recorded.level !== recorded.suggested ? recorded.level : '');
  const [rationale, setRationale] = useState<string>(recorded?.rationale ?? '');
  const { busy, message, run } = useRun(onSaved);

  const suggested = suggestLevel(criteria);
  // never answered: keep the level already on record until something is ticked
  const fallback: string = !recorded && criteria.length === 0 ? system.aiActRiskLevel : suggested;
  const level = chosen || fallback;
  const canDerogate = criteria.some((c) => ANNEX_III.includes(c)) && !criteria.includes(PROFILING);
  const needsRationale = level !== suggested || usesDerogation(criteria);

  const toggle = (c: string, on: boolean) => {
    setCriteria((p) => (on ? [...p, c] : p.filter((x) => x !== c)));
    onDirty(true);
  };
  const save = async () => {
    const ok = await run(() => aiGovernanceApi.classifySystem(system.id, { criteria, level, rationale }));
    if (ok) onDirty(false);
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-500">{t('questionsHelp')}</p>
      {recorded && (
        <p className="text-sm text-gray-600">
          {t('classifiedOn', { date: new Date(recorded.assessedAt).toLocaleDateString(locale) })}
          {recorded.assessedBy ? ` · ${recorded.assessedBy}` : ''}
        </p>
      )}
      {QUESTION_GROUPS.map((group) => {
        const disabled = group.key === 'derogation' && !canDerogate;
        return (
          <fieldset key={group.key} className="space-y-1.5" disabled={disabled}>
            <legend className={cn('text-sm font-semibold mb-1', disabled ? 'text-gray-400' : 'text-gray-900')}>{t(`group_${group.key}`)}</legend>
            {group.criteria.map((c) => (
              <label key={c} className={cn('flex items-start gap-2 text-sm cursor-pointer', disabled ? 'text-gray-400' : 'text-gray-700')}>
                <input type="checkbox" className="mt-1" checked={criteria.includes(c)} onChange={(e) => toggle(c, e.target.checked)} />
                <span>{t(`criterion_${c}`)}</span>
              </label>
            ))}
          </fieldset>
        );
      })}

      <div role="status" className="rounded-lg bg-gray-50 p-3 text-sm space-y-1">
        <p className="font-medium">{t('suggested')} <LevelBadge level={suggested} /></p>
        {notes(criteria).map((n) => <p key={n} className="text-gray-600">{t(`note_${n}`)}</p>)}
      </div>

      <div>
        <label className={label} htmlFor="ai-chosen-level">{t('decidedLevel')}</label>
        <select id="ai-chosen-level" className={input} value={level}
          onChange={(e) => { setChosen(e.target.value === fallback ? '' : e.target.value); onDirty(true); }}>
          {RISK_LEVELS.map((l) => <option key={l} value={l}>{t(`level_${l}`)}</option>)}
        </select>
      </div>
      <div>
        <label className={label} htmlFor="ai-rationale">{t('justification')}{needsRationale ? ' *' : ''}</label>
        <textarea id="ai-rationale" rows={3} className={input} value={rationale}
          onChange={(e) => { setRationale(e.target.value); onDirty(true); }} />
        {needsRationale && !rationale.trim() && <p className="mt-1 text-sm text-amber-700">{t('justificationRequired')}</p>}
      </div>
      <div className="flex items-center justify-end gap-3">
        <Result message={message} />
        <button type="button" onClick={save} disabled={busy || (needsRationale && !rationale.trim())} className={primary}>{t('saveClassification')}</button>
      </div>
    </div>
  );
}

// ── ISO/IEC 42001 and impact assessments ──────────────────────
function LinksTab({ system, onSaved, onDirty }: TabProps) {
  const t = useTranslations('aiInventory');
  const qc = useQueryClient();
  const [codes, setCodes] = useState<string[]>(system.iso42001Controls ?? []);
  const [ids, setIds] = useState<string[]>(system.impactAssessments.map((a: any) => a.id));
  const [title, setTitle] = useState('');
  const { busy, message, run } = useRun(onSaved);

  const { data: controls = [] } = useQuery({
    queryKey: ['ai-42001'],
    queryFn: () => aiGovernanceApi.getControls().then((r) => r.data),
  });
  const { data: assessments = [] } = useQuery({
    queryKey: ['ai-assessments'],
    queryFn: () => aiGovernanceApi.listAssessments().then((r) => r.data),
  });

  const current = controls.filter((c: any) => !c.retiredAt);
  const clauses = [...new Set<string>(current.map((c: any) => String(c.clause)))];
  const usable = assessments.filter((a: any) => !a.aiSystemId || a.aiSystemId === system.id);
  const toggle = (list: string[], set: (v: string[]) => void, value: string, on: boolean) => {
    set(on ? [...list, value] : list.filter((x) => x !== value));
    onDirty(true);
  };
  const save = async () => {
    const ok = await run(() => aiGovernanceApi.linkSystem(system.id, { controlCodes: codes, assessmentIds: ids }));
    if (ok) { onDirty(false); qc.invalidateQueries({ queryKey: ['ai-assessments'] }); }
  };
  const create = () => run(async () => {
    const { data } = await aiGovernanceApi.createAssessment({ title, aiSystemId: system.id });
    setIds((p) => [...p, data.id]);
    setTitle('');
    await qc.refetchQueries({ queryKey: ['ai-assessments'] });
  });

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-gray-900">{t('assessments')}</h3>
        <p className="text-xs text-gray-500 mb-2">{t('assessmentsHelp')}</p>
        {usable.length === 0 && <p className="text-sm text-gray-400">{t('noAssessments')}</p>}
        {usable.map((a: any) => (
          <label key={a.id} className="flex items-start gap-2 text-sm py-0.5 cursor-pointer">
            <input type="checkbox" className="mt-1" checked={ids.includes(a.id)} onChange={(e) => toggle(ids, setIds, a.id, e.target.checked)} />
            <span>{a.title} <span className="text-gray-400">({t(`assessment_${a.status}`)})</span></span>
          </label>
        ))}
        <div className="flex flex-wrap gap-2 mt-2">
          <input aria-label={t('newAssessment')} className={cn(input, 'flex-1 min-w-[14rem] w-auto')} placeholder={t('newAssessment')}
            value={title} onChange={(e) => setTitle(e.target.value)} />
          <button type="button" onClick={create} disabled={busy || !title.trim()} className={secondary}>{t('createAndLink')}</button>
        </div>
      </div>

      <div>
        <h3 className="text-sm font-semibold text-gray-900">{t('controls')}</h3>
        <p className="text-xs text-gray-500 mb-2">{t('controlsHelp', { count: codes.length })}</p>
        <div className="border rounded-lg divide-y max-h-72 overflow-y-auto">
          {clauses.map((clause) => {
            const inClause = current.filter((c: any) => c.clause === clause);
            const selected = inClause.filter((c: any) => codes.includes(c.controlCode)).length;
            return (
              <details key={clause} className="px-3 py-2">
                <summary className="cursor-pointer text-sm font-medium text-gray-700">{clause}{selected ? ` (${selected})` : ''}</summary>
                {inClause.map((c: any) => (
                  <label key={c.id} className="flex items-start gap-2 text-sm py-0.5 cursor-pointer">
                    <input type="checkbox" className="mt-1" checked={codes.includes(c.controlCode)}
                      onChange={(e) => toggle(codes, setCodes, c.controlCode, e.target.checked)} />
                    <span><span className="font-mono text-xs text-gray-500">{c.controlCode}</span> {c.title}</span>
                  </label>
                ))}
              </details>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-end gap-3">
        <Result message={message} />
        <button type="button" onClick={save} disabled={busy} className={primary}>{t('saveLinks')}</button>
      </div>
    </div>
  );
}

interface TabProps { system: any; onSaved: () => Promise<void>; onDirty: (dirty: boolean) => void }

// ── Window ────────────────────────────────────────────────────
export function SystemModal({ id, addon: addonActive, canEdit = true, onClose, onChanged }: {
  id: string; addon: boolean | undefined; canEdit?: boolean; onClose: () => void; onChanged: () => void;
}) {
  // A read-only profile gets the summary of the file, never the forms it could not save.
  const addon = addonActive === undefined ? undefined : addonActive && canEdit;
  const t = useTranslations('aiInventory');
  const qc = useQueryClient();
  const [tab, setTab] = useState<(typeof TABS)[number]>('data');
  const [dirty, setDirty] = useState(false);

  const { data: system, isError } = useQuery({
    queryKey: ['ai-system', id],
    queryFn: () => aiGovernanceApi.getSystem(id).then((r) => r.data),
    // always start from what the server has: each form is filled when it opens
    gcTime: 0,
  });

  const onSaved = async () => {
    await qc.refetchQueries({ queryKey: ['ai-system', id] });
    onChanged();
  };
  const leave = () => !dirty || window.confirm(t('discard'));
  const go = (next: (typeof TABS)[number]) => { if (next !== tab && leave()) { setDirty(false); setTab(next); } };
  const props = system ? { system, onSaved, onDirty: setDirty } : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div role="dialog" aria-modal="true" aria-label={t('systemFile')}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 bg-white z-10 border-b">
          <div className="flex items-start justify-between gap-4 p-5 pb-3">
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-gray-900 break-words">{system?.name ?? t('loading')}</h2>
              {system && <p className="text-sm text-gray-500 flex items-center gap-2">{t('systemFile')} <LevelBadge level={system.aiActRiskLevel} /></p>}
            </div>
            <button type="button" onClick={() => { if (leave()) onClose(); }} aria-label={t('close')}
              className="p-2 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100"><X className="w-5 h-5" /></button>
          </div>
          {addon && (
            <div role="tablist" aria-label={t('systemFile')} className="flex flex-wrap gap-1 px-5">
              {TABS.map((k) => (
                <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => go(k)}
                  className={cn('px-3 py-2 text-sm font-medium border-b-2 -mb-px', tab === k ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700')}>
                  {t(`tab_${k}`)}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="p-5">
          {isError ? (
            <p role="alert" className="text-sm text-red-600">{t('actionError')}</p>
          ) : !props || addon === undefined ? (
            <p className="text-sm text-gray-400">{t('loading')}</p>
          ) : !addon ? (
            <div className="space-y-5">{!addonActive && <AddonNotice />}<Summary system={system} /></div>
          ) : tab === 'data' ? (
            <DataTab {...props} />
          ) : tab === 'classification' ? (
            <ClassificationTab {...props} />
          ) : (
            <LinksTab {...props} />
          )}
        </div>
      </div>
    </div>
  );
}
