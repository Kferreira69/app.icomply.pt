'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { orgRolesApi } from '@/lib/api';
import { errorMessage } from '@/lib/download';
import { ShieldCheck, Plus, Trash2, Edit2, Loader2, CheckCircle, Save } from 'lucide-react';
import { cn } from '@/lib/utils';

const ALL_MODULES = [
  'dashboard', 'projects', 'risks', 'evidence', 'audits', 'capa', 'reports', 'policies', 'gdpr', 'nis2', 'dora', 'soa', 'vendors', 'denuncias', 'hrCompliance', 'aiGovernance', 'aml', 'antiBribery', 'workforce', 'quality', 'environment',
];

const PERMISSION_LEVELS = [
  { value: 'none',  color: 'bg-gray-100 text-gray-500' },
  { value: 'read',  color: 'bg-blue-100 text-blue-700' },
  { value: 'write', color: 'bg-green-100 text-green-700' },
];

/** Anything other than read or write gives no access, which is how the server reads it. */
const levelOf = (value: unknown) => (value === 'read' || value === 'write' ? value : 'none');
const withKnownLevels = (permissions: Record<string, unknown> | null | undefined) =>
  Object.fromEntries(Object.entries(permissions || {}).map(([key, value]) => [key, levelOf(value)]));

const inp = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none';

