'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { reportsApi } from '@/lib/api';
import { errorMessage, saveBlobResponse } from '@/lib/download';

/** Generates the PDF report of one audit and downloads it, saying so when it cannot. */
export function useAuditReport(auditId?: string) {
  const t = useTranslations('audits');
  const [isGenerating, setIsGenerating] = useState(false);

  const generate = async () => {
    if (!auditId) return;
    setIsGenerating(true);
    try {
      let { data: report } = await reportsApi.generate({ type: 'AUDIT_REPORT', format: 'PDF', parameters: { auditId } });
      // The file is written after the request returns: wait for it before downloading.
      for (let i = 0; i < 30 && report.status === 'PENDING'; i++) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        report = (await reportsApi.get(report.id)).data;
      }
      if (report.status === 'READY') saveBlobResponse(await reportsApi.download(report.id), `${report.name}.pdf`);
      else if (report.status === 'PENDING') alert(t('reportPending'));
      else alert(t('reportFailed'));
    } catch (e) {
      alert((await errorMessage(e)) ?? t('reportFailed'));
    } finally {
      setIsGenerating(false);
    }
  };

  return { generate, isGenerating };
}
