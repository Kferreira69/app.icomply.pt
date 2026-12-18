'use client';

// Who handles the channel, who has each case and who opened it.
import { useState } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, type UseMutationResult, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useTranslations, useLocale } from 'next-intl';
import { AlertTriangle, ShieldCheck, UserCheck } from 'lucide-react';
import { intlLocale } from '@/i18n/format';
import { whistleblowApi } from '@/lib/api';

interface Named { id: string; name: string }

export interface ChannelInfo {
  restricted: boolean;
  canDesignate: boolean;
  numbersOnly?: boolean; // absent when the server is older than the screen
  adminsInTeam?: string[];
  myRole: 'OFFICER' | 'DEPUTY' | 'HANDLER' | null;
  needsTwoStep: boolean;
  officer: Named | null;
  deputy: Named | null;
  handlers: Named[];
  candidates: Array<Named & { twoStep: boolean }>;
}

/** Who sees what may have changed: everything about the channel is asked for again. */
const refresh = (qc: QueryClient) =>
  qc.invalidateQueries({ predicate: q => String(q.queryKey[0]).startsWith('whistleblow') });

export const useChannel = () =>
  useQuery<ChannelInfo>({
    queryKey: ['whistleblow-channel'],
    queryFn: () => whistleblowApi.channel().then(r => r.data),
  });

const errorText = (error: any, fallback: string): string => {
  const message = error?.response?.data?.message;
  return Array.isArray(message) ? message.join(' ') : message || fallback;
};

const FIELD = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm';
const PRIMARY = 'py-2 px-4 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-40';

// ── Notice above the tabs ─────────────────────────────────────

export function ChannelNotice({ channel, onDesignate }: { channel?: ChannelInfo; onDesignate: () => void }) {
  const t = useTranslations('denuncias.channel');
  if (!channel) return null;

  const message =
    channel.canDesignate && channel.adminsInTeam?.length ? t('adminsInTeam', { names: channel.adminsInTeam.join(', ') })
    : !channel.restricted && channel.canDesignate ? t('askDesignate')
    : channel.restricted && channel.needsTwoStep ? t('needsTwoStep')
    : channel.restricted && channel.numbersOnly ? t('numbersOnly')
    : channel.restricted && !channel.myRole ? t('notInTeam')
    : null;
  if (!message) return null;

  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
      <AlertTriangle className="w-4 h-4 flex-shrink-0" />
      <p className="flex-1 min-w-60">{message}</p>
      {channel.canDesignate && !channel.needsTwoStep && (
        <button onClick={onDesignate} className="font-medium underline">{t('openTeam')}</button>
      )}
      {channel.needsTwoStep && <Link href="/settings/security" className="font-medium underline">{t('openSettings')}</Link>}
    </div>
  );
}

// ── Team tab ──────────────────────────────────────────────────

export function ChannelTeamTab({ channel }: { channel: ChannelInfo }) {
  const t = useTranslations('denuncias.channel');
  const qc = useQueryClient();
  // Kept here, not in the form: the form starts again when the saved team changes, and the answer must stay.
  const save = useMutation({
    mutationFn: (team: TeamChoice) => whistleblowApi.saveChannel(team),
    onSuccess: () => refresh(qc),
  });

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="bg-white border rounded-xl p-5">
        <h3 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-gray-400" /> {t('current')}
        </h3>
        {channel.restricted ? (
          <dl className="space-y-3 text-sm">
            <div><dt className="text-xs text-gray-500">{t('officer')}</dt><dd className="font-medium">{channel.officer?.name ?? t('nobody')}</dd></div>
            <div><dt className="text-xs text-gray-500">{t('deputy')}</dt><dd className="font-medium">{channel.deputy?.name ?? t('nobody')}</dd></div>
            <div>
              <dt className="text-xs text-gray-500">{t('handlers')}</dt>
              <dd className="font-medium">{channel.handlers.map(h => h.name).join(', ') || t('nobody')}</dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-gray-600">{t('notYet')}</p>
        )}
        <p className="mt-4 text-xs text-gray-500">{t('rules')}</p>
      </div>

      {channel.canDesignate && (
        // The key refills the form when the saved team changes.
        <DesignationForm
          key={[channel.officer?.id, channel.deputy?.id, ...channel.handlers.map(h => h.id)].join()}
          channel={channel}
          save={save}
        />
      )}
    </div>
  );
}

