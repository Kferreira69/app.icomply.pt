'use client';

// Turns one publication into a task in a project.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { X } from 'lucide-react';
import { regulatoryFeedApi } from '@/lib/api';
import { errorText, input, primary, secondary } from './shared';

const label = 'block text-sm font-medium text-gray-700 mb-1';

export function TaskDialog({ item, onClose, onCreated }: {
  item: { id: string; title: string };
  onClose: () => void;
  onCreated: () => void;
}) {
  const t = useTranslations('regulatoryFeed');
  const options = useQuery({
    queryKey: ['regulatory-task-options'],
    queryFn: () => regulatoryFeedApi.taskOptions().then((r) => r.data as { projects: { id: string; name: string }[]; people: { id: string; name: string }[] }),
  });
  const [title, setTitle] = useState(item.title.slice(0, 300));
  const [projectId, setProject] = useState('');
  const [assigneeId, setAssignee] = useState('');
  const [dueDate, setDue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const noProjects = options.data && options.data.projects.length === 0;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await regulatoryFeedApi.createTask(item.id, {
        title: title.trim(), projectId,
        assigneeId: assigneeId || undefined,
        dueDate: dueDate || undefined,
      });
      onCreated();
    } catch (err: any) {
      setError(errorText(err, t('actionError')));
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-label={t('createTask')} className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-gray-900">{t('createTask')}</h2>
          <button type="button" onClick={onClose} aria-label={t('close')} className="p-2 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div>
          <label htmlFor="rf-title" className={label}>{t('taskTitle')}</label>
          <input id="rf-title" required maxLength={300} className={input} value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div>
          <label htmlFor="rf-project" className={label}>{t('taskProject')}</label>
          <select id="rf-project" required className={input} value={projectId} onChange={(e) => setProject(e.target.value)}>
            <option value="">{t('choose')}</option>
            {(options.data?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          {noProjects && <p className="text-xs text-amber-700 mt-1">{t('taskNoProjects')}</p>}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="rf-assignee" className={label}>{t('taskAssignee')}</label>
            <select id="rf-assignee" className={input} value={assigneeId} onChange={(e) => setAssignee(e.target.value)}>
              <option value="">{t('nobody')}</option>
              {(options.data?.people ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="rf-due" className={label}>{t('taskDue')}</label>
            <input id="rf-due" type="date" className={input} value={dueDate} onChange={(e) => setDue(e.target.value)} />
          </div>
        </div>
        <p className="text-xs text-gray-500">{t('taskDescriptionHint')}</p>
        {(error || options.isError) && <p role="alert" className="text-sm text-red-600">{error ?? t('actionError')}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondary}>{t('cancel')}</button>
          <button type="submit" disabled={busy || !projectId || !title.trim()} className={primary}>{t('createTask')}</button>
        </div>
      </form>
    </div>
  );
}