export default function CustomRolesPage() {
  const t = useTranslations('rolesPage');
  const qc = useQueryClient();
  const [editing, setEditing] = useState<any>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: '', description: '', permissions: {} as Record<string, string> });
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState('');

  const { data: roles = [], isLoading } = useQuery({
    queryKey: ['org-roles'],
    queryFn: () => orgRolesApi.list().then(r => r.data),
  });

  const createMutation = useMutation({
    mutationFn: (d: any) => orgRolesApi.create(d),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['org-roles'] }); setShowForm(false); setForm({ name: '', description: '', permissions: {} }); },
    onError: async (error: unknown) => setSaveError((await errorMessage(error)) ?? t('saveError')),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, ...d }: any) => orgRolesApi.update(id, d),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['org-roles'] }); setEditing(null); setSaved(true); setTimeout(() => setSaved(false), 2000); },
    onError: async (error: unknown) => setSaveError((await errorMessage(error)) ?? t('saveError')),
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => orgRolesApi.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['org-roles'] }),
  });

  const togglePermission = (moduleKey: string) => {
    const current = levelOf((editing?.permissions || form.permissions)[moduleKey]);
    const next = current === 'none' ? 'read' : current === 'read' ? 'write' : 'none';
    if (editing) setEditing((p: any) => ({ ...p, permissions: { ...p.permissions, [moduleKey]: next } }));
    else setForm(p => ({ ...p, permissions: { ...p.permissions, [moduleKey]: next } }));
  };

  const PermGrid = ({ perms, onToggle }: { perms: Record<string, string>; onToggle: (k: string) => void }) => (
    <div className="grid grid-cols-2 gap-1.5 mt-3">
      {ALL_MODULES.map(m => {
        const level = levelOf(perms[m]);
        const config = PERMISSION_LEVELS.find(p => p.value === level)!;
        return (
          <button key={m} onClick={() => onToggle(m)} type="button" title={t(`level.${level}`)}
            className={cn('flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors',
              level === 'none' ? 'bg-gray-50 border-gray-200 text-gray-400 hover:border-gray-300' : `${config.color} border-transparent`)}>
            <span className="truncate">{t(`module.${m}`)}</span>
            <span className="ml-1 flex-shrink-0 text-[10px]">{level === 'none' ? '—' : level === 'read' ? 'R' : 'RW'}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="max-w-2xl space-y-5">
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-indigo-600" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-gray-900">{t('title')}</h2>
              <p className="text-xs text-gray-500">{t('subtitle')}</p>
            </div>
          </div>
          <button onClick={() => { setSaveError(''); setShowForm(true); setEditing(null); }}
            className="flex items-center gap-1.5 text-sm text-primary hover:underline">
            <Plus className="w-4 h-4" /> {t('newRole')}
          </button>
        </div>

        {showForm && (
          <div className="bg-gray-50 rounded-xl p-4 mb-5 space-y-3 border border-gray-200">
            <h3 className="text-sm font-semibold text-gray-800">{t('newRoleTitle')}</h3>
            <input className={inp} value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder={t('namePlaceholder')} />
            <input className={inp} value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} placeholder={t('descriptionOptional')} />
            <p className="text-xs font-medium text-gray-500 mt-1">{t('permissionsHint')}</p>
            <PermGrid perms={form.permissions} onToggle={togglePermission} />
            {saveError && <p role="alert" className="text-xs text-red-600">{saveError}</p>}
            <div className="flex gap-2 pt-1">
              <button onClick={() => setShowForm(false)} className="flex-1 py-2 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-100">{t('cancel')}</button>
              <button onClick={() => { setSaveError(''); createMutation.mutate(form); }} disabled={!form.name || createMutation.isPending}
                className="flex-1 py-2 bg-primary text-white rounded-lg text-sm font-medium disabled:opacity-50 flex items-center justify-center gap-1.5">
                {createMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />} {t('create')}
              </button>
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="flex items-center justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
        ) : (roles as any[]).length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-8">{t('empty')}</p>
        ) : (
          <div className="space-y-3">
            {(roles as any[]).map((role: any) => (
              <div key={role.id} className="border border-gray-100 rounded-xl overflow-hidden">
                <div className="flex items-center justify-between p-4">
                  <div>
                    <p className="text-sm font-semibold text-gray-900">{role.name}</p>
                    {role.description && <p className="text-xs text-gray-500 mt-0.5">{role.description}</p>}
                    <p className="text-xs text-gray-400 mt-1">
                      {t('modulesWithAccess', { count: Object.entries(role.permissions || {}).filter(([, v]) => levelOf(v) !== 'none').length })}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button onClick={() => { setSaveError(''); setShowForm(false); setEditing(editing?.id === role.id ? null : { ...role, permissions: withKnownLevels(role.permissions) }); }}
                      title={t('edit')} aria-label={t('edit')}
                      className="p-1.5 hover:bg-gray-50 rounded-lg text-gray-400 hover:text-gray-700">
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={() => removeMutation.mutate(role.id)}
                      title={t('remove')} aria-label={t('remove')}
                      className="p-1.5 hover:bg-red-50 rounded-lg text-gray-400 hover:text-red-500">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {editing?.id === role.id && (
                  <div className="border-t border-gray-100 p-4 space-y-3">
                    <input className={inp} value={editing.name} onChange={e => setEditing((p: any) => ({ ...p, name: e.target.value }))} />
                    <input className={inp} value={editing.description || ''} onChange={e => setEditing((p: any) => ({ ...p, description: e.target.value }))} placeholder={t('description')} />
                    <PermGrid perms={editing.permissions} onToggle={togglePermission} />
                    {saveError && <p role="alert" className="text-xs text-red-600">{saveError}</p>}
                    <div className="flex gap-2 pt-1">
                      <button onClick={() => setEditing(null)} className="flex-1 py-2 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-100">{t('cancel')}</button>
                      {/* Only the editable fields: the server refuses the rest of the record. */}
                      <button
                        onClick={() => {
                          setSaveError('');
                          updateMutation.mutate({ id: editing.id, name: editing.name, description: editing.description ?? '', permissions: editing.permissions });
                        }}
                        disabled={!editing.name || updateMutation.isPending}
                        className="flex-1 py-2 bg-primary text-white rounded-lg text-sm font-medium disabled:opacity-50 flex items-center justify-center gap-1.5">
                        {updateMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : saved ? <CheckCircle className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                        {saved ? t('saved') : t('save')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 text-xs text-blue-700 space-y-1">
        <p>{t.rich('baseNote', { strong: c => <strong>{c}</strong> })}</p>
        <p>{t.rich('cycleNote', { strong: c => <strong>{c}</strong> })}</p>
      </div>
    </div>
  );
}
