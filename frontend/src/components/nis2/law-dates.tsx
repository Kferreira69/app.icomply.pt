'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { nis2IncidentsApi } from '@/lib/api';
import { usePermissions } from '@/hooks/use-permissions';
import { instantOf, localDateTime } from '@/lib/utils';

const FIELDS = ['significantAt', 'impactEndedAt', 'resolvedAt'] as const;
type Field = (typeof FIELDS)[number];

/** The dates the Portuguese deadlines count from (Decreto-Lei n.º 125/2025). */
export function LawDates({ incident }: { incident: any }) {
  const t = useTranslations('nis2.law');
  const tCommon = useTranslations('common');
  const qc = useQueryClient();
  const { can } = usePermissions();
  const saved = (field: Field) => (incident[field] ? localDateTime(incident[field]) : '');
  const [changes, setChanges] = useState<Partial<Record<Field, string>>>({});

  const mutation = useMutation({
    mutationFn: () => nis2IncidentsApi.update(incident.id, Object.fromEntries(
      Object.entries(changes).map(([field, value]) => [field, instantOf(value!)]),
    )),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['nis2-incidents'] }),
        qc.invalidateQueries({ queryKey: ['nis2-incident', incident.id] }),
      ]);
      setChanges({});
    },
  });
  const canWrite = can('nis2', 2);

  return (
    <div className="space-y-2 rounded-xl border border-gray-100 bg-gray-50/60 p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t('title')}</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {FIELDS.map(field => (
          <label key={field} className="block text-xs font-medium text-gray-600">
            {t(field)}
            <input
              type="datetime-local"
              disabled={!canWrite}
              value={changes[field] ?? saved(field)}
              onChange={e => setChanges(c => ({ ...c, [field]: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs disabled:bg-gray-100"
            />
          </label>
        ))}
      </div>
      <p className="text-[11px] text-gray-500">{t('hint')}</p>
      {incident.resolvedInTwoHours && <p className="text-[11px] font-medium text-blue-700">{t('exempt')}</p>}
      {Object.keys(changes).length > 0 && (
        <button
          type="button"
          onClick={() => mutation.mutate()}
          disabled={mutation.isPending}
          className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-primary/90 disabled:opacity-50"
        >
          {tCommon('save')}
        </button>
      )}
    </div>
  );
}
