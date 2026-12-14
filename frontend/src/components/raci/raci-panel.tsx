'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { raciApi, type RaciRole, type RaciEntityType } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Plus, X, Loader2, Users } from 'lucide-react';

const ROLE_META: Record<RaciRole, { label: string; full: string; color: string; bg: string }> = {
  R: { label: 'R', full: 'Responsible',  color: 'text-blue-700',   bg: 'bg-blue-100' },
  A: { label: 'A', full: 'Accountable',  color: 'text-purple-700', bg: 'bg-purple-100' },
  C: { label: 'C', full: 'Consulted',    color: 'text-amber-700',  bg: 'bg-amber-100' },
  I: { label: 'I', full: 'Informed',     color: 'text-green-700',  bg: 'bg-green-100' },
};

interface RaciPanelProps {
  entityType: RaciEntityType;
  entityId: string;
  readonly?: boolean;
  compact?: boolean;
}

interface UserOption { id: string; firstName: string; lastName: string; avatarUrl?: string; }

function UserAvatar({ user, size = 'sm' }: { user: UserOption; size?: 'sm' | 'xs' }) {
  const initials = `${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}`;
  const sz = size === 'xs' ? 'w-6 h-6 text-[10px]' : 'w-7 h-7 text-xs';
  if (user.avatarUrl) {
    return <img src={user.avatarUrl} alt={initials} className={cn(sz, 'rounded-full object-cover')} />;
  }
  return (
    <div className={cn(sz, 'rounded-full bg-primary flex items-center justify-center font-bold text-white flex-shrink-0')}>
      {initials}
    </div>
  );
}

/** Espaço que o menu de adicionar precisa; abaixo disto, abre para cima (ou encolhe e passa a deslizar). */
const MENU_HEIGHT = 380;
const MENU_MARGIN = 12;
type MenuPlace = { right: number; top?: number; bottom?: number; maxHeight: number };

