'use client';

// Which topics and sources the organisation follows, and whether administrators get a daily alert.
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { AlertTriangle } from 'lucide-react';
import { regulatoryFeedApi } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { Features, errorText, primary, secondary, useSourceName } from './shared';

export function FollowPanel({ features, onClose, onSaved }: { features: Features; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations('regulatoryFeed');
  const sourceName = useSourceName();
  const [topics, setTopics] = useState(features.watch.topics);
  const [sources, setSources] = useState(features.watch.sources);
  const [emailAlerts, setAlerts] = useState(features.watch.emailAlerts);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (list: string[], set: (v: string[]) => void, key: string) =>
    set(list.includes(key) ? list.filter((k) => k !== key) : [...list, key]);
  const countries = [...new Set(features.sources.map((s) => s.jurisdiction))];

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await regulatoryFeedApi.saveWatch({ topics, sources, emailAlerts });
      onSaved();
    } catch (err: any) {
      setError(errorText(err, t('actionError')));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} aria-label={t('followTitle')} className="bg-white rounded-2xl border border-emerald-200 shadow-sm p-5 space-y-5">
      <div>
        <h2 className="text-lg font-bold text-gray-900">{t('followTitle')}</h2>
        <p className="text-sm text-gray-500">{t('followHint')}</p>
      </div>

      <fieldset>
        <legend className="text-sm font-semibold text-gray-800 mb-2">{t('topicsLabel')}</legend>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {features.topics.map((topic) => (
            <label key={topic} className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={topics.includes(topic)} onChange={() => toggle(topics, setTopics, topic)} />
              {t(`topic_${topic}`)}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-semibold text-gray-800 mb-2">{t('sourcesLabel')}</legend>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {countries.map((country) => (
            <div key={country} className="space-y-1.5">
              <p className="text-xs font-medium uppercase tracking-wide text-gray-400">{t(`jurisdiction_${country}`)}</p>
              {features.sources.filter((s) => s.jurisdiction === country).map((s) => (
                <label key={s.key} className="flex items-start gap-2 text-sm text-gray-700">
                  <input type="checkbox" className="mt-0.5" checked={sources.includes(s.key)} onChange={() => toggle(sources, setSources, s.key)} />
                  <span>
                    {sourceName(s.key, s.label)}
                    {s.failing && (
                      <span className="flex items-center gap-1 text-xs text-amber-700">
                        <AlertTriangle className="w-3 h-3" /> {t('sourceFailing')}
                      </span>
                    )}
                    <span className="block text-xs text-gray-400">
                      {s.lastSuccessAt ? t('sourceReadOn', { date: formatDate(s.lastSuccessAt) }) : t('sourceNeverRead')}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          ))}
        </div>
      </fieldset>

      <label className="flex items-start gap-2 text-sm text-gray-700">
        <input type="checkbox" className="mt-0.5" checked={emailAlerts} onChange={(e) => setAlerts(e.target.checked)} />
        <span>
          <span className="font-semibold text-gray-800">{t('alertsLabel')}</span>
          <span className="block text-xs text-gray-500">{t('alertsHint')}</span>
        </span>
      </label>

      {(!topics.length || !sources.length) && <p className="text-sm text-amber-700">{t('followNeedsOne')}</p>}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className={secondary}>{t('cancel')}</button>
        <button type="submit" disabled={busy || !topics.length || !sources.length} className={primary}>{t('save')}</button>
      </div>
    </form>
  );
}
