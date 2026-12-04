'use client';

// Days to correct, per severity.
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { X } from 'lucide-react';
import { vulnerabilitiesApi } from '@/lib/api';
import { errorText, input, label, primary, secondary } from './shared';

const KEYS = [['criticalDays', 'CRITICAL'], ['highDays', 'HIGH'], ['mediumDays', 'MEDIUM'], ['lowDays', 'LOW']] as const;

export function DeadlinesModal({ policy, editable, onClose, onSaved }: {
  policy: Record<string, number>;
  editable: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations('vulnerabilities');
  const [form, setForm] = useState<Record<string, string>>(() => Object.fromEntries(KEYS.map(([k]) => [k, String(policy[k])])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await vulnerabilitiesApi.setPolicy(form);
      onSaved();
      onClose();
    } catch (err: any) {
      setError(errorText(err, t('actionError')));
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <form onSubmit={save} role="dialog" aria-modal="true" aria-label={t('deadlines')} className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-gray-900">{t('deadlines')}</h2>
          <button type="button" onClick={onClose} aria-label={t('close')} className="p-2 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100">
            <X className="w-5 h-5" />
          </button>
        </div>
        <p className="text-sm text-gray-600">{t('deadlinesHelp')}</p>
        <div className="grid grid-cols-2 gap-3">
          {KEYS.map(([key, severity]) => (
            <div key={key}>
              <label htmlFor={`v-${key}`} className={label}>{t(`severity_${severity}`)}</label>
              <input id={`v-${key}`} type="number" min={1} max={3650} required disabled={!editable} className={input}
                value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
            </div>
          ))}
        </div>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondary}>{t('cancel')}</button>
          {editable && <button type="submit" disabled={busy} className={primary}>{t('save')}</button>}
        </div>
      </form>
    </div>
  );
}
