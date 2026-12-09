// Totals only: the public page never names a risk.
export interface RiskTotals {
  levels: { critical: number; high: number; medium: number; low: number };
  status: { open: number; mitigated: number; accepted: number; closed: number };
}

const LEVELS = [['critical', 'riskCritical'], ['high', 'riskHigh'], ['medium', 'riskMedium'], ['low', 'riskLow']] as const;
const STATES = [['open', 'riskOpen'], ['mitigated', 'riskMitigated'], ['accepted', 'riskAccepted'], ['closed', 'riskClosed']] as const;

export function RiskSummary({ totals, t }: { totals: RiskTotals; t: (key: any) => string }) {
  const row = (title: string, items: { label: string; value: number }[]) => (
    <div>
      <h3 className="text-sm font-semibold text-gray-700 mb-2">{title}</h3>
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {items.map(item => (
          <div key={item.label} className="bg-white border border-gray-100 rounded-xl p-3 text-center shadow-sm flex flex-col-reverse">
            <dt className="text-xs text-gray-500 mt-0.5">{item.label}</dt>
            <dd className="text-xl font-bold text-gray-900">{item.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );

  return (
    <section aria-label={t('riskSummaryTitle')} className="space-y-4">
      <h2 className="text-lg font-bold text-gray-900">{t('riskSummaryTitle')}</h2>
      {row(t('riskByLevel'), LEVELS.map(([key, label]) => ({ label: t(label), value: totals.levels[key] })))}
      {row(t('riskByStatus'), STATES.map(([key, label]) => ({ label: t(label), value: totals.status[key] })))}
      <p className="text-xs text-gray-500">{t('riskNoDetail')}</p>
    </section>
  );
}
