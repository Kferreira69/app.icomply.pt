import { NotificationType } from '../generated/prisma/client';

/** The subject tabs of the notifications page. */
export enum NotificationCategory {
  tasks = 'tasks',
  risks = 'risks',
  evidence = 'evidence',
  capa = 'capa',
}

/** Each tab shows every stored type of its subject; the other types are under "all" and "unread" only. */
export const CATEGORY_TYPES: Record<NotificationCategory, NotificationType[]> = {
  tasks: ['TASK_ASSIGNED', 'TASK_DUE_SOON', 'TASK_OVERDUE', 'TASK_COMPLETED'],
  risks: ['RISK_HIGH', 'RISK_STATUS_CHANGED'],
  evidence: ['EVIDENCE_EXPIRING', 'EVIDENCE_REJECTED'],
  capa: ['CAPA_ASSIGNED', 'CAPA_DUE_SOON', 'CAPA_OVERDUE'],
};
