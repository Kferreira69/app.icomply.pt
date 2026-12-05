'use client';

// Advanced Reporting: indicators today against a past period, and their evolution.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { reportsApi } from '@/lib/api';
import { errorMessage } from '@/lib/download';
import { AdvancedAddonNotice, IndicatorCards, card, dayLabel, input, type Features, type Indicator } from './advanced';

interface Overview {
  comparedWith: string | null;
  indicators: Indicator[];
  history: { day: string; values: Record<string, number> }[];
}

export function Evolution({ features }: { features: Features }) {
  const t = useTranslations('reportsAdvanced');
  const locale = useLocale();
  const [compare, setCompare] = useState('month');
  const [chosen, setChosen] = useState('compliance_score');

  const { data, isError } = useQuery<Overview>({
    queryKey: ['reports', 'overview', compare, locale],
    queryFn: async () => {
      try { return (await reportsApi.advancedOverview(compare)).data; }
      catch (e) { throw new Error((await errorMessage(e)) ?? t('actionError')); }
    },
    enabled: features.addon,
  });

  if (!features.addon) return <AdvancedAddonNotice />;
  if (isError) return <p role="alert" className="text-sm text-red-700">{t('actionError')}</p>;
  if (!data) return <p className="text-sm text-gray-400">…</p>;

  // day/month, from the stored YYYY-MM-DD
  const points = data.history.map((h) => ({ day: dayLabel(h.day).slice(0, 5), value: h.values[chosen] ?? null }));

  return (
    <div className="space-y-4">
      <div className={`${card} space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-gray-900">{t('today')}</h3>
          <label className="text-sm text-gray-600 flex items-center gap-2">
            {t('compare')}
            <select className={input} value={compare} onChange={(e) => setCompare(e.target.value)}>
              {features.comparisons.filter((c) => c !== 'none').map((c) => <option key={c} value={c}>{t(`cmp_${c}`)}</option>)}
            </select>
          </label>
        </div>
        <p className="text-xs text-gray-500">
          {data.comparedWith ? t('comparedWith', { date: dayLabel(data.comparedWith) }) : t('noHistory')}
        </p>
        <IndicatorCards indicators={data.indicators} />
      </div>

      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="font-semibold text-gray-900">{t('evolution')}</h3>
          <select className={input} value={chosen} onChange={(e) => setChosen(e.target.value)} aria-label={t('indicators')}>
            {features.indicators.map((i) => <option key={i.key} value={i.key}>{t(`ind_${i.key}`)}</option>)}
          </select>
        </div>
        {points.length < 2 ? (
          <p className="text-sm text-gray-500 text-center py-10">{t('evolutionSoon')}</p>
        ) : (
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={points} margin={{ left: -20, right: 12, top: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="day" tick={{ fontSize: 10 }} minTickGap={24} />
              <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
              <Tooltip />
              <Line type="monotone" dataKey="value" name={t(`ind_${chosen}`)} stroke="#1B4F8A" strokeWidth={2} dot={points.length < 40} />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
