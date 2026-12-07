'use client';

import { useTranslations } from 'next-intl';

/** The words for the stored codes, taken from the screens that already name them. */
export function useOptionLabel() {
  const t = useTranslations('automationRules');
  const tTasks = useTranslations('tasks');
  const tAudits = useTranslations('audits');
  const tApprovals = useTranslations('approvals');
  const tControls = useTranslations('unifiedControls');
  const tRag = useTranslations('rag');
  return (field: string, value: string): string => {
    switch (field) {
      case 'priority': return tTasks(`priorities.${value}`);
      case 'auditType': return tAudits(`type.${value}`);
      case 'entityType': return tApprovals(`entity.${value}`);
      case 'status': return tApprovals(`status.${value}`);
      case 'domain': return tControls(`domain.${value}`);
      case 'rag': return tRag(`status.${value}`);
      case 'role': return t(`role_${value}`);
      default: return value;
    }
  };
}
