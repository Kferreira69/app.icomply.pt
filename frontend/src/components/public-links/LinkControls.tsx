'use client';

// The link that opens a page to somebody without an account: copy it, replace it, switch it off or give it an end.
// Only rendered for who may manage it (the API does not give the link to anyone else).
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { Calendar, Check, Copy, Link2, Power, RefreshCw } from 'lucide-react';
import { intlLocale } from '@/i18n/format';
import { cn } from '@/lib/utils';

export interface LinkChange {
  enabled?: boolean;
  expiresAt?: string | null;
}

/** yyyy-mm-dd of a moment, in the reader's own time zone: what a date input takes. */
const inputDay = (moment: Date) =>
  [moment.getFullYear(), String(moment.getMonth() + 1).padStart(2, '0'), String(moment.getDate()).padStart(2, '0')].join('-');
const daysAhead = (days: number) => inputDay(new Date(Date.now() + days * 86_400_000));

const button = 'inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-200 disabled:opacity-40';

export function LinkControls({ url, enabled, expiresAt, maxDays, onRotate, onChange, onSaved }: {
  url: string;
  enabled: boolean;
  expiresAt?: string | null;
  /** Set when the link must always have an end, at most this many days ahead. */
  maxDays?: number;
  onRotate: () => Promise<unknown>;
  onChange: (change: LinkChange) => Promise<unknown>;
  onSaved: () => unknown;
}) {
  const t = useTranslations('publicLink');
  const locale = intlLocale(useLocale());
  const [copied, setCopied] = useState(false);
  const [now] = useState(() => Date.now());
  const [editing, setEditing] = useState<{ day: string; reopen: boolean } | null>(null);

  const action = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSuccess: () => { setEditing(null); return onSaved(); },
  });

  const expired = !!expiresAt && new Date(expiresAt).getTime() <= now;
  const day = expiresAt ? new Date(expiresAt).toLocaleDateString(locale) : '';

  const copy = async () => {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const edit = (reopen: boolean) =>
    setEditing({ day: expiresAt && !expired ? inputDay(new Date(expiresAt)) : '', reopen });
  const toggle = () => {
    // switching on a link whose date has passed asks for the new date first
    if (!enabled && expired) return edit(true);
    action.mutate(() => onChange({ enabled: !enabled }));
  };
  const save = () => {
    if (!editing?.day) return;
    const end = new Date(`${editing.day}T23:59:59`).toISOString();
    action.mutate(() => onChange({ expiresAt: end, ...(editing.reopen && { enabled: true }) }));
  };

  return (
    <div className="space-y-1.5 rounded-lg bg-gray-50 px-2.5 py-2">
      <div className="flex items-center gap-1.5">
        <Link2 className="w-3.5 h-3.5 flex-shrink-0 text-gray-400" />
        <span className={cn('flex-1 truncate text-[11px]', enabled && !expired ? 'text-gray-500' : 'text-gray-400 line-through')}>{url}</span>
        <button type="button" onClick={copy} className={cn(button, copied && 'bg-green-100 text-green-700')}>
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? t('copied') : t('copy')}
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <span className={cn('mr-auto text-[11px]', !enabled || expired ? 'font-medium text-amber-700' : 'text-gray-500')}>
          {!enabled ? t('disabled') : expired ? t('expired', { date: day }) : expiresAt ? t('validUntil', { date: day }) : t('noEnd')}
        </span>
        <button type="button" disabled={action.isPending} className={button}
          onClick={() => { if (window.confirm(t('rotateConfirm'))) action.mutate(onRotate); }}>
          <RefreshCw className="w-3.5 h-3.5" /> {t('rotate')}
        </button>
        <button type="button" disabled={action.isPending} onClick={toggle} className={button}>
          <Power className="w-3.5 h-3.5" /> {enabled ? t('disable') : t('enable')}
        </button>
        <button type="button" disabled={action.isPending} onClick={() => (editing ? setEditing(null) : edit(false))} className={button}
          aria-expanded={!!editing}>
          <Calendar className="w-3.5 h-3.5" /> {t('validity')}
        </button>
      </div>

      {editing && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-[11px] text-gray-600">
            {t('endDate')}
            <input type="date" value={editing.day} min={daysAhead(0)} max={maxDays ? daysAhead(maxDays - 1) : undefined}
              onChange={(e) => setEditing({ ...editing, day: e.target.value })}
              className="rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs" />
          </label>
          <button type="button" onClick={save} disabled={!editing.day || action.isPending}
            className="rounded-lg bg-primary px-3 py-1 text-xs font-semibold text-white disabled:opacity-40">
            {t('saveDate')}
          </button>
          {!maxDays && expiresAt && (
            <button type="button" disabled={action.isPending} className={button}
              onClick={() => action.mutate(() => onChange({ expiresAt: null }))}>
              {t('removeDate')}
            </button>
          )}
        </div>
      )}

      {action.isError && (
        <p role="alert" className="text-[11px] text-red-600">
          {(action.error as any)?.response?.data?.message ?? t('failed')}
        </p>
      )}
    </div>
  );
}