function AddUserDropdown({ onAdd, excludeIds }: { onAdd: (userId: string, role: RaciRole) => void; excludeIds: string[] }) {
  const t = useTranslations('raci');
  const tc = useTranslations('common');
  const [open, setOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserOption | null>(null);
  const [selectedRole, setSelectedRole] = useState<RaciRole>('R');
  const [place, setPlace] = useState<MenuPlace | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // O menu é posicionado em relação ao ecrã (não ao quadro onde está): dentro de um
  // modal com deslize ficava por baixo da zona visível e os papéis apareciam cortados.
  const openMenu = () => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return setOpen(true);
    const below = window.innerHeight - rect.bottom - MENU_MARGIN;
    const above = rect.top - MENU_MARGIN;
    const right = Math.max(MENU_MARGIN, window.innerWidth - rect.right);
    setPlace(below >= MENU_HEIGHT || below >= above
      ? { right, top: rect.bottom + 4, maxHeight: Math.max(below, 200) }
      : { right, bottom: window.innerHeight - rect.top + 4, maxHeight: Math.max(above, 200) });
    setOpen(true);
  };

  // Em posição fixa o menu não acompanha o deslize do quadro: fecha-o.
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (!menuRef.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); };
  }, [open]);

  const { data } = useQuery({
    queryKey: ['raci-people'],
    queryFn: () => raciApi.people().then(r => r.data ?? []),
    enabled: open,
  });

  const users: UserOption[] = (data ?? []).filter((u: UserOption) => !excludeIds.includes(u.id));

  const handleAdd = () => {
    if (!selectedUser) return;
    onAdd(selectedUser.id, selectedRole);
    setOpen(false);
    setSelectedUser(null);
    setSelectedRole('R');
  };

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        onClick={() => (open ? setOpen(false) : openMenu())}
        className="flex items-center gap-1.5 text-xs text-primary hover:text-primary/80 font-medium px-2 py-1 rounded-lg hover:bg-primary/5 transition-colors"
      >
        <Plus className="w-3.5 h-3.5" /> {tc('add')}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div
            ref={menuRef}
            style={place ? { right: place.right, top: place.top, bottom: place.bottom, maxHeight: place.maxHeight } : undefined}
            className="fixed w-72 max-w-[calc(100vw-1.5rem)] overflow-y-auto bg-white border border-gray-200 rounded-xl shadow-xl z-20 p-3 space-y-3">
            <p className="text-xs font-semibold text-gray-600">{t('assignRole')}</p>

            {/* Role selector */}
            <div className="grid grid-cols-2 gap-1">
              {(Object.keys(ROLE_META) as RaciRole[]).map(role => (
                <button key={role} onClick={() => setSelectedRole(role)}
                  aria-pressed={selectedRole === role}
                  className={cn('py-1.5 px-2 rounded-lg text-xs font-bold transition-colors text-left',
                    selectedRole === role
                      ? `${ROLE_META[role].bg} ${ROLE_META[role].color}`
                      : 'bg-gray-100 text-gray-500 hover:bg-gray-200',
                  )}>
                  {role} — {ROLE_META[role].full}
                </button>
              ))}
            </div>
            <p className="text-[10px] text-gray-400">{t(`description.${selectedRole}`)}</p>

            {/* User selector */}
            <div className="max-h-40 overflow-y-auto space-y-0.5 border border-gray-100 rounded-lg p-1">
              {users.length === 0 && (
                <p className="text-xs text-gray-400 text-center py-3">{t('noUsers')}</p>
              )}
              {users.map(u => (
                <button key={u.id} onClick={() => setSelectedUser(u)}
                  className={cn('flex items-center gap-2 w-full px-2 py-1.5 rounded-lg text-xs transition-colors',
                    selectedUser?.id === u.id ? 'bg-primary text-white' : 'hover:bg-gray-50 text-gray-700',
                  )}>
                  <UserAvatar user={u} size="xs" />
                  <span className="truncate">{u.firstName} {u.lastName}</span>
                </button>
              ))}
            </div>

            <button
              onClick={handleAdd}
              disabled={!selectedUser}
              className="w-full bg-primary text-white rounded-lg py-2 text-xs font-medium hover:bg-primary/90 disabled:opacity-40"
            >
              {t('assignAs', { role: ROLE_META[selectedRole].full })}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export function RaciPanel({ entityType, entityId, readonly = false, compact = false }: RaciPanelProps) {
  const t = useTranslations('raci');
  const qc = useQueryClient();
  const qKey = ['raci', entityType, entityId];

  const { data, isLoading } = useQuery({
    queryKey: qKey,
    queryFn: () => raciApi.getForEntity(entityType, entityId).then(r => r.data),
  });

  // the record, "my role", the matrix and the counters all read assignments
  const refresh = () => qc.invalidateQueries({ predicate: q => String(q.queryKey[0]).startsWith('raci') });

  const assignMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: RaciRole }) =>
      raciApi.assign({ entityType, entityId, userId, role }),
    onSuccess: refresh,
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => raciApi.remove(id),
    onSuccess: refresh,
  });
  const failed: any = assignMutation.error ?? removeMutation.error;

  if (isLoading) return (
    <div className="flex items-center justify-center py-6">
      <Loader2 className="w-5 h-5 animate-spin text-gray-300" />
    </div>
  );

  const grouped = data?.grouped ?? { R: [], A: [], C: [], I: [] };
  const allAssigned = data?.assignments ?? [];
  const assignedUserIds = allAssigned.map((a: any) => a.userId);

  if (compact) {
    // Compact mode: just show colored badges inline
    return (
      <div className="flex items-center gap-1 flex-wrap">
        {(Object.keys(ROLE_META) as RaciRole[]).map(role => {
          const items = grouped[role];
          if (items.length === 0) return null;
          return items.map((a: any) => (
            <span key={a.id} className={cn('inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold', ROLE_META[role].bg, ROLE_META[role].color)}>
              {role}: {a.user.firstName} {a.user.lastName?.[0]}.
            </span>
          ));
        })}
        {allAssigned.length === 0 && (
          <span className="text-xs text-gray-400 italic">{t('notDefined')}</span>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-gray-400" />
          <h4 className="text-sm font-semibold text-gray-700">{t('matrixTitle')}</h4>
        </div>
        {!readonly && (
          <AddUserDropdown
            onAdd={(userId, role) => assignMutation.mutate({ userId, role })}
            excludeIds={[]}
          />
        )}
      </div>

      {failed && <p role="alert" className="text-xs text-red-600">{failed?.response?.data?.message?.toString() ?? t('actionError')}</p>}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {(Object.keys(ROLE_META) as RaciRole[]).map(role => {
          const meta = ROLE_META[role];
          const items = grouped[role] ?? [];
          return (
            <div key={role} className={cn('rounded-xl border-2 p-3', items.length > 0 ? 'border-transparent' : 'border-dashed border-gray-200')}>
              <div className="flex items-center gap-1.5 mb-2">
                <span className={cn('w-6 h-6 rounded-lg flex items-center justify-center text-xs font-bold flex-shrink-0', meta.bg, meta.color)}>
                  {meta.label}
                </span>
                <div>
                  <p className="text-xs font-semibold text-gray-700 leading-tight">{meta.full}</p>
                  <p className="text-[10px] text-gray-400 leading-tight">{t(`description.${role}`)}</p>
                </div>
              </div>

              <div className="space-y-1.5">
                {items.length === 0 && (
                  <p className="text-[10px] text-gray-300 italic">{t('unassigned')}</p>
                )}
                {items.map((a: any) => (
                  <div key={a.id} className="flex items-center gap-1.5 group">
                    <UserAvatar user={a.user} size="xs" />
                    <span className="text-xs text-gray-700 flex-1 truncate">
                      {a.user.firstName} {a.user.lastName}
                    </span>
                    {!readonly && (
                      <button
                        onClick={() => removeMutation.mutate(a.id)}
                        aria-label={t('removeAssignment')}
                        title={t('removeAssignment')}
                        className="opacity-60 group-hover:opacity-100 p-0.5 hover:bg-red-100 rounded text-red-400 transition-all"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
