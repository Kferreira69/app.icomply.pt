'use client';

import { forwardRef, type SelectHTMLAttributes } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { tasksApi } from '@/lib/api';

export const NOBODY = 'none';

export interface Person { id: string; firstName: string; lastName: string }

// Only those who may change tasks get the list: for everyone else `people` stays undefined.
export function useAssignees() {
  return useQuery<Person[]>({
    queryKey: ['task-assignees'],
    queryFn: () => tasksApi.assignees().then(r => r.data),
    staleTime: 60_000,
    retry: false,
  });
}

interface Props extends SelectHTMLAttributes<HTMLSelectElement> {
  people: Person[];
  // Whoever holds the task now stays in the list even if no longer active, so saving does not drop them.
  current?: Person | null;
  // Shown, and not selectable again, while nothing was chosen (value ''), apart from "nobody"
  placeholder?: string;
}

export const AssigneeSelect = forwardRef<HTMLSelectElement, Props>(function AssigneeSelect(
  { people, current, placeholder, ...props },
  ref,
) {
  const t = useTranslations('tasks');
  const list = current && !people.some(p => p.id === current.id) ? [current, ...people] : people;
  return (
    <select ref={ref} {...props}>
      {placeholder && <option value="" disabled>{placeholder}</option>}
      <option value={placeholder ? NOBODY : ''}>{t('noAssignee')}</option>
      {list.map(p => <option key={p.id} value={p.id}>{p.firstName} {p.lastName}</option>)}
    </select>
  );
});