type TeamChoice = Parameters<typeof whistleblowApi.saveChannel>[0];

function DesignationForm({ channel, save }: { channel: ChannelInfo; save: UseMutationResult<unknown, unknown, TeamChoice> }) {
  const t = useTranslations('denuncias.channel');
  // The form starts with who can be designated today: the candidates.
  const kept = (id?: string) => (channel.candidates.some(c => c.id === id) ? id! : '');
  const [officerId, setOfficerId] = useState(kept(channel.officer?.id));
  const [deputyId, setDeputyId] = useState(kept(channel.deputy?.id));
  const [handlerIds, setHandlerIds] = useState<string[]>(channel.handlers.map(h => kept(h.id)).filter(Boolean));

  const submit = () => {
    // The first designation is what restricts the cases, and there is no way back from the screen.
    if (!channel.restricted && !window.confirm(t('confirmFirst'))) return;
    save.mutate({ officerId, deputyId: deputyId || null, handlerIds });
  };

  const options = (exclude: string) =>
    channel.candidates.filter(c => c.id !== exclude).map(c => (
      <option key={c.id} value={c.id} disabled={!c.twoStep}>
        {c.twoStep ? c.name : t('withoutTwoStep', { name: c.name })}
      </option>
    ));

  return (
    <div className="bg-white border rounded-xl p-5 space-y-3">
      <h3 className="font-semibold text-gray-900">{t('designate')}</h3>
      <p className="text-xs text-gray-500">{t('designateHelp')}</p>
      <EligibilityHint candidates={channel.candidates} />

      <label className="block text-sm">
        <span className="text-xs text-gray-500">{t('officer')}</span>
        <select value={officerId} onChange={e => setOfficerId(e.target.value)} className={FIELD}>
          <option value="">{t('choose')}</option>
          {options(deputyId)}
        </select>
      </label>

      <label className="block text-sm">
        <span className="text-xs text-gray-500">{t('deputy')}</span>
        <select value={deputyId} onChange={e => setDeputyId(e.target.value)} className={FIELD}>
          <option value="">{t('nobody')}</option>
          {options(officerId)}
        </select>
      </label>

      <fieldset>
        <legend className="text-xs text-gray-500 mb-1">{t('handlers')}</legend>
        <div className="max-h-48 overflow-y-auto space-y-1">
          {channel.candidates.filter(c => c.id !== officerId && c.id !== deputyId).map(c => (
            <label key={c.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                disabled={!c.twoStep && !handlerIds.includes(c.id)}
                checked={handlerIds.includes(c.id)}
                onChange={e => setHandlerIds(e.target.checked ? [...handlerIds, c.id] : handlerIds.filter(id => id !== c.id))}
              />
              {c.twoStep ? c.name : t('withoutTwoStep', { name: c.name })}
            </label>
          ))}
        </div>
      </fieldset>

      {save.isError && <p className="text-sm text-red-600">{errorText(save.error, t('failed'))}</p>}
      {save.isSuccess && <p className="text-sm text-green-700">{t('saved')}</p>}
      <button onClick={submit} disabled={!officerId || save.isPending} className={PRIMARY}>{t('save')}</button>
    </div>
  );
}

/** What has to happen before someone on the list, or anyone at all, can be designated. */
function EligibilityHint({ candidates }: { candidates: ChannelInfo['candidates'] }) {
  const t = useTranslations('denuncias.channel');
  if (candidates.length && candidates.every(c => c.twoStep)) return null;

  const [message, href, link] = !candidates.length
    ? [t('noCandidates'), '/settings/users', t('openUsers')]
    : [t(candidates.some(c => c.twoStep) ? 'someWithoutTwoStep' : 'noneWithTwoStep'), '/settings/security', t('openSecurity')];

  return (
    <div role="status" className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
      <AlertTriangle className="w-4 h-4 flex-shrink-0" />
      <p>{message} <Link href={href} className="font-medium underline">{link}</Link></p>
    </div>
  );
}

// ── One case ──────────────────────────────────────────────────

export function CaseTeamPanel({ report, onLeft }: { report: any; onLeft: () => void }) {
  const t = useTranslations('denuncias.channel');
  const qc = useQueryClient();
  const team = report.team;
  // The form starts with who can be on the case today.
  const canBeOnCase = (id?: string) => team.available.some((m: Named) => m.id === id);
  const current: string = canBeOnCase(team.handler?.id) ? team.handler.id : '';
  const [handlerId, setHandlerId] = useState(current);
  const [supportIds, setSupportIds] = useState<string[]>(() => team.support.map((s: Named) => s.id).filter(canBeOnCase));
  const [reason, setReason] = useState('');
  const [conflictOpen, setConflictOpen] = useState(false);
  const [conflictUser, setConflictUser] = useState('');
  const [conflictReason, setConflictReason] = useState('');

  const assign = useMutation({
    mutationFn: () => whistleblowApi.setCaseTeam(report.id, { handlerId: handlerId || null, supportIds, reason }),
    onSuccess: () => { setReason(''); refresh(qc); },
  });
  const conflict = useMutation({
    mutationFn: () => whistleblowApi.declareConflict(report.id, { userId: conflictUser || undefined, reason: conflictReason }),
    onSuccess: ({ data }) => {
      setConflictOpen(false);
      setConflictUser('');
      setConflictReason('');
      if (data?.left) {
        // The case is no longer this person's: nothing of it is kept in the browser.
        onLeft();
        qc.removeQueries({ queryKey: ['whistleblow-report', report.id] });
        qc.removeQueries({ queryKey: ['whistleblow-messages', report.id] });
      }
      refresh(qc);
    },
  });

  const handlerGone = team.assigned && !current;
  const reassigning = team.assigned && (handlerGone || handlerId !== current);

  return (
    <div className="bg-white border rounded-xl p-5 space-y-3">
      <h3 className="font-semibold text-gray-900 flex items-center gap-2">
        <UserCheck className="w-4 h-4 text-gray-400" /> {t('caseTeam')}
      </h3>

      {team.canAssign ? (
        <>
          {handlerGone && <p className="text-sm text-amber-700">{t('handlerGone')}</p>}
          <label className="block text-sm">
            <span className="text-xs text-gray-500">{t('handler')}</span>
            <select value={handlerId} onChange={e => setHandlerId(e.target.value)} className={FIELD}>
              <option value="">{t('unassigned')}</option>
              {team.available.map((m: Named) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </label>
          {handlerId && (
            <fieldset>
              <legend className="text-xs text-gray-500 mb-1">{t('support')}</legend>
              {team.available.filter((m: Named) => m.id !== handlerId).map((m: Named) => (
                <label key={m.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={supportIds.includes(m.id)}
                    onChange={e => setSupportIds(e.target.checked ? [...supportIds, m.id] : supportIds.filter(id => id !== m.id))}
                  />
                  {m.name}
                </label>
              ))}
            </fieldset>
          )}
          {reassigning && (
            <input value={reason} onChange={e => setReason(e.target.value)} placeholder={t('reassignReason')} className={FIELD} />
          )}
          {assign.isError && <p className="text-sm text-red-600">{errorText(assign.error, t('failed'))}</p>}
          <button onClick={() => assign.mutate()} disabled={assign.isPending || (reassigning && !reason.trim())} className={`w-full ${PRIMARY}`}>
            {t('saveAssignment')}
          </button>
        </>
      ) : (
        <p className="text-sm">
          <span className="text-xs text-gray-500 block">{t('handler')}</span>
          {team.handler?.name ?? t('unassigned')}
          {team.support.length > 0 && ` · ${team.support.map((s: Named) => s.name).join(', ')}`}
        </p>
      )}

      {conflictOpen ? (
        <div className="space-y-2 border-t pt-3">
          {team.canAssign && (
            <select value={conflictUser} onChange={e => setConflictUser(e.target.value)} className={FIELD}>
              <option value="">{t('myself')}</option>
              {team.available.map((m: Named) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          )}
          <textarea rows={3} value={conflictReason} onChange={e => setConflictReason(e.target.value)} placeholder={t('conflictReason')} className={`${FIELD} resize-none`} />
          <p className="text-xs text-gray-500">{t('conflictWarning')}</p>
          {conflict.isError && <p className="text-sm text-red-600">{errorText(conflict.error, t('failed'))}</p>}
          <div className="flex gap-2">
            <button onClick={() => conflict.mutate()} disabled={!conflictReason.trim() || conflict.isPending} className="flex-1 py-2 bg-red-600 text-white rounded-lg text-sm font-medium disabled:opacity-40">
              {t('confirmConflict')}
            </button>
            <button onClick={() => setConflictOpen(false)} className="px-3 border border-gray-300 rounded-lg text-sm">✕</button>
          </div>
        </div>
      ) : (
        <button onClick={() => setConflictOpen(true)} className="text-sm text-gray-600 underline">
          {team.canAssign ? t('setAside') : t('declareConflict')}
        </button>
      )}

      {team.canAssign && <CaseTrail reportId={report.id} />}
    </div>
  );
}

function CaseTrail({ reportId }: { reportId: string }) {
  const t = useTranslations('denuncias.channel');
  const intl = intlLocale(useLocale());
  const [open, setOpen] = useState(false);
  const { data } = useQuery({
    queryKey: ['whistleblow-trail', reportId],
    queryFn: () => whistleblowApi.caseTrail(reportId).then(r => r.data),
    enabled: open,
  });

  return (
    <div className="border-t pt-3">
      <button onClick={() => setOpen(!open)} className="text-sm text-gray-600 underline">{t('trail')}</button>
      {open && (
        <ul className="mt-2 max-h-56 overflow-y-auto space-y-2 text-xs text-gray-600">
          {(data ?? []).map((entry: any) => (
            <li key={entry.id}>
              <span className="font-medium">{entry.actor ?? '—'}</span> · {t(`action.${entry.action}`)}
              <span className="block text-gray-400">{new Date(entry.createdAt).toLocaleString(intl)}</span>
              {entry.reason && <span className="block">{entry.reason}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Only answered with these fields to who has the case. */
export function ReporterIdentity({ report }: { report: any }) {
  const t = useTranslations('denuncias.channel');
  if (report.isAnonymous || report.reporterName === undefined) return null;
  const rows = [
    [t('reporterName'), report.reporterName],
    [t('reporterEmail'), report.reporterEmail],
    [t('reporterPhone'), report.reporterPhone],
    [t('reporterDept'), report.reporterDept],
  ].filter(([, value]) => value);

  return (
    <div className="bg-white border rounded-xl p-5">
      <h3 className="font-semibold text-gray-900 mb-1">{t('reporter')}</h3>
      <p className="text-xs text-gray-500 mb-3">{t('reporterConfidential')}</p>
      <dl className="grid gap-3 sm:grid-cols-2 text-sm">
        {rows.map(([label, value]) => (
          <div key={label}><dt className="text-xs text-gray-500">{label}</dt><dd className="font-medium break-words">{value}</dd></div>
        ))}
      </dl>
    </div>
  );
}
