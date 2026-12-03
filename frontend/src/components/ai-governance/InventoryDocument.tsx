'use client';

// The whole inventory on paper (or PDF, through the browser's print window).
import { useLocale, useTranslations } from 'next-intl';
import { Printer, X } from 'lucide-react';
import { useAuthStore } from '@/store/auth-store';

export function InventoryDocument({ systems, onClose }: { systems: any[]; onClose: () => void }) {
  const t = useTranslations('aiInventory');
  const locale = useLocale();
  const organization = useAuthStore((s) => s.user?.organization?.name);
  const day = (v?: string | null) => (v ? new Date(v).toLocaleDateString(locale) : '—');
  const ordered = [...systems.filter((s) => !s.retiredAt), ...systems.filter((s) => s.retiredAt)];

  const facts = (s: any): Array<[string, string]> => [
    [t('vendor'), [s.vendor, s.version].filter(Boolean).join(' · ') || '—'],
    [t('purpose'), s.purpose || '—'],
    [t('departmentOwner'), [s.department, s.owner].filter(Boolean).join(' · ') || '—'],
    [t('status'), t(`status_${s.status}`)],
    [t('level'), t(`level_${s.aiActRiskLevel}`)],
    [t('justification'), s.classification
      ? `${s.classification.rationale || '—'} (${t('classifiedOn', { date: day(s.classification.assessedAt) })})`
      : t('notClassified')],
    [t('oversight'), s.humanOversight ? t('yes') : t('no')],
    [t('thirdParty'), s.isThirdParty ? t('yes') : t('no')],
    [t('controls'), s.iso42001Controls?.join(', ') || '—'],
    [t('assessments'), s.impactAssessments?.map((a: any) => `${a.title} (${t(`assessment_${a.status}`)})`).join('; ') || '—'],
    ...(s.retiredAt ? [[t('retired'), `${day(s.retiredAt)} · ${s.retiredReason ?? ''}`] as [string, string]] : []),
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 print:static print:bg-white print:p-0">
      <div role="dialog" aria-modal="true" aria-label={t('documentTitle')}
        className="inventory-file bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto print:max-h-none print:shadow-none">
        <div className="flex justify-end gap-2 p-4 border-b sticky top-0 bg-white print:hidden">
          <button type="button" onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium"><Printer className="w-4 h-4" /> {t('print')}</button>
          <button type="button" onClick={onClose} aria-label={t('close')} className="p-2 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100"><X className="w-5 h-5" /></button>
        </div>
        <article className="p-6 space-y-5 text-sm text-gray-800">
          {/* not a <header>: the global print rules hide those */}
          <div>
            <h2 className="text-xl font-bold text-gray-900">{t('documentTitle')}</h2>
            <p className="text-gray-500">{[organization, day(new Date().toISOString())].filter(Boolean).join(' · ')}</p>
            <p className="text-gray-500">{t('documentCount', { count: ordered.length })}</p>
          </div>
          {ordered.map((s) => (
            <section key={s.id} className="break-inside-avoid border-t pt-3">
              <h3 className="font-bold text-gray-900 mb-1 break-words">{s.name}</h3>
              <dl className="grid grid-cols-1 sm:grid-cols-[11rem_minmax(0,1fr)] print:grid-cols-[11rem_minmax(0,1fr)] gap-x-4 gap-y-1">
                {facts(s).map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-gray-500">{k}</dt>
                    <dd className="break-words whitespace-pre-wrap">{v}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </article>
      </div>
      <style>{`@media print {
        body * { visibility: hidden; }
        .inventory-file, .inventory-file * { visibility: visible; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .inventory-file { position: absolute; left: 0; top: 0; width: 100%; max-width: none; overflow: visible; page-break-inside: auto; }
      }`}</style>
    </div>
  );
}
