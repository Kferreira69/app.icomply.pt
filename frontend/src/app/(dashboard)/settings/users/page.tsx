'use client';
import { useAuthStore } from '@/store/auth-store';

import { useState, useRef, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { formatDistanceToNow } from 'date-fns';
import { enGB, es, fr, pt } from 'date-fns/locale';
import { usersApi, permissionsApi, orgRolesApi } from '@/lib/api';
import {
  UserPlus, Search, Loader2, Mail, Shield, SlidersHorizontal,
  X, KeyRound, UserCheck, UserX, MoreVertical, Eye, EyeOff, Copy, Trash2, AlertTriangle,
} from 'lucide-react';
import { cn, getStatusColor, getInitials } from '@/lib/utils';
import { useForm } from 'react-hook-form';
import { UserPermissionsPanel } from '@/components/permissions/user-permissions-panel';

const DATE_LOCALES: Record<string, typeof pt> = { pt, en: enGB, es, fr };

/* ── Invite Modal ─────────────────────────────────────────────── */
function InviteModal({ onClose, duplicateFrom }: { onClose: () => void; duplicateFrom?: any }) {
  const me = useAuthStore(st => st.user);
  const t = useTranslations('usersPage');
  const qc = useQueryClient();
  const { register, handleSubmit, formState: { isSubmitting } } = useForm<{
    email: string; firstName: string; lastName: string; role: string;
  }>({
    defaultValues: duplicateFrom
      ? { role: duplicateFrom.role, lastName: duplicateFrom.lastName }
      : undefined,
  });

  const inviteMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await usersApi.invite(data);
      const newUser = res.data;

      // If duplicating, copy the source user's module permissions onto the new user.
      if (duplicateFrom?.id && newUser?.id) {
        try {
          const sourcePerms = await permissionsApi
            .getUserPermissions(duplicateFrom.id)
            .then(r => r.data as Record<string, number>);
          const permsArray = Object.entries(sourcePerms).map(([module, level]) => ({ module, level }));
          await permissionsApi.setUserPermissions(newUser.id, permsArray);
        } catch {
          // Non-fatal: user was created successfully even if permission copy fails
          // (e.g. duplicating from an ADMIN, whose permissions are implicit/full-access).
        }
      }

      return res;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); onClose(); },
  });

  const ROLE_LABELS: Record<string, string> = {
    ADMIN: t('roleAdmin'),
    CISO: t('roleCiso'),
    COMPLIANCE_MANAGER: t('roleComplianceManager'),
    CONSULTANT: t('roleConsultant'),
    INTERNAL_AUDITOR: t('roleInternalAuditor'),
    EXTERNAL_AUDITOR: t('roleExternalAuditor'),
    LEGAL: t('roleLegal'),
    HEAD_RH: t('roleHeadRh'),
    TECNICO_IT: t('roleTecnicoIt'),
    VIEWER: t('roleViewer'),
    // support agents can only be created by a platform super-admin (the server enforces it too)
    ...(me?.role === 'SUPER_ADMIN' ? { SUPPORT: t('roleSupport') } : {}),
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-lg font-bold text-gray-900">{t('inviteUser')}</h3>
            {duplicateFrom && (
              <p className="text-sm text-gray-500 mt-0.5">
                {t('duplicating', { name: `${duplicateFrom.firstName} ${duplicateFrom.lastName}` })}
              </p>
            )}
          </div>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-lg"><X className="w-4 h-4" /></button>
        </div>
        <form onSubmit={handleSubmit(d => inviteMutation.mutate(d))} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('email')} *</label>
            <input
              {...register('email', { required: true })}
              type="email"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none"
              placeholder={t('emailPlaceholder')}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('firstName')} *</label>
              <input
                {...register('firstName', { required: true })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none"
                placeholder={t('firstNamePlaceholder')}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('lastName')} *</label>
              <input
                {...register('lastName', { required: true })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none"
                placeholder={t('lastNamePlaceholder')}
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('role')}</label>
            <select {...register('role')} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none">
              {Object.entries(ROLE_LABELS).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="flex-1 border border-gray-300 rounded-lg py-2 text-sm hover:bg-gray-50">
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={inviteMutation.isPending || isSubmitting}
              className="flex-1 bg-primary text-white rounded-lg py-2 text-sm font-medium hover:bg-primary/90 disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {inviteMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              <Mail className="w-4 h-4" /> {t('sendInvite')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ── Set Password Modal ───────────────────────────────────────── */
function SetPasswordModal({ user, onClose }: { user: any; onClose: () => void }) {
  const t = useTranslations('usersPage');
  const qc = useQueryClient();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');

  const mutation = useMutation({
    mutationFn: () => usersApi.setPassword(user.id, password),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); onClose(); },
    onError: (e: any) => setError(e?.response?.data?.message || t('setPasswordError')),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return setError(t('minChars'));
    if (password !== confirm) return setError(t('passwordMismatch'));
    setError('');
    mutation.mutate();
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-lg font-bold text-gray-900">{t('setPassword')}</h3>
            <p className="text-sm text-gray-500 mt-0.5">{user.firstName} {user.lastName} — {user.email}</p>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-lg"><X className="w-4 h-4" /></button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('newPassword')}</label>
            <div className="relative">
              <input
                type={show ? 'text' : 'password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 pr-10 text-sm focus:ring-2 focus:ring-primary outline-none"
                placeholder={t('minChars')}
              />
              <button type="button" onClick={() => setShow(s => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">
                {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('confirmPassword')}</label>
            <input
              type={show ? 'text' : 'password'}
              value={confirm}
              onChange={e => setConfirm(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none"
              placeholder={t('repeatPassword')}
            />
          </div>

          {/* Strength indicator */}
          <div className="flex gap-1">
            {[8, 12, 16].map((len, i) => (
              <div key={i} className={cn('h-1 flex-1 rounded', password.length >= len ? ['bg-red-400', 'bg-yellow-400', 'bg-green-500'][i] : 'bg-gray-200')} />
            ))}
            <span className="text-xs text-gray-400 ml-1">{password.length < 8 ? t('strengthWeak') : password.length < 12 ? t('strengthFair') : password.length < 16 ? t('strengthGood') : t('strengthStrong')}</span>
          </div>

          {error && <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>}

          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="flex-1 border border-gray-300 rounded-lg py-2 text-sm hover:bg-gray-50">
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={mutation.isPending}
              className="flex-1 bg-primary text-white rounded-lg py-2 text-sm font-medium hover:bg-primary/90 disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {mutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              <KeyRound className="w-4 h-4" /> {t('savePassword')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ── Permissions Drawer ───────────────────────────────────────── */
function PermissionsDrawer({ user, onClose }: { user: any; onClose: () => void }) {
  return (
    <>
      <div className="fixed inset-0 bg-black/40 z-40 transition-opacity" onClick={onClose} />
      <div className="fixed right-0 top-0 h-full w-full max-w-2xl bg-white shadow-2xl z-50 flex flex-col animate-in slide-in-from-right duration-300">
        <UserPermissionsPanel
          userId={user.id}
          userName={`${user.firstName} ${user.lastName}`}
          userRole={user.role}
          onClose={onClose}
        />
      </div>
    </>
  );
}

/* ── Delete Confirmation Modal ────────────────────────────────── */
function DeleteUserModal({ user, onClose }: { user: any; onClose: () => void }) {
  const t = useTranslations('usersPage');
  const qc = useQueryClient();
  const [error, setError] = useState('');

  const mutation = useMutation({
    mutationFn: () => usersApi.remove(user.id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); onClose(); },
    onError: (e: any) => {
      setError(e?.response?.data?.message || t('deleteError'));
    },
  });

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
              <AlertTriangle className="w-4.5 h-4.5 text-red-600" />
            </div>
            <h3 className="text-lg font-bold text-gray-900">{t('deleteUser')}</h3>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-lg"><X className="w-4 h-4" /></button>
        </div>

        <p className="text-sm text-gray-600 mb-1">
          {t.rich('deleteConfirm', { name: `${user.firstName} ${user.lastName}`, email: user.email, strong: c => <strong>{c}</strong> })}
        </p>
        <p className="text-sm text-gray-500 mb-4">
          {t('deleteWarning')}
        </p>

        {error && (
          <p className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2 mb-4">
            {error}
          </p>
        )}

        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="flex-1 border border-gray-300 rounded-lg py-2 text-sm hover:bg-gray-50">
            {t('cancel')}
          </button>
          <button
            type="button"
            onClick={() => { setError(''); mutation.mutate(); }}
            disabled={mutation.isPending}
            className="flex-1 bg-red-600 text-white rounded-lg py-2 text-sm font-medium hover:bg-red-700 disabled:opacity-60 flex items-center justify-center gap-2"
          >
            {mutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
            {t('delete')}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── User Actions Menu ────────────────────────────────────────── */
function UserActionsMenu({ user, onSetPassword, onPermissions, onDuplicate, onDelete }: {
  user: any;
  onSetPassword: () => void;
  onPermissions: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations('usersPage');
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState({ top: 0, right: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const qc = useQueryClient();

  const suspendMutation = useMutation({
    mutationFn: () => usersApi.suspend(user.id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); setOpen(false); },
  });
  const reactivateMutation = useMutation({
    mutationFn: () => usersApi.reactivate(user.id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); setOpen(false); },
  });
  const resendMutation = useMutation({
    mutationFn: () => usersApi.resendInvite(user.id),
    onSuccess: () => setOpen(false),
  });
  const isSelf = useAuthStore((s) => s.user?.id) === user.id;
  const reset2FAMutation = useMutation({
    mutationFn: () => usersApi.reset2FA(user.id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); setOpen(false); },
  });

  const handleOpen = () => {
    if (btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      const menuHeight = user.totpEnabled ? 256 : 220;
      const spaceBelow = window.innerHeight - rect.bottom;
      const top = spaceBelow < menuHeight ? rect.top - menuHeight - 4 : rect.bottom + 4;
      setMenuPos({ top, right: window.innerWidth - rect.right });
    }
    setOpen(o => !o);
  };

  return (
    <div className="relative">
      <button
        ref={btnRef}
        onClick={handleOpen}
        aria-label={t('userActions')}
        className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-400 hover:text-gray-600 transition-colors"
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-[60]" onClick={() => setOpen(false)} />
          <div
            className="fixed w-52 bg-white border border-gray-200 rounded-xl shadow-xl z-[70] overflow-hidden py-1"
            style={{ top: menuPos.top, right: menuPos.right }}
          >
            <button
              onClick={() => { setOpen(false); onPermissions(); }}
              className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
            >
              <SlidersHorizontal className="w-4 h-4 text-gray-400" />
              {t('managePermissions')}
            </button>

            <button
              onClick={() => { setOpen(false); onSetPassword(); }}
              className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
            >
              <KeyRound className="w-4 h-4 text-gray-400" />
              {t('setPassword')}
            </button>

            <button
              onClick={() => { setOpen(false); onDuplicate(); }}
              className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
            >
              <Copy className="w-4 h-4 text-gray-400" />
              {t('duplicateUser')}
            </button>

            {user.status === 'INVITED' && (
              <button
                onClick={() => resendMutation.mutate()}
                disabled={resendMutation.isPending}
                className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                <Mail className="w-4 h-4 text-gray-400" />
                {t('resendInvite')}
              </button>
            )}

            {user.totpEnabled && !isSelf && (
              <button
                onClick={() => { if (window.confirm(t('reset2faConfirm'))) reset2FAMutation.mutate(); }}
                disabled={reset2FAMutation.isPending}
                className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                <KeyRound className="w-4 h-4 text-gray-400" />
                {t('reset2fa')}
              </button>
            )}

            <div className="border-t border-gray-100 mt-1 pt-1">
              {user.status === 'SUSPENDED' ? (
                <button
                  onClick={() => reactivateMutation.mutate()}
                  disabled={reactivateMutation.isPending}
                  className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-green-600 hover:bg-green-50 disabled:opacity-50"
                >
                  {reactivateMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserCheck className="w-4 h-4" />}
                  {t('reactivateUser')}
                </button>
              ) : user.status === 'ACTIVE' ? (
                <button
                  onClick={() => suspendMutation.mutate()}
                  disabled={suspendMutation.isPending}
                  className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50"
                >
                  {suspendMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserX className="w-4 h-4" />}
                  {t('suspend')}
                </button>
              ) : null}

              <button
                onClick={() => { setOpen(false); onDelete(); }}
                className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-red-600 hover:bg-red-50"
              >
                <Trash2 className="w-4 h-4" />
                {t('deleteUser')}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* ── Custom Org Role Select ───────────────────────────────────── */
function OrgRoleSelect({ user }: { user: any }) {
  const t = useTranslations('usersPage');
  const qc = useQueryClient();
  const { data: orgRoles = [] } = useQuery({
    queryKey: ['org-roles'],
    queryFn: () => orgRolesApi.list().then(r => r.data),
  });

  const mutation = useMutation({
    mutationFn: (orgRoleId: string | null) => usersApi.setOrgRole(user.id, orgRoleId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }),
  });

  if ((orgRoles as any[]).length === 0) return null;

  return (
    <select
      value={user.orgRoleId || ''}
      onChange={e => mutation.mutate(e.target.value || null)}
      disabled={mutation.isPending}
      className="mt-1 text-xs border border-gray-200 rounded-lg px-1.5 py-0.5 text-gray-600 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none disabled:opacity-50"
    >
      <option value="">{t('noCustomRole')}</option>
      {(orgRoles as any[]).map(r => (
        <option key={r.id} value={r.id}>{r.name}</option>
      ))}
    </select>
  );
}

/* ── Status badge ─────────────────────────────────────────────── */
const STATUSES = ['ACTIVE', 'SUSPENDED', 'INVITED', 'DELETED'];

/* ── Main Page ────────────────────────────────────────────────── */
export default function UsersSettingsPage() {
  const t = useTranslations('usersPage');
  const dateLocale = DATE_LOCALES[useLocale()] ?? pt;
  const [search, setSearch] = useState('');
  const [showInvite, setShowInvite] = useState(false);
  const [passwordUser, setPasswordUser] = useState<any>(null);
  const [permissionsUser, setPermissionsUser] = useState<any>(null);
  const [duplicateUser, setDuplicateUser] = useState<any>(null);
  const [deleteUser, setDeleteUser] = useState<any>(null);

  const ROLE_LABELS: Record<string, string> = {
    SUPER_ADMIN: 'Super Admin',
    ADMIN: t('roleAdmin'),
    CISO: t('roleCiso'),
    COMPLIANCE_MANAGER: t('roleComplianceManager'),
    CONSULTANT: t('roleConsultant'),
    INTERNAL_AUDITOR: t('roleInternalAuditor'),
    EXTERNAL_AUDITOR: t('roleExternalAuditor'),
    LEGAL: t('roleLegal'),
    HEAD_RH: t('roleHeadRh'),
    TECNICO_IT: t('roleTecnicoIt'),
    VIEWER: t('roleViewer'),
    SUPPORT: t('roleSupport'),
  };

  const { data, isLoading } = useQuery({
    queryKey: ['users', search],
    queryFn: () => usersApi.list({ search, limit: 50 }).then(r => r.data),
  });

  const users = data?.data || [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={t('searchPlaceholder')}
            className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary outline-none"
          />
        </div>
        <button
          onClick={() => setShowInvite(true)}
          className="flex items-center gap-2 bg-primary text-white px-4 py-2.5 rounded-lg text-sm font-medium hover:bg-primary/90"
        >
          <UserPlus className="w-4 h-4" /> {t('invite')}
        </button>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-48">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100">
                {[t('colUser'), t('colProfile'), t('colStatus'), t('colLastAccess'), ''].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {users.map((u: any) => (
                <tr key={u.id} className={cn('border-b border-gray-100 hover:bg-gray-50', u.status === 'SUSPENDED' && 'opacity-60')}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 bg-primary rounded-full flex items-center justify-center text-sm font-bold text-white flex-shrink-0">
                        {getInitials(u.firstName, u.lastName)}
                      </div>
                      <div>
                        <p className="text-sm font-medium text-gray-900">{u.firstName} {u.lastName}</p>
                        <p className="text-xs text-gray-500">{u.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-gray-400" />
                      <span className="text-sm text-gray-600">{ROLE_LABELS[u.role] || u.role}</span>
                    </div>
                    <OrgRoleSelect user={u} />
                  </td>
                  <td className="px-4 py-3">
                    <span className={cn(
                      'text-xs px-2.5 py-1 rounded-full font-medium',
                      u.status === 'ACTIVE' ? 'bg-green-100 text-green-700' :
                      u.status === 'SUSPENDED' ? 'bg-red-100 text-red-700' :
                      u.status === 'INVITED' ? 'bg-blue-100 text-blue-700' :
                      'bg-gray-100 text-gray-600',
                    )}>
                      {STATUSES.includes(u.status) ? t(`status.${u.status}`) : u.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-500">
                    {u.lastLoginAt ? formatDistanceToNow(new Date(u.lastLoginAt), { addSuffix: true, locale: dateLocale }) : t('never')}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <UserActionsMenu
                      user={u}
                      onSetPassword={() => setPasswordUser(u)}
                      onPermissions={() => setPermissionsUser(u)}
                      onDuplicate={() => setDuplicateUser(u)}
                      onDelete={() => setDeleteUser(u)}
                    />
                  </td>
                </tr>
              ))}

              {users.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-gray-400 text-sm">
                    {t('noUsers')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <div className="px-4 py-3 border-t border-gray-100 text-xs text-gray-500">
            {t('shownOfTotal', { shown: users.length, total: data?.total ?? 0 })}
          </div>
        </div>
      )}

      {showInvite && <InviteModal onClose={() => setShowInvite(false)} />}
      {duplicateUser && (
        <InviteModal duplicateFrom={duplicateUser} onClose={() => setDuplicateUser(null)} />
      )}
      {passwordUser && <SetPasswordModal user={passwordUser} onClose={() => setPasswordUser(null)} />}
      {permissionsUser && (
        <PermissionsDrawer user={permissionsUser} onClose={() => setPermissionsUser(null)} />
      )}
      {deleteUser && <DeleteUserModal user={deleteUser} onClose={() => setDeleteUser(null)} />}
    </div>
  );
}
